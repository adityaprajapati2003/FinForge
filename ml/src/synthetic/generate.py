"""Generate development/demo data; this is not a representation of market reality."""

from __future__ import annotations

from datetime import date, timedelta
from random import Random
from typing import Any

SYNTHETIC_LABEL = "synthetic data, not real-world performance"


def generate_synthetic_data(count: int = 120, seed: int = 2025) -> dict[str, list[dict[str, Any]]]:
    if count < 10:
        raise ValueError("count must be at least 10")
    rng = Random(seed)
    founders, startups, funding_rounds, market_series = [], [], [], []
    start = date(2019, 1, 1)
    for index in range(count):
        startup_id = f"synthetic-{index + 1:04d}"
        prediction_date = start + timedelta(days=index * 19)
        missingness = rng.random()
        founders.append({
            "founder_id": f"founder-{index + 1:04d}",
            "startup_id": startup_id,
            "experience_years": None if missingness < 0.16 else rng.randint(0, 20),
            "prior_exit": rng.choice([False, False, False, True]),
            "data_notice": SYNTHETIC_LABEL,
        })
        startups.append({
            "startup_id": startup_id,
            "stage": rng.choice(["pre_seed", "seed", "series_a"]),
            "subsector": rng.choice(["payments", "lending", "wealth", "insurtech"]),
            "headquarters_state": rng.choice(["Karnataka", "Maharashtra", "Delhi", "Tamil Nadu"]),
            "prediction_date": prediction_date.isoformat(),
            "coverage_start": prediction_date.isoformat(),
            "coverage_end": (prediction_date + timedelta(days=rng.choice([180, 365, 500]))).isoformat(),
            "coverage_known": rng.random() > 0.06,
            "data_notice": SYNTHETIC_LABEL,
        })
        # Deliberately imbalanced outcomes are only for exercising pipeline paths.
        has_event = rng.random() < 0.12
        funding_rounds.append({
            "startup_id": startup_id,
            "funding_type": "priced_equity" if has_event else None,
            "funding_date": (prediction_date + timedelta(days=rng.randint(1, 360))).isoformat() if has_event else None,
            "data_notice": SYNTHETIC_LABEL,
        })
    for month in range(24):
        market_series.append({
            "series_id": "demo-index",
            "date": (start + timedelta(days=30 * month)).isoformat(),
            "value": round(100 + month * 0.7 + rng.uniform(-3, 3), 2),
            "source": "synthetic generator",
            "data_notice": SYNTHETIC_LABEL,
        })
    return {
        "founders": founders,
        "startups": startups,
        "funding_rounds": funding_rounds,
        "market_series": market_series,
    }
