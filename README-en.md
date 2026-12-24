<p align="center">
  <img src="icons/logo.svg" alt="TaiwanGlance" width="96" height="96">
</p>

<h1 align="center">TaiwanGlance</h1>

<p align="center">
  A personal at-a-glance dashboard for Taiwan — markets, news, energy, weather, and live traffic on a single screen.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML%2FCSS%2FJS-no%20build-f5b942" alt="No build step">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22+">
  <img src="https://img.shields.io/badge/npm%20dependencies-0-brightgreen" alt="Zero dependencies">
  <img src="https://img.shields.io/badge/PWA-offline%20ready-5A0FC8?logo=pwa&logoColor=white" alt="PWA">
  <img src="https://img.shields.io/badge/GitHub%20Pages-Actions%20deploy-222?logo=github" alt="GitHub Pages">
  <img src="https://img.shields.io/badge/license-undecided-lightgrey" alt="License undecided">
</p>

<p align="center">
  <a href="README.md">繁體中文</a> ｜ <b>English</b>
</p>

---

## Overview

TaiwanGlance is a lightweight personal situation dashboard built around daily life and markets in Taiwan. Open it, scan what affects your finances, schedule, and commute, and close the tab — no real-time noise or high-frequency polling.

The frontend uses plain HTML, CSS, and native ES modules with no build step and no npm dependencies. Because most Taiwanese government and exchange open-data endpoints block cross-origin browser requests (CORS), a zero-dependency Node.js script (`scripts/fetch-data.mjs`) runs locally or in GitHub Actions to pre-fetch and normalize four JSON files (`finance.json`, `news.json`, `energy.json`, and `weather.json`) that the static frontend consumes.

> [!NOTE]
> The application interface is written in Traditional Chinese. English section labels below are translated for reference.

## Key Features

- **Market Overview** — TAIEX, TPEx index, front-month TAIEX futures (day or night session, labeled with TAIFEX's official trading date), USD/TWD (with JPY and CNY cross rates in local mode), WTI crude, and current weather for the selected district. Local mode also displays an intraday TAIEX snapshot with its source and delay.
- **Finance & Market Breadth**
  - **Institutional Flows**: Net buy/sell totals (in NT$100M) for foreign investors, investment trusts, and dealers across TWSE and TPEx, automatically summed when trading dates match, plus listed margin and short-sale balances. Public Pages displays TPEx open data with a direct link to TWSE's official table.
  - **Market Thermometer**: Advance/decline breadth bar, limit-up/limit-down counts, turnover ratio vs. the 20-day average, 0050 vs. 0051 return spread (large-cap vs. mid-cap leadership), foreign investors' TAIEX futures net open interest, put/call open-interest ratio, night-futures-to-spot closing spread, USD/TWD, and margin change.
  - **Futures**: Front-month day and night quotes for TAIEX (TX), Electronics (TE), and Finance (TF) futures alongside foreign futures positioning and put/call ratios.
  - **Global Links (Optional)**: TSMC ADR (`TSM`), NVIDIA (`NVDA`), and the semiconductor ETF (`SOXX`) via Finnhub; US 10-year Treasury yield (`DGS10`) and broad US dollar index (`DTWEXBGS`) via FRED in local preview.
  - Wide viewports (`min-width: 1500px` and `min-aspect-ratio: 3/2`) automatically expand into a three-column dashboard, with news spanning two columns as a three-column card grid.
- **Watchlist** — 22 default tickers organized into 5 macro themes (Exports & AI Engine, Manufacturing Cycle, Trade & Logistics, Domestic Consumption & Inflation, Capital & Risk Appetite), with per-group average returns. Toggle edit mode via the header icon button to add or remove tickers stored in `localStorage`. When Fugle is enabled, the app fetches intraday snapshots for up to 60 watchlist symbols with trade timestamps, falling back to official closing prices when no newer quote is available. Each ticker also shows its 7-day and 30-day change (exchange closing prices, not adjusted for dividends).
- **Curated News** — Central News Agency (CNA) RSS feeds (Politics, World, Society & Lifestyle, Business including Technology) plus The Reporter (in-depth tab; CC BY-NC-ND 3.0 TW, titles and links only, excluded from AI briefings and exports). Local mode adds Public Television Service (PTS). Similar headlines from different outlets are merged. Articles are deduplicated across categories by normalized URL, gossip and lottery draws are filtered out, and World headlines are kept only when matching curated keywords. Stories are automatically tagged for watched tickers, policy terms (export controls, rate hikes/cuts, tariffs), and local areas (Taishan, Wugu). Each tab shows 9 items by default with an expandable overflow list linking back to the source.
- **Energy & Commodities** — 30-day multi-line chart for WTI, Brent, and Dubai crude oil (with FRED enabled locally, WTI and Brent prefer EIA spot prices fetched hourly with the other FRED indicators; Dubai stays with Taiwan's Energy Administration); CPC retail gasoline and diesel prices; and Taipower's estimated operating reserve margin indicator. Local mode also renders 30-day commodity futures sparklines (gold, copper, natural gas, wheat, soybeans, corn) and highlights the largest mover (public Pages shows World Bank monthly averages with 12-month sparklines instead). When AI briefings are enabled, the energy section is mirrored inside a collapsible panel here.
- **Recycled Materials** — Supplementary economic indicators, queried once a day: month-over-month and year-over-year changes in US scrap producer price indexes for corrugated paper, copper, iron and steel, stainless steel, and aluminum (BLS `WPU091203`, `WPU102301`, `WPU1012`, `WPU101212`, `WPU102302`; no key needed). Local mode adds Da Fon's daily recycling prices (the latest 40 days are accumulated to show changes) and Feng Hsin Steel's weekly scrap purchase price (compiled by Juyi Steel). The US indexes are not Taiwanese recycling prices. Da Fon states that its prices may not be systematically extracted or republished without authorization, so they stay on the local machine and the public site only links to them.
- **Weather & Environment** — Switch between Taishan, Wugu, and Luzhou districts in New Taipei City. Displays current conditions, apparent temperature, humidity, sunrise/sunset, UV index, 3-hour precipitation probability bars (when CWA OpenData hourly data is available, otherwise falling back to daytime probability), observed rainfall (querying CWA rain stations `C1AI60`/`C0AD30` for 1h/3h/24h totals via `/api/weather-rain` in local mode, or falling back to township 1h observations), a 12-hour temperature and feels-like curve, a 7-day forecast, Air Quality (US AQI, PM2.5, PM10), and M3.5+ earthquakes near Taiwan over the past 7 days.
- **Live Traffic Cameras** — Three New Taipei City CCTV HLS streams (Taishan, Wugu, Luzhou). Streams connect lazily via `IntersectionObserver` when scrolled into view (or only on manual click if `prefers-reduced-motion` is enabled) and support reload and enlarged modal viewing.
- **Tear-Off Calendar** — Gregorian date, ROC year, weekday, Chinese lunar date (mapped in code to stems, branches, and Chinese numerals to avoid inconsistent mobile `Intl` output), solar terms, and a compact monthly calendar.
- **AI Briefing (Optional, Off by Default)** — Generates a plain-language briefing from the day's market, energy, and news data alongside the five-group watchlist comparison bar chart, published night futures note, and 95-octane fuel price reminder. Uses Taiwan's color convention (red up, green down) and strictly avoids investment advice or predictions. Switches automatically to a midday edition on weekdays between 09:00 and 13:30 (Asia/Taipei).
- **Data Export** — The **匯出** (Export) button copies or downloads the dashboard data by section (market, watchlist, energy, news, weather). **AI 語音報告** adds a prompt for turning the data into a spoken briefing with ChatGPT or another LLM; Both include 7-day and 30-day trends for every watchlist ticker; **Excel（CSV）** also includes daily closes and volumes and pastes straight into spreadsheet columns; JSON is also available. Exports never contain API keys, and nothing is sent to external services automatically.
- **Settings Backup** — Export or import preferences and the watchlist as `taiwanglance-settings.json`, with an opt-in checkbox to include API keys.
- **PWA & Offline Support** — Installable to desktop or home screen via the **安裝 App** button (with Safari Add-to-Home-Screen / Add-to-Dock guidance on Apple platforms). `sw.js` caches the app shell, while `js/pwa.js` caches the latest valid JSON datasets in Cache Storage for offline viewing. When a new deployment is ready, an **套用新版** button prompts reload. Light and dark themes follow the OS preference.

## Architecture & Data Flow

```mermaid
flowchart LR
  subgraph Sources["Public Data Sources"]
    S1["TWSE / TPEx / TAIFEX"]
    S2["CNA RSS / PTS News"]
    S3["Energy Admin / CPC / Taipower / Yahoo Finance"]
    S4["CWA / Open-Meteo / USGS"]
  end

  F["scripts/fetch-data.mjs"]
  S1 & S2 & S3 & S4 --> F
  F -- "local run" --> L["data/local/*.json"]
  F -- "--pages (GitHub Actions)" --> D["dist/data/*.json"]

  L --> SL["scripts/serve-local.mjs<br/>127.0.0.1:5501"]
  D --> GP["GitHub Pages"]
  SL --> B["Browser (index.html + js/)"]
  GP --> B

  B -. "optional: user-entered keys" .-> X["AI Providers / CWA F-D0047-069 / Fugle / Finnhub"]
  SL -. "POST /api/guide, /api/market-data<br/>using local env keys" .-> X
  SL -. "POST /api/weather-rain<br/>using CWA_API_KEY" .-> R["CWA Rain Stations O-A0002-001"]
  SL -. "POST /api/market-data<br/>using FRED_API_KEY" .-> FR["FRED API (local only)"]
```

When served from `localhost`, `127.0.0.1`, or `[::1]`, the frontend reads `data/local/*.json` first and falls back to the committed `data/*.json` baseline. On any other host it fetches `data/*.json` directly. Automatic reloads are throttled to at most once every 30 minutes on page focus/open and once per hour in the background, with a manual refresh button in the header.

### Local Mode vs. GitHub Pages Mode

| Capability | Local (`node scripts/fetch-data.mjs`) | Pages (`node scripts/fetch-data.mjs --pages`) |
| --- | --- | --- |
| Output directory | `data/local/` | `dist/data/` |
| Reads `TaiwanGlance.env` / `.env` | Yes | No |
| USD/TWD exchange rate | ExchangeRate-API (with JPY & CNY crosses) | Central Bank of the ROC closing rate |
| TWSE institutional flows (`BFI82U`) | Included | Skipped (UI links to TWSE table) |
| Intraday snapshot (MIS → Yahoo fallback) | Included | Skipped |
| Commodity futures (Yahoo Finance) | Included | Skipped (UI links to Yahoo Finance) |
| PTS news | Included | Skipped |
| CWA hourly API (`F-D0047-069`) | Used if `CWA_API_KEY` is set; falls back to public pages | Disabled; parses public CWA township pages |
| Station rainfall (`O-A0002-001`) | Served via local `serve-local.mjs` | Unavailable; shows township 1h reading |
| FRED Treasury & USD index | Served via local `serve-local.mjs` | Unavailable (local preview only) |

If resilient fields fail to fetch (TPEx index, TPEx closing quotes, TPEx institutional flows, or Taipower reserve margin), `fetch-data.mjs` carries over the last known good data with its original timestamp and flags it in the UI. In Pages mode, the script first tries to read the previously published site's JSON before falling back to the repository snapshot.

## Project Structure

```text
TaiwanGlance/
├── index.html                        # App shell, settings dialog, dynamic sources footer
├── css/
│   └── style.css                     # Responsive layout and system dark/light styling
├── js/
│   ├── app.js                        # Entry point: refresh cadence, 3-col layout, settings & backup
│   ├── pwa.js                        # PWA install flow, offline JSON snapshot cache, SW updates
│   ├── finance.js                    # Overview, institutional flows, thermometer, futures, watchlist, energy
│   ├── news.js                       # News tabs, overflow disclosure, and keyword tagging
│   ├── weather.js                    # Weather panel, rain probability, observed rain, AQI, earthquakes
│   ├── weather-chart.js              # 12-hour temperature & apparent temperature SVG chart
│   ├── calendar.js                   # Tear-off calendar, lunar mapping, solar terms
│   ├── cameras.js                    # Lazy-loaded HLS CCTV player (hls.js) and modal dialog
│   ├── guide.js                      # AI briefing pipeline, 5-group comparison, highlight styling
│   ├── ai-providers.mjs              # AI provider configs and payload builders (browser + server)
│   ├── market-providers.mjs          # Fugle, Finnhub, and FRED clients
│   ├── market-data.js                # Market API settings UI and fetch scheduler
│   ├── cwa-weather.mjs               # District definitions, CWA OpenData hourly & rainfall clients
│   ├── preferences.mjs               # Settings persistence, schema validation, JSON import/export
│   ├── watchlist.mjs                 # Default watchlist groups and localStorage helpers
│   ├── open-data.mjs                 # Keyless browser-direct sources: Open-Meteo, USGS, TWSE index fallback
│   ├── scrap.mjs                     # Recycled-material indicator definitions and rendering
│   ├── stock-history.mjs             # Daily close parsing and 7/30-day trend calculation
│   ├── export-data.mjs               # Export records plus CSV, JSON, and AI voice-briefing formats
│   ├── export-dialog.js              # Export dialog, clipboard, and file downloads
│   ├── market-time.js                # Trading-day helpers and data-age badges
│   └── util.js                       # Number formatting, API source badges, SVG charts
├── scripts/
│   ├── fetch-data.mjs                # Zero-dependency data pre-fetcher
│   ├── commodity-reports.mjs         # World Bank monthly prices, BLS scrap indexes, Feng Hsin and Da Fon prices; once a day
│   ├── market-reports.mjs            # Parsers for TWSE and TAIFEX reports
│   ├── cwa-weather.mjs               # Parser for public CWA township forecast pages
│   ├── serve-local.mjs               # Loopback static server and local API proxy (127.0.0.1)
│   └── local-env.mjs                 # Loader for TaiwanGlance.env and .env
├── data/                             # Committed baseline snapshots (local fetches write to data/local/)
├── icons/                            # PWA icons, weather symbols, and UI SVG icons
├── .github/workflows/update-data.yml # Hourly fetch and GitHub Pages deployment workflow
├── .env.example                      # Local environment variable template
├── manifest.webmanifest              # Web App Manifest
├── sw.js                             # Service Worker for app-shell caching
└── LICENSE                           # Licensing notice
```

## Getting Started

### Prerequisites

- **Node.js 22+**: Required for built-in environment file loading (`process.loadEnvFile`) and matches the GitHub Actions runtime.
- **No installation required**: There is no `package.json` and zero npm packages to install.

### Run Locally

```bash
# 1. (Optional) Copy the env template and add your API keys
cp .env.example .env

# 2. Pre-fetch fresh datasets into data/local/
node scripts/fetch-data.mjs

# 3. Start the local preview server (defaults to port 5501)
node scripts/serve-local.mjs
```

Open <http://127.0.0.1:5501/index.html>. To use another port, pass it as the first argument:

```bash
node scripts/serve-local.mjs 8080
```

> [!NOTE]
> If VS Code Live Server is running on port `5501`, stop it first and preview through `serve-local.mjs` instead. The server binds strictly to `127.0.0.1` and serves only allowlisted site assets so local `.env` files are never exposed.

## Configuration

### Local Environment Files (`TaiwanGlance.env` and `.env`)

Local scripts load optional `TaiwanGlance.env` and `.env` files from the repository root (both are gitignored). Precedence for duplicate keys is: **existing process environment → `TaiwanGlance.env` → `.env`**.

- `fetch-data.mjs` uses `CWA_API_KEY`.
- `serve-local.mjs` proxies AI, market data, and rainfall station requests using the remaining keys so secrets stay out of browser storage. Restart `serve-local.mjs` after editing either file.
- Data fetched via an authenticated API displays a key icon; an adjacent `.env` icon indicates the key came from a local environment file. Local preview prioritizes environment-file keys for supported AI and market providers, and weather prefers any non-stale hourly forecast fetched with an environment-file key by `fetch-data.mjs`.

| Variable | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | AI briefing via OpenAI |
| `GEMINI_API_KEY` | AI briefing via Google Gemini |
| `ANTHROPIC_API_KEY` | AI briefing via Anthropic Claude |
| `ANTHROPIC_WORKSPACE_ID` | Optional Workspace ID for organization-scoped Claude keys |
| `CWA_API_KEY` | CWA OpenData key (`CWA-…`) for Taishan/Wugu/Luzhou hourly forecasts and local rain station observations |
| `FUGLE_API_KEY` | Fugle market data token for watchlist intraday snapshots (up to 60 symbols) |
| `FINNHUB_API_KEY` | Finnhub token for `TSM`, `NVDA`, and `SOXX` quotes |
| `FRED_API_KEY` | FRED API v1 key (32 lowercase alphanumeric chars) for `DGS10`, `DTWEXBGS`, `DCOILWTICO`, and `DCOILBRENTEU` (local preview only) |

### In-App Settings

Click **設定** (Settings) in the top-right corner. All values are stored locally in the browser's `localStorage`:

- **AI Briefing** — Enable/disable toggle, provider, endpoint, API key, preset or custom model ID, and optional Claude Workspace ID.
- **Weather** — Default district (Taishan, Wugu, or Luzhou) and CWA key (when set, the browser calls the CWA hourly forecast API directly).
- **Market Data APIs** — Individual toggles and tokens for Fugle, Finnhub, and FRED (local preview prefers environment-file tokens; FRED requires the local preview server).
- **Settings Backup** — Export or import `taiwanglance-settings.json`. Enabling **Include API keys** writes keys in plain text; handle exported files carefully.

### AI Briefing Models & Flow

| Provider | Default (Low-Cost) Model | Advanced Model |
| --- | --- | --- |
| OpenAI | `gpt-6-luna` | `gpt-6.1-terra` |
| Google Gemini | `gemini-3.5-flash-lite` | `gemini-3.8-flash` |
| Anthropic Claude | `claude-haiku-5-5` | `claude-sonnet-5-6` |
| Custom (OpenAI-compatible) | User-specified endpoint and model ID | — |

```mermaid
flowchart TD
  A["AI briefing enabled"] --> B{"Attempted within the<br/>10-minute cooldown?"}
  B -- Yes --> C["Render cached briefing from localStorage"]
  B -- No --> D{"Key available on local server?<br/>(GET /api/guide)"}
  D -- Yes --> E["POST /api/guide<br/>proxied by serve-local.mjs"]
  D -- No --> F{"API key saved in browser settings?"}
  F -- Yes --> G["Browser calls AI provider directly"]
  F -- No --> H["Prompt user to configure an API key"]
  E & G --> I["Cache in localStorage & render<br/>midday edition on weekdays 09:00–13:30"]
```

Briefing cache and cooldown timestamps are shared across browser tabs via `localStorage` (`tg-guide-cache-v1`) and coordinated with the Web Locks API. Returning after an hour of inactivity triggers a fresh data load and briefing update.

## Deploying to GitHub Pages

[`.github/workflows/update-data.yml`](.github/workflows/update-data.yml) fetches public data, assembles the site into `dist/`, and publishes via `actions/deploy-pages`. It triggers on:

- Hourly schedule at minute 5 (`cron: '5 * * * *'`).
- Pushes to `main` modifying site assets, scripts, or the workflow file itself.
- Manual **Run workflow** dispatch from the Actions tab (linked by the header's **手動更新** button on Pages deployments).

```mermaid
sequenceDiagram
  participant T as Schedule / Push / Manual
  participant B as build job
  participant D as deploy job
  participant P as GitHub Pages

  T->>B: Trigger Update TaiwanGlance
  B->>B: node scripts/fetch-data.mjs --pages
  B->>B: Copy static assets to dist/ & inject asset hash into sw.js
  B->>D: Upload Pages artifact
  D->>P: actions/deploy-pages
```

### Setup

1. Push this repository to GitHub.
2. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Verify `Update TaiwanGlance` is enabled under the **Actions** tab and run it manually once to confirm deployment.

The workflow requires only `contents: read` and never commits fetched data back into Git history.

> [!IMPORTANT]
> GitHub Pages mode does not read repository secrets. Visitors who want AI briefings, CWA hourly API forecasts, Fugle, or Finnhub on a public deployment must enter their own keys in in-app settings. FRED is unavailable on static Pages due to CORS.

## Data Sources

| Category | Provider |
| --- | --- |
| TAIEX, TWSE closes, breadth, margin trading, TWSE institutional flows | Taiwan Stock Exchange (TWSE) OpenAPI & web reports |
| TPEx index, TPEx closes, TPEx institutional flows | Taipei Exchange (TPEx) OpenAPI |
| Futures quotes (TX/TE/TF), foreign futures OI, put/call ratio | Taiwan Futures Exchange (TAIFEX) OpenAPI & web reports |
| Intraday snapshot (local mode) | TWSE MIS; falls back to Yahoo Finance (~15–20 min delayed) |
| USD/TWD exchange rate | ExchangeRate-API (local), Central Bank of the ROC (Pages) |
| International crude oil | Energy Administration, MOEA (daily price query, with the government open-data CSV as a fallback) |
| Commodity futures (local mode) | Yahoo Finance daily futures charts |
| Retail fuel prices & power reserve margin | CPC Corporation & Taipower open data |
| News | Central News Agency (CNA) RSS, PTS News (local mode) |
| Weather forecasts & observed rainfall | CWA township forecast pages, CWA OpenData `F-D0047-069` (hourly) & `O-A0002-001` (rainfall stations) |
| Air quality | Open-Meteo Air Quality (CAMS, CC BY 4.0) |
| Earthquakes | U.S. Geological Survey (USGS) |
| Live traffic cameras | New Taipei City Transportation Department CCTV HLS streams |
| Global links & intraday watchlist quotes (optional) | Fugle, Finnhub, FRED (`DGS10`, `DTWEXBGS`, `DCOILWTICO`, `DCOILBRENTEU`) |

Active source links are listed dynamically in the page footer while unused optional sources stay hidden. All figures are for informational purposes only and do not constitute investment advice.

## Known Limitations

- Most official exchange open data is published after market close, so main index and stock cards show the latest completed trading day during market hours; intraday snapshots are displayed separately with source and delay labels.
- When TWSE's official breadth summary is unavailable, limit-up/limit-down counts are estimated from daily moves of ±9.5% or more and labeled accordingly.
- Solar term dates come from a fixed approximate lookup table and may differ from astronomical dates by ±1 day.
- World news relies on keyword filtering, which may occasionally miss or misclassify stories.
- Custom watchlist tickers outside pre-fetched TWSE/TPEx closing lists (such as emerging-market stocks) display `—` for price.
- On browsers without native HLS support (non-Safari), playing a live traffic camera dynamically loads `hls.js@1.7.5` from jsDelivr CDN with Subresource Integrity (SRI) verification. Live streams and external APIs require network connectivity.

## License

A license has not yet been selected; all rights are reserved until one is chosen. See [LICENSE](LICENSE) for details. Third-party datasets and APIs remain governed by their respective providers' terms and licenses.
