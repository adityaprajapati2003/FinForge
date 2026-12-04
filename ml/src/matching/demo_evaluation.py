"""A small synthetic compatibility-ranking exercise, not observed investor outcomes."""

from ml.src.matching.evaluation import evaluate_ranking
from ml.src.matching.ranker import rank_compatible_startups


def evaluate_synthetic_demo() -> dict:
    investor = {
        "stages": ["seed"],
        "subsectors": ["payments"],
        "geographies": ["India"],
        "ticket_min": 1.0,
        "ticket_max": 5.0,
        "thesis_terms": ["merchant", "payments"],
    }
    startups = [
        {"startup_id": "demo-a", "stage": "seed", "subsector": "payments", "geography": "India",
         "raise_amount": 3.0, "thesis": "payments for merchants"},
        {"startup_id": "demo-b", "stage": "seed", "subsector": "payments", "geography": "India",
         "raise_amount": 4.0, "thesis": "merchant payment tools"},
        {"startup_id": "demo-c", "stage": "seed", "subsector": "lending", "geography": "India",
         "raise_amount": 3.0, "thesis": "small business credit"},
        {"startup_id": "demo-d", "stage": "series_a", "subsector": "payments", "geography": "India",
         "raise_amount": 2.0, "thesis": "payments for merchants"},
        {"startup_id": "demo-e", "stage": "seed", "subsector": "payments", "geography": "India",
         "raise_amount": 8.0, "thesis": "merchant payment tools"},
    ]
    ranked = rank_compatible_startups(investor, startups)
    ranked_ids = [item["startup_id"] for item in ranked]
    # Labels are constructed for this demo from the synthetic thesis/stage/ticket fixture only.
    metrics = evaluate_ranking(ranked_ids, {"demo-a", "demo-b"}, k=3, synthetic=True)
    metrics["label_source"] = "constructed synthetic preference fixture; not observed outcomes"
    return {"metrics": metrics, "ranked_ids": ranked_ids}


if __name__ == "__main__":
    import json

    print(json.dumps(evaluate_synthetic_demo(), indent=2))
