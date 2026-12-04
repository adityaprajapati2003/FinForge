"""Group-wise selection-rate and true-positive-rate audit reporting."""

from __future__ import annotations

from typing import Any

import pandas as pd

SYNTHETIC_LABEL = "synthetic data, not real-world performance"


def fairness_audit(
    frame: pd.DataFrame,
    protected_attributes: list[str],
    selection_column: str,
    outcome_column: str,
    *,
    min_group_n: int = 10,
    min_positive_n: int = 5,
    synthetic: bool = False,
) -> dict[str, Any]:
    """Calculate audit-only group metrics and omit no group sample counts."""
    results: dict[str, Any] = {
        "data_notice": SYNTHETIC_LABEL if synthetic else None,
        "metrics": {},
        "limitations": "Protected attributes are audit-only and must not enter model features.",
    }
    for attribute in protected_attributes:
        group_results = []
        for value, group in frame.groupby(attribute, dropna=False):
            count = len(group)
            positives = int(group[outcome_column].astype(bool).sum())
            item: dict[str, Any] = {
                "group": "unknown" if pd.isna(value) else str(value),
                "sample_size": count,
                "positive_outcomes": positives,
                "selection_rate": None,
                "true_positive_rate": None,
                "selection_rate_status": None,
                "true_positive_rate_status": None,
            }
            if count < min_group_n:
                item["selection_rate_status"] = f"not computable: fewer than {min_group_n} observations"
            else:
                item["selection_rate"] = float(group[selection_column].astype(bool).mean())
            if positives < min_positive_n:
                item["true_positive_rate_status"] = (
                    f"not computable: fewer than {min_positive_n} positive outcomes"
                )
            else:
                item["true_positive_rate"] = float(
                    group.loc[group[outcome_column].astype(bool), selection_column].astype(bool).mean()
                )
            group_results.append(item)
        results["metrics"][attribute] = group_results
    return results


def render_fairness_markdown(audit: dict[str, Any]) -> str:
    lines = ["# Fairness audit", ""]
    if audit.get("data_notice"):
        lines.extend([f"**{audit['data_notice']}**", ""])
    lines.extend([
        "This report uses protected attributes only for post-hoc auditing; they must never be model inputs.",
        "Group-wise selection rate is the share selected; true-positive rate is the share of positive outcomes selected.",
        "",
    ])
    for attribute, groups in audit["metrics"].items():
        lines.extend([f"## {attribute}", "", "| Group | Sample size | Positive outcomes | Selection rate | True-positive rate |",
                      "|---|---:|---:|---:|---:|"])
        for group in groups:
            selection = group["selection_rate"]
            tpr = group["true_positive_rate"]
            selection_text = f"{selection:.3f}" if selection is not None else group["selection_rate_status"]
            tpr_text = f"{tpr:.3f}" if tpr is not None else group["true_positive_rate_status"]
            lines.append(
                f"| {group['group']} | {group['sample_size']} | {group['positive_outcomes']} | "
                f"{selection_text} | {tpr_text} |"
            )
        lines.append("")
    lines.extend(["## Limitations", "", audit["limitations"], ""])
    return "\n".join(lines)
