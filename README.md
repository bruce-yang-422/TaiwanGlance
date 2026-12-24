<p align="center">
  <img src="icons/logo.svg" alt="TaiwanGlance" width="96" height="96">
</p>

<h1 align="center">TaiwanGlance 台灣一覽</h1>

<p align="center">
  台灣個人情勢儀表板：經濟金融、時事新聞、能源原物料、氣象環境與路況影像，一個畫面掃一眼看懂就關掉。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML%2FCSS%2FJS-零建置-f5b942" alt="零建置">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22+">
  <img src="https://img.shields.io/badge/npm%20dependencies-0-brightgreen" alt="零依賴">
  <img src="https://img.shields.io/badge/PWA-支援離線快取-5A0FC8?logo=pwa&logoColor=white" alt="PWA">
  <img src="https://img.shields.io/badge/GitHub%20Pages-Actions%20部署-222?logo=github" alt="GitHub Pages">
  <img src="https://img.shields.io/badge/license-待定-lightgrey" alt="授權待定">
</p>

<p align="center">
  <b>繁體中文</b> ｜ <a href="README-en.md">English</a>
</p>

---

## 專案簡介

TaiwanGlance 是一個專注於台灣日常決策與財經脈動的個人情勢儀表板，只呈現「跟台灣、自己的錢和時間有關」的重點資訊，強調開頁掃視、看完即走，不做高頻輪詢與過度干擾。

前端完全採用原生 HTML、CSS 與 JavaScript（ES Modules），不需要建置工具或安裝任何 npm 套件；後端資料蒐集由零依賴的 Node.js 腳本 `scripts/fetch-data.mjs` 負責。由於多數台灣官方開放資料端點不開放瀏覽器跨來源存取（CORS），因此改在本機或 GitHub Actions 上預先抓取並整理為 `finance.json`、`news.json`、`energy.json` 與 `weather.json` 四份靜態資料，再交由前端讀取與呈現。

## 核心功能

- **今日概況**：彙整加權指數、櫃買指數、台指期（日盤／夜盤，標示期交所歸屬日）、美元／台幣（本機模式附日圓、人民幣交叉匯率）、西德州原油 WTI 與所選地區目前天氣；本機模式另附盤中加權快照並註明資料來源與延遲。
- **經濟金融**
  - **三大法人買賣超**：整理上市與上櫃外資、投信、自營商買賣超（億元），同交易日自動計算合計，下方附上市融資餘額（或張數）與融券張數；公開站僅顯示上櫃開放資料並附證交所上市原表連結。
  - **市場溫度計**：顯示上市股票漲跌家數比例條、漲停／跌停家數、成交金額與近 20 日均量倍數、0050 與 0051 漲跌差距（大中型股強弱比較）、外資台指期淨部位、Put/Call 未平倉比、台指期夜盤與加權收盤差距、美元／台幣與融資增減。
  - **期貨與籌碼**：呈現台指期（TX）、電子期（TE）、金融期（TF）近月日夜盤行情，以及外資台指期淨未平倉與 Put/Call 比率。
  - **國際連動（選用）**：啟用 Finnhub 後顯示台積電 ADR（TSM）、NVIDIA（NVDA）與費半 ETF（SOXX）報價；本機預覽啟用 FRED 後顯示美國 10 年期公債殖利率（`DGS10`）與廣義美元指數（`DTWEXBGS`）。
  - 寬螢幕環境（寬度 ≥ 1500px 且寬高比 ≥ 3:2）自動切換為三欄排版，時事新聞跨兩欄並以三欄卡片呈現。
- **關注清單**：內建 5 個主題分組共 22 檔標的（外銷與 AI 引擎、製造業景氣循環、貿易與物流溫度、內需消費與通膨、資金與風險偏好），即時計算各組平均漲跌幅。點選右上角編輯按鈕可切換編輯模式增刪股票代號，清單存於本機 `localStorage`。啟用富果 Fugle API 後，會依清單查詢個股與 ETF 盤中成交快照（每次最多 60 檔）並顯示成交時間；無較新快照時自動沿用官方收盤價。每檔並顯示近 7 天與近 30 天漲跌幅（交易所每日收盤，未還原除權息）。
- **時事新聞**：整合中央社 RSS（政治／國際／社會生活／產經，其中社會生活含生活醫藥、產經含科技）與報導者（「深度」分頁，CC BY-NC-ND 3.0 TW，僅列標題與連結，不用於 AI 導讀與匯出）；本機模式另加公視。跨媒體以標題相似度合併同一事件，跨分類以正規化網址去重、濾除八卦與彩券開獎；國際新聞僅保留命中關鍵字的重要事件。每則新聞自動標示關注個股、政策（出口管制、升息、降息、關稅）與在地（泰山、五股）標籤，預設每分類顯示 9 則並可展開其餘新聞，點選標題連回原文。
- **能源與原物料**：繪製國際原油（西德州／布蘭特／杜拜）近 30 天三線走勢圖（本機啟用 FRED 時，西德州與布蘭特優先採 EIA 現貨，隨國際指標每小時讀取；杜拜沿用能源署）、中油汽柴油參考牌價與台電預估備轉容量率燈號；本機模式另提供黃金、銅、天然氣、小麥、黃豆、玉米近 30 天期貨日線迷你圖並標示期間最大變動品項（公開站改用世界銀行每月均價與近 12 個月走勢）。啟用 AI 導讀時，卡片內會同步顯示「能源 AI 導讀」摺疊區。
- **回收原料**：景氣輔助指標，每天查詢一次。顯示紙箱、紅銅、廢鐵、白鐵、鋁的美國廢料生產者物價指數月增率與年增率（BLS `WPU091203`、`WPU102301`、`WPU1012`、`WPU101212`、`WPU102302`，免金鑰）；本機模式另有大豐環保當日回收牌價（逐日累積最近 40 筆以計算漲跌）與豐興鋼鐵每週廢鋼收購價（聚毅鋼鐵彙整）。美國指數不是台灣回收價；大豐環保聲明未經授權不得系統性擷取或轉載牌價，因此牌價只留在本機，公開站僅提供連結。
- **氣象環境**：支援切換新北市泰山區、五股區與蘆洲區，顯示目前天氣、體感溫度、濕度、日出／日落、紫外線指數、分時降雨機率（具 CWA OpenData 逐時資料時呈現 3 小時區間降雨機率條）、實測雨量（本機模式配置 `CWA_API_KEY` 時透過 `/api/weather-rain` 查詢氣象署測站 `C1AI60`／`C0AD30` 近 1／3／24 小時雨量，否則退回鄉鎮近 1 小時觀測）、未來 12 小時溫度與體感曲線、一週預報、空氣品質 AQI（PM2.5／PM10）及近 7 日台灣周邊規模 3.5 以上地震紀錄。
- **路況即時影像**：嵌入新北市交通局泰山（中山路／貴子路）、五股（成泰路／新五路）、蘆洲（中原路／長安街）三處 CCTV 的 HLS 串流。透過 `IntersectionObserver` 捲動至可視範圍才開始連線（若系統開啟「減少動態效果」則改由手動點擊播放），支援重新載入與放大視窗檢視。
- **撕日曆**：顯示公曆日期、民國年、星期、中文農曆（以程式自行對應干支、月分與日期，避免部分裝置 `Intl` 回傳拼音代碼）、當日節氣與當月小月曆。
- **AI 導讀（選用，預設關閉）**：結合當日市場、關注清單「五組對照」長條圖、已公布夜盤摘要、95 無鉛汽油牌價提醒、能源與新聞資料產生白話導讀，標題列的重新整理圖示可隨時重跑，依台灣習慣標示紅漲綠跌，不提供投資建議、不預測走勢。平日 09:00–13:30 自動切換為「午間重點（盤中版）」，其餘時段為「每日導讀（收盤版）」。
- **匯出數據**：右上角「匯出」可依分類（市場、關注清單、能源原物料、新聞、氣象環境）複製到剪貼簿或下載檔案。「AI 語音報告」附朗讀稿指令，可貼給 ChatGPT 等 AI 服務；兩者都含關注清單每檔近 7 天與近 30 天走勢；「Excel（CSV）」另有每日收盤與成交量，複製後可直接貼進 Excel 分欄；另提供 JSON。內容不含金鑰，也不會自動傳送到外部服務。
- **偏好設定備份**：支援將偏好設定與關注清單匯出／匯入為 `taiwanglance-settings.json`，匯出時可選擇是否包含 API 金鑰。
- **PWA 與離線快取**：透過頂部「安裝 App」加入桌面或主畫面（macOS／iOS Safari 會顯示對應加入指引）。Service Worker（`sw.js`）快取應用程式殼層，`js/pwa.js` 則於 Cache Storage 保存最新成功讀取的四份 JSON 快照，離線時仍可瀏覽上次資料；偵測到新版部署時會出現「套用新版」按鈕。介面深淺色跟隨系統設定。

## 系統架構與資料流

```mermaid
flowchart LR
  subgraph Sources["公開資料來源"]
    S1["證交所／櫃買中心／期交所"]
    S2["中央社 RSS／公視新聞"]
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

  B -. "選用：瀏覽器設定自填金鑰" .-> X["AI 服務／CWA F-D0047-069／Fugle／Finnhub"]
  SL -. "POST /api/guide、/api/market-data<br/>使用本機環境檔金鑰" .-> X
  SL -. "POST /api/weather-rain<br/>使用 CWA_API_KEY" .-> R["氣象署測站雨量 O-A0002-001"]
  SL -. "POST /api/market-data<br/>使用 FRED_API_KEY" .-> FR["FRED API（僅本機）"]
```

前端在 `localhost`、`127.0.0.1` 或 `[::1]` 執行時，優先讀取 `data/local/*.json`，若尚未產生則退回倉庫隨附的 `data/*.json` 快照；部署於其他網域時則直接讀取 `data/*.json`。頁面載入後距上次讀取未滿 30 分鐘不會重複抓取，之後每小時自動更新一次，也可隨時點擊右上角「讀取最新」強制更新。

### 本機模式與 GitHub Pages 模式差異

| 項目 | 本機模式（`node scripts/fetch-data.mjs`） | Pages 模式（`node scripts/fetch-data.mjs --pages`） |
| --- | --- | --- |
| 資料輸出路徑 | `data/local/` | `dist/data/` |
| 讀取 `TaiwanGlance.env`／`.env` | 是 | 否 |
| 美元／台幣匯率 | ExchangeRate-API（含日圓、人民幣交叉匯率） | 中央銀行每日收盤匯率 |
| 上市三大法人（BFI82U） | 抓取 | 略過（前端提供證交所原表連結） |
| 盤中快照（MIS → Yahoo 備援） | 抓取 | 略過 |
| 原物料期貨日線（Yahoo Finance） | 抓取 | 略過（前端提供 Yahoo Finance 連結） |
| 公視新聞 | 抓取 | 略過 |
| CWA 逐時預報 API（`F-D0047-069`） | 有設 `CWA_API_KEY` 時使用，失敗退回公開頁 | 不使用，改解析氣象署公開預報頁 |
| 測站實測雨量（`O-A0002-001`） | 透過本機 `serve-local.mjs` 呼叫 | 不可用，顯示鄉鎮近 1 小時觀測 |
| FRED 美債殖利率與美元指數 | 透過本機 `serve-local.mjs` 呼叫 | 不可用（需本機預覽伺服器） |

當部分官方來源暫時失敗（櫃買指數、上櫃個股收盤、上櫃三大法人、台電備轉容量率），腳本會自動沿用前一次有效快照並保留原始抓取時間，畫面會註明「沿用前次資料」；Pages 模式會先嘗試讀取已發布站台上的最新資料，再退回倉庫內附快照。

瀏覽器另會直接讀取允許跨來源且免權杖的來源：Open-Meteo（AQI；氣象署觀測或預報過期時補上模式估計）、USGS 地震，以及證交所加權指數（快照缺少最近收盤日時）。直連失敗時沿用快照。畫面以閃電標示瀏覽器直連、時鐘標示只能隨排程更新、鎖頭按鈕標示填入權杖可解鎖的功能。

## 專案目錄結構

```text
TaiwanGlance/
├── index.html                        # 頁面骨架、設定對話框、資料來源頁尾
├── css/
│   └── style.css                     # 響應式樣式與系統深淺色主題
├── js/
│   ├── app.js                        # 主程式入口：資料更新節奏、設定與備份
│   ├── pwa.js                        # PWA 安裝指引、離線快照快取與 Service Worker 更新
│   ├── finance.js                    # 今日概況、法人、市場溫度計、期貨、關注清單、能源
│   ├── news.js                       # 新聞面板、分類切換與關鍵字標籤
│   ├── weather.js                    # 氣象現況、降雨機率、實測雨量、一週預報、AQI 與地震
│   ├── weather-chart.js              # 未來 12 小時溫度與體感 SVG 曲線圖
│   ├── calendar.js                   # 撕日曆、中文農曆對照與節氣
│   ├── cameras.js                    # 路況 CCTV HLS 播放器（延遲載入 hls.js）與放大對話框
│   ├── guide.js                      # AI 導讀產生、五組對照與漲跌重點標色
│   ├── ai-providers.mjs              # AI 服務端點與模型定義（前端與本機伺服器共用）
│   ├── market-providers.mjs          # Fugle／Finnhub／FRED 請求與解析邏輯
│   ├── market-data.js                # 市場資料 API 設定表單與更新排程
│   ├── cwa-weather.mjs               # 氣象地區清單、CWA OpenData 逐時預報與測站雨量讀取
│   ├── preferences.mjs               # 偏好設定讀取、驗證與 JSON 匯出／匯入
│   ├── watchlist.mjs                 # 預設關注清單分組與 localStorage 讀寫
│   ├── open-data.mjs                 # 免權杖來源的瀏覽器直連與後備
│   ├── scrap.mjs                     # 回收原料指標定義與畫面
│   ├── stock-history.mjs             # 個股每日收盤解析與近 7／30 天走勢計算
│   ├── export-data.mjs               # 匯出數據整理與 CSV／JSON／AI 語音報告格式
│   ├── export-dialog.js              # 匯出對話框、剪貼簿與檔案下載
│   ├── market-time.js                # 交易日計算與資料日期徽章
│   └── util.js                       # 數字格式化、API 來源徽章與 SVG 圖表繪製
├── scripts/
│   ├── fetch-data.mjs                # 零依賴資料預抓腳本
│   ├── commodity-reports.mjs         # 世界銀行月均價、BLS 廢料指數、豐興廢鋼與大豐牌價，每天查詢一次
│   ├── market-reports.mjs            # 證交所與期交所報表 HTML／JSON 解析器
│   ├── cwa-weather.mjs               # 氣象署公開鄉鎮預報頁解析器
│   ├── serve-local.mjs               # 本機預覽靜態伺服器與 API 代理（127.0.0.1）
│   └── local-env.mjs                 # 載入本機 TaiwanGlance.env 與 .env
├── data/                             # 倉庫內附初始資料快照（本機預抓輸出至 data/local/）
├── icons/                            # App 圖示、天氣符號與介面 SVG 圖示
├── .github/workflows/update-data.yml # 每小時自動抓資料並部署 GitHub Pages
├── .env.example                      # 本機環境變數範本
├── manifest.webmanifest              # PWA 應用程式清單
├── sw.js                             # Service Worker 殼層快取腳本
└── LICENSE                           # 授權說明
```

## 快速開始

### 環境需求

- **Node.js 22 以上**：用於載入本機環境變數檔（`process.loadEnvFile`），GitHub Actions 亦使用 Node 22。
- **零安裝步驟**：專案沒有 `package.json` 或外部相依套件，不需執行 `npm install`。

### 本機執行

```bash
# 1.（選用）建立環境變數檔並填入個人 API 金鑰
cp .env.example .env

# 2. 預先抓取最新資料，輸出至 data/local/
node scripts/fetch-data.mjs

# 3. 啟動本機預覽伺服器（預設連接埠 5501）
node scripts/serve-local.mjs
```

啟動後於瀏覽器開啟 <http://127.0.0.1:5501/index.html>。若欲指定其他連接埠，可傳入第一個命令列參數，例如：

```bash
node scripts/serve-local.mjs 8080
```

> [!NOTE]
> 若 VS Code Live Server 正佔用 `5501` 連接埠，請先停止 Live Server，再改用 `serve-local.mjs` 預覽。`serve-local.mjs` 僅監聽本機迴路位址 `127.0.0.1`，且只提供白名單內的網站檔案，不會暴露專案目錄下的 `.env` 或其他檔案。

## 進階設定

### 本機環境變數（`TaiwanGlance.env` 與 `.env`）

本機腳本會自動讀取專案根目錄下的 `TaiwanGlance.env` 與 `.env`（兩者皆為選填且已列入 `.gitignore`）。同名環境變數優先順序為：**行程既有環境變數 → `TaiwanGlance.env` → `.env`**。

- `fetch-data.mjs` 會讀取 `CWA_API_KEY`。
- `serve-local.mjs` 會讀取其餘 AI、市場資料與 `CWA_API_KEY`，代理瀏覽器發送請求，避免金鑰寫入瀏覽器端。修改環境檔後請重新啟動 `serve-local.mjs`。
- 畫面上若資料取自授權 API，旁側會顯示金鑰圖示；若金鑰來自本機環境檔，則會額外顯示 `.env` 圖示。本機預覽時，官方 AI 服務與市場資料 API 會優先採用環境檔中的金鑰；氣象則優先採用由 `fetch-data.mjs` 透過環境檔金鑰取得且尚未過期的逐時預報。

| 變數名稱 | 用途說明 |
| --- | --- |
| `OPENAI_API_KEY` | AI 導讀：OpenAI API 金鑰 |
| `GEMINI_API_KEY` | AI 導讀：Google Gemini API 金鑰 |
| `ANTHROPIC_API_KEY` | AI 導讀：Anthropic Claude API 金鑰 |
| `ANTHROPIC_WORKSPACE_ID` | Anthropic 組織金鑰專用 Workspace ID（選填） |
| `CWA_API_KEY` | 中央氣象署開放資料授權碼（`CWA-…`），用於泰山／五股／蘆洲逐時預報與本機測站實測雨量 |
| `FUGLE_API_KEY` | 富果 Fugle 行情 API 權杖，用於關注清單盤中成交快照（最多 60 檔） |
| `FINNHUB_API_KEY` | Finnhub API 權杖，用於台積電 ADR（TSM）、NVIDIA（NVDA）與費半 ETF（SOXX）報價 |
| `FRED_API_KEY` | FRED API v1 金鑰（32 位小寫英數字），用於美國 10 年期公債殖利率、廣義美元指數與原油現貨（限本機預覽） |

### 網頁內「設定」

點擊右上角「設定」可於瀏覽器端分頁管理各項偏好（AI 導讀、氣象、市場資料、備份），左下角「清除重設」可只清除金鑰或全部還原預設，按「儲存」後才生效；所有設定與金鑰僅儲存於目前裝置的 `localStorage`：

- **AI 導讀**：啟用開關、AI 服務選擇、API 端點、API key、預設／自訂模型與 Claude Workspace ID。
- **氣象**：預設顯示地區（泰山區／五股區／蘆洲區）與 CWA 開放資料授權碼（填入後瀏覽器會直接向氣象署查詢逐時預報）。
- **市場資料 API**：獨立開關並設定 Fugle、Finnhub、FRED 權杖（本機預覽優先採用環境檔權杖；FRED 僅限本機預覽使用）。
- **偏好設定備份**：匯出或匯入 `taiwanglance-settings.json`。勾選「匯出時包含 API 金鑰」會以明文保存金鑰，請妥善保管備份檔。

### AI 導讀模型與產生流程

| AI 服務 | 省費推薦模型（預設） | 進階模型 |
| --- | --- | --- |
| OpenAI | `gpt-6-luna` | `gpt-6.1-terra` |
| Google Gemini | `gemini-3.5-flash-lite` | `gemini-3.8-flash` |
| Anthropic Claude | `claude-haiku-5-5` | `claude-sonnet-5-6` |
| 自訂（OpenAI 相容） | 自訂端點與模型代號 | — |

```mermaid
flowchart TD
  A["啟用 AI 導讀"] --> B{"10 分鐘冷卻期內<br/>已有請求紀錄？"}
  B -- 是 --> C["沿用 localStorage 快取導讀"]
  B -- 否 --> D{"本機預覽有可用金鑰？<br/>（GET /api/guide）"}
  D -- 是 --> E["POST /api/guide<br/>由 serve-local.mjs 代為呼叫"]
  D -- 否 --> F{"瀏覽器設定已填 API key？"}
  F -- 是 --> G["瀏覽器直接呼叫 AI 服務"]
  F -- 否 --> H["提示至「設定」填入 API key"]
  E & G --> I["存入 localStorage 並渲染<br/>平日 09:00–13:30 顯示午間重點"]
```

導讀快取與冷卻時間透過 `localStorage`（`tg-guide-cache-v1`）及 Web Locks API 在各分頁間共用；若頁面閒置超過 1 小時後再次操作，會重新讀取儀表板資料並觸發導讀更新。

## 部署至 GitHub Pages

工作流程 [`.github/workflows/update-data.yml`](.github/workflows/update-data.yml) 會自動執行資料抓取、組裝靜態檔案並發布至 GitHub Pages，觸發條件包括：

- 每小時第 5 分自動排程（`cron: '5 * * * *'`）。
- 推送至 `main` 分支且異動了網站資源、腳本或 workflow 檔案。
- 於 GitHub Actions 頁面手動點選 **Run workflow**（公開站頂部「手動更新」按鈕即連至此頁）。

```mermaid
sequenceDiagram
  participant T as 排程／推送／手動觸發
  participant B as build job
  participant D as deploy job
  participant P as GitHub Pages

  T->>B: 啟動 Update TaiwanGlance
  B->>B: node scripts/fetch-data.mjs --pages
  B->>B: 複製靜態資源至 dist/ 並注入 sw.js 雜湊版號
  B->>D: 上傳 Pages artifact
  D->>P: actions/deploy-pages 發布
```

### 啟用步驟

1. 將本專案推送至 GitHub 倉庫。
2. 前往倉庫 **Settings → Pages**，將 **Source** 設為 **GitHub Actions**。
3. 前往 **Actions** 分頁確認 `Update TaiwanGlance` 已啟用，建議先手動執行一次驗證部署。

工作流程僅要求 `contents: read` 權限，抓回的資料不會寫回 Git 歷史紀錄。

> [!IMPORTANT]
> GitHub Pages 模式不會讀取任何 Repository Secrets。若要在公開站使用 AI 導讀、CWA 逐時預報 API、Fugle 或 Finnhub，請由瀏覽器右上角「設定」自行填入個人金鑰；FRED 則因跨來源限制僅支援本機預覽模式。

## 資料來源

| 資料類別 | 來源單位／服務 |
| --- | --- |
| 加權指數、上市收盤、漲跌家數、融資融券、上市三大法人 | 臺灣證券交易所 OpenAPI 與官網報表 |
| 櫃買指數、上櫃收盤、上櫃三大法人 | 證券櫃檯買賣中心（TPEx）OpenAPI |
| 台指／電子／金融期日夜盤、外資期貨部位、Put/Call 比 | 臺灣期貨交易所（TAIFEX）OpenAPI 與官網報表 |
| 盤中加權與關注個股快照（本機模式） | 證交所基本市況報導 MIS；連不上時退回 Yahoo Finance（約延遲 15–20 分鐘） |
| 美元／台幣匯率 | ExchangeRate-API（本機模式）、中央銀行收盤匯率（Pages 模式） |
| 國際原油日價 | 經濟部能源署油價資訊管理與分析系統（日價查詢，政府開放資料 CSV 備援） |
| 原物料期貨日線（本機模式） | Yahoo Finance 期貨日線 |
| 汽柴油牌價、備轉容量率 | 台灣中油、台灣電力公司開放資料 |
| 時事新聞 | 中央通訊社 RSS、公視新聞（本機模式） |
| 氣象預報與測站實測雨量 | 中央氣象署鄉鎮預報頁、CWA 開放資料 `F-D0047-069`（逐時預報）與 `O-A0002-001`（測站雨量） |
| 空氣品質 | Open-Meteo Air Quality（CAMS，CC BY 4.0） |
| 台灣周邊地震 | 美國地質調查局（USGS） |
| 路況即時影像 | 新北市政府交通局 CCTV HLS 串流 |
| 國際連動與個股盤中報價（選用） | 富果 Fugle、Finnhub、FRED（`DGS10`、`DTWEXBGS`、`DCOILWTICO`、`DCOILBRENTEU`） |

網頁頁尾會動態顯示目前實際使用的資料來源連結，未啟用的選用來源將自動隱藏。畫面所有數字僅供參考，不構成任何投資建議。

## 已知限制與注意事項

- 官方開放資料多於收盤後公布，交易時段內主卡片顯示的是最近一個交易日收盤行情；盤中快照會另行標註來源與延遲時間。
- 無法取得證交所正式漲跌證券數統計時，漲停／跌停家數會退回以漲跌幅 ±9.5% 以上估算，畫面將註明估算狀態。
- 撕日曆的二十四節氣採固定月日約略對照表，可能與當年實際交節時刻相差 1 天。
- 國際新聞採用標題關鍵字篩選，偶爾可能漏收或誤收部分報導。
- 關注清單自行新增的股票代號若不在預抓的上市／上櫃收盤清單中（例如興櫃個股），價格欄位將顯示「—」。
- 非 Safari 瀏覽器播放路況即時影像時，前端會動態自 jsDelivr CDN 載入鎖定版本並附帶 SRI 雜湊驗證的 `hls.js@1.7.5`；離線狀態下無法觀看即時影像或呼叫外部 API。

## 授權條款

本專案授權條款尚未決定，於倉庫擁有者正式選定前預設保留所有權利（All rights reserved），詳見 [LICENSE](LICENSE)。本專案引用之各項第三方公開資料與 API，各自適用其原始來源的授權與使用條款。
