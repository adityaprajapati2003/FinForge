# Phase 5 Report — Founder–Investor Link and Messaging

## 1. What Changed (Files)
- Created migration [0020_founder_investor_link.py](file:///D:/FinForge/backend/migrations/versions/0020_founder_investor_link.py) adding `investor_interests`, `conversations`, and `messages`.
- Modified [entities.py](file:///D:/FinForge/backend/app/models/entities.py) & [\_\_init\_\_.py](file:///D:/FinForge/backend/app/models/__init__.py) adding `InvestorInterest`, `Conversation`, and `Message`.
- Created [messaging_router.py](file:///D:/FinForge/backend/app/api/v1/messaging_router.py):
  - `POST /startups/me/list` -> validates `profile_discovery` consent and required fields, queues Celery task `fundability.notify_matching_investors` (deduped via `event_key=startup_listed:{startup_id}:{investor_id}`).
  - `POST /interests`, `GET /interests`, `POST /interests/{id}/respond`, `POST /interests/{id}/mark-invested` (strips `email`/`phone` before acceptance; opens `Conversation` only after founder accepts; investment marked as investor-reported claim).
  - `GET /conversations`, `GET /conversations/{id}/messages`, `POST /conversations/{id}/messages` (rate-limited 30/min, max 2000 chars, text-only, participant-only except support on reported threads), `POST /conversations/{id}/read`, `POST /conversations/{id}/block`, `POST /conversations/{id}/report`.
- Modified [router.py](file:///D:/FinForge/backend/app/api/v1/router.py): mounted `_messaging_router` and hooked `create_investor_transaction` to mark matching `InvestorInterest` as `invested` and notify founder with explicit claim disclaimer.
- Modified [tasks.py](file:///D:/FinForge/backend/app/workers/tasks.py): added `fundability.notify_matching_investors`.
- Created [MessagesPage.jsx](file:///D:/FinForge/frontend/src/pages/shared/MessagesPage.jsx) and mounted `/founder/messages` & `/investor/messages` in [App.jsx](file:///D:/FinForge/frontend/src/app/App.jsx).
- Created [test_phase5_link_and_messaging.py](file:///D:/FinForge/backend/tests/test_phase5_link_and_messaging.py).

## 2. Evidence
- `python -m pytest backend/tests/test_phase5_link_and_messaging.py -q` — **1 passed** (3.95s):
  - Revoked `investor_discovery` consent -> 0 notifications.
  - Incompatible investor -> 0 notifications.
  - Compatible opted-in investor (case-insensitive `SEED`/`Payments`/`india`) -> 1 deduped notification across 2 runs.
  - Hidden `email`/`phone` stripped before acceptance.
  - No conversation exists before founder acceptance.
  - Non-participant gets `403`.
  - Read receipt marks unread count correctly.
  - Investment claim notifies founder with `"not a verified bank transaction"`.
  - Block returns `403` on subsequent send attempts.

## 3. Motive Check
1. **Funding probability:** Separate. Honest.
2. **Founder readiness:** Separate. Honest.
3. **Investor compatibility:** Separate + drives listing notification filter. Honest.
4. **Founder–investor link & messaging:** Consent-gated, deduped, participant-isolated, working end-to-end.
