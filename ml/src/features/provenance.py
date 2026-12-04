"""Validate feature provenance and prevent post-cutoff information leakage."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Iterable

REQUIRED_PROVENANCE = {
    "unit",
    "period",
    "source",
    "collected_date",
    "verification_status",
    "prediction_cutoff",
}
PROTECTED_FEATURES = {"gender", "age_band", "region"}


def validate_feature_provenance(features: Iterable[dict[str, Any]]) -> None:
    for feature in features:
        missing = {
            key for key in REQUIRED_PROVENANCE
            if key not in feature or feature[key] is None or feature[key] == ""
        }
        if missing:
            raise ValueError(f"feature {feature.get('name', '<unnamed>')} missing provenance: {sorted(missing)}")
        collected = feature["collected_date"]
        cutoff = feature["prediction_cutoff"]
        collected_date = collected.date() if isinstance(collected, datetime) else date.fromisoformat(str(collected)[:10])
        cutoff_date = cutoff.date() if isinstance(cutoff, datetime) else date.fromisoformat(str(cutoff)[:10])
        if collected_date > cutoff_date:
            raise ValueError(f"feature {feature.get('name', '<unnamed>')} uses information after prediction cutoff")


def model_feature_names(features: Iterable[dict[str, Any]]) -> list[str]:
    items = list(features)
    validate_feature_provenance(items)
    names = [str(feature["name"]) for feature in items]
    protected = {name for name in names if name.lower() in PROTECTED_FEATURES}
    if protected:
        raise ValueError(f"protected audit-only attributes cannot be model features: {sorted(protected)}")
    return names


def chronological_split(frame: Any, date_column: str, train_fraction: float = 0.6, validation_fraction: float = 0.2):
    """Split by sorted date boundaries; reject invalid proportions and never shuffle."""
    if train_fraction <= 0 or validation_fraction <= 0 or train_fraction + validation_fraction >= 1:
        raise ValueError("train and validation fractions must be positive and sum to less than one")
    ordered = frame.sort_values(date_column, kind="stable").reset_index(drop=True)
    n = len(ordered)
    train_end = int(n * train_fraction)
    validation_end = train_end + int(n * validation_fraction)
    return ordered.iloc[:train_end], ordered.iloc[train_end:validation_end], ordered.iloc[validation_end:]


def validate_training_feature_provenance(
    frame: Any,
    feature_columns: list[str],
    feature_metadata: list[dict[str, Any]],
    prediction_date_column: str,
) -> None:
    names = model_feature_names(feature_metadata)
    if len(names) != len(set(names)) or set(names) != set(feature_columns):
        raise ValueError("feature metadata must describe each model feature exactly once")
    if frame.empty:
        raise ValueError("training frame is empty")
    earliest_prediction = frame[prediction_date_column].min()
    earliest_date = (
        earliest_prediction.date()
        if isinstance(earliest_prediction, datetime)
        else date.fromisoformat(str(earliest_prediction)[:10])
    )
    for feature in feature_metadata:
        cutoff = feature["prediction_cutoff"]
        cutoff_date = cutoff.date() if isinstance(cutoff, datetime) else date.fromisoformat(str(cutoff)[:10])
        if cutoff_date > earliest_date:
            raise ValueError(
                f"feature {feature['name']} cutoff is after the earliest prediction date"
            )
