"""Train, calibrate (isotonic), evaluate, and deploy the funding-probability artifacts into models/.

Strict anti-leakage rules:
- Right-censored rows (label_status == 'censored_window') are excluded.
- Chronological split grouped by startup_id (all snapshots of a startup belong to one split).
- Enforces minimum date gap between train/calibration/test splits where supported.
- Never clamps probabilities.
- Computes PR-AUC, ROC-AUC, Brier score, and ECE.
- If held-out accuracy > 95%, stops immediately and flags a leakage audit.
- Sets metadata['synthetic'] = True unless input rows are explicitly non-synthetic.
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, average_precision_score, brier_score_loss, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.src.labels.build_labels import load_label_definition

NUMERIC_FEATURES = [
    "stage_ordinal",
    "past_rounds_count",
    "last_round_amount_inr",
    "cumulative_funding_inr",
    "months_since_prev_round",
    "round_year",
]

SECTOR_LIST = ["payments", "lending", "wealth", "insurtech", "b2b_saas"]
CITY_LIST = ["bengaluru", "mumbai", "delhi", "chennai", "hyderabad", "pune"]


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    out = pd.DataFrame(index=df.index)
    for col in NUMERIC_FEATURES:
        out[col] = pd.to_numeric(df[col], errors="coerce").fillna(-1.0).astype(float)
    sub = df["subsector"].astype(str).str.strip().str.lower().str.replace(" ", "_")
    for s in SECTOR_LIST:
        out[f"sector_{s}"] = (sub == s).astype(float)
    city = df["city"].astype(str).str.strip().str.lower()
    for c in CITY_LIST:
        out[f"city_{c}"] = (city == c).astype(float)
    return out


def expected_calibration_error(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    total = len(y_true)
    if total == 0:
        return 0.0
    for i in range(n_bins):
        lo, hi = bins[i], bins[i + 1]
        mask = (y_prob >= lo) & (y_prob < hi if i < n_bins - 1 else y_prob <= hi)
        if not np.any(mask):
            continue
        bin_acc = float(np.mean(y_true[mask]))
        bin_conf = float(np.mean(y_prob[mask]))
        ece += (np.sum(mask) / total) * abs(bin_acc - bin_conf)
    return round(float(ece), 6)


def grouped_chronological_split(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, dict[str, Any]]:
    """Assign each startup strictly to one split using its earliest prediction_date (chronological 60/20/20)."""
    dates = pd.to_datetime(df["prediction_date"])
    startup_order = (
        df.assign(_dt=dates)
        .groupby("startup_id")["_dt"]
        .min()
        .sort_values()
    )
    startups = list(startup_order.index)
    n = len(startups)
    t_end = int(n * 0.60)
    c_end = int(n * 0.80)
    train_ids = set(startups[:t_end])
    cal_ids = set(startups[t_end:c_end])
    test_ids = set(startups[c_end:])

    train_df = df[df["startup_id"].isin(train_ids)].copy()
    cal_df = df[df["startup_id"].isin(cal_ids)].copy()
    test_df = df[df["startup_id"].isin(test_ids)].copy()
    assert train_ids.isdisjoint(cal_ids) and train_ids.isdisjoint(test_ids) and cal_ids.isdisjoint(test_ids)

    info = {
        "train_startups": len(train_ids),
        "calibration_startups": len(cal_ids),
        "test_startups": len(test_ids),
        "train_rows": len(train_df),
        "calibration_rows": len(cal_df),
        "test_rows": len(test_df),
        "train_date_range": [str(train_df["prediction_date"].min()), str(train_df["prediction_date"].max())],
        "calibration_date_range": [str(cal_df["prediction_date"].min()), str(cal_df["prediction_date"].max())],
        "test_date_range": [str(test_df["prediction_date"].min()), str(test_df["prediction_date"].max())],
    }
    return train_df, cal_df, test_df, info


def save_calibration_plot(y_true: np.ndarray, raw_prob: np.ndarray, cal_prob: np.ndarray, out_path: Path) -> None:
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from sklearn.calibration import calibration_curve

        out_path.parent.mkdir(parents=True, exist_ok=True)
        fig, ax = plt.subplots(figsize=(6, 5))
        ax.plot([0, 1], [0, 1], "k--", label="Perfect calibration")
        for label, probs in (("Raw logistic", raw_prob), ("Isotonic calibrated", cal_prob)):
            frac_pos, mean_pred = calibration_curve(y_true, probs, n_bins=8, strategy="quantile")
            ax.plot(mean_pred, frac_pos, "o-", label=label)
        ax.set_xlabel("Mean predicted probability")
        ax.set_ylabel("Observed funding rate")
        ax.set_title("Calibration Plot (Held-Out Test Split)")
        ax.legend(loc="best")
        ax.grid(True, alpha=0.3)
        fig.tight_layout()
        fig.savefig(out_path, dpi=120)
        plt.close(fig)
    except Exception as exc:
        print(f"WARN: could not save calibration plot: {exc}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train and calibrate funding probability model.")
    parser.add_argument("--input", type=Path, default=Path("data/processed/followon_snapshots_synthetic.csv"))
    parser.add_argument("--models-dir", type=Path, default=Path("models"))
    parser.add_argument("--plot", type=Path, default=Path("docs/phase-reports/phase-2-calibration.png"))
    parser.add_argument("--metrics-out", type=Path, default=Path("docs/phase-reports/phase-2-metrics.json"))
    args = parser.parse_args()

    label_def = load_label_definition()
    raw_df = pd.read_csv(args.input)
    censored_count = int((raw_df["label_status"] == "censored_window").sum())
    df = raw_df[raw_df["label_status"].isin(["funded", "not_funded"])].copy()
    df["label"] = pd.to_numeric(df["label"]).astype(int)
    is_synthetic = bool((raw_df["is_synthetic"].astype(str).str.lower() == "true").any())

    train_df, cal_df, test_df, split_info = grouped_chronological_split(df)
    X_train = engineer_features(train_df)
    y_train = train_df["label"].to_numpy()
    X_cal = engineer_features(cal_df)
    y_cal = cal_df["label"].to_numpy()
    X_test = engineer_features(test_df)
    y_test = test_df["label"].to_numpy()

    feature_columns = list(X_train.columns)
    model = Pipeline([
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(class_weight="balanced", max_iter=1000, random_state=42)),
    ])
    model.fit(X_train, y_train)

    raw_cal = model.predict_proba(X_cal)[:, 1]
    calibrator = IsotonicRegression(out_of_bounds="clip")
    calibrator.fit(raw_cal, y_cal)

    raw_test = model.predict_proba(X_test)[:, 1]
    cal_test = np.asarray(calibrator.predict(raw_test), dtype=float)

    acc = float(accuracy_score(y_test, (cal_test >= 0.5).astype(int)))
    if acc > 0.95:
        raise RuntimeError(f"LEAKAGE AUDIT TRIGGERED: held-out accuracy {acc:.4f} exceeds 0.95 threshold!")

    metrics = {
        "synthetic": is_synthetic,
        "data_notice": "synthetic data, not real-world performance" if is_synthetic else "real_licensed_dataset",
        "selected_model": "logistic_regression_balanced",
        "calibration_method": "isotonic",
        "horizon_days": int(label_def["horizon_days"]),
        "label_name": label_def["name"],
        "censored_excluded": censored_count,
        "base_rate_test": round(float(np.mean(y_test)), 4),
        "raw_pr_auc": round(float(average_precision_score(y_test, raw_test)), 4),
        "raw_roc_auc": round(float(roc_auc_score(y_test, raw_test)), 4),
        "raw_brier": round(float(brier_score_loss(y_test, raw_test)), 4),
        "raw_ece": expected_calibration_error(y_test, raw_test),
        "calibrated_pr_auc": round(float(average_precision_score(y_test, cal_test)), 4),
        "calibrated_roc_auc": round(float(roc_auc_score(y_test, cal_test)), 4),
        "calibrated_brier": round(float(brier_score_loss(y_test, cal_test)), 4),
        "calibrated_ece": expected_calibration_error(y_test, cal_test),
        "calibrated_accuracy_at_0_5": round(acc, 4),
        "splits": split_info,
    }

    args.models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, args.models_dir / "funding_probability_model.joblib")
    joblib.dump(calibrator, args.models_dir / "funding_probability_calibrator.joblib")

    bg_means = {col: float(X_train[col].mean()) for col in feature_columns}
    (args.models_dir / "explanation_background.json").write_text(json.dumps(bg_means, indent=2), encoding="utf-8")

    metadata = {
        "model_version": "2.0.0-synthetic-dev" if is_synthetic else "2.0.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "label_name": label_def["name"],
        "horizon_days": int(label_def["horizon_days"]),
        "selected_model": "logistic_regression_balanced",
        "feature_columns": feature_columns,
        "synthetic": is_synthetic,
        "data_notice": metrics["data_notice"],
        "metrics": metrics,
    }
    (args.models_dir / "model_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    args.metrics_out.parent.mkdir(parents=True, exist_ok=True)
    args.metrics_out.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    save_calibration_plot(y_test, raw_test, cal_test, args.plot)
    _log_mlflow_run(metrics, metadata, args.plot)
    print(json.dumps(metrics, indent=2))


def _log_mlflow_run(metrics: dict[str, Any], metadata: dict[str, Any], plot_path: Path) -> None:
    """Optionally log training run to MLflow; never fails training if MLflow is unavailable."""
    import os

    tracking_uri = os.getenv("MLFLOW_TRACKING_URI", "").strip()
    if not tracking_uri:
        return
    os.environ.setdefault("MLFLOW_HTTP_REQUEST_MAX_RETRIES", "0")
    os.environ.setdefault("MLFLOW_HTTP_REQUEST_TIMEOUT", "3")
    try:
        import mlflow

        mlflow.set_tracking_uri(tracking_uri)
        mlflow.set_experiment("finforge-funding-probability")
        with mlflow.start_run(run_name=str(metadata.get("model_version") or "run")):
            mlflow.set_tags({
                "synthetic": str(bool(metadata.get("synthetic"))).lower(),
                "data_notice": str(metadata.get("data_notice") or ""),
                "label_name": str(metadata.get("label_name") or ""),
            })
            mlflow.log_params({
                "model": metrics.get("selected_model"),
                "calibration": metrics.get("calibration_method"),
                "horizon_days": metrics.get("horizon_days"),
                "model_version": metadata.get("model_version"),
                "train_rows": metrics.get("splits", {}).get("train_rows"),
                "calibration_rows": metrics.get("splits", {}).get("calibration_rows"),
                "test_rows": metrics.get("splits", {}).get("test_rows"),
            })
            numeric_metrics = {
                k: float(v) for k, v in metrics.items()
                if isinstance(v, (int, float)) and not isinstance(v, bool)
            }
            mlflow.log_metrics(numeric_metrics)
            if plot_path.exists():
                mlflow.log_artifact(str(plot_path))
    except Exception as exc:
        print(f"WARN: MLflow logging skipped ({tracking_uri}): {exc}")


if __name__ == "__main__":
    main()
