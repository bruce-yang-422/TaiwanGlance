import { SCENIC_PLACES, WEATHER_PLACES, cwaTownUrl, loadCwaHourly, numberOrNull, validCwaKey } from '../js/cwa-weather.mjs';

const CWA_ORIGIN = 'https://www.cwa.gov.tw';

// 官網以單引號 JavaScript 物件傳送資料。只解析資料常值，不執行網路上的程式。
function dataObject(script, name) {
  const literal = script.match(new RegExp(`\\bvar\\s+${name}\\s*=\\s*(\\{[\\s\\S]*?\\})\\s*;`))?.[1];
  if (!literal) throw new Error(`缺少 ${name}`);
  return JSON.parse(literal.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, token => {
    if (token[0] === '"') return token;
    const text = token.slice(1, -1).replace(/\\'|\\.|"/g, part => part === "\\'" ? "'" : part === '"' ? '\\"' : part);
    return '"' + text + '"';
  }));
}

const timestamp = script => script.match(/^\/\/\s*Updated:\s*(\d{4}\/\d{2}\/\d{2})\s+(\d{2}:\d{2})/m)
  ?.slice(1).join('T').replaceAll('/', '-');
const clock = value => /^\d{2}:\d{2}$/.test(value ?? '') ? value : null;
const pad = value => String(value).padStart(2, '0');

function completeDate(anchor, month, day) {
  const monthDifference = Number(month) - Number(anchor.slice(5, 7));
  const year = Number(anchor.slice(0, 4)) + (monthDifference < -6 ? 1 : monthDifference > 6 ? -1 : 0);
  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseCurrentSource(script, anchor) {
  const timeLabel = dataObject(script, 'GT_Time').C;
  const date = timeLabel?.match(/^(\d{1,2})\/(\d{1,2})\b/);
  const time = timeLabel?.match(/(\d{2}:\d{2})\s*$/)?.[1];
  if (!date || !time) throw new Error('缺少現況觀測時間');
  return { time: `${completeDate(anchor, date[1], date[2])}T${time}`, places: dataObject(script, 'GT') };
}

function currentPlace({ time, places }, placeId) {
  const data = places[placeId];
  const temperature = numberOrNull(data?.C_T);
  if (temperature == null) throw new Error('缺少現況氣溫');
  return {
    time, temperature,
    apparentTemperature: numberOrNull(data.C_AT),
    humidity: numberOrNull(data.RH),
    sunrise: clock(data.Sunrise),
    sunset: clock(data.Sunset),
  };
}

function parseHourlySource(script, anchor) {
  const issuedAt = timestamp(script);
  const labels = dataObject(script, 'Time_3hr').C;
  if (!labels?.length) throw new Error('缺少逐時預報時間');
  const time = labels.map(label => {
    const match = label.match(/^(\d{1,2})\s+(\d{1,2})\/(\d{1,2})\b/);
    if (!match) throw new Error('無法辨識逐時預報時間');
    return `${completeDate(issuedAt || anchor, match[2], match[3])}T${pad(match[1])}:00`;
  });
  return { issuedAt, time, places: dataObject(script, 'TempArray_3hr') };
}

function hourlyPlace({ issuedAt, time, places }, placeId) {
  const place = places[placeId];
  if (!Array.isArray(place?.C?.T) || place.C.T.length !== time.length) throw new Error('逐時預報資料不完整');
  return {
    issuedAt, time,
    temperature_2m: place.C.T.map(numberOrNull),
    apparent_temperature: time.map((_, i) => numberOrNull(place.C.AT?.[i])),
    weather_description: time.map((_, i) => place.Wx?.C?.[i]?.[1] ?? null),
  };
}

function parseDailySource(script, anchor) {
  const issuedAt = timestamp(script);
  const labels = dataObject(script, 'Time_Week').C;
  if (!labels?.length) throw new Error('缺少一週預報日期');
  const periods = labels.map(label => {
    const match = label.match(/^(\d{1,2})\/(\d{1,2})\b/);
    if (!match) throw new Error('無法辨識一週預報日期');
    return { date: completeDate(issuedAt || anchor, match[1], match[2]), daytime: label.endsWith('白天') };
  });
  return { issuedAt, periods, places: dataObject(script, 'TempArray_Week') };
}

function dailyPlace({ issuedAt, periods, places }, placeId) {
  const place = places[placeId];
  const temperatures = place?.C?.T;
  if (!temperatures?.H || !temperatures?.L) throw new Error('一週預報資料不完整');
  const days = new Map();
  periods.forEach(({ date, daytime }, index) => {
    const day = days.get(date) ?? { high: null, low: null, description: null };
    const high = numberOrNull(temperatures.H[index]);
    const low = numberOrNull(temperatures.L[index]);
    if (high != null) day.high = day.high == null ? high : Math.max(day.high, high);
    if (low != null) day.low = day.low == null ? low : Math.min(day.low, low);
    const description = place.Wx?.C?.[index]?.[1];
    if (description && (daytime || !day.description)) day.description = description;
    days.set(date, day);
  });
  return {
    issuedAt, time: [...days.keys()],
    temperature_2m_max: [...days.values()].map(day => day.high),
    temperature_2m_min: [...days.values()].map(day => day.low),
    weather_description: [...days.values()].map(day => day.description),
  };
}

function parseOutlook(html, anchor) {
  // 官網一週表格用日期欄的 ID 串接白天的降雨機率與紫外線欄位。
  const days = new Map([...html.matchAll(/<th id="(PC7_D\d+)"[^>]*>\s*(\d{1,2})\/(\d{1,2})<br>/g)]
    .map(([, id, month, day]) => [id, completeDate(anchor, month, day)]));
  const outlook = {};
  for (const [, type, id, value] of html.matchAll(/<td headers="PC7_(Po|UVI) (PC7_D\d+) \2D"[^>]*>([\s\S]*?)<\/td>/g)) {
    const date = days.get(id);
    if (!date) continue;
    const day = outlook[date] ??= {};
    if (type === 'Po') day.rainProbability = numberOrNull(value.match(/(\d+)%/)?.[1]);
    if (type === 'UVI') {
      day.uvIndex = numberOrNull(value.match(/<strong>(\d+)<\/strong>/)?.[1]);
      day.uvLevel = value.match(/title="([^"<>]+)"/)?.[1] ?? null;
    }
  }
  return outlook;
}

export async function loadCwaWeather(get, now, apiKey, place = WEATHER_PLACES.taishan) {
  const anchor = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const { townId } = place;
  const countyId = townId.slice(0, 2);
  const weekTable = `${CWA_ORIGIN}/V8/C/W/Town/MOD/Week/${townId}_Week_PC.html`;
  const sources = {
    current: [`${CWA_ORIGIN}/Data/js/GT/TableData_GT_T_${countyId}.js`,
      (script, anchor, id) => currentPlace(parseCurrentSource(script, anchor), id)],
    hourly: [`${CWA_ORIGIN}/Data/js/3hr/ChartData_3hr_T_${countyId}.js`,
      (script, anchor, id) => hourlyPlace(parseHourlySource(script, anchor), id)],
    daily: [`${CWA_ORIGIN}/Data/js/week/ChartData_Week_T_${countyId}.js`,
      (script, anchor, id) => dailyPlace(parseDailySource(script, anchor), id)],
    outlook: [weekTable, parseOutlook],
  };
  const forecast = {};
  const errors = [];
  await Promise.all(Object.entries(sources).map(async ([part, [path, parse]]) => {
    if (part === 'hourly' && validCwaKey(apiKey)) {
      try {
        forecast[part] = await loadCwaHourly(apiKey, place);
        return;
      } catch (err) {
        errors.push(`CWA OpenData: ${/^HTTP \d{3}$/.test(err.message) ? err.message : '無法讀取逐時預報'}，改讀公開預報頁`);
      }
    }
    try {
      forecast[part] = parse(await get(path, 'text', true), anchor, townId);
    } catch (err) {
      errors.push(`CWA ${part}: ${err.message}`);
    }
  }));
  return { source: '中央氣象署', cwaTownUrl: cwaTownUrl(place), forecast, errors };
}

export async function loadCwaScenicForecasts(get, now) {
  const anchor = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const sources = [
    ['current', 'GT/TableData_GT_R_NatScenic.js', parseCurrentSource, currentPlace],
    ['hourly', '3hr/ChartData_3hr_R_NatScenic.js', parseHourlySource, hourlyPlace],
    ['daily', 'week/ChartData_Week_R_NatScenic.js', parseDailySource, dailyPlace],
  ];
  const forecasts = Object.fromEntries(Object.keys(SCENIC_PLACES).map(pid => [pid, {}]));
  const errors = [];
  await Promise.all(sources.map(async ([part, path, parseSource, parsePlace]) => {
    let source;
    try {
      source = parseSource(await get(`${CWA_ORIGIN}/Data/js/${path}`, 'text', true), anchor);
    } catch (error) {
      errors.push(`${part}：${error.message}`);
      return;
    }
    for (const [pid, name] of Object.entries(SCENIC_PLACES)) {
      try {
        forecasts[pid][part] = parsePlace(source, pid);
      } catch (error) {
        errors.push(`${name}：${error.message}`);
      }
    }
  }));
  return { forecasts, errors };
}
