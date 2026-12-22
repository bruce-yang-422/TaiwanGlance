export const num = value => {
  const number = parseFloat(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(number) ? number : null;
};

const isoDate = date => date.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
const plainText = value => String(value ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim();

export function parseStockCloseReport(report, requestedDate) {
  if (report.date !== requestedDate) return [];
  const table = report.tables?.find(item => item.fields?.includes('證券代號') && item.fields.includes('收盤價'));
  if (!table?.data?.length) return [];
  const index = name => table.fields.indexOf(name);
  const [code, name, price, volume, mark, amount] = [
    '證券代號', '證券名稱', '收盤價', '成交股數', '漲跌(+/-)', '漲跌價差',
  ].map(index);
  if ([code, name, price, volume, mark, amount].includes(-1)) return [];
  return table.data.flatMap(row => {
    const close = num(row[price]);
    if (close == null || close <= 0) return [];
    const sign = plainText(row[mark]);
    const difference = num(row[amount]);
    // 除權息等特殊註記無可直接比較的漲跌價差。
    const change = sign === '+' ? difference : sign === '-' && difference != null ? -difference
      : !sign && difference === 0 ? 0 : null;
    return [{ Code: row[code], Name: row[name], ClosingPrice: close, Change: change, TradeVolume: row[volume] }];
  });
}

export function parseBreadthReport(report, requestedDate) {
  if (report.date !== requestedDate) return null;
  const table = report.tables?.find(item => item.title === '漲跌證券數合計');
  const column = table?.fields?.indexOf('股票') ?? -1;
  if (column < 0) return null;
  const count = label => table.data?.find(row => row[0].startsWith(label))?.[column];
  const [up, limitUp] = (count('上漲') ?? '').split('(').map(num);
  const [down, limitDown] = (count('下跌') ?? '').split('(').map(num);
  const flat = num(count('持平'));
  if (![up, down, flat, limitUp, limitDown].every(Number.isFinite)) return null;
  return { date: isoDate(requestedDate), up, down, flat, limitUp, limitDown };
}

export function parseMarginReport(report, requestedDate) {
  if (report.date !== requestedDate) return null;
  const data = report.tables?.find(table => table.title?.includes('信用交易統計'))?.data;
  const balance = label => {
    const row = data?.find(item => item[0].startsWith(label));
    return [num(row?.[4]), num(row?.[5])];
  };
  const [marginPrev, marginLots] = balance('融資(交易單位)');
  const [shortPrev, shortLots] = balance('融券(交易單位)');
  const [amountPrev, amount] = balance('融資金額');
  if (![marginPrev, marginLots, shortPrev, shortLots, amountPrev, amount].every(Number.isFinite)) return null;
  return {
    date: isoDate(requestedDate), marginLots, marginChange: marginLots - marginPrev,
    shortLots, shortChange: shortLots - shortPrev, marginAmount: amount * 1000,
    marginAmountChange: (amount - amountPrev) * 1000,
  };
}

function reportRows(html) {
  const source = html.replace(/<!--[\s\S]*?-->/g, '');
  return [...source.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
    [...row.matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)].map(([, cell]) => plainText(cell).replace(/\s+/g, ' ')));
}

export function parseTaifexFutures(html, date, code, night) {
  const queryDay = date.replaceAll('-', '/');
  const heading = night ? '盤後交易時段行情表' : '一般交易時段行情表';
  const reportedDate = html.match(/<p\b[^>]*>\s*日期[:：]\s*(\d{4}\/\d{2}\/\d{2})\s*<\/p>/i)?.[1];
  if (reportedDate !== queryDay || !html.includes(heading)) return null;
  // 僅讀行情表。後面的價差表欄位較少，價格與交易量的意義也不同。
  const rows = reportRows(html).filter(row => row[0] === code && /^\d{6}$/.test(row[1]) && row.length >= 15);
  const row = rows.sort((a, b) => a[1].localeCompare(b[1]))[0];
  if (!row) return null;
  const last = num(row[5]);
  const volume = num(row.at(-7));
  if (last == null && volume !== 0) return null;
  return { date, month: row[1], last, change: num(row[6].replace(/^[▲▼]\s*/, '')), volume, ...(last == null && { noTrade: true }) };
}

export function parseTaifexForeign(html, requestedDate) {
  const rows = reportRows(html);
  if (!rows.some(row => row.some(cell => cell.endsWith('日期' + requestedDate.replaceAll('-', '/'))))) return null;
  const start = rows.findIndex(row => row[1] === '臺股期貨');
  if (start < 0) return null;
  // 商品名稱跨三列。外資那一列只有身份別及往後的數據欄位。
  const row = rows.slice(start, start + 3).find(cells => /^外資(?:及陸資)?$/.test(cells.at(-13)));
  const netTrading = num(row?.at(-8));
  const netOI = num(row?.at(-2));
  if (netTrading == null || netOI == null) return null;
  return { date: requestedDate.replaceAll('-', ''), netTrading, netOI };
}

export function parseTaifexPutCall(html, requestedDate) {
  const row = reportRows(html).find(cells => cells[0] === requestedDate.replaceAll('-', '/') && cells.length === 7);
  const volumeRatio = num(row?.[3]);
  const oiRatio = num(row?.[6]);
  if (volumeRatio == null || oiRatio == null) return null;
  return { date: requestedDate.replaceAll('-', ''), volumeRatio, oiRatio };
}
