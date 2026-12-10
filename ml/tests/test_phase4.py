import pytest

from ml.src.matching.evaluation import evaluate_ranking
from ml.src.matching.demo_evaluation import evaluate_synthetic_demo
from ml.src.matching.ranker import rank_compatible_startups


def test_compatibility_ranking_filters_and_explains_without_probability_claim():
    investor = {
        "stages": ["seed"], "subsectors": ["payments"], "geographies": ["India"],
        "ticket_min": 1, "ticket_max": 5, "thesis_terms": ["merchant", "payments"],
    }
    startups = [
        {"startup_id": "eligible", "stage": "seed", "subsector": "payments", "geography": "India",
         "raise_amount": 3, "thesis": "payments for merchants"},
        {"startup_id": "wrong-stage", "stage": "series_a", "subsector": "payments", "geography": "India",
         "raise_amount": 3, "thesis": "merchant payments"},
        {"startup_id": "out-of-ticket", "stage": "seed", "subsector": "payments", "geography": "India",
         "raise_amount": 9, "thesis": "merchant payments"},
        {"startup_id": "unknown-ticket", "stage": "seed", "subsector": "payments", "geography": "India",
         "raise_amount": None, "thesis": "merchant payments"},
    ]
    result = rank_compatible_startups(investor, startups)
    assert [item["startup_id"] for item in result] == ["eligible"]
    assert result[0]["output_type"] == "investor_compatibility_ranking"
    assert result[0]["is_probability"] is False
    assert "not the chance" in result[0]["disclaimer"]
    assert "Public startup summary shares investor thesis terms." in result[0]["reasons"]


def test_matching_normalizes_case_whitespace_and_stage_aliases_without_positive_missing_data():
    investor = {
        "stages": [" Series A "], "subsectors": ["FinTech"], "geographies": [" INDIA "],
        "ticket_min": 10000000, "ticket_max": 50000000, "thesis_terms": ["Payments"],
    }
    startup = {
        "startup_id": "canonical", "stage": "series_a", "subsector": "financial technology",
        "geography": "India", "raise_amount": 30000000, "thesis": "PAYMENTS platform",
    }
    matched = rank_compatible_startups(investor, [startup])[0]
    assert matched["compatibility_score"] == 100
    assert "Startup stage matches investor preference." in matched["reasons"]
    missing = rank_compatible_startups(
        {"stages": [], "subsectors": [], "geographies": [], "ticket_min": None, "ticket_max": None, "thesis_terms": []},
        [{**startup, "startup_id": "missing", "stage": None, "subsector": None, "geography": None, "thesis": ""}],
    )[0]
    assert missing["compatibility_score"] == 0
    assert missing["reasons"] == []


def test_ranking_metrics_are_correct_and_synthetic_labeled():
    metrics = evaluate_ranking(["a", "b", "c"], {"a", "c"}, k=2, synthetic=True)
    assert metrics["precision_at_k"] == 0.5
    assert metrics["recall_at_k"] == 0.5
    assert metrics["ndcg_at_k"] > 0
    assert metrics["data_notice"] == "synthetic data, not real-world performance"
    assert "imperfect proxy" in metrics["ground_truth_caveat"]


def test_ranking_metrics_reject_invalid_k():
    with pytest.raises(ValueError, match="positive"):
        evaluate_ranking([], set(), k=0)


def test_synthetic_demo_evaluation_is_explicitly_labeled():
    result = evaluate_synthetic_demo()
    assert result["metrics"]["data_notice"] == "synthetic data, not real-world performance"
    assert result["metrics"]["label_source"].startswith("constructed synthetic")
    assert {"precision_at_k", "recall_at_k", "ndcg_at_k"} <= result["metrics"].keys()
