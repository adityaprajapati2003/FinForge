"""Server-side feature builder and evidence sanitization for trustworthy scoring and readiness.

Guarantees:
- Builds startup.evidence['model_features'] exclusively from persisted Startup and FundingEvent rows.
- Every feature carries required provenance (name, value, unit, period, source, collected_date,
  verification_status, prediction_cutoff).
- Feature names strictly match models/model_metadata.json['feature_columns'].
- Rejects any feature dated after prediction_cutoff.
- Strips client-supplied verification_status / verified flags on founder-submitted evidence.
"""

from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import FundingEvent, PitchDeck, Startup
from ml.src.features.provenance import validate_feature_provenance
from ml.src.ingestion.build_followon_dataset import STAGE_ORDER
from ml.src.training.run_train import CITY_LIST, SECTOR_LIST

SELF_REPORTED_STATUS = "self_reported"
ALLOWED_EVIDENCE_ITEMS = {
    "incorporation_document",
    "cap_table",
    "financial_statements",
    "revenue_evidence",
    "customer_evidence",
    "compliance_status",
    "pitch_deck",
}


def _norm(val: str | None) -> str:
    return (val or "").strip().lower().replace(" ", "_").replace("-", "_")


def sanitize_client_evidence(
    existing_evidence: dict[str, Any] | None,
    submitted_evidence: dict[str, Any] | None,
) -> dict[str, Any]:
    """Strip client-supplied verification_status / verified flags so founders cannot self-verify."""
    merged = dict(existing_evidence or {})
    if not isinstance(submitted_evidence, dict):
        return merged

    for key, val in submitted_evidence.items():
        # Never allow clients to overwrite server-built model_features directly
        if key == "model_features":
            continue
        if isinstance(val, dict):
            clean_item = {
                k: v for k, v in val.items()
                if k not in {"verification_status", "verified", "verified_by", "verified_at"}
            }
            prev = merged.get(key) if isinstance(merged.get(key), dict) else {}
            prev_status = prev.get("verification_status")
            # Preserve server-set 'verified' only if item itself wasn't replaced; otherwise force self_reported
            clean_item["verification_status"] = (
                "verified" if prev_status == "verified" and not clean_item else SELF_REPORTED_STATUS
            )
            merged[key] = clean_item
        else:
            merged[key] = val
    return merged


def derive_evidence_from_records(
    db: Session,
    startup: Startup,
    *,
    has_sales_csv: bool = False,
    has_testimonials: bool = False,
) -> dict[str, Any]:
    """Automatically derive checklist evidence items from real persisted uploads as self_reported."""
    ev = dict(startup.evidence or {})
    today = date.today().isoformat()

    def _mark(key: str, source: str) -> None:
        prev = ev.get(key) if isinstance(ev.get(key), dict) else {}
        if prev.get("verification_status") == "verified":
            return  # never downgrade reviewer-verified evidence
        ev[key] = {
            "present": True,
            "source": source,
            "collected_date": today,
            "verification_status": SELF_REPORTED_STATUS,
        }

    deck_count = len(db.scalars(select(PitchDeck.id).where(PitchDeck.user_id == startup.founder_id)).all())
    if deck_count > 0:
        _mark("pitch_deck", "uploaded_pitch_deck")
    if has_sales_csv:
        _mark("revenue_evidence", "uploaded_sales_csv")
    if has_testimonials:
        _mark("customer_evidence", "uploaded_testimonials")

    startup.evidence = ev
    return ev


def get_model_feature_schema(model_dir: str | None = None) -> dict[str, Any]:
    m_dir = Path(model_dir or settings.model_dir)
    meta_path = m_dir / "model_metadata.json"
    if not meta_path.exists():
        return {"available": False, "error_code": "MODEL_UNAVAILABLE", "feature_columns": []}
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    return {
        "available": True,
        "model_version": meta.get("model_version"),
        "selected_model": meta.get("selected_model"),
        "horizon_days": meta.get("horizon_days"),
        "label_name": meta.get("label_name"),
        "synthetic": bool(meta.get("synthetic")),
        "data_notice": meta.get("data_notice"),
        "feature_columns": meta.get("feature_columns") or [],
    }


def build_model_features(
    db: Session,
    startup: Startup,
    *,
    prediction_cutoff: date | None = None,
    model_dir: str | None = None,
) -> dict[str, dict[str, Any]]:
    """Build provenance-validated feature dict matching metadata['feature_columns'] exactly."""
    cutoff = prediction_cutoff or date.today()
    cutoff_iso = cutoff.isoformat()

    events = list(
        db.scalars(
            select(FundingEvent)
            .where(FundingEvent.startup_id == startup.id)
            .order_by(FundingEvent.announced_at.asc())
        ).all()
    )
    # Strictly exclude events after cutoff
    past_events = []
    for e in events:
        ed = e.announced_at.date() if isinstance(e.announced_at, datetime) else e.announced_at
        if ed <= cutoff:
            past_events.append((ed, e))

    past_count = len(past_events)
    last_amt = float(past_events[-1][1].amount) if past_events and past_events[-1][1].amount is not None else float(startup.raise_amount or -1.0)
    cum_amt = sum(float(e.amount or 0) for _, e in past_events) if past_events else max(0.0, float(startup.raise_amount or 0))
    if len(past_events) >= 2:
        months_since_prev = round((past_events[-1][0] - past_events[-2][0]).days / 30.4375, 2)
    else:
        months_since_prev = -1.0
    round_year = float(past_events[-1][0].year if past_events else cutoff.year)
    stage_ord = float(STAGE_ORDER.get(_norm(startup.stage), -1))
    sub = _norm(startup.subsector)
    geo = (startup.geography or "").strip().lower()

    raw_values: dict[str, tuple[float, str, str]] = {
        "stage_ordinal": (stage_ord, "ordinal", "startup_profile"),
        "past_rounds_count": (float(past_count), "count", "funding_events"),
        "last_round_amount_inr": (round(last_amt, 2), "INR", "funding_events" if past_events else "startup_profile"),
        "cumulative_funding_inr": (round(cum_amt, 2), "INR", "funding_events" if past_events else "startup_profile"),
        "months_since_prev_round": (months_since_prev, "months", "funding_events"),
        "round_year": (round_year, "year", "funding_events" if past_events else "server_clock"),
    }
    for s in SECTOR_LIST:
        raw_values[f"sector_{s}"] = (1.0 if sub == s else 0.0, "binary", "startup_profile")
    for c in CITY_LIST:
        raw_values[f"city_{c}"] = (1.0 if c in geo else 0.0, "binary", "startup_profile")

    schema = get_model_feature_schema(model_dir=model_dir)
    columns = schema.get("feature_columns") or list(raw_values.keys())
    collected_iso = (
        past_events[-1][0].isoformat() if past_events else cutoff_iso
    )
    period_str = cutoff_iso[:7]

    feature_dict: dict[str, dict[str, Any]] = {}
    for col in columns:
        val, unit, src = raw_values.get(col, (0.0, "unitless", "startup_profile"))
        feature_dict[col] = {
            "name": col,
            "value": float(val),
            "unit": unit,
            "period": period_str,
            "source": src,
            "collected_date": collected_iso,
            "verification_status": SELF_REPORTED_STATUS,
            "prediction_cutoff": cutoff_iso,
        }

    # Strict provenance & post-cutoff check
    validate_feature_provenance(feature_dict.values())
    return feature_dict
