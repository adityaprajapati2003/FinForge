import pandas as pd
import pytest

from ml.src.fairness.report import fairness_audit, render_fairness_markdown
from ml.src.readiness.service import assess_readiness


def test_readiness_is_evidence_only_and_reports_missing_and_unverified():
    result = assess_readiness({
        "incorporation_document": {"verification_status": "verified"},
        "cap_table": {"verification_status": "self_attested"},
    }, required_items=("incorporation_document", "cap_table", "financial_statements"))
    assert result["output_type"] == "evidence_readiness"
    assert result["completeness"] == pytest.approx(2 / 3)
    assert result["missing_evidence"] == ["financial_statements"]
    assert result["unverified_evidence"] == ["cap_table"]
    assert result["is_prediction"] is False
    assert result["funding_probability_influenced"] is False


def test_readiness_empty_required_set_is_complete():
    assert assess_readiness({}, required_items=())["completeness"] == 1.0


def test_fairness_reports_group_sizes_and_insufficient_metrics():
    frame = pd.DataFrame({
        "region": ["A"] * 8 + ["B"] * 12,
        "selected": [True, False] * 10,
        "outcome": [True, False] * 10,
    })
    audit = fairness_audit(frame, ["region"], "selected", "outcome", min_group_n=10, min_positive_n=5)
    small_group = audit["metrics"]["region"][0]
    assert small_group["sample_size"] == 8
    assert small_group["selection_rate"] is None
    assert "fewer than 10" in small_group["selection_rate_status"]
    assert "region" not in {"selected", "outcome"}
    assert "Group | Sample size" in render_fairness_markdown(audit)


def test_synthetic_fairness_report_has_required_notice():
    frame = pd.DataFrame({"region": ["A"] * 12, "selected": [True] * 6 + [False] * 6,
                          "outcome": [True] * 6 + [False] * 6})
    audit = fairness_audit(frame, ["region"], "selected", "outcome", synthetic=True)
    assert audit["data_notice"] == "synthetic data, not real-world performance"
    assert "synthetic data, not real-world performance" in render_fairness_markdown(audit)
    assert audit["metrics"]["region"][0]["true_positive_rate"] == 1.0
