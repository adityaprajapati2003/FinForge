# API reference

The FastAPI OpenAPI schema is available at `/openapi.json`; interactive docs are at `/docs`. All routes except `/health` and the public frontend require a bearer JWT unless noted. Tokens expire according to `JWT_EXPIRY_MINUTES`. Founder and investor role checks are enforced at route boundaries.

| Route | Request / response | Status and access |
|---|---|---|
| `GET /health` | `{"status":"ok"}` | 200, public |
| `POST /api/v1/auth/register` | Email, password (12–128 chars), role, and explicit `account_storage` consent; returns user ID and role | 201; 409 duplicate; 422 validation |
| `POST /api/v1/auth/token` | Email/password; returns bearer token and role | 200; 401 invalid credentials; 503 if secret is not configured |
| `GET, PUT /api/v1/founders/me/profile` | Owner profile and optional startup summary / validated profile update | Founder only; 403 wrong role; write requires `profile_storage` consent |
| `POST /api/v1/startups` | Validated startup profile and evidence map | Founder only; 201; requires profile-storage consent, and public visibility requires profile-discovery consent |
| `PUT /api/v1/startups/me` | Replaces the founder's own validated startup profile | Founder only; 404 missing profile; consent-gated |
| `GET /api/v1/startups/{startup_id}` | Public fields only to an investor with currently shared profile; full owner view to founder | 200; private/unshared records return 404 |
| `GET, PUT /api/v1/investors/me/preferences` | Stage, subsector, geography, ticket bounds, thesis terms | Investor only; writes require `investor_matching` consent |
| `GET /api/v1/matches` | `{"output_type":"investor_compatibility_ranking","matches":[...]}`; each result has a 0–100 compatibility score, criteria, reasons, and explicit non-probability disclaimer | Investor only; 409 without preferences; only public consented profiles |
| `POST /api/v1/pitch-decks` | Multipart PDF/PPT/PPTX upload; returns opaque deck ID and status | Founder only; 201; 415 invalid file; 403 without document-storage consent |
| `GET /api/v1/pitch-decks/{deck_id}` | Owner-only metadata and processing status; no binary path exposed | 200; 404 for another user's deck |
| `POST /api/v1/scores/predict` | Queues a scoring job; returns job ID, pending probability, configured horizon/version, explicit disclaimer, and separate readiness object | 202; 403 without model-scoring consent; 409 without startup; 503 if queue unavailable |
| `GET /api/v1/scores/jobs/{job_id}` | Status, error code, and result; completed result contains funding probability, horizon, model/version, SHAP factors, context, and independent readiness | Owner only; 404 for other users/jobs |
| `GET /api/v1/notifications` | Array of owner notifications and read state | Authenticated owner |
| `PATCH /api/v1/notifications/{id}/read` | Marks an owner's notification read | 200; 404 for another user's notification |
| `POST /api/v1/assistant/ask` | Question (2–1000 chars); response has answer, citations, and grounding status | Authenticated; unsupported market facts are declined |
| `POST /api/v1/consents` | Purpose and grant state; records purpose-specific consent | Authenticated; 201 |
| `GET /api/v1/consents` | Latest grant/withdrawal state for each purpose | Authenticated owner |
| `DELETE /api/v1/consents/{purpose}` | Records withdrawal for that purpose | Authenticated; future purpose-gated operations are denied |
| `GET /api/v1/privacy/export` | JSON export includes PostgreSQL records, MongoDB documents, and encoded pitch-deck files | Authenticated; 503 if any dependency makes export incomplete |
| `DELETE /api/v1/privacy/account` | Erases data across document store, uploaded files, and relational records | Authenticated; 204 success; 503 partial failure, which requires reconciliation |

Error responses do not include passwords, tokens, file contents, or backend exception details. Service logs record failures without account identifiers. The assistant is a curated policy helper, not a generative model or a source of investment advice.
