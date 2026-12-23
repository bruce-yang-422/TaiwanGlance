<p align="center">
  <img src="icons/app.svg" alt="TaiwanGlance" width="96" height="96">
</p>

<h1 align="center">TaiwanGlance</h1>

<p align="center">
  A personal at-a-glance dashboard for Taiwan — markets, news, and weather on a single screen.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML%2FCSS%2FJS-no%20build-f5b942" alt="No build step">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22+">
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/PWA-ready-5A0FC8?logo=pwa&logoColor=white" alt="PWA">
  <img src="https://img.shields.io/badge/GitHub%20Pages-deployed%20via%20Actions-222?logo=github" alt="GitHub Pages">
  <img src="https://img.shields.io/badge/license-undecided-lightgrey" alt="License undecided">
</p>

<p align="center">
  <a href="README.md">繁體中文</a> ｜ <b>English</b>
</p>

---

## Overview

TaiwanGlance is a personal dashboard that shows only what matters for daily life in Taiwan: your money, your time, and what's happening around you. Glance at it, get the picture, close the tab.

The frontend is plain HTML, CSS, and JavaScript (ES modules) with no bundler. Most official Taiwanese open-data endpoints block cross-origin browser requests, so a Node.js script (`scripts/fetch-data.mjs`) pre-fetches everything on your machine or in GitHub Actions and writes four JSON files — `finance`, `news`, `energy`, and `weather` — which the page then reads.

> [!NOTE]
> The UI is in Traditional Chinese. Section names below are translated for reference.

## Features

- **Market overview** — TAIEX, TPEx index, TAIEX futures (day or night session, labeled with TAIFEX's trading date), USD/TWD with JPY and CNY cross rates, WTI crude, and current weather for the selected district. An intraday TAIEX snapshot is shown separately with its source and delay.
- **Finance**
  - Net buy/sell by the three major institutional investor groups (TWSE and TPEx).
  - Market thermometer: advance/decline bar, limit-up/limit-down counts, turnover vs. the 20-day average, plus a one-line plain-language reading.
  - Futures: front-month day and night sessions for TAIEX (TX), Electronics (TE), and Finance (TF) futures; foreign investors' net open interest in TAIEX futures; put/call open-interest ratio.
  - Global links (optional): TSMC ADR (TSM), NVIDIA (NVDA), and the semiconductor ETF (SOXX) via Finnhub; the US 10-year Treasury yield and the broad US dollar index via FRED.
- **Watchlist** — 22 tickers across five themed groups (exports & AI, manufacturing cycle, trade & logistics, domestic consumption & inflation, risk appetite). Add or remove tickers from the list stored in `localStorage`. With Fugle enabled, the dashboard requests intraday snapshots for the listed stocks and ETFs and shows each trade time. It keeps the latest published close when a newer quote is unavailable.
- **News** — Headlines from Central News Agency (CNA) RSS feeds (politics, world, society, business) and Public Television Service (PTS). Items are de-duplicated across categories, gossip and lottery results are filtered out, and world news is kept only when it matches a keyword list. Each item is tagged when it mentions a watchlist company, a policy term (tariffs, rate moves, export controls), or a local area. Only titles, summaries, and timestamps are shown, linking back to the original article.
- **Energy & commodities** — 30-day trends for WTI, Dubai, and Brent crude; sparklines for gold, copper, natural gas, wheat, soybeans, and corn; CPC retail fuel prices; Taipower's operating reserve margin; and a plain-language summary.
- **Weather** — Switch between Taishan and Luzhou districts in New Taipei City. Shows current conditions, an hourly temperature curve, a 7-day forecast with rain probability and UV index, AQI (PM2.5/PM10), and M3.5+ earthquakes near Taiwan over the past 7 days.
- **Live traffic cameras** — HLS streams from three New Taipei CCTV cameras (Taishan, Wugu, Luzhou). Streams connect only once scrolled into view and can be enlarged.
- **Tear-off calendar** — Large date, weekday, Chinese lunar date (mapped to Chinese names in code rather than relying on each platform's `Intl` output), solar term, and a mini month view.
- **AI briefing (optional, off by default)** — A plain-language summary of the day's market, energy, and news data, with gains in red and losses in green (Taiwan's convention). It never gives investment advice or predicts price moves. On weekdays from 09:00 to 13:30 it switches to a midday edition.
- **Settings backup** — Export or import settings and the watchlist as JSON, optionally including API keys.
- **PWA** — Use **安裝 App** (Install App) to add the dashboard to your desktop or home screen, or use Safari’s Share menu on iOS. The dashboard fetches current data when online and retains the last successful finance, news, energy, and weather downloads for offline viewing. Live cameras and API access require a connection. Select **套用新版** (Apply Update) when an update is ready. Light and dark themes follow the system setting.

## Architecture

```mermaid
flowchart LR
  subgraph Sources["Public data sources"]
    S1["TWSE / TPEx / TAIFEX"]
    S2["CNA RSS / PTS"]
    S3["Energy Administration / CPC / Taipower / Yahoo Finance"]
    S4["Central Weather Administration / Open-Meteo / USGS"]
  end

  F["scripts/fetch-data.mjs"]
  S1 & S2 & S3 & S4 --> F
  F -- "local run" --> L["data/local/*.json"]
  F -- "--pages (GitHub Actions)" --> D["dist/data/*.json"]

  L --> SL["scripts/serve-local.mjs<br/>127.0.0.1:5501"]
  D --> GP["GitHub Pages"]
  SL --> B["Browser (index.html + js/)"]
  GP --> B

  B -. "optional: user-supplied keys" .-> X["AI providers / CWA API / Fugle / Finnhub"]
  SL -. "/api/guide, /api/market-data<br/>using local environment variables" .-> X
```

On `localhost` or `127.0.0.1`, the page reads `data/local/*.json` first and falls back to `data/*.json` (the snapshot committed to the repo). On any other host it reads `data/*.json` directly. Data is re-read on open only if the last read is more than 30 minutes old, then hourly after that — there's no high-frequency polling.

### Local mode vs. Pages mode

| | Local (`node scripts/fetch-data.mjs`) | Pages (`--pages`) |
| --- | --- | --- |
| Output directory | `data/local/` | `dist/data/` |
| Reads `TaiwanGlance.env` and `.env` | Yes | No |
| USD/TWD | ExchangeRate-API (with JPY and CNY) | Central Bank of the ROC closing rate |
| TWSE institutional flows (BFI82U) | Yes | Skipped |
| Intraday snapshot (MIS, falling back to Yahoo) | Yes | Skipped |
| Commodity futures (Yahoo Finance) | Yes | Skipped |
| PTS news | Yes | Skipped |
| CWA hourly forecast API | Used when `CWA_API_KEY` is set | Not used; parses the public CWA forecast pages instead |

If certain fields fail to fetch (TPEx index, TPEx quotes, TPEx institutional flows, Taipower reserve margin), the previous snapshot is reused and the UI marks it as carried over. In Pages mode, the script first tries the data already published on the live site.

## Project structure

```text
TaiwanGlance/
├── index.html                  # Page layout, settings dialog, sources footer
├── css/style.css               # Styles (light/dark follows the system)
├── js/
│   ├── app.js                  # Entry point: data loading, refresh cadence, settings, backup
│   ├── finance.js              # Overview, institutional flows, thermometer, futures, watchlist, energy
│   ├── news.js                 # News panel and keyword tags
│   ├── weather.js              # Weather, AQI, earthquakes
│   ├── weather-chart.js        # Hourly temperature chart
│   ├── calendar.js             # Tear-off calendar and lunar date mapping
│   ├── cameras.js              # Traffic CCTV player (hls.js)
│   ├── guide.js                # AI briefing
│   ├── ai-providers.mjs        # AI providers and models (shared by browser and local server)
│   ├── market-providers.mjs    # Fugle / Finnhub / FRED clients
│   ├── market-data.js          # Market data API settings and loading
│   ├── cwa-weather.mjs         # Weather districts and CWA OpenData client
│   ├── preferences.mjs         # Settings storage, export, import
│   ├── watchlist.mjs           # Watchlist groups
│   ├── market-time.js          # Trading-day and data-date labels
│   └── util.js                 # Number formatting, SVG charts
├── scripts/
│   ├── fetch-data.mjs          # Data pre-fetcher (zero dependencies)
│   ├── market-reports.mjs      # TWSE / TAIFEX report parsers
│   ├── cwa-weather.mjs         # Parser for the public CWA forecast pages
│   ├── serve-local.mjs         # Local preview server and API proxy
│   └── local-env.mjs           # Local environment file loader
├── data/                       # Committed data snapshot; local output goes to data/local/
├── .github/workflows/update-data.yml  # Hourly fetch and Pages deploy
├── .env.example                # Environment variable template
├── manifest.webmanifest        # PWA manifest
├── sw.js                       # Service worker
└── icons/                      # App and interface icons
```

## Getting started

### Prerequisites

- Node.js 22 or later to load local environment files. GitHub Actions also uses Node 22.
- No `npm install` — the project has no package dependencies.

### Run locally

```bash
# 1. (Optional) Create your env file and add API keys
cp .env.example .env

# 2. Fetch data into data/local/
node scripts/fetch-data.mjs

# 3. Start the local preview server (port 5501 by default)
node scripts/serve-local.mjs
```

Open <http://127.0.0.1:5501/index.html>. If VS Code Live Server is already running on port 5501, stop it first. You can pass a different port as the first argument, for example `node scripts/serve-local.mjs 8080`.

> [!NOTE]
> Use `serve-local.mjs` for preview. It binds only to `127.0.0.1` and serves only site files on its allowlist.

## Configuration

### Environment variables (`TaiwanGlance.env` and `.env`)

Local scripts read the optional `TaiwanGlance.env` and `.env` files from the project root. Existing process variables take priority, followed by `TaiwanGlance.env` and then `.env`. `fetch-data.mjs` uses `CWA_API_KEY`, and `serve-local.mjs` uses the other keys to call APIs on the browser's behalf. Restart the preview server after editing either file.

A key icon marks data retrieved through an authenticated API. An adjacent `.env` icon appears when the key came from a local environment file. The local preview prefers environment-file keys for supported AI and market providers. Weather prefers any still-current hourly forecast retrieved with an environment-file key by `node scripts/fetch-data.mjs`.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | AI briefing via OpenAI |
| `GEMINI_API_KEY` | AI briefing via Google Gemini |
| `ANTHROPIC_API_KEY` | AI briefing via Anthropic Claude |
| `ANTHROPIC_WORKSPACE_ID` | Workspace ID for organization-wide Claude keys (optional) |
| `CWA_API_KEY` | Central Weather Administration open-data key for Taishan/Luzhou hourly forecasts (format `CWA-…`) |
| `FUGLE_API_KEY` | Fugle market data API, for watchlist quotes |
| `FINNHUB_API_KEY` | Finnhub, for TSM / NVDA / SOXX quotes |
| `FRED_API_KEY` | FRED, for the US 10-year yield and broad dollar index (32 lowercase alphanumeric characters) |

### In-app settings

Click **設定** (Settings) in the top-right corner. Everything is stored in this device's `localStorage` only.

- **AI briefing** — toggle, provider, API key, model, and an optional Workspace ID for Claude.
- **Weather** — default district and CWA key. With a key set, the browser calls the CWA hourly forecast API directly.
- **Market data APIs** — enable Fugle, Finnhub, and FRED individually and enter tokens. In local preview, tokens from environment files take priority. FRED works through the local preview server.
- **Settings backup** — export or import `taiwanglance-settings.json`. If you include API keys, they're saved in the file as plain text.

### AI briefing

| Provider | Default (low-cost) model | Advanced model |
| --- | --- | --- |
| OpenAI | `gpt-6-luna` | `gpt-6.1-terra` |
| Google Gemini | `gemini-3.5-flash-lite` | `gemini-3.8-flash` |
| Anthropic Claude | `claude-haiku-5-5` | `claude-sonnet-5-6` |
| Custom (OpenAI-compatible) | Your own endpoint and model ID | — |

How a briefing is generated:

```mermaid
flowchart TD
  A["AI briefing enabled"] --> B{"Attempted in the last 10 minutes?"}
  B -- Yes --> C["Show cached briefing"]
  B -- No --> F{"Key available for local preview?"}
  F -- Yes --> G["POST /api/guide<br/>serve-local.mjs calls the provider"]
  F -- No --> D{"API key in browser settings?"}
  D -- Yes --> E["Browser calls the AI provider directly"]
  D -- No --> H["Prompt to add an API key in settings"]
  E & G --> I["Save to localStorage and render<br/>midday edition on weekdays 09:00–13:30"]
```

The cached briefing is shared across tabs. After an hour of inactivity, the next interaction re-reads the data and refreshes the briefing.

## Deploying to GitHub Pages

`.github/workflows/update-data.yml` runs `node scripts/fetch-data.mjs --pages`, bundles the site files with `dist/data/`, and publishes them with `actions/deploy-pages`. It runs:

- Every hour at minute 5 (`cron: '5 * * * *'`).
- On pushes to the default branch that touch site files (`scripts/`, `js/`, `css/`, `index.html`, and so on).
- Manually via **Run workflow** on the Actions tab.

```mermaid
sequenceDiagram
  participant T as Schedule / push / manual
  participant B as build job
  participant D as deploy job
  participant P as GitHub Pages
  T->>B: Trigger workflow
  B->>B: node scripts/fetch-data.mjs --pages
  B->>B: Copy site files into dist/
  B->>D: Upload Pages artifact
  D->>P: actions/deploy-pages
```

To set it up:

1. Push the repository to GitHub.
2. Go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Make sure the workflow is enabled on the Actions tab, and optionally run it once by hand to verify.

The workflow only needs `contents: read`; data is never committed back to the repo. The site's **手動更新** (Manual update) link opens this workflow's page.

> [!IMPORTANT]
> Pages mode reads no secrets. Visitors must enter their own keys in the in-app settings to use the AI briefing or market data APIs, and FRED isn't available on the public site.

## Data sources

| Data | Source |
| --- | --- |
| TAIEX, TWSE closing prices, market breadth, margin trading, institutional flows | Taiwan Stock Exchange (TWSE) OpenAPI and reports |
| TPEx index, TPEx closing prices, TPEx institutional flows | Taipei Exchange (TPEx) OpenAPI |
| Futures quotes, foreign futures positions, put/call ratio | Taiwan Futures Exchange (TAIFEX) OpenAPI and reports |
| Intraday snapshot | TWSE Market Information System (MIS); falls back to Yahoo Finance (about 15–20 min delayed) |
| USD/TWD | ExchangeRate-API (local), Central Bank of the ROC (Pages) |
| International crude oil | Energy Administration, Ministry of Economic Affairs (data.gov.tw dataset 6029) |
| Commodity futures | Yahoo Finance daily futures data |
| Retail fuel prices, operating reserve margin | CPC Corporation and Taipower open data |
| News | CNA RSS, PTS News |
| Weather forecasts | CWA township forecast pages, CWA OpenData F-D0047-069 |
| Air quality | Open-Meteo Air Quality (CAMS, CC BY 4.0) |
| Earthquakes | US Geological Survey (USGS) |
| Traffic cameras | New Taipei City Transportation Department |
| Global links (optional) | Fugle, Finnhub, FRED |

Links to every source are listed in the page footer; optional sources that aren't in use are hidden automatically. All figures are for reference only and do not constitute investment advice.

## Known limitations

- Most official open data is published after the close, so the index and stock prices shown during trading hours are from the latest trading day. The intraday snapshot is shown separately with its source and delay.
- When TWSE's breadth statistics are unavailable, limit-up/limit-down counts are estimated from moves of ±9.5% or more, and the UI says so.
- Solar terms come from an approximate lookup table and may be off by a day.
- World news is filtered by keywords, so some stories may be missed or misclassified.
- Tickers added to the watchlist that aren't in the pre-fetched TWSE/TPEx closing data (for example, emerging-market stocks) show "—" for price.

## License

A license hasn't been chosen yet; until then, all rights are reserved. See [LICENSE](LICENSE). Third-party data is subject to each source's own terms.
