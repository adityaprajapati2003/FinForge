"""Eligibility filtering and explainable investor/startup compatibility ranking."""

from __future__ import annotations

import re
from typing import Any


WEIGHTS = {
    "stage": 0.20,
    "subsector": 0.25,
    "geography": 0.15,
    "ticket_size": 0.25,
    "thesis": 0.15,
}


def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def rank_compatible_startups(
    investor: dict[str, Any],
    startups: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Return eligible startups ranked by compatibility, never by investment probability."""
    ranked = []
    for startup in startups:
        if investor.get("stages") and startup.get("stage") not in investor["stages"]:
            continue
        if investor.get("subsectors") and startup.get("subsector") not in investor["subsectors"]:
            continue
        if investor.get("geographies") and startup.get("geography") not in investor["geographies"]:
            continue
        ask = startup.get("raise_amount")
        minimum, maximum = investor.get("ticket_min"), investor.get("ticket_max")
        if ask is None and (minimum is not None or maximum is not None):
            continue
        if ask is not None and minimum is not None and ask < minimum:
            continue
        if ask is not None and maximum is not None and ask > maximum:
            continue

        components = {
            "stage": float(not investor.get("stages") or startup.get("stage") in investor["stages"]),
            "subsector": float(not investor.get("subsectors") or startup.get("subsector") in investor["subsectors"]),
            "geography": float(not investor.get("geographies") or startup.get("geography") in investor["geographies"]),
            "ticket_size": float(ask is not None and (minimum is None or ask >= minimum) and (maximum is None or ask <= maximum)),
        }
        thesis_tokens = _tokens(" ".join(investor.get("thesis_terms", [])))
        startup_tokens = _tokens(startup.get("thesis", ""))
        components["thesis"] = (
            len(thesis_tokens & startup_tokens) / len(thesis_tokens) if thesis_tokens else 0.0
        )
        score = 100 * sum(WEIGHTS[key] * components[key] for key in WEIGHTS)
        reasons = [
            f"{key.replace('_', ' ').title()} aligned"
            for key, value in components.items()
            if value > 0
        ]
        ranked.append({
            "startup_id": startup["startup_id"],
            "compatibility_score": round(score, 2),
            "output_type": "investor_compatibility_ranking",
            "is_probability": False,
            "disclaimer": "Compatibility is not the chance of receiving investment.",
            "criteria": components,
            "reasons": reasons,
        })
    return sorted(ranked, key=lambda item: (-item["compatibility_score"], item["startup_id"]))
