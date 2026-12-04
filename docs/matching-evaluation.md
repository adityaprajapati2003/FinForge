# Synthetic compatibility-ranking exercise

**synthetic data, not real-world performance**

The matching evaluator was exercised on five constructed startup/investor preference pairs from `ml/src/matching/demo_evaluation.py`. The relevance labels are hand-constructed from the same synthetic stage, subsector, geography, ticket, and thesis fixture used to demonstrate the ranker; they are not observed investments or independent ground truth.

At `K=3`, the current deterministic fixture yields:

| Metric | Result |
|---|---:|
| Precision@K | 0.667 |
| Recall@K | 1.000 |
| nDCG@K | 1.000 |
| Eligible candidates after hard filters | 2 |
| Constructed relevant pairs | 2 |

These values only verify that the implementation computes the ranking metrics on the fixture. They do **not** estimate investor behavior or validate real-world matching utility. Observed investment relationships, if later supplied, would still be an imperfect proxy for compatibility.

Reproduce the fixture with:

```powershell
python -m ml.src.matching.demo_evaluation
```
