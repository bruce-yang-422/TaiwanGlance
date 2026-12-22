// TaiwanGlance 資料預抓腳本（Node 18+，零依賴）
// 用途：前端直抓多數官方端點會被 CORS 擋，改由本腳本（本機或 GitHub Actions）
// 每小時抓取公開免註冊來源，輸出 data/*.json 供靜態頁面讀取。
// 執行：node scripts/fetch-data.mjs
import { writeFile, mkdir } from 'node:fs/promises';

const UA = { 'User-Agent': 'Mozilla/5.0 (TaiwanGlance data fetcher)' };
const now = new Date();
const taipei = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));
const ymd = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

async function get(url, type = 'json') {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return type === 'json' ? r.json() : r.text();
}
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
const rocToDate = s => { // 1151221 -> 2026-12-21
  s = String(s); if (s.length !== 7) return s;
  return `${+s.slice(0, 3) + 1911}-${s.slice(3, 5)}-${s.slice(5)}`;
};

const WATCHLIST = ['2330','2454','2317','2308','3711','2382','2881','2412','0050',
  '1216','2912','5903','2727','2603','2610','1301','2002'];

async function finance() {
  const out = { fetchedAt: now.toISOString(), errors: [] };
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out.errors.push(`${name}: ${e.message}`); } };

  await step('taiexHistory', async () => { // 近月加權指數與成交值（量能比用）
    const rows = await get('https://openapi.twse.com.tw/v1/exchangeReport/FMTQIK');
    return rows.map(r => ({ date: rocToDate(r.Date), close: num(r.TAIEX), change: num(r.Change), value: num(r.TradeValue) }));
  });
  await step('tpexHistory', async () => {
    const rows = await get('https://www.tpex.org.tw/openapi/v1/tpex_index');
    return rows.map(r => ({ date: `${r.Date.slice(0,4)}-${r.Date.slice(4,6)}-${r.Date.slice(6)}`, close: num(r.Close), change: num(r.Change) }));
  });
  await step('stocks', async () => { // 上市全市場收盤（關注清單＋漲跌家數＋台積電貢獻估算）
    const rows = await get('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL');
    const date = rows[0] ? rocToDate(rows[0].Date) : null;
    let up = 0, down = 0, flat = 0, limitUp = 0, limitDown = 0;
    const watch = {};
    for (const r of rows) {
      const ch = num(r.Change), close = num(r.ClosingPrice);
      if (ch == null || !close) continue;
      if (ch > 0) up++; else if (ch < 0) down++; else flat++;
      const prev = close - ch, pct = prev ? ch / prev * 100 : 0;
      if (pct >= 9.5) limitUp++; if (pct <= -9.5) limitDown++;
      if (WATCHLIST.includes(r.Code)) watch[r.Code] = { name: r.Name, close, change: ch, volume: num(r.TradeVolume) };
    }
    return { date, breadth: { up, down, flat, limitUp, limitDown }, watch };
  });
  await step('otcWatch', async () => { // 上櫃關注股（如全家 5903）
    const rows = await get('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes');
    const watch = {};
    for (const r of rows) if (WATCHLIST.includes(r.SecuritiesCompanyCode))
      watch[r.SecuritiesCompanyCode] = { name: r.CompanyName, close: num(r.Close), change: num(r.Change), volume: num(r.TradingShares) };
    return watch;
  });
  await step('institutional', async () => { // 三大法人買賣金額（往前找最近有資料的交易日）
    for (let i = 0; i < 7; i++) {
      const d = new Date(taipei); d.setDate(d.getDate() - i);
      const j = await get(`https://www.twse.com.tw/rwd/zh/fund/BFI82U?dayDate=${ymd(d)}&type=day&response=json`);
      if (j.stat === 'OK' && j.data?.length)
        return { date: j.date, rows: j.data.map(r => ({ name: r[0], buy: num(r[1]), sell: num(r[2]), net: num(r[3]) })) };
    }
    throw new Error('近 7 日無法人資料');
  });
  await step('margin', async () => { // 融資融券餘額合計（上市）
    const rows = await get('https://openapi.twse.com.tw/v1/exchangeReport/MI_MARGN');
    let mToday = 0, mPrev = 0, sToday = 0, sPrev = 0;
    for (const r of rows) {
      mToday += num(r['融資今日餘額']) || 0; mPrev += num(r['融資前日餘額']) || 0;
      sToday += num(r['融券今日餘額']) || 0; sPrev += num(r['融券前日餘額']) || 0;
    }
    return { marginLots: mToday, marginChange: mToday - mPrev, shortLots: sToday, shortChange: sToday - sPrev };
  });
  await step('futures', async () => { // 台指期日/夜盤（近月）
    const rows = await get('https://openapi.taifex.com.tw/v1/DailyMarketReportFut');
    const tx = rows.filter(r => r.Contract === 'TX');
    const pick = session => tx.filter(r => r.TradingSession === session)
      .sort((a, b) => String(a['ContractMonth(Week)']).localeCompare(String(b['ContractMonth(Week)'])))[0];
    const fmt = r => r && ({ date: r.Date, month: r['ContractMonth(Week)'], last: num(r.Last), change: num(r.Change), volume: num(r.Volume) });
    return { day: fmt(pick('一般')), night: fmt(pick('盤後')) };
  });
  await step('foreignFutures', async () => { // 外資台股期貨未平倉淨口數
    const rows = await get('https://openapi.taifex.com.tw/v1/MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate');
    const r = rows.find(x => x.ContractCode === '臺股期貨' && x.Item === '外資及陸資');
    if (!r) throw new Error('查無外資台股期貨列');
    return { date: r.Date, netOI: num(r['OpenInterest(Net)']), netTrading: num(r['TradingVolume(Net)']) };
  });
  await step('putCall', async () => {
    const rows = await get('https://openapi.taifex.com.tw/v1/PutCallRatio');
    const r = rows[0];
    return { date: r.Date, volumeRatio: num(r['PutCallVolumeRatio%']), oiRatio: num(r['PutCallOIRatio%']) };
  });
  await step('fx', async () => { // 美元/台幣（每日更新的公開匯率）
    const j = await get('https://open.er-api.com/v6/latest/USD');
    return { usdTwd: j.rates?.TWD ?? null, updated: j.time_last_update_utc };
  });
  await step('intraday', async () => { // 盤中快照：先試證交所 MIS，失敗退 Yahoo（延遲約 15–20 分鐘）
    try {
      const codes = ['tse_t00.tw', ...WATCHLIST.map(c => `tse_${c}.tw`)].join('|');
      const text = await get(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${codes}&json=1&delay=0`, 'text');
      const j = JSON.parse(text.slice(text.indexOf('{')));
      const items = {};
      for (const m of j.msgArray || []) items[m.c] = { name: m.n, price: num(m.z), prevClose: num(m.y), time: m.t, date: m.d };
      if (!items.t00?.price) throw new Error('MIS 無指數資料');
      return { source: '證交所基本市況報導 MIS（約延遲數秒）', items };
    } catch (e) {
      const chart = async sym => {
        const j = await get(`https://query2.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=2d`);
        const m = j.chart.result[0].meta;
        return { price: m.regularMarketPrice, prevClose: m.chartPreviousClose, time: new Date(m.regularMarketTime * 1000).toISOString() };
      };
      const items = { t00: { name: '發行量加權股價指數', ...(await chart('%5ETWII')) } };
      for (const c of WATCHLIST) { try { items[c] = await chart(`${c}.TW`); } catch { try { items[c] = await chart(`${c}.TWO`); } catch {} } }
      return { source: 'Yahoo Finance（約延遲 15–20 分鐘）', items, misError: e.message };
    }
  });
  return out;
}

const EXCLUDE = /緋聞|外遇|劈腿|離婚|戀情|約會|樂透|威力彩|大樂透|今彩|開獎|頭獎|中獎號碼/;
const INTL_KEEP = /戰|軍|飛彈|核|地震|颱風|洪水|火災|爆炸|墜機|選舉|總統|總理|制裁|關稅|央行|利率|通膨|輝達|台積|半導體|AI|人工智慧|晶片|能源|石油|油價|疫情|病毒|峰會|條約|協議|股市|經濟|貿易|科技|太空|氣候/;
function parseRss(xml, category) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const g = tag => (m[1].match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`)) || [])[1]?.trim();
    items.push({ title: g('title'), link: g('link'), pubDate: g('pubDate'), category, source: '中央社' });
  }
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) { // 公視 Atom
    const title = (m[1].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1]?.trim();
    const link = (m[1].match(/<link[^>]*href="([^"]+)"/) || [])[1];
    const pubDate = (m[1].match(/<updated>([\s\S]*?)<\/updated>/) || [])[1]?.trim();
    items.push({ title, link, pubDate, category, source: '公視' });
  }
  return items.filter(i => i.title && i.link);
}
async function news() {
  const feeds = { 政治: 'politics', 國際: 'intworld', 社會: 'social', 產經: 'finance' };
  const out = { fetchedAt: now.toISOString(), categories: {}, errors: [] };
  const seen = new Set();
  for (const [cat, slug] of Object.entries(feeds)) {
    try {
      let items = parseRss(await get(`https://feeds.feedburner.com/rsscna/${slug}`, 'text'), cat)
        .filter(i => !EXCLUDE.test(i.title));
      if (cat === '國際') items = items.filter(i => INTL_KEEP.test(i.title));
      out.categories[cat] = items.filter(i => !seen.has(i.link) && seen.add(i.link)).slice(0, 10);
    } catch (e) { out.errors.push(`${cat}: ${e.message}`); out.categories[cat] = []; }
  }
  try { // 公視併入焦點池，跨分類去重
    const pts = parseRss(await get('https://news.pts.org.tw/xml/newsfeed.xml', 'text'), '焦點')
      .filter(i => !EXCLUDE.test(i.title) && !seen.has(i.link));
    out.categories['焦點'] = [...Object.values(out.categories).flat().slice(0, 6), ...pts.slice(0, 6)]
      .sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 12);
  } catch (e) { out.errors.push(`公視: ${e.message}`); }
  return out;
}

async function energy() {
  const out = { fetchedAt: now.toISOString(), errors: [] };
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out.errors.push(`${name}: ${e.message}`); } };
  await step('crude', async () => { // 能源署國際原油價格（近 30 天三線）
    const csv = await get('https://www2.moeaea.gov.tw/oil111/csv/GlobalOilOpenData.csv', 'text');
    return csv.trim().split('\n').slice(1, 31).map(l => {
      const [date, wti, dubai, brent] = l.split(',');
      return { date, wti: num(wti), dubai: num(dubai), brent: num(brent) };
    }).reverse();
  });
  const symbols = { gold: 'GC=F', copper: 'HG=F', natgas: 'NG=F', wheat: 'ZW=F', soybean: 'ZS=F', corn: 'ZC=F' };
  out.commodities = {};
  for (const [name, sym] of Object.entries(symbols)) {
    try {
      const j = await get(`https://query2.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=1mo`);
      const r = j.chart.result[0];
      out.commodities[name] = r.timestamp.map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), close: r.indicators.quote[0].close[i] }))
        .filter(x => x.close != null);
    } catch (e) { out.errors.push(`${name}: ${e.message}`); }
  }
  await step('cpc', async () => {
    const rows = await get('https://vipmbr.cpc.com.tw/opendata/sixtypeoillistprice');
    return rows.filter(r => /無鉛汽油|柴油/.test(r['產品名稱']) && r['型別名稱'] === '汽柴油零售' && /^(92|95|98)無鉛汽油$|^超級柴油$/.test(r['產品名稱']))
      .map(r => ({ name: r['產品名稱'], price: num(r['參考牌價_金額']), effective: rocToDate(r['牌價生效日期']) }));
  });
  await step('taipower', async () => {
    const j = await get('https://service.taipower.com.tw/data/opendata/apply/file/d006020/001.json');
    const r = j.records?.[1] || {};
    return { reserveRate: num(r.fore_peak_resv_rate), indicator: r.fore_peak_resv_indicator, publishTime: r.publish_time };
  });
  return out;
}

async function weather() { // 泰山區；CWA 鄉鎮頁為個人版例外，失敗退回 Open-Meteo
  const out = { fetchedAt: now.toISOString(), errors: [] };
  try {
    const j = await get('https://api.open-meteo.com/v1/forecast?latitude=25.06&longitude=121.42&hourly=temperature_2m,apparent_temperature,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FTaipei&forecast_days=7');
    out.forecast = j; out.source = 'Open-Meteo';
  } catch (e) { out.errors.push(`forecast: ${e.message}`); }
  try {
    out.aqi = await get('https://air-quality-api.open-meteo.com/v1/air-quality?latitude=25.06&longitude=121.42&hourly=us_aqi&timezone=Asia%2FTaipei');
  } catch (e) { out.errors.push(`aqi: ${e.message}`); }
  out.cwaTownUrl = 'https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6501600';
  return out;
}

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
for (const [name, fn] of [['finance', finance], ['news', news], ['energy', energy], ['weather', weather]]) {
  const data = await fn();
  await writeFile(new URL(`../data/${name}.json`, import.meta.url), JSON.stringify(data));
  console.log(name, 'errors:', data.errors?.length ? data.errors : 'none');
}
