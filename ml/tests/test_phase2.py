import numpy as np
import pandas as pd
import pytest

from ml.src.explainability.shap_explainer import rank_shap_factors
from ml.src.explainability.shap_explainer import explain_prediction
from ml.src.training.pipeline import expected_calibration_error, train_and_evaluate


def feature_metadata():
    return [{
        "name": "feature", "unit": "count", "period": "lifetime", "source": "test fixture",
        "collected_date": "2019-12-01", "verification_status": "verified",
        "prediction_cutoff": "2019-12-31",
    }]


def test_shap_factor_output_is_ordered_and_aligned():
    assert rank_shap_factors(["a", "b", "c"], [0.1, -0.8, 0.4], 2) == [
        {"feature": "b", "shap_value": -0.8},
        {"feature": "c", "shap_value": 0.4},
    ]
    with pytest.raises(ValueError, match="align"):
        rank_shap_factors(["a"], [0.1, 0.2])


def test_shap_explainer_returns_prediction_level_factors():
    from sklearn.linear_model import LogisticRegression

    background = pd.DataFrame({
        "feature_a": np.linspace(0, 1, 20),
        "feature_b": np.linspace(1, 0, 20),
    })
    target = (background["feature_a"] > 0.5).astype(int)
    model = LogisticRegression().fit(background, target)
    factors = explain_prediction(model, background.iloc[:10], background.iloc[[15]], limit=2)
    assert len(factors) == 2
    assert {factor["feature"] for factor in factors} == {"feature_a", "feature_b"}
    assert all(isinstance(factor["shap_value"], float) for factor in factors)


def test_expected_calibration_error_perfect_probabilities():
    y = np.array([0, 0, 1, 1])
    assert expected_calibration_error(y, np.array([0.0, 0.0, 1.0, 1.0])) == 0.0


def test_training_rejects_windows_without_both_classes(tmp_path):
    frame = pd.DataFrame({
        "date": pd.date_range("2020-01-01", periods=30),
        "feature": np.arange(30),
        "label": ["not_funded"] * 30,
    })
    with pytest.raises(ValueError, match="both configured classes"):
        train_and_evaluate(
            frame, ["feature"], "label", "date", feature_metadata=feature_metadata(),
            synthetic=True, artifact_dir=tmp_path, log_mlflow=False
        )


def test_training_rejects_unrecognized_labels(tmp_path):
    frame = pd.DataFrame({
        "date": pd.date_range("2020-01-01", periods=30),
        "feature": np.arange(30),
        "label": ["other"] * 30,
    })
    with pytest.raises(ValueError, match="not defined"):
        train_and_evaluate(
            frame, ["feature"], "label", "date", feature_metadata=feature_metadata(),
            synthetic=False, artifact_dir=tmp_path, log_mlflow=False
        )


def test_training_rejects_feature_cutoff_after_prediction_date(tmp_path):
    frame = pd.DataFrame({
        "date": pd.date_range("2020-01-01", periods=30),
        "feature": np.arange(30),
        "label": ["not_funded"] * 30,
    })
    metadata = feature_metadata()
    metadata[0]["prediction_cutoff"] = "2021-01-01"
    with pytest.raises(ValueError, match="cutoff is after"):
        train_and_evaluate(
            frame, ["feature"], "label", "date", feature_metadata=metadata,
            synthetic=True, artifact_dir=tmp_path, log_mlflow=False
        )


def test_training_uses_later_calibration_window_and_marks_synthetic_metrics(tmp_path):
    labels = ["funded" if index % 3 == 0 else "not_funded" for index in range(60)]
    frame = pd.DataFrame({
        "date": pd.date_range("2020-01-01", periods=60),
        "feature": np.arange(60) + np.array([3 if value == "funded" else 0 for value in labels]),
        "label": labels,
    })
    result = train_and_evaluate(
        frame, ["feature"], "label", "date", feature_metadata=feature_metadata(),
        synthetic=True, artifact_dir=tmp_path, log_mlflow=False
    )
    assert result["metrics"]["sample_count"] == 12
    assert result["metrics"]["calibration_sample_count"] == 12
    assert result["metrics"]["data_notice"] == "synthetic data, not real-world performance"
    assert {"pr_auc", "roc_auc", "brier_score", "expected_calibration_error", "base_rate"} <= result["metrics"].keys()
    assert (tmp_path / "funding_probability_calibrator.joblib").exists()
    assert (tmp_path / "calibration_curve.png").exists()
    assert (tmp_path / "explanation_background.json").exists()


def test_training_compares_xgboost_when_chronological_data_supports_it(tmp_path):
    labels = ["funded" if index % 4 == 0 else "not_funded" for index in range(180)]
    frame = pd.DataFrame({
        "date": pd.date_range("2020-01-01", periods=180),
        "feature": [1 if label == "funded" else 0 for label in labels],
        "label": labels,
    })
    result = train_and_evaluate(
        frame, ["feature"], "label", "date", feature_metadata=feature_metadata(),
        synthetic=True, artifact_dir=tmp_path, log_mlflow=False
    )
    assert set(result["metrics"]["candidate_validation_metrics"]) == {
        "logistic_regression", "xgboost",
    }
