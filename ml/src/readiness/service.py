"""Assess evidence completeness and verifiability without predicting outcomes."""

from __future__ import annotations

from typing import Any


DEFAULT_EVIDENCE = (
    "incorporation_document",
    "cap_table",
    "financial_statements",
    "revenue_evidence",
    "customer_evidence",
    "compliance_status",
    "pitch_deck",
)


def assess_readiness(
    evidence: dict[str, dict[str, Any] | None],
    required_items: tuple[str, ...] = DEFAULT_EVIDENCE,
) -> dict[str, Any]:
    """Return evidence-only completeness, missing items, and unverified items."""
    missing = [item for item in required_items if not evidence.get(item)]
    unverified = [
        item for item in required_items
        if evidence.get(item) and evidence[item].get("verification_status") != "verified"
    ]
    complete_count = len(required_items) - len(missing)
    completeness = complete_count / len(required_items) if required_items else 1.0
    return {
        "output_type": "evidence_readiness",
        "completeness": completeness,
        "required_count": len(required_items),
        "present_count": complete_count,
        "missing_evidence": missing,
        "unverified_evidence": unverified,
        "is_prediction": False,
        "funding_probability_influenced": False,
        "suggestions": {
            item: f"Provide current, attributable evidence for {item.replace('_', ' ')}."
            for item in missing + unverified
        },
    }
