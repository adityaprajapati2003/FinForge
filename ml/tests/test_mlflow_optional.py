"""Verify optional MLflow logging in ml.src.training.run_train never breaks offline training."""

from __future__ import annotations

from pathlib import Path

from ml.src.training.run_train import _log_mlflow_run


def test_mlflow_logging_noops_when_unset(monkeypatch, tmp_path):
    monkeypatch.delenv("MLFLOW_TRACKING_URI", raising=False)
    _log_mlflow_run({"selected_model": "lr"}, {"model_version": "test"}, tmp_path / "missing.png")


def test_mlflow_logging_gracefully_skips_unreachable_server(monkeypatch, tmp_path):
    monkeypatch.setenv("MLFLOW_TRACKING_URI", "http://127.0.0.1:59999")
    # Must never raise when MLflow server is unavailable
    _log_mlflow_run(
        {"selected_model": "lr", "calibration_method": "isotonic", "horizon_days": 365, "calibrated_ece": 0.08, "splits": {}},
        {"model_version": "2.0.0-synthetic-dev", "synthetic": True, "data_notice": "synthetic data, not real-world performance"},
        tmp_path / "missing.png",
    )
