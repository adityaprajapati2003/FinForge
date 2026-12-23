"""Build a censoring-aware follow-on funding snapshot dataset from a rounds-only CSV.

Target definition (matches ml/configs/label_definition.yaml v2):
  For each startup and qualifying round date t:
  - Features are computed strictly from information known AT or BEFORE t (no future leakage).
  - If t + horizon_days > dataset_end -> right-censored (excluded from model splits and counted).
  - Else label = 1 if startup raises another qualifying round in (t, t + horizon_days], else 0.

Usage:
  # From a real licensed rounds CSV:
  python -m ml.src.ingestion.build_followon_dataset --input data/raw/rounds.csv --output data/processed/followon_snapshots.csv --source-name "indian_rounds" --licence "CC BY 4.0"

  # Development/pipeline synthetic dataset (explicitly marked synthetic):
  python -m ml.src.ingestion.build_followon_dataset --synthetic-dev --output data/processed/followon_snapshots_synthetic.csv
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from random import Random
from typing import Any

SYNTHETIC_NOTICE = "synthetic data, not real-world performance"
EXCLUDED_TYPES = {"grant", "debt", "revenue"}
STAGE_ORDER = {
    "pre_seed": 0,
    "pre-seed": 0,
    "angel": 0,
    "seed": 1,
    "seed_round": 1,
    "series_a": 2,
    "series_b": 3,
    "series_c": 4,
    "series_d": 5,
    "growth": 5,
}


def _norm_key(val: str | None) -> str:
    return (val or "").strip().lower().replace(" ", "_").replace("-", "_")


def _parse_iso_date(raw: Any) -> date | None:
    if raw is None:
        return None
    s = str(raw).strip()[:10]
    if not s:
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


def generate_synthetic_rounds(count_startups: int = 320, seed: int = 2026) -> list[dict[str, Any]]:
    """Generate a realistic-shaped synthetic rounds-only dataset strictly for dev/pipeline verification."""
    rng = Random(seed)
    stages = ["pre_seed", "seed", "series_a", "series_b"]
    subsectors = ["payments", "lending", "wealth", "insurtech", "b2b_saas"]
    cities = ["Bengaluru", "Mumbai", "Delhi", "Chennai", "Hyderabad", "Pune"]
    rows: list[dict[str, Any]] = []

    start_anchor = date(2019, 1, 1)
    max_date = date(2025, 12, 31)
    for i in range(count_startups):
        sid = f"syn-startup-{i + 1:04d}"
        subsector = rng.choice(subsectors)
        city = rng.choice(cities)
        current_date = start_anchor + timedelta(days=rng.randint(0, 1900))
        stage_idx = rng.choice([0, 0, 1, 1, 2])
        # Base propensity depends on stage, sector & round size (realistic signal without 100% separability)
        n_rounds = rng.choices([1, 2, 3, 4], weights=[0.42, 0.30, 0.18, 0.10])[0]
        base_amt = rng.uniform(0.8, 4.0) * (2.2 ** stage_idx)
        for r in range(n_rounds):
            if current_date > max_date:
                break
            amt_inr = round(base_amt * rng.uniform(0.7, 1.5) * 1e7, 2)
            rows.append({
                "startup_id": sid,
                "round_date": current_date.isoformat(),
                "stage": stages[min(stage_idx, len(stages) - 1)],
                "subsector": subsector,
                "city": city,
                "amount_inr": amt_inr,
                "funding_type": "equity_round",
                "is_synthetic": True,
                "data_notice": SYNTHETIC_NOTICE,
            })
            # Next round happens 180-520 days later (mix of inside & outside 365-day window)
            gap = rng.randint(150, 560)
            current_date = current_date + timedelta(days=gap)
            stage_idx = min(stage_idx + 1, len(stages) - 1)
            base_amt *= rng.uniform(1.6, 2.8)
    return rows


def load_rounds_csv(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for raw in reader:
            sid = str(raw.get("startup_id") or raw.get("company_name") or raw.get("name") or "").strip()
            rdate = _parse_iso_date(raw.get("round_date") or raw.get("funding_date") or raw.get("date"))
            if not sid or rdate is None:
                continue
            ftype = _norm_key(raw.get("funding_type") or raw.get("round_type") or "equity_round")
            if ftype in EXCLUDED_TYPES:
                continue
            raw_amt = raw.get("amount_inr") or raw.get("amount") or ""
            try:
                amt = float(str(raw_amt).replace(",", "").strip()) if str(raw_amt).strip() else None
            except ValueError:
                amt = None
            rows.append({
                "startup_id": sid,
                "round_date": rdate.isoformat(),
                "stage": _norm_key(raw.get("stage") or raw.get("round_type") or "unknown") or "unknown",
                "subsector": _norm_key(raw.get("subsector") or raw.get("sector") or "unknown") or "unknown",
                "city": (raw.get("city") or raw.get("location") or "unknown").strip() or "unknown",
                "amount_inr": amt,
                "funding_type": ftype,
                "is_synthetic": str(raw.get("is_synthetic") or "").strip().lower() in {"true", "1", "yes"},
                "data_notice": str(raw.get("data_notice") or ""),
            })
    return rows


def build_snapshots(
    rounds: list[dict[str, Any]],
    *,
    horizon_days: int = 365,
    synthetic: bool = False,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Produce one snapshot per (startup, qualifying round date t) with zero future leakage."""
    by_startup: dict[str, list[dict[str, Any]]] = defaultdict(list)
    all_dates: list[date] = []
    for row in rounds:
        d = _parse_iso_date(row["round_date"])
        if d is None:
            continue
        by_startup[row["startup_id"]].append({**row, "_date": d})
        all_dates.append(d)

    if not all_dates:
        raise ValueError("No valid dated funding rounds provided.")

    dataset_end = max(all_dates)
    snapshots: list[dict[str, Any]] = []
    censored_count = 0
    positive_count = 0
    negative_count = 0
    sector_counts: Counter[str] = Counter()
    year_counts: Counter[str] = Counter()

    for sid, s_rounds in sorted(by_startup.items()):
        s_rounds.sort(key=lambda r: r["_date"])
        for idx, cur in enumerate(s_rounds):
            t: date = cur["_date"]
            window_end = t + timedelta(days=horizon_days)
            is_censored = window_end > dataset_end

            # Features strictly known AT OR BEFORE t
            past_rounds = s_rounds[: idx + 1]
            past_round_count = len(past_rounds)
            prev_round = s_rounds[idx - 1] if idx > 0 else None
            months_since_prev = round((t - prev_round["_date"]).days / 30.4375, 2) if prev_round else -1.0
            last_amt = float(cur["amount_inr"]) if cur.get("amount_inr") is not None else -1.0
            cum_amt = sum(float(r["amount_inr"]) for r in past_rounds if r.get("amount_inr") is not None)
            stage_code = STAGE_ORDER.get(_norm_key(cur.get("stage")), -1)

            # Label uses future (t, t + horizon_days] strictly as target
            has_next = any(
                t < nxt["_date"] <= window_end
                for nxt in s_rounds[idx + 1 :]
            )
            if is_censored:
                label: int | None = None
                label_status = "censored_window"
                censored_count += 1
            else:
                label = 1 if has_next else 0
                label_status = "funded" if has_next else "not_funded"
                if label == 1:
                    positive_count += 1
                else:
                    negative_count += 1

            sector_counts[cur["subsector"]] += 1
            year_counts[str(t.year)] += 1

            snapshots.append({
                "startup_id": sid,
                "prediction_date": t.isoformat(),
                "coverage_start": t.isoformat(),
                "coverage_end": dataset_end.isoformat(),
                "coverage_known": "true",
                "stage": cur["stage"],
                "stage_ordinal": stage_code,
                "subsector": cur["subsector"],
                "city": cur["city"],
                "past_rounds_count": past_round_count,
                "last_round_amount_inr": round(last_amt, 2),
                "cumulative_funding_inr": round(cum_amt, 2),
                "months_since_prev_round": months_since_prev,
                "round_year": t.year,
                "label": "" if label is None else label,
                "label_status": label_status,
                "is_synthetic": "true" if (synthetic or cur.get("is_synthetic")) else "false",
                "data_notice": SYNTHETIC_NOTICE if (synthetic or cur.get("is_synthetic")) else "",
            })

    total_rows = len(snapshots)
    usable = positive_count + negative_count
    report = {
        "dataset_end": dataset_end.isoformat(),
        "horizon_days": horizon_days,
        "total_snapshots": total_rows,
        "usable_snapshots": usable,
        "positive_count": positive_count,
        "negative_count": negative_count,
        "positive_rate": round(positive_count / usable, 4) if usable else None,
        "censored_count": censored_count,
        "censored_share": round(censored_count / total_rows, 4) if total_rows else None,
        "startup_count": len(by_startup),
        "coverage_by_sector": dict(sorted(sector_counts.items())),
        "coverage_by_year": dict(sorted(year_counts.items())),
        "synthetic": bool(synthetic),
        "data_notice": SYNTHETIC_NOTICE if synthetic else "user_supplied_dataset",
    }
    return snapshots, report


def write_snapshots_csv(snapshots: list[dict[str, Any]], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if not snapshots:
        raise ValueError("No snapshots to write.")
    fieldnames = list(snapshots[0].keys())
    with output_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(snapshots)


def main() -> None:
    parser = argparse.ArgumentParser(description="Build censoring-aware follow-on funding snapshot dataset.")
    parser.add_argument("--input", type=Path, help="Input rounds CSV path.")
    parser.add_argument("--synthetic-dev", action="store_true", help="Generate clearly labelled synthetic dev dataset.")
    parser.add_argument("--output", type=Path, default=Path("data/processed/followon_snapshots.csv"))
    parser.add_argument("--report", type=Path, default=Path("docs/phase-reports/phase-1-data-report.json"))
    parser.add_argument("--horizon-days", type=int, default=365)
    parser.add_argument("--source-name", default="unspecified")
    parser.add_argument("--licence", default="unspecified")
    args = parser.parse_args()

    if args.synthetic_dev:
        rounds = generate_synthetic_rounds()
        synthetic = True
        source_name = "synthetic_dev_generator"
        licence = "Development only (synthetic data, not real-world performance)"
    elif args.input and args.input.exists():
        rounds = load_rounds_csv(args.input)
        synthetic = False
        source_name = args.source_name
        licence = args.licence
    else:
        raise SystemExit("Provide --input <rounds.csv> or --synthetic-dev")

    snapshots, report = build_snapshots(rounds, horizon_days=args.horizon_days, synthetic=synthetic)
    report["source_name"] = source_name
    report["licence"] = licence
    write_snapshots_csv(snapshots, args.output)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
