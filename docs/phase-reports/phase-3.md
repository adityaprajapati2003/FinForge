# Phase 3 Report — Server-Built Features and Trustworthy Evidence

## 1. What Changed (Files)
- Created [feature_builder.py](file:///D:/FinForge/backend/app/services/feature_builder.py):
  - `build_model_features(db, startup, prediction_cutoff=...)` builds `startup.evidence['model_features']` strictly from persisted `Startup` and `FundingEvent` rows dated on or before `prediction_cutoff`, with full provenance (`name`, `value`, `unit`, `period`, `source`, `collected_date`, `verification_status`, `prediction_cutoff`). Names match `models/model_metadata.json['feature_columns']`.
  - `sanitize_client_evidence(...)` strips client-supplied `verification_status`, `verified`, `verified_by`, `verified_at`, and `model_features`.
  - `derive_evidence_from_records(...)` auto-derives `pitch_deck`, `revenue_evidence`, and `customer_evidence` as `self_reported` without downgrading reviewer-verified items.
  - `get_model_feature_schema(...)` returns deployed model metadata and `feature_columns`.
- Modified [router.py](file:///D:/FinForge/backend/app/api/v1/router.py):
  - Hardened `PUT /startups/me` with `sanitize_client_evidence`.
  - Updated `POST /scores/predict` to call `derive_evidence_from_records` and `build_model_features` before dispatching `score_startup`.
  - Added `GET /scores/feature-schema`.
  - Added reviewer-only `PUT /reviewer/startups/{startup_id}/evidence/{item_key}/verify` (`require_role("reviewer")`).
- Created [test_phase3_features_and_evidence.py](file:///D:/FinForge/backend/tests/test_phase3_features_and_evidence.py).

## 2. Evidence
- Tests prove:
  - Founder submitting `verification_status: "verified"` and `verified: true` via `PUT /startups/me` is persisted as `self_reported` with `verified` stripped.
  - Founder cannot inject/overwrite `model_features`.
  - Feature dated after `prediction_cutoff` raises `ValueError("...after prediction cutoff")`.
  - Future `FundingEvent` rows are excluded from `build_model_features`.
  - `GET /scores/feature-schema` exposes the deployed model schema honestly.

## 3. Deviations / Proposed Extras
- None.

## 4. Motive Check
1. **Funding probability (12m, calibrated + SHAP):** Server-built dated features + deployed artifacts. Separate & honest.
2. **Founder readiness:** Deterministic checklist; server-controlled verification status. Separate & honest.
3. **Investor compatibility:** Separate rule-based ranker. Honest.
