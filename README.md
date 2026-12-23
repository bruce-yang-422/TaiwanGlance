<p align="center">
  <img src="icons/app.svg" alt="TaiwanGlance" width="96" height="96">
</p>

<h1 align="center">TaiwanGlance 台灣一覽</h1>

<p align="center">
  台灣個人情勢儀表板：經濟金融、時事新聞、氣象環境，一個畫面掃一眼看懂就關掉。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML%2FCSS%2FJS-零建置-f5b942" alt="零建置">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22+">
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="零依賴">
  <img src="https://img.shields.io/badge/PWA-支援-5A0FC8?logo=pwa&logoColor=white" alt="PWA">
  <img src="https://img.shields.io/badge/GitHub%20Pages-Actions%20部署-222?logo=github" alt="GitHub Pages">
  <img src="https://img.shields.io/badge/license-待定-lightgrey" alt="授權待定">
</p>

<p align="center">
  <b>繁體中文</b> ｜ <a href="README-en.md">English</a>
</p>

---

## 專案簡介

TaiwanGlance 是一個只放「跟台灣、自己的錢和時間有關」資訊的個人儀表板。前端採原生 HTML／CSS／JavaScript（ES Modules），不需要打包工具；資料由 Node.js 腳本定時預抓成 JSON，前端只負責讀取與呈現。

多數官方開放資料端點不允許瀏覽器跨來源存取（CORS），因此改由 `scripts/fetch-data.mjs` 在本機或 GitHub Actions 上抓取，再輸出成 `finance`、`news`、`energy`、`weather` 四份 JSON。

## 主要功能

- **今日概況**：加權指數、櫃買指數、台指期（日盤／夜盤，標示期交所歸屬日）、美元／台幣（附日圓、人民幣交叉匯率）、原油 WTI、所選地區目前天氣；另列盤中加權快照並註明來源與延遲。
- **經濟金融**
  - 三大法人買賣超（上市與上櫃）。
  - 市場溫度計：漲跌家數比例條、漲停／跌停家數、成交值與近 20 日均量比較，並附一句白話判讀。
  - 期貨：台指期、電子期、金融期近月日夜盤行情，外資台指期淨未平倉、Put/Call 未平倉比。
  - 國際連動（選用）：透過 Finnhub 取得台積電 ADR（TSM）、NVIDIA（NVDA）、費半 ETF（SOXX）報價；透過 FRED 取得美國 10 年期公債殖利率與廣義美元指數。
- **關注清單**：預設 5 組共 22 檔（外銷與 AI 引擎、製造業景氣循環、貿易與物流溫度、內需消費與通膨、資金與風險偏好），可自行增刪並存在 `localStorage`。啟用富果 Fugle 後，依清單查詢個股與 ETF 的盤中成交快照，逐列顯示成交時間。未取得較新報價時沿用已公布的收盤資料。
- **時事新聞**：中央社 RSS（政治／國際／社會／產經）與公視新聞，跨分類去重、排除八卦與彩券開獎；國際分類只保留關鍵字命中的重要新聞。新聞會標示關注個股、政策（如關稅、升降息）與在地（泰山、五股）關鍵字，只顯示標題、摘要與時間並連回原文。
- **能源與原物料**：國際原油（WTI／杜拜／布蘭特）近 30 天走勢、黃金／銅／天然氣／小麥／黃豆／玉米小圖、中油汽柴油牌價、台電備轉容量率，附白話數據摘要。
- **氣象環境**：可切換新北市泰山區／蘆洲區，顯示目前天氣、逐時溫度曲線、一週預報、降雨機率與紫外線、AQI（PM2.5／PM10），以及近 7 日台灣周邊規模 3.5 以上地震。
- **路況即時影像**：新北市交通局泰山、五股、蘆洲三處 CCTV 的 HLS 串流，捲動到畫面內才連線，可放大檢視。
- **撕日曆**：大字日期、星期、農曆（自行對照中文，不依賴各平台的 `Intl` 中文名稱）、節氣與當月小月曆。
- **AI 導讀（選用，預設關閉）**：依當日市場、能源與新聞資料產生白話導讀，以顏色標示漲跌（紅漲綠跌），不給投資建議、不預測漲跌。平日 09:00–13:30 自動切換為「午間重點」。
- **偏好設定備份**：設定與關注清單可匯出／匯入 JSON，可選擇是否包含 API 金鑰。
- **PWA**：透過「安裝 App」加入桌面或主畫面，iOS 可從 Safari 的分享選單加入主畫面。連線時優先讀取最新資料，離線可查看上次成功載入的金融、新聞、能源和氣象資料。即時影像和 API 需要連線。新版下載完成後，按「套用新版」更新。深淺色跟隨系統設定。

## 架構與資料流

```mermaid
flowchart LR
  subgraph Sources["公開資料來源"]
    S1["證交所／櫃買中心／期交所"]
    S2["中央社 RSS／公視"]
    S3["能源署／中油／台電／Yahoo Finance"]
    S4["中央氣象署／Open-Meteo／USGS"]
  end

  F["scripts/fetch-data.mjs"]
  S1 & S2 & S3 & S4 --> F
  F -- "本機執行" --> L["data/local/*.json"]
  F -- "--pages（GitHub Actions）" --> D["dist/data/*.json"]

  L --> SL["scripts/serve-local.mjs<br/>127.0.0.1:5501"]
  D --> GP["GitHub Pages"]
  SL --> B["瀏覽器（index.html + js/）"]
  GP --> B

  B -. "選用：使用者自填金鑰" .-> X["AI 服務／CWA API／Fugle／Finnhub"]
  SL -. "/api/guide、/api/market-data<br/>使用本機環境變數" .-> X
```

前端在 `localhost`／`127.0.0.1` 時優先讀 `data/local/*.json`，找不到才退回 `data/*.json`（倉庫內附的初始快照）；其他網域則直接讀 `data/*.json`。開啟頁面時若資料距上次讀取超過 30 分鐘才重新讀取，之後每小時更新一次，不做高頻輪詢。

### 本機模式與 Pages 模式的差異

| 項目 | 本機（`node scripts/fetch-data.mjs`） | Pages（`--pages`） |
| --- | --- | --- |
| 輸出位置 | `data/local/` | `dist/data/` |
| 讀取 `TaiwanGlance.env` 和 `.env` | 是 | 否 |
| 美元／台幣 | ExchangeRate-API（含日圓、人民幣） | 中央銀行收盤匯率 |
| 上市三大法人（BFI82U） | 有 | 略過 |
| 盤中快照（MIS → Yahoo 備援） | 有 | 略過 |
| 原物料期貨（Yahoo Finance） | 有 | 略過 |
| 公視新聞 | 有 | 略過 |
| CWA 逐時預報 API | 有設定 `CWA_API_KEY` 時使用 | 不使用，改讀氣象署公開預報頁 |

部分欄位（櫃買指數、上櫃行情、上櫃法人、台電備轉）抓取失敗時，會沿用前一次快照並在畫面標示「沿用前次資料」；Pages 模式會先嘗試讀取已發布網站上的資料。

## 檔案結構

```text
TaiwanGlance/
├── index.html                  # 頁面骨架、設定對話框、資料來源頁尾
├── css/style.css               # 樣式（深淺色跟隨系統）
├── js/
│   ├── app.js                  # 入口：載入資料、更新節奏、設定與備份
│   ├── finance.js              # 今日概況、法人、溫度計、期貨、關注清單、能源
│   ├── news.js                 # 新聞面板與關鍵字標籤
│   ├── weather.js              # 氣象、AQI、地震
│   ├── weather-chart.js        # 逐時溫度曲線
│   ├── calendar.js             # 撕日曆與農曆對照
│   ├── cameras.js              # 路況 CCTV（hls.js）
│   ├── guide.js                # AI 導讀
│   ├── ai-providers.mjs        # AI 服務與模型清單（前端與本機伺服器共用）
│   ├── market-providers.mjs    # Fugle／Finnhub／FRED 串接
│   ├── market-data.js          # 市場資料 API 設定與讀取
│   ├── cwa-weather.mjs         # 氣象地區與 CWA OpenData 讀取
│   ├── preferences.mjs         # 設定儲存、匯出與匯入
│   ├── watchlist.mjs           # 關注清單分組
│   ├── market-time.js          # 交易日與資料日期標籤
│   └── util.js                 # 數字格式、SVG 圖表
├── scripts/
│   ├── fetch-data.mjs          # 資料預抓（零依賴）
│   ├── market-reports.mjs      # 證交所／期交所報表解析
│   ├── cwa-weather.mjs         # 氣象署公開預報頁解析
│   ├── serve-local.mjs         # 本機預覽伺服器與 API 代理
│   └── local-env.mjs           # 讀取本機環境變數檔
├── data/                       # 初始資料快照；本機輸出在 data/local/
├── .github/workflows/update-data.yml  # 每小時抓資料並部署 Pages
├── .env.example                # 環境變數範例
├── manifest.webmanifest        # PWA 設定
├── sw.js                       # Service Worker
└── icons/                      # App 與介面圖示
```

## 快速開始

### 環境需求

- Node.js 22 以上（本機環境變數檔與 GitHub Actions 皆使用 Node 22）。
- 不需要 `npm install`，專案沒有任何套件依賴。

### 本機預覽

```bash
# 1.（選用）建立環境變數檔並填入金鑰
cp .env.example .env

# 2. 抓取資料，輸出到 data/local/
node scripts/fetch-data.mjs

# 3. 啟動本機預覽伺服器（預設連接埠 5501）
node scripts/serve-local.mjs
```

開啟 <http://127.0.0.1:5501/index.html>。若 VS Code Live Server 已在 5501 上執行，請先停止它。要換連接埠可把連接埠號碼放在第一個參數，例如 `node scripts/serve-local.mjs 8080`。

> [!NOTE]
> 請透過 `serve-local.mjs` 預覽。它只綁定 `127.0.0.1`，並且只提供允許清單中的網站檔案。

## 設定

### 環境變數（`TaiwanGlance.env` 和 `.env`）

本機會讀取專案根目錄的 `TaiwanGlance.env` 和 `.env`，兩個檔案皆可省略。同名變數依序以程序環境、`TaiwanGlance.env`、`.env` 為優先。`fetch-data.mjs` 使用 `CWA_API_KEY`，`serve-local.mjs` 使用其餘金鑰代為呼叫 API。修改檔案後請重新啟動預覽伺服器。

採用授權 API 資料時，旁邊會顯示金鑰圖示。使用本機環境檔的金鑰時，會再顯示 `.env` 圖示。本機的官方 AI 服務與市場資料優先使用環境檔金鑰，氣象則優先採用 `node scripts/fetch-data.mjs` 透過環境檔金鑰取得且仍有效的逐時預報。

| 變數 | 用途 |
| --- | --- |
| `OPENAI_API_KEY` | AI 導讀：OpenAI |
| `GEMINI_API_KEY` | AI 導讀：Google Gemini |
| `ANTHROPIC_API_KEY` | AI 導讀：Anthropic Claude |
| `ANTHROPIC_WORKSPACE_ID` | Claude 組織金鑰要使用的 Workspace ID（選填） |
| `CWA_API_KEY` | 中央氣象署開放資料授權碼，用於泰山、蘆洲逐時預報（格式 `CWA-…`） |
| `FUGLE_API_KEY` | 富果行情 API，台積電（2330）報價 |
| `FINNHUB_API_KEY` | Finnhub，TSM／NVDA／SOXX 報價 |
| `FRED_API_KEY` | FRED，美債 10 年期殖利率與廣義美元指數（32 位小寫英數字） |

### 網頁內「設定」

點右上角「設定」可調整以下項目，所有內容只存在這台裝置的 `localStorage`：

- **AI 導讀**：啟用開關、AI 服務、API key、模型；Claude 可填 Workspace ID。
- **氣象**：預設地區、CWA 授權碼（填入後瀏覽器會直接呼叫氣象署逐時預報 API）。
- **市場資料 API**：分別啟用 Fugle、Finnhub、FRED 並填入權杖。本機預覽優先使用環境檔中的權杖。FRED 透過本機預覽取得。
- **偏好設定備份**：匯出／匯入 `taiwanglance-settings.json`。勾選「包含 API 金鑰」時，金鑰會以明文存在檔案中。

### AI 導讀

| 服務 | 省費推薦模型（預設） | 進階模型 |
| --- | --- | --- |
| OpenAI | `gpt-6-luna` | `gpt-6.1-terra` |
| Google Gemini | `gemini-3.5-flash-lite` | `gemini-3.8-flash` |
| Anthropic Claude | `claude-haiku-5-5` | `claude-sonnet-5-6` |
| 自訂（OpenAI 相容） | 自行填入端點與模型代號 | — |

導讀的產生流程如下：

```mermaid
flowchart TD
  A["啟用 AI 導讀"] --> B{"10 分鐘內已嘗試過？"}
  B -- 是 --> C["沿用快取的導讀"]
  B -- 否 --> F{"本機有可採用的服務金鑰？"}
  F -- 是 --> G["POST /api/guide<br/>由 serve-local.mjs 代為呼叫"]
  F -- 否 --> D{"瀏覽器設定中有 API key？"}
  D -- 有 --> E["瀏覽器直接呼叫 AI 服務"]
  D -- 沒有 --> H["提示到設定填入 API key"]
  E & G --> I["存入 localStorage 並顯示<br/>平日 09:00–13:30 為午間重點"]
```

導讀快取在各分頁之間共用；頁面閒置 1 小時後再次操作時，會重新讀取資料並更新導讀。

## 部署到 GitHub Pages

`.github/workflows/update-data.yml` 會執行 `node scripts/fetch-data.mjs --pages`，把網站檔案與 `dist/data/` 一起打包，再用 `actions/deploy-pages` 發布。觸發時機：

- 每小時第 5 分（`cron: '5 * * * *'`）。
- 推送到預設分支且變更了 `scripts/`、`js/`、`css/`、`index.html` 等網站檔案。
- 在 Actions 頁面手動 **Run workflow**。

```mermaid
sequenceDiagram
  participant T as 排程／推送／手動
  participant B as build job
  participant D as deploy job
  participant P as GitHub Pages
  T->>B: 觸發 workflow
  B->>B: node scripts/fetch-data.mjs --pages
  B->>B: 複製網站檔案到 dist/
  B->>D: 上傳 Pages artifact
  D->>P: actions/deploy-pages
```

啟用步驟：

1. 將倉庫推上 GitHub。
2. 到 **Settings → Pages**，將 **Source** 設為 **GitHub Actions**。
3. 到 Actions 分頁確認 workflow 已啟用，可先手動執行一次驗證。

workflow 只需要 `contents: read` 權限，資料不會 commit 回倉庫。網站上的「手動更新」按鈕會連到這個 workflow 的頁面。

> [!IMPORTANT]
> Pages 模式不讀取任何金鑰，AI 導讀與市場資料 API 須由使用者在網頁「設定」中自行填入；FRED 在公開網站上無法使用。

## 資料來源

| 資料 | 來源 |
| --- | --- |
| 加權指數、上市收盤、漲跌家數、融資融券、三大法人 | 臺灣證券交易所 OpenAPI 與官網報表 |
| 櫃買指數、上櫃收盤、上櫃三大法人 | 證券櫃檯買賣中心 OpenAPI |
| 期貨行情、外資期貨部位、Put/Call 比 | 臺灣期貨交易所 OpenAPI 與官網報表 |
| 盤中快照 | 證交所基本市況報導 MIS；連不上時改用 Yahoo Finance（約延遲 15–20 分鐘） |
| 美元／台幣 | ExchangeRate-API（本機）、中央銀行（Pages） |
| 國際原油 | 經濟部能源署（data.gov.tw 資料集 6029） |
| 原物料期貨 | Yahoo Finance 期貨日線 |
| 汽柴油牌價、備轉容量率 | 台灣中油、台灣電力公司開放資料 |
| 新聞 | 中央社 RSS、公視新聞 |
| 天氣預報 | 中央氣象署鄉鎮預報頁、CWA 開放資料 F-D0047-069 |
| 空氣品質 | Open-Meteo Air Quality（CAMS，CC BY 4.0） |
| 地震 | 美國地質調查局（USGS） |
| 路況影像 | 新北市政府交通局 |
| 國際連動（選用） | 富果 Fugle、Finnhub、FRED |

各來源的連結列在網頁頁尾，未使用的選用來源會自動隱藏。數字僅供參考，不構成投資建議。

## 已知限制

- 官方開放資料多為收盤後公布，盤中看到的指數與個股是最近交易日收盤；盤中快照另外列出並標示來源與延遲。
- 漲停／跌停家數在取不到證交所統計時，改以漲跌幅 ≥ 9.5% 估算，畫面會註明。
- 節氣日期是約略對照表，可能與當年實際時刻差一天。
- 新聞國際分類以關鍵字過濾，偶有誤收或漏收。
- 關注清單新增的股票若不在預抓的上市／上櫃收盤資料中（例如興櫃），價格會顯示「—」。

## 授權

授權條款尚未決定，在選定之前保留所有權利（All rights reserved），詳見 [LICENSE](LICENSE)。第三方資料各自適用其來源的授權條款。
