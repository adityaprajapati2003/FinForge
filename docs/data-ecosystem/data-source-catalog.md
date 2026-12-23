# FinForge — Data Source Catalog

| # | Source Name & Official URL | Category | Live Probe | Licence & Commercial Status | Downloaded File & Count | Notes |
|---|---|---|---|---|---|---|
| 1 | IIT Madras CREST (`https://doms.iitm.ac.in/crest/index.php/data/`) | Indian startups & VC | HTTP 200 | Academic / Portal terms | Not bulk-downloaded | Requires portal registration/review |
| 2 | HF Indian Startup Funding (`https://huggingface.co/datasets/fliarbi/indian-startup-funding`) | Indian funding rounds | HTTP 200 | `cc-by-nc-4.0` (Non-Commercial) | Excluded from commercial import | Kept isolated per CC BY-NC 4.0 rule |
| 3 | HF Global Startup Funding (`https://huggingface.co/datasets/fliarbi/global-startup-funding`) | Global funding rounds | HTTP 200 | `cc-by-nc-4.0` (Non-Commercial) | Excluded from commercial import | Kept isolated per CC BY-NC 4.0 rule |
| 4 | Open Company Datasets (`https://github.com/Busineessfree/open-company-datasets`) | Open company index | HTTP 200 | `NOASSERTION` (3 KB index) | Not imported | Repository is a small link index |
| 5 | Mindcase India Startup Funding (`https://mindcase.co/library/india-startup-funding`) | Indian funding library | HTTP 200 | Proprietary / Web portal | Not scraped | No public bulk download API |
| 6 | India Company Master Data (`https://data.gov.in/catalog/company-master-data`) | Indian MCA companies | HTTP 403 | Government Open Data (API key required) | Not downloaded | Requires `data.gov.in` API key |
| 7 | RBI DBIE (`https://data.rbi.org.in/`) | Indian macro & banking | HTTP 200 | RBI Open Data | Not bulk-downloaded | Portal JS app; use World Bank API for automated macro series |
| 8 | World Bank API (`https://datahelpdesk.worldbank.org/knowledgebase/articles/889392`) | Macroeconomic indicators | HTTP 200 | **CC BY 4.0** (Commercial permitted) | `var/datasets/worldbank_india_macro.json` (45 records) | Automated JSON API, no auth required |
| 9 | SEC EDGAR APIs (`https://www.sec.gov/search-filings/edgar-application-programming-interfaces`) | Public company filings | HTTP 200 | **US Public Domain** (Commercial permitted) | `var/datasets/sec_edgar_companies_sample.json` (50 records) | Requires descriptive `User-Agent` header |
| 10 | FRED API (`https://fred.stlouisfed.org/docs/api/fred/`) | US/Global macro series | Requires API key | FRED Terms | Not downloaded | Requires `FRED_API_KEY` |
| 11 | Kaggle Datasets (`https://www.kaggle.com/datasets`) | ML & financial datasets | Portal | Dataset-specific | Not downloaded | Requires `KAGGLE_USERNAME`/`KAGGLE_KEY` |
| 12 | Hugging Face (`https://huggingface.co/datasets`) | NLP & tabular datasets | HTTP 200 | Dataset-specific | Inspected via API | Licence checked per dataset |
| 13 | UCI ML Repository (`https://archive.ics.uci.edu/`) | ML benchmark datasets | HTTP 200 | Typically CC BY 4.0 | Not required yet | Available for future benchmark tasks |
| 14 | FinGPT (`https://github.com/AI4Finance-Foundation/FinGPT`) | Financial LLM / NLP | HTTP 200 | **MIT** | Evaluated via API | Requires GPU/model weights for local inference |
| 15 | FinBERT (`https://github.com/ProsusAI/finBERT`) | Financial sentiment NLP | HTTP 200 | **Apache-2.0** | Evaluated via API | Requires `transformers` + PyTorch weights |
| 16 | Frankfurter FX API (`https://api.frankfurter.app/latest`) | Live ECB FX rates | HTTP 200 | Open / ECB reference rates | Live cached via `GET /api/v1/currency/rates` | Used for INR -> USD/EUR/GBP display |
