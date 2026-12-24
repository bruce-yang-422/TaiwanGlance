// 每天查詢一次的月報與週報：世界銀行商品月均價、BLS 廢料物價指數、豐興廢鋼收購價、大豐回收牌價。
import { inflateRawSync } from 'node:zlib';
import { RECYCLE_ITEMS, SCRAP_SERIES } from '../js/scrap.mjs';
import { num } from './market-reports.mjs';

const PINK_SHEET_PAGE = 'https://www.worldbank.org/en/research/commodity-markets';
const BLS_URL = 'https://api.bls.gov/publicAPI/v2/timeseries/data/';
const STEEL_URL = 'https://juyi-steel.tw/steel-price-trends/';
const RECYCLE_URL = 'https://www.df-recycle.com/recycle-price';
const pinkColumns = { gold: 'Gold', copper: 'Copper', natgas: 'Natural gas, US', wheat: 'Wheat, US SRW', soybean: 'Soybeans', corn: 'Maize' };

async function download(url, type, options) {
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (TaiwanGlance data fetcher)', ...options?.headers },
    ...(options?.body && { method: 'POST', body: options.body }), signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response[type]();
}

// xlsx 是 zip 檔，依中央目錄取出指定檔案即可，不需額外套件。
function unzip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error('不是有效的 xlsx');
  const files = new Map();
  let offset = buffer.readUInt32LE(end + 16);
  for (let count = buffer.readUInt16LE(end + 10); count > 0; count--) {
    const [method, size, nameLength, extra, comment, local] = [buffer.readUInt16LE(offset + 10), buffer.readUInt32LE(offset + 20),
      buffer.readUInt16LE(offset + 28), buffer.readUInt16LE(offset + 30), buffer.readUInt16LE(offset + 32), buffer.readUInt32LE(offset + 42)];
    files.set(buffer.toString('utf8', offset + 46, offset + 46 + nameLength), () => {
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + size);
      return (method ? inflateRawSync(data) : data).toString('utf8');
    });
    offset += 46 + nameLength + extra + comment;
  }
  return name => {
    if (!files.has(name)) throw new Error(`xlsx 缺少 ${name}`);
    return files.get(name)();
  };
}

export function parsePinkSheet(buffer) {
  const read = unzip(buffer);
  const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  const sheet = (read('xl/workbook.xml').match(/<sheet [^>]*>/g) ?? []).find(tag => attribute(tag, 'name') === 'Monthly Prices');
  const relation = (read('xl/_rels/workbook.xml.rels').match(/<Relationship [^>]*>/g) ?? []).find(tag => attribute(tag, 'Id') === attribute(sheet ?? '', 'r:id'));
  if (!relation) throw new Error('找不到月均價工作表');
  const strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match => match[1].replace(/<[^>]+>/g, '').trim());
  const rows = [...read(`xl/${attribute(relation, 'Target').replace(/^\/?(?:xl\/)?/, '')}`).matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(row =>
    Object.fromEntries([...row[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap(([, tag, content]) => {
      const value = /<v>([\s\S]*?)<\/v>/.exec(content ?? '')?.[1];
      return value === undefined ? [] : [[/r="([A-Z]+)/.exec(tag)?.[1], /t="s"/.test(tag) ? strings[value] : value]];
    })));
  const header = rows.find(row => Object.values(row).includes('Gold'));
  const months = rows.filter(row => /^\d{4}M\d{2}$/.test(row.A)).slice(-13);
  const items = Object.fromEntries(Object.entries(pinkColumns).flatMap(([id, title]) => {
    const column = Object.keys(header ?? {}).find(key => header[key] === title);
    const history = column ? months.flatMap(row => num(row[column]) > 0 ? [{ date: `${row.A.replace('M', '-')}-01`, close: num(row[column]) }] : []) : [];
    return history.length > 1 ? [[id, history]] : [];
  }));
  if (!Object.keys(items).length) throw new Error('找不到商品月均價');
  return items;
}

async function monthlyPrices() {
  const link = /https:\/\/thedocs\.worldbank\.org\/[^"' ]+Historical-Data-Monthly\.xlsx/.exec(await download(PINK_SHEET_PAGE, 'text'))?.[0];
  if (!link) throw new Error('找不到世界銀行月報連結');
  return parsePinkSheet(Buffer.from(await download(link, 'arrayBuffer')));
}

export function parseBlsIndexes(report) {
  return Object.fromEntries((report.Results?.series ?? []).flatMap(({ seriesID, data }) => {
    const rows = data.filter(row => /^M(?:0[1-9]|1[0-2])$/.test(row.period) && num(row.value) > 0)
      .map(row => ({ date: `${row.year}-${row.period.slice(1)}-01`, value: num(row.value) })).sort((a, b) => a.date.localeCompare(b.date));
    const latest = rows.at(-1);
    if (!latest || !Object.hasOwn(SCRAP_SERIES, seriesID)) return [];
    const since = months => {
      const day = new Date(`${latest.date}T00:00:00Z`);
      day.setUTCMonth(day.getUTCMonth() - months);
      const base = rows.find(row => row.date === day.toISOString().slice(0, 10))?.value;
      return base ? (latest.value / base - 1) * 100 : null;
    };
    return [[seriesID, { ...latest, monthly: since(1), yearly: since(12), history: rows.slice(-13) }]];
  }));
}

async function scrapIndexes() {
  const year = new Date().getFullYear();
  const indexes = parseBlsIndexes(await download(BLS_URL, 'json', { headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ seriesid: Object.keys(SCRAP_SERIES), startyear: String(year - 2), endyear: String(year) }) }));
  if (!Object.keys(indexes).length) throw new Error('查無 BLS 廢料物價指數');
  return indexes;
}

// 只取表格中的日期與廢鋼收購價，不擷取網站的分析文字。
export function parseSteelScrap(html) {
  const text = value => value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim();
  const table = [...html.matchAll(/<table[\s\S]*?<\/table>/g)].map(match => match[0])
    .find(value => /廢鋼/.test(text((value.match(/<tr[\s\S]*?<\/tr>/) ?? [''])[0])));
  const lines = [...(table ?? '').matchAll(/<tr[\s\S]*?<\/tr>/g)].map(row => [...row[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(cell => text(cell[1])));
  const column = lines[0]?.findIndex(cell => /^廢鋼/.test(cell)) ?? -1;
  if (column < 1) throw new Error('找不到廢鋼盤價表');
  const rows = lines.slice(1).flatMap(cells => {
    const date = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(cells[0]);
    const price = num(cells[column]);
    return date && price >= 1000 && price <= 50_000 ? [{ date: date.slice(1).join('-'), value: price }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
  const latest = rows.at(-1);
  if (!latest) throw new Error('查無廢鋼盤價');
  return { ...latest, change: rows.length > 1 ? latest.value - rows.at(-2).value : null, history: rows };
}

// 只取五個品項的當日牌價；網站沒有歷史資料，因此逐日累積最近 40 筆。
export function parseRecyclePrices(html, previous) {
  const date = /最後更新<\/div>\s*<div[^>]*>\s*(\d{4})\/(\d{2})\/(\d{2})/.exec(html)?.slice(1).join('-');
  // 逐列解析，避免以「個」「台」計價的品項與下一列混在一起。
  const listed = new Map((html.match(/<tr[\s\S]*?<\/tr>/g) ?? []).flatMap(row => {
    const match = /class="cell-name"[^>]*>([^<]+)<\/span>[\s\S]*?class="cell-price"[^>]*>\s*([\d.]+)\s*<small[^>]*>\s*元\/公斤/.exec(row);
    return match ? [[match[1].trim(), num(match[2])]] : [];
  }));
  const prices = Object.fromEntries(Object.entries(RECYCLE_ITEMS).filter(([, title]) => listed.get(title) > 0).map(([name, title]) => [name, listed.get(title)]));
  if (!date || !Object.keys(prices).length) throw new Error('找不到回收牌價');
  const history = [...(previous?.history ?? []).filter(entry => entry.date !== date), { date, prices }]
    .sort((a, b) => a.date.localeCompare(b.date)).slice(-40);
  return { date, prices, history };
}

const taipeiDay = value => new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
// 當天已成功取得的項目直接沿用，失敗時保留前次結果並於下次執行重試。
export async function loadDailyReports(previous, { forPages, onError }) {
  const sources = {
    monthlyPrices, scrapIndexes,
    // 豐興盤價與大豐牌價未授權轉載，只供本機個人閱讀，不寫入公開站。
    ...(!forPages && {
      steelScrap: async () => parseSteelScrap(await download(STEEL_URL, 'text')),
      recyclePrices: async last => parseRecyclePrices(await download(RECYCLE_URL, 'text'), last),
    }),
  };
  return Object.fromEntries((await Promise.all(Object.entries(sources).map(async ([name, load]) => {
    const last = previous?.[name];
    if (last?.data && taipeiDay(last.checkedAt) === taipeiDay(Date.now())) return [name, last];
    try { return [name, { checkedAt: new Date().toISOString(), data: await load(last?.data) }]; }
    catch (error) { onError(`${name}: ${error.message}`); return [name, last]; }
  }))).filter(([, value]) => value));
}
