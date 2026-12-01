# Quantora — Quantitative Intelligence

AI-powered business intelligence for entrepreneurs and small businesses. Quantora turns raw sales data and business ideas into health scores, risks, forecasts and a prioritised action plan — and explains every number in plain language.

| Module | What it does | Where |
|---|---|---|
| **1. New Business Analysis** | Feasibility score, market data (World Bank), location & nearby-competitor analysis (OpenStreetMap), pricing intelligence, break-even, ROI, payback and 3 cash-flow scenarios, risk register, recommendations | `/idea-flow` → `/ideas/:id` |
| **2. Existing Business Growth & Optimization** | Explainable health score, risk register, sales / product / inventory / marketing / customer / expense analysis, ROI & break-even, forecasts, comparisons, prioritised action plan, and the **Business check-up** (existing_business_analysis Modules 3-9: revenue, retention, marketing, products, operational efficiency, financial health, recommendation engine) | `/growth` |
| **3. Data Analytics & Visualization** | Upload CSV / TSV / Excel (multi-sheet) / JSON, or a ZIP of these (Windows-1252 text and US/European date orders are detected) → data-quality report, auto KPIs, interactive charts, margins, forecasts, STL trend decomposition, anomaly detection, filters | `/analytics/ml` |
| **AI Business Analyst** | Chat that answers from your analysed data, tagging each answer as *data*, *prediction* or *estimate* — full page plus a floating "Ask Quantora AI" panel on every page | `/ai-doctor` |
| **Reports** | Printable / PDF reports generated from the latest analysis (business performance, risk & action plan, customers, data analytics, check-up) plus saved feasibility reports | `/reports` |
| **Goals** | Targets for monthly revenue, margin, customers, repeat rate, AOV or health score, tracked against each analysis; revenue goals are checked against the forecast | `/goals` |

## Architecture

```
frontend/  Next.js 16 + React 19 + Recharts          :3000
backend/   Express + Sequelize (PostgreSQL) + JWT    :5001
ml_service/ FastAPI + pandas / scikit-learn / statsmodels  :8001
   engine/      unified analysis engine (canonical schema → sections → advisor)
   pipelines/   existing_business_analysis (Modules 1-9) + quantora_dashboard (Modules 1-9)
Smart-Business-Dashboard/  legacy dashboard modules still used by /process
```

Uploads are normalised into `business_records` (deduplicated, so re-uploading overlapping exports updates rather than duplicates). Each analysis runs on the full accumulated history; Excel workbooks also contribute their Expenses, Marketing and Products sheets.

### Models used (and why)
- **Forecasting** — linear trend, damped Holt, Holt-Winters and seasonal-naive are compared on a hold-out backtest; the lowest-error model is used and its MAPE and an ~80% interval are shown.
- **Anomaly detection** — Isolation Forest (quantora_dashboard Module 5).
- **Trend & seasonality** — STL decomposition (Module 4).
- **Customer segmentation** — RFM scoring.
- **Cross-sell** — market-basket co-occurrence with lift.
- **Health / risk / feasibility scores** — transparent weighted rules; every component and weight is shown in the UI.

## Run locally

Requirements: Node 20+, Python 3.10+, PostgreSQL 14+.

```bash
# 1) ML service
cd ml_service && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --port 8001

# 2) Backend
cd backend && cp .env.example .env   # set DB_* and JWT secrets
npm ci && npm run dev               # creates tables on first start

# 3) Frontend
cd frontend && cp .env.example .env.local && npm ci && npm run dev
```

Open http://localhost:3000, sign up, add a business, and upload one of the files in `sample_data/`.

Optional: set `ANTHROPIC_API_KEY` (or `GROQ_API_KEY`) in `backend/.env` to have the assistant phrase its data-grounded answers in natural language; without a key it answers directly from the analysis. Set `SMTP_*` to email password-reset links (in development the link is returned by the API).

## Tests

```bash
cd ml_service && .venv/bin/pip install -r requirements-dev.txt && .venv/bin/python -m pytest -q tests
cd backend && npm test
cd frontend && npm run lint && npm run build
```

CI (`.github/workflows/ci.yml`) runs all three on every pull request.

## Data sources & honesty rules
- World Bank Open Data API and OpenStreetMap (Overpass / Nominatim) are queried live where available; responses carry their source and year.
- Industry benchmarks are labelled as assumptions. Google Trends has no official API and is linked, not scraped.
- Forecasts are labelled predictions with backtest error and limitations; impact figures are labelled estimates with their assumption.
