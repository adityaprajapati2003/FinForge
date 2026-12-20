# FinForge — Model Evaluation Summary

- `ml/tests/test_phase1.py`..`test_phase4.py` pass inside `python -m pytest backend/tests ml/tests -q`.
- **Why custom supervised training is deferred in production:** No commercially licensed dataset with verified historical funding-outcome labels (`label_definition.yaml`) is present; synthetic training data is never promoted to real user predictions (`data_notice: "synthetic data, not real-world performance"`).
- **Strongest validated baselines active:** Explainable thesis compatibility ranking (`ranker.py`), deterministic readiness scoring (`readiness/service.py`), and grounded document text extraction (`document_analysis.py`).
