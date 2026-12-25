# X-Data

**English** | [简体中文](README_zh.md)

An open-source global macro and public financial data dashboard by [XeraFun](https://github.com/xerafun), built with [FastAPI](https://fastapi.tiangolo.com/), Vanilla JS/CSS, [ECharts](https://echarts.apache.org/), Redis, and PostgreSQL — aggregating official regulatory, central-bank, and public market feeds.

- **Live Demo**: [https://data.xerafun.com](https://data.xerafun.com)

> For public data visualization, research, and educational purposes only. Nothing on this site constitutes investment advice.

---

## Core Modules

- **Global**: Macroeconomic calendar, normalized global equity indices comparison (with DXY impact banner), 10-year rolling PE valuation thermometer (Nasdaq 100, S&P 500, KRX KOSPI, CSI 300, Hang Seng, Hang Seng Tech, plus CSI Dividend & Consumer in Chinese UI), USD-base major FX rates with 1M relative strength & clickable 5Y history chart modal, and an 8-economy sovereign rate switcher (US, CN, EU, JP, UK, AU, CA, KR policy rates, government bond yields & FOMC dot plot)
- **13F Holdings**: Quarterly U.S. SEC EDGAR `13F-HR` institutional filings aggregator, top institutional overlap breakdown, and normalized comparison against a neutral `5×20%` equal-weight reference model
- **AI Supply Chain**: 7-layer AI supply-chain momentum monitor (`L0` Power & Grid through `L6` China A-Share Core), capital rotation classifier, 5-dimension US vs China benchmark, bubble thermometer, historical cycle mapping, and hyperscaler CapEx barometer
- **Gold & Metals**: Spot and futures quotes, technical heat & multi-factor signals, gold/silver ratio, 10Y Treasury / DXY / US CPI linkages, PBOC and SPDR Gold Trust reserves, plus Official Gold Reserves & Foreign US Treasury Holders (TIC) Top 10
- **QDII** *(Chinese UI mode)*: Categorized cross-border fund overview, estimated premium/discount tracking, subscription status, and disclosed holdings breakdown
- **Internationalization & Color Convention**: Defaults to **English** (`green-up / red-down`) with an extensible navbar globe dropdown (`🌐 EN ▾`) to switch to **Chinese** (`red-up / green-down`, enables the `QDII` tab)

---

## Architecture

```mermaid
graph TD
    Client["Client (Web / Mobile)"] -->|"HTTPS (data.xerafun.com)"| Nginx["Nginx Reverse Proxy"]
    Nginx -->|"Proxy to :8080"| App["FastAPI + Vanilla Web UI"]

    App --> Services["Analytics Modules"]
    Scheduler["Background Scheduler"] -->|"Periodic Warm-up"| Services

    Services <--> Redis["Redis Hot Cache"]
    Services <--> LocalCache["In-Process Fallback Cache"]
    Services <--> Snapshot["Snapshot Persistence Layer"]
    Snapshot --> Postgres["PostgreSQL Database"]
    Snapshot --> LocalJSON["Local JSON Backup"]

    Services -->|"Low-Frequency On-Demand Fetch"| Sources["Public Market & Regulatory Sources"]
    Services -->|"Optional Custom Proxy"| Proxy["HTTP Forward Proxy"]
```

---

## Local Development

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env.local
```

Example `.env.local`:

```env
REDIS_URL="redis://:password@127.0.0.1:6379/0"
DATABASE_URL="postgres://postgres:password@127.0.0.1:5432/xdata"
DEPLOY_SSH_ALIAS="remote-server"

# Local Docker Compose
REDIS_PASSWORD="password"
POSTGRES_PASSWORD="password"
POSTGRES_DB="xdata"

# Optional: Custom HTTP Forward Proxy
CF_WORKER_PROXY_URL="https://your-proxy.example"
CF_WORKER_SECRET_KEY="your-secret-key"
```

Start the server:

```bash
python server.py
# Or with Docker Compose
docker compose --env-file .env.local up -d --build
```

- Dashboard: `http://localhost:8080/`
- API Docs: `http://localhost:8080/docs` (disabled by default; set `DOCS_ENABLED=true` to enable)

---

## Data Rights, License & Compliance

- **License**: Source code is licensed under the [MIT License](LICENSE). Third-party data rights belong exclusively to their respective original publishers — see [NOTICE](NOTICE) for details.
- **Compliance & Disclaimer**: X-Data is an independent open-source financial data visualization and research project. It does not provide securities investment advisory, brokerage, asset management, or financial product distribution services. All data is provided for informational and educational purposes only. Users should independently verify data accuracy and make their own decisions.
- **Rights Inquiries / Takedown Requests**: `hi@xerafun.com`
