// 個股每日收盤：解析交易所月報表，並計算近 7 天與近 30 天走勢。瀏覽器與抓取腳本共用。
const DAY = 86_400_000;
export const HISTORY_DAYS = 40; // 比 30 天多留幾天，遇到連假仍有比較基準。
const number = value => {
  const result = Number(String(value ?? '').replaceAll(',', ''));
  return String(value ?? '').trim() && Number.isFinite(result) ? result : null;
};

export const stockMonthUrl = (code, date) =>
  `https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY?date=${date.slice(0, 7).replace('-', '')}01&stockNo=${code}&response=json`;
export const otcMonthUrl = (code, date) =>
  `https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock?code=${code}&date=${date.slice(0, 7).replace('-', '/')}/01&response=json`;

// 上市報表以股為單位，上櫃報表以張為單位，一律換算為張。
export function parseStockMonth(report) {
  const table = report?.tables?.[0] ?? report;
  const fields = (table?.fields ?? []).map(field => field.replace(/\s/g, ''));
  const date = fields.indexOf('日期'), close = fields.findIndex(field => /^收盤價?$/.test(field));
  const shares = fields.indexOf('成交股數'), volume = shares >= 0 ? shares : fields.indexOf('成交張數');
  if ([date, close, volume].includes(-1)) return [];
  return (table.data ?? []).flatMap(row => {
    const match = /^(\d{3})\/(\d{2})\/(\d{2})/.exec(row[date]);
    const price = number(row[close]), amount = number(row[volume]);
    if (!match || !(price > 0)) return [];
    return [{ date: `${Number(match[1]) + 1911}-${match[2]}-${match[3]}`, close: price,
      volume: amount == null ? null : Math.round(shares >= 0 ? amount / 1000 : amount) }];
  });
}

export function mergeHistory(...lists) {
  const days = new Map(lists.flat().filter(row => row?.date && row.close > 0).map(row => [row.date, row]));
  const rows = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  const cutoff = Date.parse(rows.at(-1)?.date) - HISTORY_DAYS * DAY;
  return rows.filter(row => Date.parse(row.date) >= cutoff);
}

// 以 N 天前（含）最近一個交易日的收盤為基準。資料不足時回傳 null，避免把較短期間當成 N 天。
export function priceTrend(rows, days) {
  const latest = rows?.at(-1);
  if (!latest) return null;
  const start = Date.parse(latest.date) - days * DAY;
  const base = rows.findLast(row => Date.parse(row.date) <= start)
    ?? (Date.parse(rows[0].date) - start <= 10 * DAY && rows.length > 1 && days >= 30 ? rows[0] : null);
  if (!base) return null;
  const period = rows.filter(row => row.date > base.date);
  const closes = [base, ...period].map(row => row.close);
  const volumes = period.map(row => row.volume).filter(Number.isFinite);
  return { from: base.date, to: latest.date, percent: (latest.close / base.close - 1) * 100, high: Math.max(...closes), low: Math.min(...closes),
    averageVolume: volumes.length ? volumes.reduce((sum, value) => sum + value, 0) / volumes.length : null, rows: period };
}
