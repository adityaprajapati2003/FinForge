"""Integrity tests ensuring separation, leakage protection, and honest fairness reporting."""

from __future__ import annotations

import pandas as pd
from ml.src.fairness.report import fairness_audit
from ml.src.ingestion.build_followon_dataset import build_snapshots, generate_synthetic_rounds
from ml.src.matching.ranker import WEIGHTS
from ml.src.readiness.service import assess_readiness


def test_followon_dataset_zero_leakage_and_censoring():
    rounds = generate_synthetic_rounds(count_startups=40, seed=42)
    snaps, report = build_snapshots(rounds, horizon_days=365, synthetic=True)
    assert report["synthetic"] is True
    assert "synthetic data" in report["data_notice"]
    assert report["total_snapshots"] == len(snaps)
    assert report["usable_snapshots"] + report["censored_count"] == report["total_snapshots"]
    for row in snaps:
        if row["label_status"] == "censored_window":
            assert row["label"] == ""


def test_three_outputs_strictly_separated():
    assert abs(sum(WEIGHTS.values()) - 1.0) < 1e-9
    rd = assess_readiness({"pitch_deck": {"verification_status": "self_reported"}})
    assert rd["is_prediction"] is False
    assert rd["funding_probability_influenced"] is False
    assert rd["output_type"] == "evidence_readiness"


def test_fairness_report_refuses_small_groups():
    df = pd.DataFrame([{"group": "A", "selected": 1, "label": 1}])
    rep = fairness_audit(df, ["group"], "selected", "label", min_group_n=10, min_positive_n=5, synthetic=True)
    g = rep["metrics"]["group"][0]
    assert g["selection_rate"] is None
    assert "not computable" in g["selection_rate_status"]
    assert rep["data_notice"] == "synthetic data, not real-world performance"
