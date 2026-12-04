"""Train, calibrate, evaluate, and persist a funding-event model."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.isotonic import IsotonicRegression
from sklearn.calibration import calibration_curve
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    roc_auc_score,
)
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from ml.src.features.provenance import chronological_split, validate_training_feature_provenance
from ml.src.labels.build_labels import load_label_definition

SYNTHETIC_LABEL = "synthetic data, not real-world performance"


def expected_calibration_error(y_true: np.ndarray, probability: np.ndarray, bins: int = 10) -> float:
    edges = np.linspace(0.0, 1.0, bins + 1)
    ece = 0.0
    for lower, upper in zip(edges[:-1], edges[1:]):
        mask = (probability >= lower) & (probability < upper if upper < 1 else probability <= upper)
        if mask.any():
            ece += float(mask.mean()) * abs(float(y_true[mask].mean()) - float(probability[mask].mean()))
    return ece


def _candidate_models() -> dict[str, Any]:
    candidates: dict[str, Any] = {
        "logistic_regression": make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000, class_weight="balanced"))
    }
    try:
        from xgboost import XGBClassifier

        candidates["xgboost"] = XGBClassifier(
            n_estimators=120,
            max_depth=3,
            learning_rate=0.05,
            subsample=0.9,
            colsample_bytree=0.9,
            eval_metric="logloss",
            random_state=17,
            n_jobs=1,
        )
    except ImportError:
        pass
    return candidates


def _probability(model: Any, frame: pd.DataFrame) -> np.ndarray:
    return np.asarray(model.predict_proba(frame)[:, 1], dtype=float)


def _metrics(y_true: np.ndarray, probability: np.ndarray) -> dict[str, float]:
    if len(np.unique(y_true)) != 2:
        raise ValueError("evaluation window must contain both classes")
    return {
        "pr_auc": float(average_precision_score(y_true, probability)),
        "roc_auc": float(roc_auc_score(y_true, probability)),
        "brier_score": float(brier_score_loss(y_true, probability)),
        "expected_calibration_error": expected_calibration_error(y_true, probability),
        "base_rate": float(np.mean(y_true)),
    }


def train_and_evaluate(
    frame: pd.DataFrame,
    feature_columns: list[str],
    label_column: str,
    prediction_date_column: str,
    *,
    feature_metadata: list[dict[str, Any]],
    synthetic: bool,
    artifact_dir: Path,
    model_version: str | None = None,
    log_mlflow: bool = True,
) -> dict[str, Any]:
    """Use ordered train/calibration/test windows; censored records are excluded explicitly."""
    definition = load_label_definition()
    model_version = model_version or os.environ.get("MODEL_VERSION", "1.0.0")
    validate_training_feature_provenance(
        frame, feature_columns, feature_metadata, prediction_date_column
    )
    label_values = definition["labels"]
    excluded = frame[label_column].isin({
        label_values["excluded_censored"], label_values["excluded_unknown"],
    })
    censored_count = int((frame[label_column] == label_values["excluded_censored"]).sum())
    unknown_count = int((frame[label_column] == label_values["excluded_unknown"]).sum())
    eligible = frame.loc[~excluded].copy()
    class_labels = {label_values["positive"], label_values["negative"]}
    if not set(eligible[label_column].unique()).issubset(class_labels):
        raise ValueError("label column contains values not defined by the label YAML")
    eligible["_target"] = eligible[label_column].map({
        label_values["positive"]: 1, label_values["negative"]: 0,
    })
    train, calibration, test = chronological_split(
        eligible, prediction_date_column, train_fraction=0.6, validation_fraction=0.2
    )
    if min(len(train), len(calibration), len(test)) == 0:
        raise ValueError("chronological train, calibration, and test windows must all be non-empty")
    for name, window in (("train", train), ("calibration", calibration), ("test", test)):
        if window["_target"].nunique() != 2:
            raise ValueError(f"{name} window needs both configured classes; no defensible evaluation")
    x_train, y_train = train[feature_columns], train["_target"].to_numpy()
    x_cal, y_cal = calibration[feature_columns], calibration["_target"].to_numpy()
    x_test, y_test = test[feature_columns], test["_target"].to_numpy()
    candidates = _candidate_models()
    fitted: dict[str, Any] = {}
    validation_metrics: dict[str, dict[str, float]] = {}
    for name, model in candidates.items():
        if name == "xgboost" and len(train) < 100:
            continue
        model.fit(x_train, y_train)
        fitted[name] = model
        validation_metrics[name] = _metrics(y_cal, _probability(model, x_cal))
    if not fitted:
        raise ValueError("insufficient data to train supported model candidates")
    selected_name = max(fitted, key=lambda name: validation_metrics[name]["pr_auc"])
    selected_model = fitted[selected_name]
    calibrator = IsotonicRegression(out_of_bounds="clip")
    validation_probability = _probability(selected_model, x_cal)
    calibrator.fit(validation_probability, y_cal)
    test_probability = calibrator.predict(_probability(selected_model, x_test))
    metrics: dict[str, Any] = _metrics(y_test, np.asarray(test_probability))
    metrics.update({
        "sample_count": int(len(test)),
        "train_sample_count": int(len(train)),
        "calibration_sample_count": int(len(calibration)),
        "excluded_censored_count": censored_count,
        "excluded_unknown_coverage_count": unknown_count,
        "selected_model": selected_name,
        "candidate_validation_metrics": validation_metrics,
        "evaluation_source": "synthetic" if synthetic else "provided data; provenance must be reviewed",
    })
    if synthetic:
        metrics["data_notice"] = SYNTHETIC_LABEL

    artifact_dir.mkdir(parents=True, exist_ok=True)
    explanation_background = x_train.median(numeric_only=True).to_dict()
    if set(explanation_background) != set(feature_columns):
        raise ValueError("all model features must be numeric before artifacts can be saved")
    joblib.dump(selected_model, artifact_dir / "funding_probability_model.joblib")
    joblib.dump(calibrator, artifact_dir / "funding_probability_calibrator.joblib")
    (artifact_dir / "explanation_background.json").write_text(
        json.dumps(explanation_background, indent=2), encoding="utf-8"
    )
    figure_path = artifact_dir / "calibration_curve.png"
    fraction_positive, mean_predicted = calibration_curve(y_test, test_probability, n_bins=10, strategy="quantile")
    fig, axis = plt.subplots(figsize=(6, 5))
    axis.plot([0, 1], [0, 1], "--", color="#777", label="ideal")
    axis.plot(mean_predicted, fraction_positive, marker="o", color="#176b87", label="calibrated model")
    axis.set(xlabel="Mean predicted funding probability", ylabel="Observed event fraction", xlim=(0, 1), ylim=(0, 1))
    axis.legend()
    if synthetic:
        fig.suptitle(SYNTHETIC_LABEL)
    fig.tight_layout()
    fig.savefig(figure_path, dpi=140)
    plt.close(fig)
    metadata = {
        "model_version": model_version,
        "selected_model": selected_name,
        "label_name": definition["name"],
        "horizon_days": int(definition["horizon_days"]),
        "feature_columns": feature_columns,
        "metrics": metrics,
        "calibration_plot": figure_path.name,
        "synthetic": synthetic,
        "explanation_background": "explanation_background.json",
    }
    (artifact_dir / "model_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    if log_mlflow:
        try:
            import mlflow

            if os.environ.get("MLFLOW_TRACKING_URI"):
                mlflow.set_tracking_uri(os.environ["MLFLOW_TRACKING_URI"])
            mlflow.set_experiment("fundability-funding-probability")
            with mlflow.start_run() as run:
                mlflow.log_params({
                    "model": selected_name,
                    "horizon_days": int(definition["horizon_days"]),
                    "synthetic": synthetic,
                })
                if synthetic:
                    mlflow.set_tag("data_notice", SYNTHETIC_LABEL)
                mlflow.log_metrics({key: value for key, value in metrics.items() if isinstance(value, (int, float))})
                mlflow.log_artifacts(str(artifact_dir))
                metadata["mlflow_run_id"] = run.info.run_id
        except ImportError as error:
            raise RuntimeError("MLflow is required when log_mlflow=True") from error
    return {"model": selected_model, "calibrator": calibrator, "metrics": metrics, "metadata": metadata}
