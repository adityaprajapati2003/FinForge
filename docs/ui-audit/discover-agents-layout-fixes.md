# FinForge — Discover Startups & AI Agents Layout Bug Fix Report

**Routes Fixed:** `/investor/discover` and `/investor/agents`  
**File Modified:** `frontend/src/styles/global.css`  
**Verification Date:** 2026-12-12

---

## 1. Root Causes Identified

### Page 1: `/investor/discover`
1. **One-character-per-line vertical wrapping (`Nagirto Premier`):**  
   `.ff-investor-startup-card` defined `grid-template-columns: 50px minmax(0, 1fr);`, and its child-spanning rule (`grid-column: 1 / -1`) only covered `> p`, `.ff-investor-startup-meta`, `.ff-investor-source-note`, and `.ff-investor-card-actions`. It omitted `.ff-investor-startup-top`, `.ff-investor-chip-row`, and `.ff-investor-pipeline-select`. As a result, `.ff-investor-startup-top` was trapped inside column 1 (`50px` wide) while column 2 remained empty; its inner `48px` `.ff-investor-startup-mark` left ~`14px` for `.ff-investor-startup-title h2`, forcing single-character vertical wrapping (`h2W: 14px, h2H: 220px`).
2. **Narrow card & large blank right area with sparse results:**  
   `.ff-investor-startup-grid-3` used `grid-template-columns: repeat(3, minmax(0, 1fr))` unconditionally, leaving 2/3 of the results area blank when 1 startup matched.
3. **Toolbar crowding at `1366×768`:**  
   `.ff-investor-search-input` (`flex: 1 1 240px`) and `.ff-investor-discover-toolbar select` (`min-width: 128px`) pushed `.ff-investor-view-toggle` tightly against the right edge at `1366×768`.

### Page 2: `/investor/agents`
1. **Analysis result / mode tabs overflow & collision risk:**  
   `.ff-investor-mode-tabs button` had `white-space: nowrap`, forcing the left split column wider at narrower desktop viewports, while `.ff-investor-analysis-head` lacked flex wrapping and `min-width: 0` on its `<h4>` title.
2. **Saved Reports `Download` button clipping & awkward filename wrapping:**  
   `InvestorAgentPage.jsx` renders `.ff-investor-entity-badge` and `.ff-investor-entity-copy` inside `.ff-investor-entity-list li`, whereas `global.css` previously only styled `.ff-investor-entity-mark` and `.ff-investor-entity-info`. Without `flex: 1 1 0; min-width: 0` on `.ff-investor-entity-copy` and `flex: 0 0 auto` on `.ff-investor-entity-badge` and the `Download` button, long filenames pushed the `Download` button toward/past the card boundary.
3. **Unbalanced bottom row & assistant chat spacing:**  
   `.ff-investor-agent-bottom-row > .ff-investor-card` lacked `min-width: 0`, and `.ff-investor-assistant-panel` used a rigid 4-row grid (`auto 1fr auto auto`) even when conversation history chips added a 5th child.

---

## 2. Exact CSS Fixes Applied (`frontend/src/styles/global.css`)

- **Discover Startups:**
  - Added `grid-column: 1 / -1` to `.ff-investor-startup-card > .ff-investor-startup-top`, `.ff-investor-chip-row`, and `.ff-investor-pipeline-select`.
  - Set `.ff-investor-startup-top { grid-template-columns: 48px minmax(0, 1fr) auto; gap: 12px; align-items: start; }` with `grid-row: auto` on `.ff-investor-startup-mark` and `min-width: 0; overflow-wrap: break-word;` on `.ff-investor-startup-title`.
  - Set `.ff-investor-discover-results { min-width: 0; }` and `.ff-investor-startup-grid-3 { grid-template-columns: repeat(auto-fit, minmax(265px, 1fr)); }` (preserving `.is-list { grid-template-columns: 1fr; }`).
  - Adjusted `.ff-investor-search-input { flex: 1 1 200px; min-width: 0; }` and `.ff-investor-discover-toolbar select { min-width: 112px; }`.
- **AI Agents:**
  - Scoped desktop `.ff-investor-agent-main-row` (`minmax(0, 1.55fr) minmax(300px, 1fr)`) and `.ff-investor-workspace-split` (`minmax(0, 1.2fr) minmax(0, 1fr)`) under `@media (min-width: 1181px)` so mobile/tablet (`<= 1180px`) stacking remains intact.
  - Added `min-width: 0` across `.ff-investor-workspace-card`, `.ff-investor-workspace-split`, `.ff-investor-workspace-input-col`, `.ff-investor-what-you-get`, `.ff-investor-analysis-result`, `.ff-investor-assistant-panel`, and `.ff-investor-agent-bottom-row > .ff-investor-card`.
  - Allowed `.ff-investor-mode-tabs button` to wrap cleanly (`min-width: 0; white-space: normal;`).
  - Styled `.ff-investor-analysis-head`, `.ff-investor-analysis-summary` (`max-height: 160px; overflow-y: auto;`), and `.ff-investor-analysis-list` with safe `overflow-wrap: anywhere; word-break: break-word;`.
  - Converted `.ff-investor-assistant-panel` to `display: flex; flex-direction: column;` with consistent margins on `.ff-investor-chat-history`, `.ff-investor-prompt-row`, and `.ff-investor-chat-form`.
  - Added `.ff-investor-entity-badge`, `.ff-investor-entity-copy` (`flex: 1 1 0; min-width: 0; overflow-wrap: anywhere;`), and `flex: 0 0 auto; white-space: nowrap;` on `.ff-investor-entity-list li > .ff-investor-inline-button`.

---

## 3. Before & After Browser Verification (`http://127.0.0.1:8080`)

| Route | Viewport | Before | After |
|---|---|---|---|
| `/investor/discover` | `1600 × 900` | `cardW: 359`, `h2W: 14`, `h2H: 220`, `overflowX: False` | `cardW: 1120`, `h2W: 114`, `h2H: 20`, `overflowX: False` |
| `/investor/discover` | `1366 × 768` | `cardW: 281`, `h2W: 14`, `h2H: 220`, `overflowX: False` | `cardW: 871`, `h2W: 114`, `h2H: 20`, `overflowX: False` |
| `/investor/discover` | `1920 × 1080` | `cardW: 442`, `h2W: 14`, `h2H: 220`, `overflowX: False` | `cardW: 1354`, `h2W: 114`, `h2H: 20`, `overflowX: False` |
| `/investor/discover` | `390 × 844` | `cardW: 390`, `h2W: 14`, `h2H: 220`, `overflowX: False` | `cardW: 390`, `h2W: 114`, `h2H: 20`, `overflowX: False` |
| `/investor/agents` | `1600 × 900` | `scrollW: 1585`, `overflowX: False` | `scrollW: 1585`, `overflowX: False`, `panelOverlap: False`, `dlClipped: False` |
| `/investor/agents` | `1366 × 768` | `scrollW: 1351`, `overflowX: False` | `scrollW: 1351`, `overflowX: False`, `panelOverlap: False`, `dlClipped: False` |
| `/investor/agents` | `1920 × 1080` | `scrollW: 1920`, `overflowX: False` | `scrollW: 1920`, `overflowX: False`, `panelOverlap: False`, `dlClipped: False` |
| `/investor/agents` | `390 × 844` | `scrollW: 390`, `overflowX: False` | `scrollW: 390`, `overflowX: False`, `panelOverlap: False`, `dlClipped: False` |

- **AI Agents Interaction Check:** Created a completed analysis with a 75-character unbroken filename (`VeryLongStartupPitchDeck_Q4_2026_Financial_Due_Diligence_Report_Final_v2.pdf`) and clicked `Save PDF Report` in the live UI. Verified that the Analysis Result header, summary, Missing Evidence, `Recent Analyses`, and `Saved Reports` (`Download` button) all stayed cleanly within their cards with zero overlap or clipping across all 4 viewports.

---

## 4. Test & Build Results
- **Frontend Unit Tests (`npm --prefix frontend test -- --run`):** **13 test files passed (33 tests passed)**.
- **Frontend Production Build (`npm --prefix frontend run build`):** **Succeeded** (`vite build` in `14.49s`).
- **Docker Frontend Rebuild (`docker compose up -d --build --no-deps frontend`):** **Succeeded** (`finforge-frontend-1` rebuilt and running).
