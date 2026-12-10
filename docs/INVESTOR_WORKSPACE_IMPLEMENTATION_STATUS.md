# Investor Workspace Implementation Status

Updated: 2026-12-10

## Scope and working rules

- Authorized objective: complete Investor Workspace phases I-1 through I-8 in order.
- Do not modify Founder screens as part of this objective.
- Preserve existing application data and Docker volumes. Never seed synthetic records into the existing database.
- Use isolated test databases/fixtures for end-to-end testing. Synthetic records, if needed, must be labeled and cleaned up through supported application flows.
- Preserve the financial definitions in `docs/investor-i1-data-contract.md` and the supplied verified dashboard data-flow contract.
- Record implementation, tests and open issues here after each phase.

## Phase sequence

The supplied PDF defines Investor phases I-1 through I-6. The newer mandatory contract requires I-1 through I-8 but does not separately name phases I-7 and I-8. For continuity, I-7 is reserved for cross-page synchronization and real-data integration gaps from sections 13.4 and 13.6; I-8 is reserved for isolated end-to-end acceptance, ownership/privacy regression, Docker verification and final hardening. This mapping is provisional and does not expand scope into Founder Workspace work.

## I-1 — Unblock investor data flow

Status: **Complete.**

Existing workspace implementation already includes:

- Investor consent collection and persistence.
- Public startup discovery with visibility and consent checks.
- INR normalization and a review marker for ambiguous historical raise units.
- Matching normalization and investor preference storage.
- Investor portfolio, transaction, valuation, pipeline, watchlist and activity models/APIs.
- Dashboard holdings mapped from `dashboard.portfolio.holdings`.

Remaining I-1 work:

- Matching refresh now uses authenticated `POST /api/v1/matches/refresh`; `GET /api/v1/matches` only reads currently eligible, persisted matches.
- The Discover page refreshes once on entry and reads saved matches for subsequent filtering; matching API errors are surfaced.
- Match reads and dashboard counts exclude startups that are no longer public or whose founders revoked discovery consent.
- Regression coverage verifies GET has no persistence side effect, POST persists match records, saved matches read back, and founder consent revocation hides them.
- Existing consent, discovery, INR normalization, ranker normalization, holdings mapping and portfolio ownership tests remain passing.

Files changed for I-1 in this session:

- `backend/app/api/v1/router.py`
- `frontend/src/pages/investor/InvestorDiscoverPage.jsx`
- `backend/tests/test_api.py`
- `docs/INVESTOR_WORKSPACE_IMPLEMENTATION_STATUS.md`

Verification:

- `python -m pytest backend/tests ml/tests -q`: **58 passed**, 4 dependency deprecation warnings.
- `npm run test` in `frontend`: **27 passed** across 9 files.
- `npm run build` in `frontend`: **passed**.
- `git diff --check` on I-1 source/test/status files: **passed** (line-ending warning only).
- `docker compose up -d --build backend frontend`: **passed**; both rebuilt services healthy, PostgreSQL/MongoDB/Redis/MLflow healthy.
- Authenticated read-only Docker GET checks: dashboard, portfolio, matches and discovery returned **200**. Existing database remained read-only during runtime verification; write-path tests used isolated in-memory SQLite fixtures.
- No migration or database schema change was needed.

## I-2 - Dashboard data and charts

Status: **Complete.**

Implemented:

- Added an authenticated, investor-scoped portfolio timeline API derived only from dated investment transactions and valuations. It returns recorded event months without interpolating missing history.
- Added Value/Returns/MOIC, portfolio allocation and deal pipeline visualizations to Investor Dashboard, preserving honest missing-data states and existing visual language.
- Dashboard AI Insights shows actual persisted, currently eligible match records and explainable reasons; it does not fabricate insights or create match records on dashboard load.
- Added timeline calculation and API ownership/response regression tests.
- Recent Activity shows Retry only after a request error; ordinary empty responses remain empty states.

Files changed for I-2 in this session:

- `backend/app/services/investor_portfolio.py`
- `backend/app/api/v1/router.py`
- `backend/tests/test_investor_portfolio.py`
- `backend/tests/test_api.py`
- `frontend/src/pages/investor/InvestorDashboard.jsx`
- `frontend/src/styles/global.css`
- `docs/INVESTOR_WORKSPACE_IMPLEMENTATION_STATUS.md`

Verification:

- Targeted backend tests: **27 passed**, then additional targeted timeline/ownership/match tests: **5 passed**.
- Frontend tests: **27 passed** across 9 files.
- Frontend production build: **passed** (498 modules transformed).
- `git diff --check`: **passed**, with only line-ending notices.
- Docker backend and frontend rebuilt and healthy; Postgres, MongoDB, Redis and MLflow remained healthy. Runtime logs show successful timeline/dashboard API reads. Existing portfolio had no recorded values, so the timeline returned an honest empty result.
- Browser visual inspection was not available; no screenshot comparison is claimed.

### Regression fix after I-3 verification

- Root cause: InvestorDashboard referenced `dashboardFailed` in render expressions without defining it. The unresolved identifier throws during the initial React render and blanks the route before any loading/error UI can render.
- Added explicit React state for dashboard request failure and reset/set transitions on load success/failure.
- Added a server-render regression test that renders the dashboard shell and asserts its main sections are present.
- Verified with Vitest (28 tests), Vite production build, Docker frontend rebuild, route/asset HTTP checks and isolated headless Chrome. Chrome redirected the unauthenticated dashboard URL to the fully rendered Login page; DevTools reported no console exceptions or failed network requests. Authenticated live-data visual verification was not possible in the isolated browser because no valid session was available.
- Changed files: `frontend/src/pages/investor/InvestorDashboard.jsx`, new `frontend/src/pages/investor/InvestorDashboard.test.jsx`.

## I-3 - Discover Startups

Status: **Complete.**

- Discovery remains a separate authenticated capability from compatibility matching.
- Backend public visibility, founder `profile_discovery` consent and investor `investor_discovery` consent are enforced. The response is public-profile-only, paginated and bounded to 100 records per page.
- Search, sector/subsector, stage, geography, canonical INR raise bounds and sorting are supported. Invalid raise ranges return validation errors.
- Discover UI now exposes geography and minimum/maximum raise filters in INR and shows Retry only when startup discovery fails; a valid empty result has no Retry control.
- Startup details remain restricted to public profile fields; no private documents, contacts or operating evidence are added.

Verification:

- Focused discovery privacy/filter/pagination, portfolio ownership and timeline tests: **5 passed** (one dependency deprecation warning).
- Frontend suite: **27 passed** across 9 files.
- Frontend production build: **passed** (498 modules transformed).
- Docker frontend rebuilt; backend and frontend healthy; Postgres, MongoDB, Redis and MLflow remained healthy.
- HTTP route smoke checks returned **200** for all eight Investor routes and all seven Founder routes. This checks SPA route serving, not authenticated rendering or visual behavior.
- No screenshot/browser visual comparison is claimed.

Files changed for I-3 in this session:

- `frontend/src/pages/investor/InvestorDiscoverPage.jsx`
- `docs/INVESTOR_WORKSPACE_IMPLEMENTATION_STATUS.md`

## I-4 - Investment Portfolio

Status: **Complete.**

- Existing transaction and valuation creation/deletion flows remain investor-owned, use INR, and retain the unverified status.
- Added owner-checked PUT operations for editing an existing investment transaction and valuation. Transaction edits validate aggregate realization cost basis against the updated investment total; reassigning records to another startup is rejected.
- Material edits reset verification status to unverified and create scoped investor activity records. Dashboard/portfolio values recalculate from the persisted edited values.
- Portfolio page now exposes Edit controls for transactions and valuations, displays valuation history, and surfaces discovery API errors instead of silently treating them as an empty startup list.
- Existing investor transaction creation continues to move the matching pipeline deal to Invested. No schema change or migration was needed.

Files changed for I-4:

- `backend/app/api/v1/router.py`
- `backend/tests/test_api.py`
- `frontend/src/pages/investor/InvestorPortfolioPage.jsx`
- `docs/INVESTOR_WORKSPACE_IMPLEMENTATION_STATUS.md`

Verification:

- Full backend and ML suite: **59 passed**, 4 dependency warnings.
- Focused edit/ownership regression tests rerun: **2 passed**, one Starlette/httpx deprecation warning.
- Frontend suite: **28 passed** across 10 files, including InvestorDashboard render regression coverage.
- Frontend production build: **passed** (498 modules transformed).
- `git diff --check`: passed with existing line-ending warnings.
- Rebuilt Docker backend and frontend; both healthy. PostgreSQL, MongoDB, Redis, MLflow and Celery worker remained up. Backend migration check/startup succeeded; Portfolio/Dashboard/health route smoke checks returned **200**.
- Write behavior was tested using the existing isolated test database fixture. No production user records were changed.
- Company update feed and milestone source remain unavailable; UI continues to say so rather than displaying fabricated updates.

## I-5 - Investor Profile and Agents

Status: **Complete.**

- Investor Profile now loads authenticated profile, preferences, portfolio and dashboard data. Key statistics, recent investment transactions, activity and API errors reflect persisted account records; no sample activity or investments are inserted.
- Investor Assistant Q&A remains grounded by the existing evidence service and now requires account-storage and company-data-storage consent. Successful answers are persisted with citations/provider metadata in an investor-owned history table; failed/provider-unavailable requests do not create history.
- Added an authenticated, bounded history endpoint that returns only the current investor's records. Privacy export includes assistant history and account erasure removes it.
- Added an additive migration `0007_investor_assistant_history`; the pre-migration PostgreSQL backup is retained at `var/i1-backups/finforge-pre-i5-migration-20261210.dump`.

Files changed for I-5:

- `backend/app/api/v1/router.py`
- `backend/app/models/entities.py`
- `backend/app/models/__init__.py`
- `backend/app/schemas/api.py`
- `backend/app/services/investor_analysis.py`
- `backend/migrations/versions/0007_investor_assistant_history.py`
- `backend/tests/test_api.py`
- `frontend/src/pages/investor/InvestorAgentPage.jsx`
- `frontend/src/pages/investor/InvestorProfilePage.jsx`
- `docs/INVESTOR_WORKSPACE_IMPLEMENTATION_STATUS.md`

Verification:

- Full backend and ML suite: **59 passed**, 4 dependency deprecation/pending-deprecation warnings.
- Frontend suite: **28 passed** across 10 files.
- Frontend production build: **passed**, 498 modules transformed.
- `git diff --check`: passed; Git emitted line-ending notices only.
- Rebuilt backend and frontend through Docker Compose. Backend/frontend healthy; PostgreSQL, MongoDB, Redis and MLflow healthy; Celery worker running.
- Backend logs show migration `0006_inr_decimal_units -> 0007_investor_assistant_history`; `alembic current` reports `0007_investor_assistant_history (head)`.
- `http://localhost:8080/investor/agents` returned HTTP 200; frontend/backend logs show successful startup and health checks.
- Focused tests verify history persistence, isolation between investor accounts, privacy export/deletion, and no history record on provider failure. No production user records were written.
- Browser-authenticated visual verification was not performed in this phase.

Limitations: AI answers still depend on the configured evidence/LLM provider. A provider failure is surfaced and is not recorded as a successful answer. No other Investor pages or Founder Workspace behavior were changed for I-5.

## I-6 — Security and remaining Investor workflows

Status: **Complete (supported workflows); email verification remains blocked by missing mail delivery configuration.**

- Existing password change verifies the current password and enforces the established password policy. Purpose-specific consent changes, export, account erasure, notification listing and owner-checked mark-read actions remain available.
- Supported Investor portfolio, valuation, pipeline, watchlist and match-refresh actions now write account-scoped Notification rows in the same transaction as activity records. Removing watchlist/pipeline entries also uses the common event path. Read requests do not create notifications.
- Regression coverage verifies a watchlist action creates an Investor-owned notification and that another account's notification list remains isolated.
- Email verification cannot be delivered or completed: no SMTP/provider or verification workflow is configured. The settings UI identifies email verification as unavailable; no fake verification endpoint or success state was added.
- Push delivery, notification preference controls, MFA, session management and login history remain unavailable and are presented as such.

Files changed for I-6:

- `backend/app/api/v1/router.py`
- `backend/tests/test_api.py`
- `docs/INVESTOR_WORKSPACE_IMPLEMENTATION_STATUS.md`

Verification:

- Full backend and ML suite: **59 passed**, 4 dependency warnings.
- Frontend suite: **28 passed** across 10 files; production build passed (498 modules transformed; no frontend code changed for I-6).
- Rebuilt only the Docker backend service. Backend was recreated; data services remained running.
- No schema migration or database seed was needed. Notification behavior was verified in isolated API tests; production account records were not written by tests.

Known limitation: Actual email verification requires an approved delivery provider and configuration. It remains unavailable until one is configured.

## I-7 — Cross-page synchronization and integration gaps

Status: **Complete for cross-page synchronization and private diligence notes.**

- Successful Investor write requests emit a scoped data-changed event. The persistent Investor layout refreshes unread notification counts and company-evidence summary; data pages reload on route entry and mutation handlers refresh local data. No polling was added.
- Added private diligence notes with authenticated list/create/edit/delete APIs and an Investor Discover details UI. Access requires active investor discovery consent and a currently public, founder-consented startup. Notes are investor-owned, exported through privacy export, and erased with the investor account or startup.
- Migration `0008_investor_diligence_notes` is applied. Pre-migration backup: `var/i1-backups/finforge-pre-i7-migration-20261210.dump`.
- Regression coverage includes owner isolation, consent restrictions, note CRUD, export, and write-event dispatch.

Files changed for I-7:

- `backend/app/api/v1/router.py`
- `backend/app/models/entities.py`
- `backend/app/models/__init__.py`
- `backend/app/schemas/api.py`
- `backend/migrations/versions/0008_investor_diligence_notes.py`
- `backend/tests/test_api.py`
- `frontend/src/api/client.js`
- `frontend/src/api/client.test.js`
- `frontend/src/layouts/InvestorWorkspaceLayout.jsx`
- `frontend/src/pages/investor/InvestorDiscoverPage.jsx`
- `frontend/src/styles/global.css`
- `docs/INVESTOR_WORKSPACE_IMPLEMENTATION_STATUS.md`
Verification:

- Backend and ML suites: **60 passed**, 4 dependency warnings.
- Frontend suite: **29 passed** across 10 files.
- Frontend production build: passed, 498 modules transformed.
- `git diff --check`: passed with line-ending notices only.
- Docker backend/frontend healthy; Postgres, MongoDB, Redis, MLflow healthy; Celery worker running. Alembic current: `0008_investor_diligence_notes (head)`. Backend health and Investor Discover/Dashboard SPA routes returned HTTP 200.
- No existing account was used for test writes; tests used isolated in-memory SQLite fixtures.

Known gap: Private founder documents remain inaccessible to Investors. There is no per-document founder sharing consent/authorization workflow; public profile discovery consent is insufficient to authorize document disclosure. Email verification also remains unavailable without a configured mail delivery provider.
## I-8 — Isolated end-to-end acceptance and hardening

Status: **In progress.**

- Added a complete `SYNTHETIC DEMO` founder-to-investor journey API test covering public startup creation, consented discovery, matching refresh, watchlist, pipeline, investment, valuation, dashboard metrics/activity and cross-investor isolation.
- Added a second isolated file-backed SQLite test. It closes the API/database engine, reopens the same temporary test database, logs in again and verifies portfolio, valuation and private diligence-note persistence.
- Full backend/ML suites: **62 passed**, 4 dependency warnings. Frontend suite: **29 passed** across 10 files. Production build passed (498 modules transformed).
- Docker Compose services are healthy (backend, frontend, PostgreSQL, MongoDB, Redis, MLflow; worker running). Alembic is at `0008_investor_diligence_notes`. Backend health returned 200 and all 9 Investor plus 7 Founder SPA routes returned 200.
- Created a unique isolated Postgres database `finforge_i8_acceptance_20261210`, applied migrations through 0008, and exercised the authenticated API journey. Dashboard metrics, match persistence, portfolio records, notifications, diligence notes, and Investor A/B isolation passed.
- Restarted only the FastAPI backend container. Reauthenticated through API against that isolated database and confirmed the portfolio/valuation/MOIC, watchlist, pipeline, match, and diligence note persisted.
- Erased all three disposable accounts through `DELETE /api/v1/privacy/account`; verified the isolated database had zero users, then dropped only that disposable database. The production `fundability` database and named volumes were untouched.
- `git diff --check` passed apart from existing line-ending notices. No production account rows or test records were added. Compose rebuilds retained existing database volumes; custom-format backups for the I-5 and I-7 migrations are present.

I-8 test files: `backend/tests/test_api.py` and `backend/tests/test_i8_persistent_investor_journey.py`.
Remaining I-8 verification: authenticated browser visual inspection. A Chrome screenshot of the unauthenticated Investor Dashboard route confirmed the expected redirect to a rendered Login page; authenticated workspace rendering was not inspected. The Docker-backed isolated API persistence flow passed across a backend restart, and the separate file-backed SQLite test also passed.

Next: complete authenticated browser inspection of the Investor Workspace. Secure founder-shared document access and email verification remain unsupported pending an explicit per-document consent workflow and configured mail delivery service, respectively.
## Workspace preservation note

At task start, the workspace already contained numerous uncommitted changes across Investor, Founder, shared frontend, backend, ML and Docker files. These are pre-existing. New phase work must be kept narrowly scoped, and unrelated existing diffs must not be reset or overwritten.
