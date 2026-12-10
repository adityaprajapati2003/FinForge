"""Eligibility filtering and explainable startup compatibility ranking."""

from __future__ import annotations

import re
from decimal import Decimal
from typing import Any

WEIGHTS = {"stage": 0.20, "subsector": 0.25, "geography": 0.15, "ticket_size": 0.25, "thesis": 0.15}
STAGE_ALIASES = {"pre seed": "pre_seed", "pre-seed": "pre_seed", "series a": "series_a", "series-a": "series_a", "series b": "series_b", "series-b": "series_b"}
SUBSECTOR_ALIASES = {"fintech": "fintech", "financial technology": "fintech", "financial services technology": "fintech"}


def _normalize(value: Any, aliases: dict[str, str] | None = None) -> str:
    normalized = re.sub(r"\s+", " ", str(value or "").strip().casefold().replace("_", " "))
    return (aliases or {}).get(normalized, normalized)


def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", _normalize(text)))


def rank_compatible_startups(
    investor: dict[str, Any], startups: list[dict[str, Any]], *, filter_incompatible: bool = True
) -> list[dict[str, Any]]:
    """Compatibility ranking, never an investment probability. Monetary values are canonical INR."""
    stages = {_normalize(v, STAGE_ALIASES) for v in investor.get("stages", []) if _normalize(v, STAGE_ALIASES)}
    sectors = {_normalize(v, SUBSECTOR_ALIASES) for v in investor.get("subsectors", []) if _normalize(v, SUBSECTOR_ALIASES)}
    geographies = {_normalize(v) for v in investor.get("geographies", []) if _normalize(v)}
    minimum = Decimal(str(investor["ticket_min"])) if investor.get("ticket_min") is not None else None
    maximum = Decimal(str(investor["ticket_max"])) if investor.get("ticket_max") is not None else None
    if minimum is not None and maximum is not None and minimum > maximum:
        raise ValueError("ticket_min must not exceed ticket_max")
    thesis_terms = investor.get("thesis_terms") or []
    thesis_tokens = _tokens(" ".join(thesis_terms))
    ranked = []
    for startup in startups:
        stage = _normalize(startup.get("stage"), STAGE_ALIASES)
        sector = _normalize(startup.get("subsector"), SUBSECTOR_ALIASES)
        geography = _normalize(startup.get("geography"))
        if filter_incompatible and (stages and stage not in stages or sectors and sector not in sectors or geographies and geography not in geographies):
            continue
        ask = Decimal(str(startup["raise_amount"])) if startup.get("raise_amount") is not None else None
        ticket_matches = ask is not None and (minimum is not None or maximum is not None) and (minimum is None or ask >= minimum) and (maximum is None or ask <= maximum)
        if filter_incompatible and (ask is None and (minimum is not None or maximum is not None) or ask is not None and (minimum is not None and ask < minimum or maximum is not None and ask > maximum)):
            continue
        startup_tokens = _tokens(startup.get("thesis", ""))
        components = {
            "stage": float(bool(stage and stages and stage in stages)),
            "subsector": float(bool(sector and sectors and sector in sectors)),
            "geography": float(bool(geography and geographies and geography in geographies)),
            "ticket_size": float(ticket_matches),
            "thesis": len(thesis_tokens & startup_tokens) / len(thesis_tokens) if thesis_tokens and startup_tokens else 0.0,
        }
        reasons = []
        if components["stage"]: reasons.append("Startup stage matches investor preference.")
        if components["subsector"]: reasons.append("Subsector matches investor thesis.")
        if components["geography"]: reasons.append("Geography matches investor coverage.")
        if components["ticket_size"]: reasons.append("Raise amount falls within the investor ticket range.")
        if components["thesis"]: reasons.append("Public startup summary shares investor thesis terms.")
        score = 100 * sum(WEIGHTS[key] * components[key] for key in WEIGHTS)
        ranked.append({
            "startup_id": startup["startup_id"], "compatibility_score": round(max(0, min(score, 100)), 2),
            "output_type": "investor_compatibility_ranking", "is_probability": False,
            "disclaimer": "Compatibility is not the chance of receiving investment.",
            "criteria": components, "reasons": reasons, "match_reasons": reasons,
        })
    return sorted(ranked, key=lambda item: (-item["compatibility_score"], item["startup_id"]))
