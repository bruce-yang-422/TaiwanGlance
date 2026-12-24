const fugleQuoteLimit = 60;
const stockSymbol = /^[0-9A-Z]{1,6}$/;

export const MARKET_PROVIDERS = {
  fugle: {
    name: '富果 Fugle', env: 'FUGLE_API_KEY', label: '關注清單盤中報價',
    docs: 'https://developer.fugle.tw/docs/data/http-api/intraday/quote/',
    url: 'https://api.fugle.tw/marketdata/v1.0/stock/intraday/quote/',
  },
  finnhub: {
    name: 'Finnhub', env: 'FINNHUB_API_KEY', label: '美股報價',
    docs: 'https://finnhub.io/docs/api/quote',
    url: 'https://finnhub.io/api/v1/quote',
    series: { TSM: '台積電 ADR', NVDA: 'NVIDIA', SOXX: '費半 ETF' },
  },
  fred: {
    name: 'FRED', env: 'FRED_API_KEY', label: '美債殖利率、廣義美元指數與原油現貨',
    docs: 'https://fred.stlouisfed.org/series/DGS10',
    url: 'https://api.stlouisfed.org/fred/series/observations?file_type=json&sort_order=desc&limit=45',
    series: { DGS10: '美國 10 年期公債殖利率', DTWEXBGS: '美元指數（廣義）' },
    // EIA 原油現貨價，與上列指標同一輪讀取，用於能源區走勢。
    oil: { DCOILWTICO: 'wti', DCOILBRENTEU: 'brent' },
    localOnly: true,
  },
};

export function validMarketKey(id, value) {
  if (typeof value !== 'string') return false;
  return id === 'fred' ? /^[a-z0-9]{32}$/.test(value) : /^[\x21-\x7E]+$/.test(value);
}

function quoteResult(price, previous, date, currency, percent) {
  if (!Number.isFinite(price) || price <= 0 || !date) return null;
  const change = Number.isFinite(previous) ? price - previous : null;
  return { price, currency, date, change, percent: Number.isFinite(percent) ? percent : previous > 0 ? change / previous * 100 : null };
}

function isoStamp(value) {
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? time.toISOString() : '';
}

function marketResult(id, data, symbol) {
  if (id === 'fugle') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : '';
    const tradedAt = data.lastTrade?.time ?? data.closeTime;
    const timestamp = Number.isFinite(tradedAt) && tradedAt > 0 ? isoStamp(tradedAt / 1000) : '';
    const result = quoteResult(data.lastTrade?.price ?? data.closePrice, data.previousClose ?? data.referencePrice,
      timestamp || date, '元', data.changePercent);
    return result && { ...result, name: data.name, market: data.market };
  }
  if (id === 'finnhub') {
    const date = Number.isFinite(data.t) && data.t > 0 ? isoStamp(data.t * 1000) : '';
    return quoteResult(data.c, data.pc, date, '美元', data.dp);
  }
  const observations = (data.observations ?? []).filter(({ date, value }) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof value === 'string' && value.trim() && Number.isFinite(Number(value)));
  const [observation, previous] = observations;
  if (!observation) return null;
  const price = Number(observation.value);
  const base = previous ? Number(previous.value) : null;
  const change = base == null ? null : Number((price - base).toFixed(3));
  return { price, date: observation.date, change, percent: base ? (price - base) / base * 100 : null,
    ...(MARKET_PROVIDERS.fred.oil[symbol] && { history: observations.map(({ date, value }) => ({ date, value: Number(value) })) }) };
}

// 西德州與布蘭特優先採 FRED，整條線使用同一來源，避免兩家報價差異造成假漲跌。杜拜沿用能源署。
export function withSpotOil(energy, fred) {
  const lines = Object.entries(MARKET_PROVIDERS.fred.oil).filter(([symbol]) => fred?.[symbol]?.history?.length);
  if (!lines.length) return energy;
  const day = date => date.replaceAll('-', '');
  const rows = new Map((energy.crude ?? []).map(row => [day(row.date), { ...row, date: day(row.date) }]));
  const start = [...rows.keys()].sort()[0] ?? '';
  for (const [symbol, key] of lines) {
    for (const row of rows.values()) row[key] = null;
    for (const { date, value } of fred[symbol].history) {
      if (day(date) < start) continue;
      rows.set(day(date), { ...(rows.get(day(date)) ?? { date: day(date), wti: null, brent: null, dubai: null }), [key]: value });
    }
  }
  return { ...energy, oilSources: Object.fromEntries(lines.map(([, key]) => [key, 'FRED'])),
    crude: [...rows.values()].filter(row => [row.wti, row.brent, row.dubai].some(Number.isFinite)).sort((a, b) => a.date.localeCompare(b.date)) };
}

export async function fetchMarketData(id, apiKey, signal, watchCodes) {
  if (!Object.hasOwn(MARKET_PROVIDERS, id) || !validMarketKey(id, apiKey)) return { error: 'key' };
  const provider = MARKET_PROVIDERS[id];
  if (id === 'fugle' && watchCodes === undefined) return fetchReading(id, provider.url, apiKey, '2330', signal);
  const symbols = id === 'fugle'
    ? [...new Set((Array.isArray(watchCodes) ? watchCodes : []).filter(code => typeof code === 'string' && stockSymbol.test(code)))]
    : Object.keys({ ...provider.series, ...provider.oil });
  const requested = id === 'fugle' ? symbols.slice(0, fugleQuoteLimit) : symbols;
  const entries = await Promise.all(requested.map(async symbol =>
    [symbol, await fetchReading(id, provider.url, apiKey, symbol, signal)]));
  const data = Object.fromEntries(entries.flatMap(([symbol, result]) => result.data ? [[symbol, result.data]] : []));
  const count = Object.keys(data).length;
  if (count) return { data, missing: symbols.length - count };
  return { error: entries.find(([, result]) => result.error !== 'empty')?.[1].error ?? 'empty' };
}

async function fetchReading(id, endpoint, apiKey, symbol, signal) {
  const url = new URL(endpoint);
  if (id === 'fugle') url.pathname += symbol;
  if (id === 'finnhub') {
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('token', apiKey);
  }
  if (id === 'fred') {
    url.searchParams.set('series_id', symbol);
    url.searchParams.set('api_key', apiKey);
  }
  try {
    const timeout = AbortSignal.timeout(9000);
    const response = await fetch(url, {
      headers: id === 'fugle' ? { 'X-API-KEY': apiKey } : undefined,
      cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401 || (id === 'fred' && response.status === 400)) return { error: 'key' };
      if (response.status === 403) return { error: 'permission' };
      return { error: response.status === 429 ? 'limit' : 'unavailable' };
    }
    const result = marketResult(id, await response.json(), symbol);
    return result ? { data: result } : { error: 'empty' };
  } catch {
    return { error: 'unavailable' };
  }
}
