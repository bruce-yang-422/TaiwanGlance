// TaiwanGlance 資料預抓腳本（Node 18+，零依賴）
// 用途：前端直抓多數官方端點會被 CORS 擋，改由本腳本（本機或 GitHub Actions）
// 本機輸出 data/local/*.json。使用 Node 22+ 時可從環境變數檔讀取中央氣象署授權碼。
// 執行：node scripts/fetch-data.mjs
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { loadCwaScenicForecasts, loadCwaWeather } from './cwa-weather.mjs';
import { loadLocalEnv } from './local-env.mjs';
import { DEFAULT_WATCH_CODES } from '../js/watchlist.mjs';
import { DEFAULT_WEATHER_PLACE, WEATHER_PLACES } from '../js/cwa-weather.mjs';
import { EARTHQUAKE_URL, airQualityUrl, taiwanEarthquakes } from '../js/open-data.mjs';
import { loadDailyReports } from './commodity-reports.mjs';
import { mergeHistory, otcMonthUrl, parseStockMonth, stockMonthUrl, HISTORY_DAYS } from '../js/stock-history.mjs';
import { num, parseStockCloseReport, parseBreadthReport, parseMarginReport, parseTaifexFutures, parseTaifexForeign, parseTaifexPutCall } from './market-reports.mjs';

const UA = { 'User-Agent': 'Mozilla/5.0 (TaiwanGlance data fetcher)' };
const forPages = process.argv.includes('--pages');
const cwaFromEnvFile = !forPages && loadLocalEnv(['CWA_API_KEY']).has('CWA_API_KEY');
const repository = process.env.GITHUB_REPOSITORY;
const publishedPages = process.env.TAIWANGLANCE_PAGES_URL;
const now = new Date();
const taipei = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));
const ymd = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

async function get(url, type = 'json', retry = false) {
  let r;
  try {
    r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    if (retry) return get(url, type);
    throw e;
  }
  if (retry && r.status >= 500) {
    await r.body?.cancel();
    return get(url, type);
  }
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return type === 'json' ? r.json() : r.text();
}
const rocToDate = s => { // 1151221 -> 2026-12-21
  s = String(s).replaceAll('/', ''); if (!/^\d{7}$/.test(s)) return s;
  return `${+s.slice(0, 3) + 1911}-${s.slice(3, 5)}-${s.slice(5)}`;
};
const isoDate = date => `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`;
const dayMs = 24 * 60 * 60 * 1000;
function last30Days(rows, dateOf) {
  const days = rows.map(row => ({ row, time: Date.parse(dateOf(row)) }))
    .filter(entry => Number.isFinite(entry.time))
    .sort((a, b) => a.time - b.time);
  const cutoff = days.at(-1)?.time - 29 * dayMs;
  return days.filter(entry => entry.time >= cutoff).map(entry => entry.row);
}

async function finance() {
  const out = { fetchedAt: now.toISOString(), errors: [] };
  if (forPages && /^[\w.-]+\/[\w.-]+$/.test(repository ?? '')) out.refreshRepository = repository;
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out.errors.push(`${name}: ${e.message}`); } };
  const closeReports = new Map();
  const today = isoDate(ymd(taipei));
  const taifexReport = (page, params) => get(`https://www.taifex.com.tw/cht/3/${page}?${new URLSearchParams(params)}`, 'text', true);
  const reportDate = date => date.replaceAll('-', '/');

  await step('taiexHistory', async () => { // 近月加權指數與成交值（量能比用）
    const rows = await get('https://openapi.twse.com.tw/v1/exchangeReport/FMTQIK').catch(error => {
      out.errors.push(`FMTQIK OpenAPI: ${error.message}`);
      return [];
    });
    const history = new Map(rows.map(r => {
      const date = rocToDate(r.Date);
      return [date, { date, close: num(r.TAIEX), change: num(r.Change), value: num(r.TradeValue) }];
    }));
    const mergeMonth = report => {
      for (const [rawDate, , value, , close, change] of report.data || []) {
        const date = rocToDate(rawDate);
        if (!history.has(date)) history.set(date, { date, close: num(close), change: num(change), value: num(value) });
      }
    };
    const today = ymd(taipei);
    if (!history.has(isoDate(today))) {
      try {
        mergeMonth(await get(`https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${today}&response=json`));
      } catch (e) { out.errors.push(`taiexHistory (${today}): ${e.message}`); }
    }
    const latest = [...history.keys()].sort().at(-1);
    if (!latest) throw new Error('查無加權指數資料');
    const [year, month] = latest.split('-').map(Number);
    for (let offset = 1; offset <= 2 && [...history.values()].filter(r => r.value > 0).length < 21; offset++) {
      const previous = new Date(year, month - 1 - offset, 1);
      try {
        const report = await get(`https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${ymd(previous)}&response=json`);
        mergeMonth(report);
      } catch (e) { out.errors.push(`taiexHistory (${ymd(previous)}): ${e.message}`); }
    }
    return [...history.values()].sort((a, b) => a.date.localeCompare(b.date));
  });
  await step('tpexHistory', async () => {
    const rows = await get('https://www.tpex.org.tw/openapi/v1/tpex_index', 'json', true);
    return rows.map(r => ({ date: `${r.Date.slice(0,4)}-${r.Date.slice(4,6)}-${r.Date.slice(6)}`, close: num(r.Close), change: num(r.Change) }));
  });
  await step('stocks', async () => { // 上市全市場收盤（關注清單與備援漲跌家數）
    let rows = await get('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL').catch(error => {
      out.errors.push(`STOCK_DAY_ALL OpenAPI: ${error.message}`);
      return [];
    });
    let date = rows[0] ? rocToDate(rows[0].Date) : '';
    const target = out.taiexHistory?.at(-1)?.date ?? today;
    if (!date || date < target) {
      const requested = target.replaceAll('-', '');
      try {
        const report = await get(`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${requested}&type=ALLBUT0999&response=json`, 'json', true);
        const current = parseStockCloseReport(report, requested);
        if (current.length) {
          rows = current;
          date = target;
          closeReports.set(requested, report);
        }
      } catch (error) { out.errors.push(`上市每日收盤行情 (${target}): ${error.message}`); }
    }
    if (!date || !rows.length) throw new Error('查無上市收盤行情');
    let up = 0, down = 0, flat = 0, limitUp = 0, limitDown = 0;
    const watch = {};
    for (const r of rows) {
      const ch = num(r.Change), close = num(r.ClosingPrice);
      if (!close) continue;
      watch[r.Code] = { name: r.Name, close, change: ch, volume: num(r.TradeVolume) };
      if (ch == null || !/^[1-9]\d{3}$/.test(r.Code)) continue;
      if (ch > 0) up++; else if (ch < 0) down++; else flat++;
      const prev = close - ch, pct = prev ? ch / prev * 100 : 0;
      if (pct >= 9.5) limitUp++; if (pct <= -9.5) limitDown++;
    }
    return { date, breadth: { up, down, flat, limitUp, limitDown }, watch };
  });
  await step('stockBreadth', async () => {
    const dates = new Set([today, out.taiexHistory?.at(-1)?.date, out.stocks?.date].filter(Boolean));
    for (const date of dates) {
      try {
        const queryDate = date.replaceAll('-', '');
        const shared = closeReports.get(queryDate);
        const fromShared = shared && parseBreadthReport(shared, queryDate);
        if (fromShared) return fromShared;
        const report = await get(`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${queryDate}&type=MS&response=json`);
        const breadth = parseBreadthReport(report, queryDate);
        if (breadth) return breadth;
      } catch (e) { out.errors.push(`stockBreadth (${date}): ${e.message}`); }
    }
    throw new Error('查無股票漲跌家數');
  });
  await step('otcWatch', async () => { // 上櫃全市場收盤
    const rows = await get('https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes', 'json', true);
    const watch = {};
    for (const r of rows) {
      const close = num(r.Close);
      if (close) watch[r.SecuritiesCompanyCode] = { name: r.CompanyName, date: rocToDate(r.Date), close, change: num(r.Change), volume: num(r.TradingShares) };
    }
    return watch;
  });
  await step('watchHistory', async () => { // 預設關注清單近 30 天收盤，沿用前次結果後只補缺少的月份
    const previous = (await previousSnapshots('finance', data => Boolean(data?.watchHistory))).find(data => data?.watchHistory)?.watchHistory ?? {};
    const histories = {};
    let failures = 0;
    for (const code of DEFAULT_WATCH_CODES) {
      const listed = out.stocks?.watch?.[code];
      const quote = listed ?? out.otcWatch?.[code];
      const latest = listed ? out.stocks.date : quote?.date;
      let rows = mergeHistory(previous[code] ?? [], latest ? [{ date: latest, close: quote.close, volume: Math.round(quote.volume / 1000) }] : []);
      const end = latest ?? today;
      const start = isoDate(ymd(new Date(Date.parse(`${end}T00:00:00`) - HISTORY_DAYS * dayMs)));
      const known = new Set(rows.map(row => row.date));
      const expected = (out.taiexHistory ?? []).map(row => row.date).filter(date => date >= start && date <= end && !known.has(date));
      const months = new Set(expected.map(date => date.slice(0, 7)));
      if (!previous[code]?.length) {
        for (let time = Date.parse(start); time <= Date.parse(end); time += dayMs) months.add(new Date(time).toISOString().slice(0, 7));
      }
      for (const month of [...months].sort().reverse()) {
        if (failures >= 3) break; // 來源拒絕連線時停止，留待下次補齊。
        try {
          rows = mergeHistory(parseStockMonth(await get((quote && !listed ? otcMonthUrl : stockMonthUrl)(code, month))), rows);
          failures = 0;
        } catch (error) {
          failures++;
          out.errors.push(`個股歷史 ${code} ${month}: ${error.message}`);
        }
        await new Promise(resolve => setTimeout(resolve, 1800)); // 證交所限制短時間大量查詢
      }
      if (rows.length) histories[code] = rows;
    }
    return histories;
  });
  if (!forPages) await step('institutional', async () => { // 三大法人買賣金額（往前找最近有資料的交易日）
    for (let i = 0; i < 7; i++) {
      const d = new Date(taipei); d.setDate(d.getDate() - i);
      const j = await get(`https://www.twse.com.tw/rwd/zh/fund/BFI82U?dayDate=${ymd(d)}&type=day&response=json`);
      if (j.stat === 'OK' && j.data?.length)
        return { date: isoDate(j.date), rows: j.data.map(r => ({ name: r[0], buy: num(r[1]), sell: num(r[2]), net: num(r[3]) })) };
    }
    throw new Error('近 7 日無法人資料');
  });
  await step('otcInstitutional', async () => {
    const rows = await get('https://www.tpex.org.tw/openapi/v1/tpex_3insti_summary', 'json', true);
    if (!rows.length) throw new Error('查無上櫃三大法人資料');
    return { date: rocToDate(rows[0].Date), rows: rows.map(row => ({ name: row.Investor.trim(), net: num(row.Net) })) };
  });
  await step('margin', async () => { // 融資融券餘額合計（上市）
    const expected = out.taiexHistory?.at(-1)?.date;
    try {
      for (let offset = 0; offset < 7; offset++) {
        const day = new Date(taipei);
        day.setDate(day.getDate() - offset);
        const requested = ymd(day);
        const report = await get(`https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN?date=${requested}&selectType=MS&response=json`);
        const result = parseMarginReport(report, requested);
        if (result) return result;
        if (expected === isoDate(requested) && /沒有符合條件的資料/.test(report.stat ?? '')) {
          out.marginPendingDate = expected;
        }
      }
    } catch (error) {
      out.errors.push(`信用交易統計: ${error.message}`);
    }
    const rows = await get('https://openapi.twse.com.tw/v1/exchangeReport/MI_MARGN');
    if (!rows.length) throw new Error('查無上市融資融券資料');
    let mToday = 0, mPrev = 0, sToday = 0, sPrev = 0;
    for (const r of rows) {
      mToday += num(r['融資今日餘額']) || 0; mPrev += num(r['融資前日餘額']) || 0;
      sToday += num(r['融券今日餘額']) || 0; sPrev += num(r['融券前日餘額']) || 0;
    }
    return { marginLots: mToday, marginChange: mToday - mPrev, shortLots: sToday, shortChange: sToday - sPrev };
  });
  await step('futures', async () => { // 台指期、電子期、金融期日夜盤（近月）
    const rows = await get('https://openapi.taifex.com.tw/v1/DailyMarketReportFut').catch(error => {
      out.errors.push(`DailyMarketReportFut OpenAPI: ${error.message}`);
      return [];
    });
    const cashDay = out.taiexHistory?.at(-1)?.date ?? today;
    // 上午結束的夜盤可能已公布，但同日現貨尚未收盤。夜盤一律按期交所歸屬日查詢。
    const nightDay = taipei.getHours() >= 5 && today > cashDay ? today : cashDay;
    const contracts = Object.fromEntries(await Promise.all(['TX', 'TE', 'TF'].map(async code => {
      const quotes = rows.filter(row => row.Contract === code && /^\d{8}$/.test(row.Date) && /^\d{6}$/.test(row['ContractMonth(Week)']));
      async function pick(night, target) {
        const row = quotes.filter(item => item.TradingSession === (night ? '盤後' : '一般'))
          .sort((a, b) => b.Date.localeCompare(a.Date) || a['ContractMonth(Week)'].localeCompare(b['ContractMonth(Week)']))[0];
        const last = num(row?.Last), volume = num(row?.Volume);
        const cached = row && (last != null || volume === 0) ? { date: isoDate(row.Date), month: row['ContractMonth(Week)'],
          last, change: num(row.Change), volume, ...(last == null && { noTrade: true }) } : undefined;
        if (cached?.date >= target) return cached;
        try {
          const html = await taifexReport('futDailyMarketReport', { queryDate: reportDate(target), queryType: '2', marketCode: night ? '1' : '0', commodity_id: code });
          return parseTaifexFutures(html, target, code, night) ?? cached;
        } catch (error) {
          out.errors.push(`期貨每日行情 ${code} ${night ? '夜盤' : '日盤'} ${target}: ${error.message}`);
          return cached;
        }
      }
      const [day, night] = await Promise.all([pick(false, cashDay), pick(true, nightDay)]);
      return [code, { day, night }];
    })));
    return { ...contracts.TX, contracts };
  });
  await step('foreignFutures', async () => { // 外資台股期貨未平倉淨口數
    const rows = await get('https://openapi.taifex.com.tw/v1/MarketDataOfMajorInstitutionalTradersDetailsOfFuturesContractsBytheDate').catch(error => {
      out.errors.push(`期貨三大法人 OpenAPI: ${error.message}`);
      return [];
    });
    const r = rows.filter(x => x.ContractCode === '臺股期貨' && x.Item === '外資及陸資' && /^\d{8}$/.test(x.Date))
      .sort((a, b) => b.Date.localeCompare(a.Date))[0];
    const netOI = num(r?.['OpenInterest(Net)']), netTrading = num(r?.['TradingVolume(Net)']);
    const baseline = r && netOI != null && netTrading != null ? { date: r.Date, netOI, netTrading } : null;
    const target = out.taiexHistory?.at(-1)?.date ?? today;
    if (!baseline || isoDate(baseline.date) < target) {
      try {
        const report = await taifexReport('futContractsDateExcel', { queryDate: reportDate(target), queryType: '2' });
        const parsed = parseTaifexForeign(report, target);
        if (parsed) return parsed;
      } catch (error) { out.errors.push(`期貨三大法人報表 (${target}): ${error.message}`); }
    }
    if (baseline) return baseline;
    throw new Error('查無外資台股期貨列');
  });
  await step('putCall', async () => {
    const rows = await get('https://openapi.taifex.com.tw/v1/PutCallRatio').catch(error => {
      out.errors.push(`PutCallRatio OpenAPI: ${error.message}`);
      return [];
    });
    const r = rows.filter(x => /^\d{8}$/.test(x.Date)).sort((a, b) => b.Date.localeCompare(a.Date))[0];
    const volumeRatio = num(r?.['PutCallVolumeRatio%']), oiRatio = num(r?.['PutCallOIRatio%']);
    const baseline = r && volumeRatio != null && oiRatio != null ? { date: r.Date, volumeRatio, oiRatio } : null;
    const target = out.taiexHistory?.at(-1)?.date ?? today;
    if (!baseline || isoDate(baseline.date) < target) {
      try {
        const date = reportDate(target);
        const report = await taifexReport('pcRatioExcel', { queryStartDate: date, queryEndDate: date });
        const parsed = parseTaifexPutCall(report, target);
        if (parsed) return parsed;
      } catch (error) { out.errors.push(`Put/Call 報表 (${target}): ${error.message}`); }
    }
    if (baseline) return baseline;
    throw new Error('查無 Put/Call 資料');
  });
  await step('fx', async () => { // 美元/台幣（每日更新的公開匯率）
    if (forPages) {
      const rows = await get('https://cpx.cbc.gov.tw/api/OpenData/FTDOpenData_Day');
      const latest = rows.findLast(r => /^\d{8}$/.test(r['日期']) && num(r.NTD_USD) > 0);
      if (!latest) throw new Error('查無中央銀行收盤匯率');
      return { usdTwd: num(latest.NTD_USD), updated: isoDate(latest['日期']), source: '中央銀行' };
    }
    const j = await get('https://open.er-api.com/v6/latest/USD');
    const usdTwd = num(j.rates?.TWD);
    const cross = currency => usdTwd > 0 && num(j.rates?.[currency]) > 0 ? usdTwd / num(j.rates[currency]) : null;
    return { usdTwd, jpyTwd: cross('JPY'), cnyTwd: cross('CNY'), updated: j.time_last_update_utc, source: 'ExchangeRate-API' };
  });
  if (!forPages) await step('intraday', async () => { // 盤中快照：先試證交所 MIS，失敗退 Yahoo（延遲約 15–20 分鐘）
    try {
      const codes = ['tse_t00.tw', ...DEFAULT_WATCH_CODES.map(c => `${out.otcWatch?.[c] ? 'otc' : 'tse'}_${c}.tw`)].join('|');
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
      await Promise.all(DEFAULT_WATCH_CODES.map(async c => {
        const markets = out.otcWatch?.[c] ? ['TWO', 'TW'] : ['TW', 'TWO'];
        for (const market of markets) {
          try {
            items[c] = await chart(`${c}.${market}`);
            break;
          } catch {}
        }
      }));
      return { source: 'Yahoo Finance（約延遲 15–20 分鐘）', items, misError: e.message };
    }
  });
  return out;
}

const EXCLUDE = /緋聞|外遇|劈腿|離婚|戀情|約會|樂透|威力彩|大樂透|今彩|開獎|頭獎|中獎號碼/;
const INTL_KEEP = /戰|軍|飛彈|核|地震|颱風|洪水|火災|爆炸|墜機|選舉|總統|總理|制裁|關稅|央行|利率|通膨|輝達|台積|半導體|AI|人工智慧|晶片|能源|石油|油價|疫情|病毒|峰會|條約|協議|股市|經濟|貿易|科技|太空|氣候/;
const rssEntities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function rssPlainText(value) {
  return value?.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, key) => rssEntities[key])
    .replace(/\s+/g, ' ').trim();
}
// 不同媒體報導同一事件時標題多有重疊，以雙字詞重疊比例判斷。
const titlePairs = title => {
  const text = title.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
  return new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, index) => text.slice(index, index + 2)));
};
function similarTitles(a, b) {
  const shared = [...a].filter(pair => b.has(pair)).length;
  return shared >= 5 && shared / Math.min(a.size, b.size) >= 0.45;
}
function parseRss(xml, category, source = '中央通訊社') {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const g = tag => (m[1].match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`)) || [])[1]?.trim();
    items.push({
      title: g('title'), link: g('feedburner:origLink') || g('link'), pubDate: g('pubDate'),
      summary: rssPlainText(g('description')), category, source,
    });
  }
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) { // 公視 Atom
    const title = (m[1].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1]?.trim();
    const link = (m[1].match(/<link[^>]*href="([^"]+)"/) || [])[1];
    const pubDate = (m[1].match(/<updated>([\s\S]*?)<\/updated>/) || [])[1]?.trim();
    const summary = rssPlainText(m[1].match(/<summary(?:\s[^>]*)?>([\s\S]*?)<\/summary>/)?.[1]);
    items.push({ title, link, pubDate, summary, category, source: '公視' });
  }
  return items.flatMap(item => {
    if (!item.title || !item.link) return [];
    try {
      const url = new URL(item.link.replaceAll('&amp;', '&'));
      if (!['https:', 'http:'].includes(url.protocol)) return [];
      url.hash = '';
      for (const key of [...url.searchParams.keys()]) {
        if (key.startsWith('utm_') || key === 'fbclid') url.searchParams.delete(key);
      }
      return [{ ...item, link: url.href }];
    } catch { return []; }
  });
}
async function news() {
  const feeds = {
    政治: ['politics'], 國際: ['intworld'], 社會生活: ['social', 'lifehealth'], 產經: ['finance', 'technology'],
  };
  const out = { fetchedAt: now.toISOString(), categories: {}, errors: [] };
  const byTime = (a, b) => (Date.parse(b.pubDate) || 0) - (Date.parse(a.pubDate) || 0);
  const newsByCategory = {};
  const load = async (name, url) => {
    try { return parseRss(await get(url, 'text'), '', name).filter(i => !EXCLUDE.test(i.title)); }
    catch (e) { out.errors.push(`${name}: ${e.message}`); return []; }
  };
  for (const [cat, slugs] of Object.entries(feeds)) {
    newsByCategory[cat] = [];
    for (const slug of slugs) {
      try {
        let items = parseRss(await get(`https://feeds.feedburner.com/rsscna/${slug}`, 'text'), cat)
          .filter(i => !EXCLUDE.test(i.title));
        if (cat === '國際') items = items.filter(i => INTL_KEEP.test(i.title));
        newsByCategory[cat].push(items.sort(byTime));
      } catch (e) { out.errors.push(`${cat}（${slug}）: ${e.message}`); }
    }
  }
  let pts = [];
  if (!forPages) {
    try {
      pts = parseRss(await get('https://news.pts.org.tw/xml/newsfeed.xml', 'text'), '焦點')
        .filter(i => !EXCLUDE.test(i.title)).sort(byTime);
    } catch (e) { out.errors.push(`公視: ${e.message}`); }
  }
  const seen = new Set();
  const chosen = [];
  const claim = item => {
    if (seen.has(item.link)) return false;
    const pairs = titlePairs(item.title);
    if (chosen.some(other => other.source !== item.source && similarTitles(other.pairs, pairs))) return false;
    seen.add(item.link);
    chosen.push({ source: item.source, pairs });
    return true;
  };
  // 各來源輪流取一則，避免更新較慢的來源被擠掉，也讓不足的則數由其他來源補上。
  const take = (sources, limit) => {
    const queues = sources.map(items => [...items]);
    const selected = [];
    while (selected.length < limit && queues.some(queue => queue.length)) {
      for (const queue of queues) {
        while (queue.length && selected.length < limit) {
          const item = queue.shift();
          if (claim(item)) { selected.push(item); break; }
        }
      }
    }
    return selected.sort(byTime);
  };
  const cnaNews = Object.values(newsByCategory).flat(2).sort(byTime);
  const ptsHighlights = take([pts], 6);
  out.categories['焦點'] = [...ptsHighlights, ...take([cnaNews], 12 - ptsHighlights.length)].sort(byTime);
  for (const [cat, sources] of Object.entries(newsByCategory)) {
    out.categories[cat] = take(sources, sources.length > 1 ? 16 : 10);
  }
  // 報導者採 CC BY-NC-ND 3.0 TW，只列原標題與連結，不改寫摘要。
  const reporter = await load('報導者', 'https://public.twreporter.org/rss/twreporter-rss.xml');
  out.categories['深度'] = take([reporter.sort(byTime)], 6)
    .map(({ title, link, pubDate, source }) => ({ title, link, pubDate, source, license: 'CC BY-NC-ND 3.0 TW' }));
  return out;
}

async function energy() {
  const out = { fetchedAt: now.toISOString(), errors: [] };
  const [previous] = await previousSnapshots('energy', data => Boolean(data?.daily));
  out.daily = await loadDailyReports(previous?.daily, { forPages, onError: message => out.errors.push(message) });
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out.errors.push(`${name}: ${e.message}`); } };
  await step('crude', async () => { // 能源署國際原油價格（近 30 天三線）
    const base = 'https://www2.moeaea.gov.tw/oil111';
    const summarize = rows => last30Days(rows.filter(({ date, wti, dubai, brent }) =>
      /^\d{8}$/.test(date) && [wti, dubai, brent].some(Number.isFinite)), row => isoDate(row.date));
    try {
      const start = new Date(taipei);
      start.setDate(start.getDate() - 44);
      const queryDate = day => isoDate(ymd(day)).replaceAll('-', '/');
      const response = await fetch(`${base}/CrudeOil/GetRangePrice`, {
        method: 'POST', headers: UA, signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({ unit: 'day', start: queryDate(start), end: queryDate(taipei) }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      const report = await response.json();
      if (report.res !== '01' || !Array.isArray(report.data?.crudeoil)) throw new Error('查無國際原油日價');
      const rows = summarize(report.data.crudeoil.map(({ SurDate, WestT, Dubit, Burant }) => ({
        date: String(SurDate).replaceAll('/', ''), wti: num(WestT), dubai: num(Dubit), brent: num(Burant),
      })));
      if (!rows.length) throw new Error('查無有效的國際原油日價');
      return rows;
    } catch (e) { out.errors.push(`crude (能源署日價): ${e.message}`); }

    const csv = await get(`${base}/csv/GlobalOilOpenData.csv`, 'text');
    const rows = csv.trim().split('\n').slice(1).map(l => {
      const [date, wti, dubai, brent] = l.split(',');
      return { date, wti: num(wti), dubai: num(dubai), brent: num(brent) };
    });
    return summarize(rows);
  });
  const symbols = { gold: 'GC=F', copper: 'HG=F', natgas: 'NG=F', wheat: 'ZW=F', soybean: 'ZS=F', corn: 'ZC=F' };
  out.commodities = {};
  if (!forPages) for (const [name, sym] of Object.entries(symbols)) {
    try {
      const j = await get(`https://query2.finance.yahoo.com/v8/finance/chart/${sym}?interval=1d&range=1mo`);
      const r = j.chart.result[0];
      const rows = r.timestamp.map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), close: r.indicators.quote[0].close[i] }))
        .filter(x => Number.isFinite(x.close));
      out.commodities[name] = last30Days(rows, row => row.date);
    } catch (e) { out.errors.push(`${name}: ${e.message}`); }
  }
  await step('cpc', async () => {
    const rows = await get('https://vipmbr.cpc.com.tw/opendata/sixtypeoillistprice');
    return rows.filter(r => /無鉛汽油|柴油/.test(r['產品名稱']) && r['型別名稱'] === '汽柴油零售' && /^(92|95|98)無鉛汽油$|^超級柴油$/.test(r['產品名稱']))
      .map(r => ({ name: r['產品名稱'], price: num(r['參考牌價_金額']), effective: rocToDate(r['牌價生效日期']) }));
  });
  await step('taipower', async () => {
    const j = await get('https://service.taipower.com.tw/data/opendata/apply/file/d006020/001.json', 'json', true);
    const r = j.records?.find(record => num(record.fore_peak_resv_rate) != null);
    if (!r) throw new Error('查無台電備轉容量率');
    const current = j.records.find(record => num(record.curr_load) != null);
    return {
      reserveRate: num(r.fore_peak_resv_rate), indicator: r.fore_peak_resv_indicator,
      publishTime: r.publish_time, currentLoad: num(current?.curr_load),
    };
  });
  return out;
}

// USGS 過去一週公開快訊。
const earthquakes = async () => taiwanEarthquakes(await get(EARTHQUAKE_URL));

async function weather() {
  const sharedSources = new Map();
  const sharedGet = (url, ...options) => {
    if (!sharedSources.has(url)) sharedSources.set(url, get(url, ...options));
    return sharedSources.get(url);
  };
  async function district(place) {
    const [forecast, air] = await Promise.all([
      loadCwaWeather(sharedGet, now, forPages ? undefined : process.env.CWA_API_KEY?.trim(), place),
      get(airQualityUrl(place))
        .then(aqi => ({ aqi }), error => ({ error })),
    ]);
    if (cwaFromEnvFile && forecast.forecast.hourly?.source === 'cwa-opendata') {
      forecast.forecast.hourly.fromEnvFile = true;
    }
    if (air.error) forecast.errors.push(`aqi: ${air.error.message}`);
    return { ...forecast, aqi: air.aqi };
  }
  const [districts, seismic, scenic] = await Promise.all([
    Promise.all(Object.entries(WEATHER_PLACES).map(async ([id, place]) => [id, await district(place)])),
    earthquakes().then(earthquakes => ({ earthquakes }), error => ({ error })),
    loadCwaScenicForecasts(get, now).catch(error => ({ errors: [error.message] })),
  ]);
  const { [DEFAULT_WEATHER_PLACE]: main, ...locations } = Object.fromEntries(districts);
  const errors = [...main.errors, ...Object.entries(locations).flatMap(([id, { errors: failed }]) =>
    failed.map(error => `${WEATHER_PLACES[id].name} ${error}`))];
  if (seismic.error) errors.push(`earthquakes: ${seismic.error.message}`);
  errors.push(...scenic.errors.map(error => `國家風景區：${error}`));
  return { fetchedAt: now.toISOString(), ...main, locations, earthquakes: seismic.earthquakes, scenic: scenic.forecasts, errors };
}

// 公開部署只讀 dist/data，避免把倉庫裡的個人版快照混入 Pages。
const bundledDataDir = new URL('../data/', import.meta.url);
const localDataDir = new URL('local/', bundledDataDir);
const outputDir = forPages ? new URL('../dist/data/', import.meta.url) : localDataDir;
const retainedFields = {
  finance: {
    tpexHistory: data => Boolean(data?.tpexHistory?.length),
    otcWatch: data => Object.keys(data?.otcWatch ?? {}).length > 0,
    otcInstitutional: data => Boolean(data?.otcInstitutional?.rows?.length),
  },
  energy: {
    taipower: data => Number.isFinite(data?.taipower?.reserveRate),
  },
};

async function previousSnapshots(name, ...usable) {
  const file = `${name}.json`;
  const snapshots = [];
  if (forPages && publishedPages) {
    try {
      const base = new URL(publishedPages.replace(/\/?$/, '/'));
      if (base.protocol === 'https:') snapshots.push(await get(new URL(`data/${file}`, base)));
    } catch { /* 本次無法讀取已發布的資料，改試倉庫內的初始快照。 */ }
  }
  for (const folder of (forPages ? [bundledDataDir] : [localDataDir, bundledDataDir])) {
    if (usable.every(check => snapshots.some(check))) break;
    try {
      snapshots.push(JSON.parse(await readFile(new URL(file, folder), 'utf8')));
    } catch { /* 沒有本機快照時保留原始抓取結果。 */ }
  }
  return snapshots;
}

async function retainPrevious(data, name) {
  const missing = Object.entries(retainedFields[name] ?? {}).filter(([, usable]) => !usable(data));
  if (!missing.length) return;
  const snapshots = await previousSnapshots(name, ...missing.map(([, usable]) => usable));
  // 只沿用允許發布的指定欄位，保留最早抓取時間，避免累次展延舊資料。
  for (const [key, usable] of missing) {
    const previous = snapshots.find(usable);
    if (!previous) continue;
    data[key] = previous[key];
    data.retainedFrom ??= {};
    data.retainedFrom[key] = previous.retainedFrom?.[key] ?? previous.fetchedAt ?? '未知';
  }
}

await mkdir(outputDir, { recursive: true });
const datasets = await Promise.all(Object.entries({ finance, news, energy, weather })
  .map(async ([name, load]) => [name, await load()]));
for (const [name, data] of datasets) {
  await retainPrevious(data, name);
  if (forPages && name === 'finance' && !data.taiexHistory?.length && !data.stocks?.date) {
    throw new Error(`上市行情無法取得：${data.errors.join('；')}`);
  }
  await writeFile(new URL(`${name}.json`, outputDir), JSON.stringify(data));
  console.log(name, 'errors:', data.errors?.length ? data.errors : 'none');
}
