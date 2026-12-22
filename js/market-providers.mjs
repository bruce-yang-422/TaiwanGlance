export const MARKET_PROVIDERS = {
  fugle: {
    name: '富果 Fugle', env: 'FUGLE_API_KEY', label: '台積電 2330',
    docs: 'https://developer.fugle.tw/docs/data/http-api/intraday/quote/',
    url: 'https://api.fugle.tw/marketdata/v1.0/stock/intraday/quote/2330',
  },
  finnhub: {
    name: 'Finnhub', env: 'FINNHUB_API_KEY', label: '輝達 NVDA',
    docs: 'https://finnhub.io/docs/api/quote',
    url: 'https://finnhub.io/api/v1/quote?symbol=NVDA',
  },
  fred: {
    name: 'FRED', env: 'FRED_API_KEY', label: '美國 10 年期公債殖利率',
    docs: 'https://fred.stlouisfed.org/series/DGS10',
    url: 'https://api.stlouisfed.org/fred/series/observations?series_id=DGS10&file_type=json&sort_order=desc&limit=10',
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

function marketResult(id, data) {
  if (id === 'fugle') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : '';
    const tradedAt = data.lastTrade?.time ?? data.closeTime;
    const timestamp = Number.isFinite(tradedAt) && tradedAt > 0 ? isoStamp(tradedAt / 1000) : '';
    return quoteResult(data.lastTrade?.price ?? data.closePrice, data.previousClose ?? data.referencePrice, timestamp || date, '元', data.changePercent);
  }
  if (id === 'finnhub') {
    const date = Number.isFinite(data.t) && data.t > 0 ? isoStamp(data.t * 1000) : '';
    return quoteResult(data.c, data.pc, date, '美元', data.dp);
  }
  const observation = data.observations?.find(({ date, value }) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof value === 'string' && value.trim() && Number.isFinite(Number(value)));
  return observation ? { price: Number(observation.value), currency: '%', date: observation.date } : null;
}

export async function fetchMarketData(id, apiKey, signal) {
  if (!Object.hasOwn(MARKET_PROVIDERS, id) || !validMarketKey(id, apiKey)) return { error: 'key' };
  const url = new URL(MARKET_PROVIDERS[id].url);
  if (id === 'finnhub') url.searchParams.set('token', apiKey);
  if (id === 'fred') url.searchParams.set('api_key', apiKey);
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
    const result = marketResult(id, await response.json());
    return result ? { data: result } : { error: 'empty' };
  } catch {
    return { error: 'unavailable' };
  }
}
