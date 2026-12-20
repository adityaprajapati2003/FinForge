"""Reusable Data Ingestion Engine with provenance, deduplication, historical FX policy, quality scoring, and Demo Workspace isolation."""

from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ExternalDataset, ExternalRecord

_HIST_FX_CACHE: dict[tuple[str, str], tuple[Decimal, str, str]] = {}


def _convert_to_inr_with_policy(
    amount: Any,
    currency: str | None,
    as_of_date: str | None = None,
) -> tuple[Decimal | None, Decimal | None, str | None, dict[str, Any]]:
    """Convert to INR using Frankfurter ECB historical/latest rates without hardcoded guesses."""
    if amount is None or amount == "":
        return None, None, None, {}
    try:
        dec = Decimal(str(amount).replace(",", "").strip())
    except Exception:
        return None, None, None, {}
    cur = (currency or "INR").strip().upper()[:12]
    orig = dec.quantize(Decimal("0.01"))
    if cur == "INR":
        return orig, orig, "INR", {"fx_rate_date": as_of_date or "canonical", "fx_source": "canonical_INR"}

    date_key = (as_of_date or "latest")[:10]
    cache_key = (cur, date_key)
    if cache_key in _HIST_FX_CACHE:
        rate, r_date, r_src = _HIST_FX_CACHE[cache_key]
        return (orig * rate).quantize(Decimal("0.01")), orig, cur, {"fx_rate_date": r_date, "fx_source": r_src, "fx_rate": float(rate)}

    try:
        endpoint = f"https://api.frankfurter.dev/v1/{date_key}" if date_key != "latest" else "https://api.frankfurter.dev/v1/latest"
        with httpx.Client(timeout=4.0, follow_redirects=True) as client:
            resp = client.get(endpoint, params={"from": cur, "to": "INR"})
            resp.raise_for_status()
            data = resp.json()
        inr_rate = (data.get("rates") or {}).get("INR")
        if inr_rate:
            rate_dec = Decimal(str(inr_rate))
            r_date = str(data.get("date") or date_key)
            r_src = "Frankfurter (ECB reference rate)"
            _HIST_FX_CACHE[cache_key] = (rate_dec, r_date, r_src)
            return (orig * rate_dec).quantize(Decimal("0.01")), orig, cur, {"fx_rate_date": r_date, "fx_source": r_src, "fx_rate": float(rate_dec)}
    except Exception:
        pass
    return None, orig, cur, {"fx_rate_date": None, "fx_source": "unavailable"}


def compute_quality_score(rows: list[dict[str, Any]], required_fields: tuple[str, ...]) -> float:
    if not rows:
        return 0.0
    total_cells = len(rows) * max(1, len(required_fields))
    present = 0
    for row in rows:
        for field in required_fields:
            val = row.get(field)
            if val is not None and str(val).strip() != "":
                present += 1
    return round((present / total_cells) * 100.0, 2)


def ingest_records(
    db: Session,
    *,
    source_id: str,
    source_name: str,
    source_url: str,
    licence: str,
    attribution: str,
    dataset_version: str,
    data_classification: str,
    record_type: str,
    rows: list[dict[str, Any]],
) -> ExternalDataset:
    now = datetime.now(timezone.utc)
    dataset = ExternalDataset(
        source_id=source_id,
        source_name=source_name,
        source_url=source_url,
        licence=licence,
        attribution=attribution,
        dataset_version=dataset_version,
        data_classification=data_classification,
        status="completed",
        record_count=0,
        failed_count=0,
        quality_score=compute_quality_score(rows, ("external_record_id", "name")),
        imported_at=now,
    )
    db.add(dataset)
    db.flush()

    inserted = 0
    failed = 0
    for idx, row in enumerate(rows):
        ext_id = str(row.get("external_record_id") or row.get("id") or f"{source_id}-{idx}").strip()[:160]
        if not ext_id:
            failed += 1
            continue
        existing = db.scalar(
            select(ExternalRecord).where(
                ExternalRecord.source_id == source_id,
                ExternalRecord.external_record_id == ext_id,
                ExternalRecord.dataset_version == dataset_version,
            )
        )
        if existing is not None:
            continue
        amount_inr, orig_amt, orig_cur, fx_meta = _convert_to_inr_with_policy(
            row.get("amount"),
            row.get("currency"),
            row.get("announced_date") or row.get("date"),
        )
        enriched_payload = dict(row)
        if fx_meta:
            enriched_payload.update(fx_meta)
        rec = ExternalRecord(
            dataset_id=dataset.id,
            source_id=source_id,
            source_name=source_name,
            source_url=source_url,
            external_record_id=ext_id,
            licence=licence,
            dataset_version=dataset_version,
            record_type=str(row.get("record_type") or record_type)[:40],
            data_classification=data_classification,
            name=str(row.get("name") or row.get("title") or ext_id)[:200],
            sector=str(row.get("sector") or "")[:120],
            stage=str(row.get("stage") or "")[:60],
            geography=str(row.get("geography") or row.get("country") or "")[:120],
            amount_inr=amount_inr,
            original_amount=orig_amt,
            original_currency=orig_cur,
            payload=enriched_payload,
            imported_at=now,
            last_updated_at=now,
        )
        db.add(rec)
        inserted += 1

    dataset.record_count = inserted
    dataset.failed_count = failed
    db.commit()
    db.refresh(dataset)
    return dataset


def parse_uploaded_dataset(filename: str, content: bytes) -> list[dict[str, Any]]:
    lower = (filename or "").lower()
    if lower.endswith(".json"):
        data = json.loads(content.decode("utf-8"))
        if isinstance(data, dict) and isinstance(data.get("records"), list):
            return [r for r in data["records"] if isinstance(r, dict)]
        if isinstance(data, list):
            return [r for r in data if isinstance(r, dict)]
        raise ValueError("JSON dataset must be a list of objects or {'records': [...]}.")
    if lower.endswith(".csv"):
        reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
        return [dict(row) for row in reader]
    if lower.endswith(".parquet"):
        try:
            import pandas as pd
            df = pd.read_parquet(io.BytesIO(content))
            return df.fillna("").to_dict(orient="records")
        except ImportError as exc:
            raise ValueError("Parquet engine (pyarrow/fastparquet) is unavailable in this environment.") from exc
    raise ValueError("Supported dataset formats: .csv, .json, .parquet")


def seed_isolated_demo_workspace(db: Session) -> ExternalDataset:
    demo_rows = [
        {"external_record_id": "demo-startup-1", "record_type": "demo_startup", "name": "[DEMO] KisanLedger AgriTech", "sector": "FinTech", "stage": "seed", "geography": "Bengaluru, India", "amount": 15000000, "currency": "INR", "thesis": "DEMO/SIMULATED: Supply-chain credit & invoice factoring for FPOs.", "valuation": 85000000},
        {"external_record_id": "demo-startup-2", "record_type": "demo_startup", "name": "[DEMO] AarogyaPulse Diagnostics", "sector": "HealthTech", "stage": "series_a", "geography": "Hyderabad, India", "amount": 65000000, "currency": "INR", "thesis": "DEMO/SIMULATED: Point-of-care rural pathology diagnostics network.", "valuation": 320000000},
        {"external_record_id": "demo-startup-3", "record_type": "demo_startup", "name": "[DEMO] GridVolt Mobility", "sector": "CleanTech", "stage": "pre_seed", "geography": "Pune, India", "amount": 8000000, "currency": "INR", "thesis": "DEMO/SIMULATED: Battery swapping telemetry for 2W/3W commercial fleets.", "valuation": 40000000},
        {"external_record_id": "demo-startup-4", "record_type": "demo_startup", "name": "[DEMO] BharatCloud Ops", "sector": "SaaS", "stage": "seed", "geography": "Chennai, India", "amount": 22000000, "currency": "INR", "thesis": "DEMO/SIMULATED: Compliance & GST automation APIs for MSMEs.", "valuation": 110000000},
        {"external_record_id": "demo-startup-5", "record_type": "demo_startup", "name": "[DEMO] VaniAI Voice", "sector": "AI / ML", "stage": "series_a", "geography": "Mumbai, India", "amount": 90000000, "currency": "INR", "thesis": "DEMO/SIMULATED: Multilingual vernacular voice agents for BFSI support.", "valuation": 420000000},
        {"external_record_id": "demo-startup-6", "record_type": "demo_startup", "name": "[DEMO] NordicLedger Cloud", "sector": "FinTech", "stage": "series_b", "geography": "London, UK", "amount": 1800000, "currency": "GBP", "thesis": "DEMO/SIMULATED: Cross-border treasury reconciliation for mid-market exporters.", "announced_date": "2026-10-01"},
        {"external_record_id": "demo-investor-1", "record_type": "demo_investor", "name": "[DEMO] Deccan Seed Partners", "sector": "FinTech, SaaS, CleanTech", "stage": "seed", "geography": "India", "amount": 25000000, "currency": "INR"},
        {"external_record_id": "demo-investor-2", "record_type": "demo_investor", "name": "[DEMO] IndUS Growth Ventures", "sector": "AI / ML, HealthTech", "stage": "series_a", "geography": "India, US", "amount": 120000000, "currency": "INR"},
        {"external_record_id": "demo-investor-3", "record_type": "demo_investor", "name": "[DEMO] Sahyadri Angels", "sector": "AgriTech, CleanTech", "stage": "pre_seed", "geography": "Pune, India", "amount": 10000000, "currency": "INR"},
        {"external_record_id": "demo-round-1", "record_type": "demo_funding_round", "name": "[DEMO] KisanLedger Seed Round", "sector": "FinTech", "stage": "seed", "geography": "Bengaluru, India", "amount": 15000000, "currency": "INR", "announced_date": "2026-09-15"},
        {"external_record_id": "demo-round-2", "record_type": "demo_funding_round", "name": "[DEMO] AarogyaPulse Series A", "sector": "HealthTech", "stage": "series_a", "geography": "Hyderabad, India", "amount": 65000000, "currency": "INR", "announced_date": "2026-10-12"},
        {"external_record_id": "demo-round-3", "record_type": "demo_funding_round", "name": "[DEMO] VaniAI Series A", "sector": "AI / ML", "stage": "series_a", "geography": "Mumbai, India", "amount": 90000000, "currency": "INR", "announced_date": "2026-11-03"},
    ]
    return ingest_records(
        db,
        source_id="finforge_demo_workspace",
        source_name="FinForge Isolated Demo Workspace",
        source_url="internal://demo-workspace",
        licence="Synthetic Demo (FinForge)",
        attribution="Clearly labelled DEMO/SIMULATED records isolated from real user portfolios.",
        dataset_version="1.1.0",
        data_classification="synthetic_demo",
        record_type="demo_startup",
        rows=demo_rows,
    )


def seed_public_external_datasets(db: Session, base_dir: Path | None = None) -> list[ExternalDataset]:
    root = base_dir or Path("var/datasets")
    imported: list[ExternalDataset] = []
    wb_path = root / "worldbank_india_macro.json"
    if wb_path.is_file():
        wb_rows = json.loads(wb_path.read_text(encoding="utf-8"))
        formatted_wb = [
            {
                "external_record_id": f"{r['indicator_id']}-{r['year']}",
                "record_type": "macro_indicator",
                "name": f"{r['indicator_name']} ({r['year']})",
                "sector": "Macroeconomics",
                "geography": r.get("country", "India"),
                "amount": r.get("value") if "USD" in r.get("indicator_name", "") else None,
                "currency": "USD" if "USD" in r.get("indicator_name", "") else None,
                "announced_date": f"{r['year']}-12-31",
                **r,
            }
            for r in wb_rows
        ]
        imported.append(
            ingest_records(
                db,
                source_id="worldbank_india_macro",
                source_name="World Bank India Macro Indicators",
                source_url="https://data.worldbank.org/country/india",
                licence="CC BY 4.0",
                attribution="World Bank Open Data",
                dataset_version="1.0.0",
                data_classification="public_external",
                record_type="macro_indicator",
                rows=formatted_wb,
            )
        )
    sec_path = root / "sec_edgar_companies_sample.json"
    if sec_path.is_file():
        sec_rows = json.loads(sec_path.read_text(encoding="utf-8"))
        formatted_sec = [
            {
                "external_record_id": f"CIK-{r['cik']}",
                "record_type": "public_company",
                "name": f"{r['title']} ({r['ticker']})",
                "sector": "Public Equity",
                "geography": "United States",
                **r,
            }
            for r in sec_rows
        ]
        imported.append(
            ingest_records(
                db,
                source_id="sec_edgar_companies",
                source_name="SEC EDGAR Public Companies Sample",
                source_url="https://www.sec.gov/edgar",
                licence="US Public Domain",
                attribution="U.S. Securities and Exchange Commission EDGAR",
                dataset_version="1.0.0",
                data_classification="public_external",
                record_type="public_company",
                rows=formatted_sec,
            )
        )
    return imported
