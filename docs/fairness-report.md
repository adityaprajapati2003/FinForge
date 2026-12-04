# Fairness report

## Findings

No supplied real-world dataset or protected-attribute audit data was available in the workspace or session Library. Group-wise selection rate, true-positive rate, and sample counts are therefore **not computed**; no fairness outcome is asserted.

## Audit method

`ml/src/fairness/report.py` computes group sample sizes, selection rates, and true-positive rates from audit-only protected attributes. It reports a metric as not computable when the group has fewer than the configured observation threshold or positive-outcome threshold. Protected attributes must never be model inputs.

If generated development records are used to exercise this audit, the resulting report must include the exact label **“synthetic data, not real-world performance”** and is not a real-world fairness finding.

## Open requirements

Before any real-world use, identify a lawful and representative audit dataset, define appropriate group thresholds with qualified reviewers, test outcome-label quality, inspect intersectional groups, and review disparate impact with domain and legal experts. Small groups must not be interpreted as evidence of parity.
