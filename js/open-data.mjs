// 允許跨來源讀取、免權杖的公開資料。瀏覽器直接查詢，排程快照過舊時作為後備。
import { mergeHistory, parseStockMonth, stockMonthUrl } from './stock-history.mjs';

const REFRESH_INTERVAL = 30 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

export const airQualityUrl = ({ latitude, longitude }) =>
  `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&hourly=us_aqi,pm2_5,pm10&timezone=Asia%2FTaipei`;
export const EARTHQUAKE_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson';
const forecastUrl = ({ latitude, longitude }) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}`
  + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code'
  + '&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code'
  + '&daily=temperature_2m_max,temperature_2m_min,weather_code,sunrise,sunset&timezone=Asia%2FTaipei';

// 擷取台灣本島及周邊海域範圍內的地震。
export function taiwanEarthquakes(feed) {
  const events = feed.features.filter(({ properties, geometry }) => {
    const [longitude, latitude] = geometry?.coordinates ?? [];
    return properties?.type === 'earthquake' && properties.mag >= 3.5 &&
      longitude >= 118 && longitude <= 124 && latitude >= 21 && latitude <= 26.5;
  }).sort((a, b) => b.properties.time - a.properties.time);
  const event = events[0];
  return { count: events.length, latest: event && { id: event.id, time: event.properties.time, magnitude: event.properties.mag } };
}

const requests = new Map();
// 同一來源 30 分鐘內共用結果。失敗時回傳 null，由呼叫端沿用快照。
function load(url, force) {
  const previous = requests.get(url);
  if (previous && (previous.pending || (!force && Date.now() - previous.at < REFRESH_INTERVAL))) return previous.result;
  const entry = { at: Date.now(), pending: true };
  entry.result = fetch(url, { cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000) })
    .then(response => response.ok ? response.json() : null)
    .catch(() => null)
    .finally(() => { entry.pending = false; });
  requests.set(url, entry);
  return entry.result;
}
const parsed = (request, parse) => request.then(data => {
  try { return data ? parse(data) : null; } catch { return null; }
});

export async function loadOpenWeather(place, force = false) {
  const [forecast, aqi, earthquakes] = await Promise.all([
    parsed(load(forecastUrl(place), force), data => data.hourly?.time?.length ? data : null),
    parsed(load(airQualityUrl(place), force), data => data.hourly?.time?.length ? data : null),
    parsed(load(EARTHQUAKE_URL, force), taiwanEarthquakes),
  ]);
  return { forecast, aqi, earthquakes };
}

// 氣象署資料仍有效時優先採用，缺少或過期的部分才由 Open-Meteo 補上。
export function applyOpenWeather(weather, open, stamp) {
  if (!open) return weather;
  const result = { ...weather, live: {} };
  if (open.aqi) { result.aqi = open.aqi; result.live.aqi = true; }
  if (open.earthquakes) { result.earthquakes = open.earthquakes; result.live.earthquakes = true; }
  const model = open.forecast;
  if (!model) return result;
  const forecast = result.forecast = { ...weather.forecast };
  const covers = (series, from) => series?.time?.some((time, index) => time >= from
    && Number.isFinite((series.temperature_2m ?? series.temperature_2m_max)?.[index]));
  if (!covers(forecast.hourly, stamp.slice(0, 13) + ':00')) {
    forecast.hourly = { ...model.hourly, source: 'open-meteo' };
    result.live.hourly = true;
  }
  if (!covers(forecast.daily, stamp.slice(0, 10)) && model.daily?.time?.length) {
    forecast.daily = model.daily;
    result.live.daily = true;
  }
  const now = Date.parse(`${stamp}+08:00`);
  const age = now - Date.parse(`${forecast.current?.time}+08:00`);
  const observed = Number.isFinite(forecast.current?.temperature) && age >= 0 && age < 2 * HOUR;
  const modelAge = now - Date.parse(`${model.current?.time}+08:00`);
  if (!observed && forecast.hourly.source !== 'cwa-opendata'
    && Number.isFinite(model.current?.temperature_2m) && Math.abs(modelAge) < 2 * HOUR) {
    result.liveCurrent = model.current;
    result.live.current = true;
  }
  return result;
}

const isoDate = date => date.toISOString().slice(0, 10);
// 最近一個已收盤的平日（以台北 14:00 為界）。國定假日只會多查一次，不影響結果。
function expectedCloseDay() {
  const day = new Date(Date.now() + 8 * HOUR - 14 * HOUR);
  while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() - 1);
  return isoDate(day);
}

// 排程快照缺少最近收盤日時，直接向證交所補上加權指數與成交金額。
export async function loadLatestTaiex(history, force = false) {
  const expected = expectedCloseDay();
  const latest = history?.at(-1)?.date;
  if (!latest || latest >= expected) return null;
  const url = `https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=${expected.replaceAll('-', '')}&response=json`;
  const number = value => Number(String(value).replaceAll(',', ''));
  return parsed(load(url, force), report => {
    const added = (report.data ?? []).flatMap(([date, , value, , close, change]) => {
      const [year, month, day] = date.split('/');
      const row = { date: `${Number(year) + 1911}-${month}-${day}`, close: number(close), change: number(change), value: number(value) };
      return row.date > latest && row.close > 0 && Number.isFinite(row.change) && Number.isFinite(row.value) ? [row] : [];
    });
    return added.length ? [...history, ...added] : null;
  });
}

// 自行加入的上市股票不在排程快照內，直接向證交所逐月查詢，間隔請求避免過量。
export async function loadStockHistory(code) {
  const months = [0, 1, 2].map(offset => {
    const day = new Date(Date.now() + 8 * HOUR);
    day.setUTCDate(1);
    day.setUTCMonth(day.getUTCMonth() - offset);
    return isoDate(day);
  });
  let rows = [];
  for (const month of months) {
    const url = stockMonthUrl(code, month);
    const cached = requests.has(url);
    const report = await parsed(load(url), data => data);
    if (!report) break;
    rows = mergeHistory(rows, parseStockMonth(report));
    if (Date.parse(rows.at(-1)?.date) - Date.parse(rows[0]?.date) >= 30 * 24 * HOUR) break;
    if (!cached) await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return rows;
}
