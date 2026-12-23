# FinForge (Fundable) — Verified System Map

## Roles & Access Control
- **Founder:** Owns one `Startup`. Manages profile, funding history, company data, documents, readiness, funding probability, AI agents, investor matches, document shares, interests, and accepted 1:1 threads.
- **Investor:** Manages preferences/thesis, discovers listed startups, maintains watchlist/pipeline/diligence notes, records portfolio transactions/valuations (MOIC/IRR — self-reported, not verified bank data), analyzes documents, expresses interest, and chats after founder acceptance.
- **Support Operator / Reviewer:** Manages support tickets; `reviewer` is the **only** role allowed to set evidence `verification_status` to `"verified"` (`PUT /reviewer/startups/{startup_id}/evidence/{item_key}/verify`).
- **Enforcement:** JWT with `token_version`, `require_role`, append-only `Consent` checks, and row-level ownership checks.

## Consent Purposes (Append-Only)
`account_storage` | `profile_storage` | `profile_discovery` | `company_data_storage` | `document_storage` | `model_scoring` | `investor_matching` | `investor_discovery` | `investor_profile_sharing`

## Three Strictly Separate Outputs & Data Flow
1. **Funding Probability (12m horizon, calibrated + SHAP):** `Startup` + `FundingEvent` -> `services/feature_builder.py` -> `startup.evidence['model_features']` -> `POST /scores/predict` (`model_scoring` consent) -> Celery `score_startup` -> `models/*.joblib` + `explanation_background.json` + `model_metadata.json` -> `PredictionJob` -> `GET /scores/jobs/{job_id}`. Returns `MODEL_UNAVAILABLE` if artifacts/features are missing. Never clamped.
2. **Founder Readiness:** 7 evidence items (`incorporation_document`, `cap_table`, `financial_statements`, `revenue_evidence`, `customer_evidence`, `compliance_status`, `pitch_deck`) -> `ml/src/readiness/service.py` (`assess_readiness`) -> `GET /founders/me/readiness`. Deterministic checklist; **not a probability**.
3. **Investor Compatibility:** `InvestorPreference` + `Startup` -> `ml/src/matching/ranker.py` (stage `.20`, subsector `.25`, geography `.15`, ticket `.25`, thesis `.15`, case-insensitive INR) -> `GET /matches`, `GET /founders/me/investor-matches`.
4. **Founder–Investor Link (Phase 5):** `Startup.profile_visibility` transitions to `'public'` -> Celery `fundability.notify_matching_investors` -> deduped notifications to compatible opted-in investors -> `POST /interests` -> founder notified -> founder accepts -> `Conversation` & `Message` -> investor records investment -> founder notified (`claim_notice`: investor-reported claim, not verified bank transaction).

## Key Verified Endpoints by Workspace
- **Founder:** `/founders/me/profile`, `/founders/me/readiness`, `/founders/me/funding-events` (GET/POST/DELETE), `/startups` (POST), `/startups/me` (PUT — strips client `verification_status`), `/startups/me/list` (POST), `/founders/me/company-data`, `/founders/me/company-sales/preview` & `/company-sales`, `/founders/me/company-testimonials`, `/founders/me/agents`, `/founders/me/ai-insights`, `/scores/predict`, `/scores/jobs/{id}`, `/scores/feature-schema`, `/founders/me/investor-matches`, `/pitch-decks`, `/founders/me/startup-idea`, `/founders/me/document-shares`, `/founder/messages` (`/interests`, `/conversations/*`).
- **Investor:** `/investors/me/dashboard`, `/investors/me/portfolio` (+ `/transactions`, `/valuations`), `/investors/me/preferences`, `/startups/discover`, `/startups/{id}`, `/matches` (+ `/refresh`), `/investors/me/pipeline`, `/investors/me/watchlist`, `/investors/me/diligence-notes`, `/investors/me/shared-documents`, `/investors/me/document-analyses`, `/investors/me/company-data`, `/investor/messages` (`/interests`, `/conversations/*`).
- **Shared:** `/notifications` (+ `/unread-count`, `/stream` SSE, read, read-all), `/currency/rates`, `/support/tickets`, `/ingestion/*` (universal data ingestion engine), `/data-ecosystem/explorer`, `/auth/*`.

## Proposed (Existing Backend Endpoints Without Dedicated UI — Not Built Per Scope Discipline)
- `GET/POST/PATCH/DELETE /founders/me/milestones`
- `/founders/me/profile-photo`
- `/oauth/*`
- `/data-ecosystem/import`
- Founder-side currency display switcher
