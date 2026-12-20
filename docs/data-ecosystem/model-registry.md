# FinForge — ML Model Registry & Evaluation

## Existing Models & Pipelines (`ml/src/`)
1. **Startup-Investor Matching (`ml/src/matching/ranker.py`):** Deterministic weighted compatibility scoring across stage, sector, geography, ticket size, and thesis keywords, gated by founder `profile_discovery` consent and investor preferences.
2. **Startup Readiness (`ml/src/readiness/service.py`):** Deterministic completeness & evidence readiness assessment (verified in `ml/tests/test_phase1.py`).
3. **Predictive Funding Model (`ml/src/training/pipeline.py`, `ml/src/explainability/shap_explainer.py`):** Logistic/tree training + calibration + SHAP explanation pipeline tracked via MLflow (`http://mlflow:5000`). **Production status:** `models/` contains no trained `.joblib` artifacts because licensed, leakage-free historical outcome labels are not yet provisioned; `/scores/predict` honestly gates with `MODEL_UNAVAILABLE` rather than fabricating probabilities.
4. **Pitch Deck Intelligence (`backend/app/services/document_analysis.py`):** Pure-Python PDF/DOCX/PPTX/TXT/CSV text extraction + deterministic financial/evidence-gap extraction + optional Ollama/Gemini/Groq/xAI LLM synthesis + downloadable PDF 1.4 report export.
5. **Financial Sentiment (FinBERT) & Forecasting:** Deferred from live inference until `transformers`/PyTorch weights and multi-period labelled company time series are provisioned.
