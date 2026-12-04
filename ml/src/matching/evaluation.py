"""Ranking evaluation for labeled pairs; synthetic metrics are marked at the source."""

from __future__ import annotations

from typing import Any

import numpy as np

SYNTHETIC_LABEL = "synthetic data, not real-world performance"


def evaluate_ranking(
    ranked_ids: list[str],
    relevant_ids: set[str],
    *,
    k: int = 5,
    synthetic: bool = False,
) -> dict[str, Any]:
    if k <= 0:
        raise ValueError("k must be positive")
    top_k = ranked_ids[:k]
    hits = [1 if item in relevant_ids else 0 for item in top_k]
    precision = sum(hits) / k
    recall = sum(hits) / len(relevant_ids) if relevant_ids else 0.0
    dcg = sum(hit / np.log2(index + 2) for index, hit in enumerate(hits))
    ideal_hits = [1] * min(k, len(relevant_ids))
    ideal_dcg = sum(hit / np.log2(index + 2) for index, hit in enumerate(ideal_hits))
    metrics: dict[str, Any] = {
        "precision_at_k": precision,
        "recall_at_k": recall,
        "ndcg_at_k": dcg / ideal_dcg if ideal_dcg else 0.0,
        "k": k,
        "candidate_count": len(ranked_ids),
        "relevant_count": len(relevant_ids),
    }
    if synthetic:
        metrics["data_notice"] = SYNTHETIC_LABEL
        metrics["ground_truth_caveat"] = "Observed investment pairings are an imperfect proxy for compatibility."
    return metrics
