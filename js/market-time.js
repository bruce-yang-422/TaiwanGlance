const taipeiDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' });

export function marketDay(value) {
  if (!value) return '';
  const civil = typeof value === 'string' && value.match(/^(\d{4})[-/]?(\d{2})[-/]?(\d{2})(?:T\d{2}:\d{2}(?::\d{2})?)?$/);
  if (civil) return `${civil[1]}-${civil[2]}-${civil[3]}`;
  const timestamp = new Date(value);
  return Number.isFinite(timestamp.getTime()) ? taipeiDay.format(timestamp) : '';
}

export function latestCashDay(finance) {
  return [finance.taiexHistory?.at(-1)?.date, finance.tpexHistory?.at(-1)?.date, finance.stocks?.date]
    .map(marketDay).sort().at(-1);
}

export function marketDateBadge(value, reference = '', { short = false, previous = '最近交易日', prefix = '', pill = false, late = '前期資料' } = {}) {
  const date = marketDay(value);
  if (!date) return '';
  const earlier = reference && date < reference;
  const label = earlier ? late : date < taipeiDay.format(new Date()) ? previous : '';
  const shown = (short ? date.slice(5) : date).replaceAll('-', '/');
  return `<span class="market-date${pill ? ' market-date-pill' : ''}${earlier ? ' market-date-earlier' : ''}"><time datetime="${date}">${prefix}${shown}</time>${label ? `<span>${label}</span>` : ''}</span>`;
}

export function dataAgeBadge(value, prefix = '資料 ') {
  const date = marketDay(value);
  const today = marketDay(new Date());
  const days = (Date.parse(today) - Date.parse(date)) / 86_400_000;
  const reference = days > 1 ? today : '';
  return marketDateBadge(date, reference, { short: true, prefix, pill: true, previous: '', late: `${days} 天前資料` });
}
