# FinForge Test Results Log

Updated: 2026-12-11

## Final Verification Results (Post-Phase 6)
- **Backend + ML (`python -m pytest backend/tests ml/tests -q`):** **81 passed**, 4 dependency deprecation warnings (119.11s).
  - Includes `test_phase1_security.py` (6 tests), `test_phase2_founder.py` (1 test), `test_phase4_integration.py` (2 tests), plus all 72 baseline backend + ML tests.
- **Frontend (`npm test` in `frontend/`):** **12 files, 32 passed** (5.05s).
- **Frontend Production Build (`npm run build` in `frontend/`):** **Passed** (Vite 6.4.6, 499 modules, 11.58s).
- **Docker Compose Services (`docker compose ps`):** All 7 services (`backend`, `frontend`, `worker`, `postgres`, `mongodb`, `redis`, `mlflow`) running and healthy.
- **Nginx & Correlation ID Smoke Check (`http://localhost:8080/health` + SPA routes):** HTTP `200 OK` on `/health`, `/`, `/founder/dashboard`, `/investor/dashboard`, `/verify-email`, with `X-Request-ID`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **Live Docker E2E API Flow (`http://localhost:8080/api/v1`):** **Passed** (`LIVE_DOCKER_E2E_PASSED`) — Founder & Investor registration, login, startup creation, funding event, pitch deck upload, document share & investor download, discovery, watchlist, privacy export, cross-role 403 isolation, password change token revocation, and account erasure cleanup.
- **PostgreSQL Backup & Restore Verification:** `var/i1-backups/finforge-verified-20261211.dump` restored cleanly into disposable `finforge_restore_verify_20261211` (**29** tables), then dropped.
- **Authenticated Browser E2E:** **BLOCKED** — Chrome remote debugging (`DevToolsActivePort`) not enabled on host.
