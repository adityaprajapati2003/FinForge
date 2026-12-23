# FinForge Security Fixes Log

Updated: 2026-12-11

## Phase 1 Fixes (COMPLETE & VERIFIED)
1. **P0 — `contact_data` Mass Assignment & Path Traversal / IDOR (`COMPLETE`)**
   - `PUT /api/v1/founders/me/profile` (`backend/app/api/v1/router.py`) now rejects `profile_photo_storage_key` / `profile_photo_content_type` (HTTP 422) and only updates allowlisted `ALLOWED_FOUNDER_CONTACT_FIELDS`.
   - Added `resolve_upload_path()` in `backend/app/services/storage.py` and applied it in `download_founder_profile_photo`, `delete_upload`, and `export_data`.
2. **P0 — Per-Request DB Engine & MongoClient Pool Exhaustion (`COMPLETE`)**
   - `backend/app/db/database.py` caches SQLAlchemy `Engine` and `sessionmaker` per URL; `backend/app/db/mongo.py` caches `MongoClient` and ensures indexes once per `(uri, db)`; `backend/app/main.py` disposes both on lifespan shutdown.
3. **P0 — Incomplete Privacy Export & Cascading Deletion (`COMPLETE`)**
   - `GET /api/v1/privacy/export` now includes `investor_account_preferences`, `investor_transactions`, `investor_valuations`, `investor_pipeline_deals`, `investor_watchlist`, `investor_activity`, and `founder_saved_investors`.
   - `DELETE /api/v1/privacy/account` explicitly deletes dependent rows across all user-owned tables before deleting `User`.
4. **P0 — Missing Auth/Endpoint Rate Limiting & JWT Revocation (`COMPLETE`)**
   - Added `backend/app/core/rate_limit.py` (`SlidingWindowRateLimiter`) protecting `/auth/token`, `/auth/register`, `/assistant/ask`, `/investors/me/assistant/ask`, `/scores/predict`, and upload endpoints.
   - Added `User.token_version` (`0014_user_token_version.py`), embedded `"tv"` in JWTs, validated in `current_user()`, and incremented in `PUT /auth/password`.
5. **P1 — Missing 413 Size Check in `upload_investor_company_details` (`COMPLETE`)**
   - Enforced `len(content) > settings.max_upload_bytes` -> HTTP 413 in `backend/app/api/v1/router.py`.
