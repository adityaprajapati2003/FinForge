# Phase 4 Report — Founder and Investor Screens Wired to Real Data

## 1. What Changed (Files)
- Modified [FounderAIAgentPage.jsx](file:///D:/FinForge/frontend/src/pages/founder/FounderAIAgentPage.jsx): updated `POST /scores/predict` polling loop from 8×600ms (4.8s) to **30×2000ms (60s timeout)** to reliably wait for Celery worker scoring completion with calibrated probability, horizon, model version, SHAP factors, and honest data notice.
- Previously fixed in Phase 0: [client.js](file:///D:/FinForge/frontend/src/api/client.js) (`formatApiErrorDetail` — eliminates `[object Object]` for FastAPI 422 arrays/objects) and [FounderInvestorNavigator.jsx](file:///D:/FinForge/frontend/src/pages/founder/FounderInvestorNavigator.jsx) (safe array defaults for `prefs.thesis_terms`, `subsectors`, `stages`, `geographies`).
- UI Freeze respected: zero layout, color, font, spacing, icon, or label redesigns.

## 2. Screen -> Element -> Endpoint Verification Table
| Page | Element | Endpoint | Status |
|---|---|---|---|
| Founder Dashboard | KPI cards, FY pills, FY17–FY26 dropdown | `GET /founders/me/company-data`, `GET /founders/me/profile` | Working (verified in browser) |
| Founder Profile | Company form, save, upload photo | `GET/PUT /startups/me`, `POST /founders/me/profile-image` | Working (sanitized server-side) |
| Founder AI Agent | Run score / poll job (60s timeout) | `POST /scores/predict`, `GET /scores/jobs/{id}` | Fixed (60s poll @ 2s) |
| Founder AI Agent | 7 AI agents & insights | `POST /founders/me/ai-agents/{type}/run`, `GET /founders/me/ai-insights` | Working |
| Founder Investor Navigator | Search/filter/shortlist | `GET /investors/discover`, `POST /founders/me/saved-investors` | Fixed (`thesis_terms` null guard) |
| Founder Documents | Sales CSV preview/map + Universal Data Ingestion | `POST /founders/me/company-sales/preview`, `POST /ingestion/upload` | Working (verified in browser) |
| Founder Messages | Interests, accept/decline, chat, block, report | `GET /interests`, `POST /interests/{id}/respond`, `/conversations/*` | Built in Phase 5 |
| Investor Dashboard | Holdings, MOIC, IRR, allocation, activity | `GET /investors/me/dashboard`, `GET /investors/me/portfolio` | Working (`dashboard.portfolio.holdings`) |
| Investor Discover | Filters, shortlist, thesis fit | `GET /startups/discover`, `GET /matches` | Working |
| Investor Portfolio | Record/edit/delete transaction | `POST /investors/me/portfolio/transactions` | Working (triggers founder claim alert) |
| Investor Documents | Company data & analysis | `GET /investors/me/company-data`, `POST /investor-document-analyses` | Working |
| Investor Messages | Threads, send, mark read, block, report | `/interests`, `/conversations/*` | Built in Phase 5 |
| Shared Support / Settings | Tickets, prefs, notifications SSE | `/support/tickets`, `/notifications/stream` | Working |

## 3. Motive Check
1. **Funding probability (12m, calibrated + SHAP):** Separate card/job flow wired with 60s poll. Honest.
2. **Founder readiness:** Separate deterministic checklist. Honest.
3. **Investor compatibility:** Separate rule-based ranker. Honest.
