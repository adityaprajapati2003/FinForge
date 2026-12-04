"""Construct event labels from the single declarative YAML definition."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

import yaml


def load_label_definition(path: Path | None = None) -> dict[str, Any]:
    definition_path = path or Path(__file__).resolve().parents[2] / "configs" / "label_definition.yaml"
    with definition_path.open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def _as_date(value: Any) -> date | None:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def build_label(record: dict[str, Any], definition: dict[str, Any] | None = None) -> str:
    config = definition or load_label_definition()
    event = config["event"]
    observation = config["observation"]
    labels = config["labels"]
    prediction = _as_date(record.get(observation["prediction_date_field"]))
    start = _as_date(record.get(observation["coverage_start_field"]))
    end = _as_date(record.get(observation["coverage_end_field"]))
    known = record.get(observation["known_coverage_field"]) is True
    if not known or prediction is None or start is None or end is None or prediction < start:
        return labels["excluded_unknown"]
    horizon_end = prediction + timedelta(days=int(config["horizon_days"]))
    if end < horizon_end:
        return labels["excluded_censored"]
    event_date = _as_date(record.get(event["date_field"]))
    qualifying_types = set(event["qualifying_types"])
    if (
        event_date is not None
        and prediction < event_date <= horizon_end
        and record.get("funding_type") in qualifying_types
    ):
        return labels["positive"]
    return labels["negative"]
