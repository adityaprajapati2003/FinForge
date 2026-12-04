"""Generate prediction-level SHAP factor rankings."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def rank_shap_factors(feature_names: list[str], values: Any, limit: int = 5) -> list[dict[str, float | str]]:
    scores = np.asarray(values, dtype=float).reshape(-1)
    if len(scores) != len(feature_names):
        raise ValueError("SHAP values must align with feature names")
    indices = sorted(range(len(scores)), key=lambda index: abs(scores[index]), reverse=True)[:limit]
    return [
        {"feature": feature_names[index], "shap_value": float(scores[index])}
        for index in indices
    ]


def explain_prediction(model: Any, background: pd.DataFrame, instance: pd.DataFrame, limit: int = 5):
    if len(instance) != 1:
        raise ValueError("explain_prediction expects exactly one prediction row")
    try:
        import shap
    except ImportError as error:
        raise RuntimeError("SHAP is required to explain individual predictions") from error
    explainer = shap.Explainer(model.predict_proba, background)
    explanation = explainer(instance)
    values = np.asarray(explanation.values)
    if values.ndim == 3:
        values = values[0, :, 1]
    elif values.ndim == 2:
        values = values[0]
    return rank_shap_factors(list(instance.columns), values, limit)
