const CWA_ORIGIN = 'https://www.cwa.gov.tw';
const TOWN_ID = '6501600';
const COUNTY_ID = TOWN_ID.slice(0, 2);
export const CWA_TAISHAN_URL = `${CWA_ORIGIN}/V8/C/W/Town/Town.html?TID=${TOWN_ID}`;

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

function numberOrNull(value) {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return Number.isFinite(number) ? number : null;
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

function parseCurrent(script, anchor) {
  const timeLabel = dataObject(script, 'GT_Time').C;
  const data = dataObject(script, 'GT')[TOWN_ID];
  const date = timeLabel?.match(/^(\d{1,2})\/(\d{1,2})\b/);
  const time = timeLabel?.match(/(\d{2}:\d{2})\s*$/)?.[1];
  if (!date || !time || !data || numberOrNull(data.C_T) == null) throw new Error('缺少泰山區現況');
  return {
    time: `${completeDate(anchor, date[1], date[2])}T${time}`,
    temperature: numberOrNull(data.C_T),
    apparentTemperature: numberOrNull(data.C_AT),
    humidity: numberOrNull(data.RH),
    hourlyRain: numberOrNull(data.Rain),
    sunrise: clock(data.Sunrise),
    sunset: clock(data.Sunset),
  };
}

function parseHourly(script, anchor) {
  const issuedAt = timestamp(script);
  const labels = dataObject(script, 'Time_3hr').C;
  const town = dataObject(script, 'TempArray_3hr')[TOWN_ID];
  if (!labels?.length || !town?.C?.T || town.C.T.length !== labels.length) throw new Error('逐時預報資料不完整');
  const time = labels.map(label => {
    const match = label.match(/^(\d{1,2})\s+(\d{1,2})\/(\d{1,2})\b/);
    if (!match) throw new Error('無法辨識逐時預報時間');
    return `${completeDate(issuedAt || anchor, match[2], match[3])}T${pad(match[1])}:00`;
  });
  return {
    issuedAt, time,
    temperature_2m: town.C.T.map(numberOrNull),
    apparent_temperature: time.map((_, i) => numberOrNull(town.C.AT?.[i])),
    weather_description: time.map((_, i) => town.Wx?.C?.[i]?.[1] ?? null),
  };
}

function parseDaily(script, anchor) {
  const issuedAt = timestamp(script);
  const labels = dataObject(script, 'Time_Week').C;
  const town = dataObject(script, 'TempArray_Week')[TOWN_ID];
  const temperatures = town?.C?.T;
  if (!labels?.length || !temperatures?.H || !temperatures?.L) throw new Error('一週預報資料不完整');
  const days = new Map();
  labels.forEach((label, index) => {
    const match = label.match(/^(\d{1,2})\/(\d{1,2})\b/);
    if (!match) throw new Error('無法辨識一週預報日期');
    const date = completeDate(issuedAt || anchor, match[1], match[2]);
    const day = days.get(date) ?? { high: null, low: null, description: null };
    const high = numberOrNull(temperatures.H[index]);
    const low = numberOrNull(temperatures.L[index]);
    if (high != null) day.high = day.high == null ? high : Math.max(day.high, high);
    if (low != null) day.low = day.low == null ? low : Math.min(day.low, low);
    const description = town.Wx?.C?.[index]?.[1];
    if (description && (label.endsWith('白天') || !day.description)) day.description = description;
    days.set(date, day);
  });
  return {
    issuedAt, time: [...days.keys()],
    temperature_2m_max: [...days.values()].map(day => day.high),
    temperature_2m_min: [...days.values()].map(day => day.low),
    weather_description: [...days.values()].map(day => day.description),
  };
}

export async function loadCwaWeather(get, now) {
  const anchor = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const sources = {
    current: [`GT/TableData_GT_T_${COUNTY_ID}.js`, parseCurrent],
    hourly: [`3hr/ChartData_3hr_T_${COUNTY_ID}.js`, parseHourly],
    daily: [`week/ChartData_Week_T_${COUNTY_ID}.js`, parseDaily],
  };
  const forecast = {};
  const errors = [];
  await Promise.all(Object.entries(sources).map(async ([part, [path, parse]]) => {
    try {
      forecast[part] = parse(await get(`${CWA_ORIGIN}/Data/js/${path}`, 'text', true), anchor);
    } catch (err) {
      errors.push(`CWA ${part}: ${err.message}`);
    }
  }));
  return { source: '中央氣象署', cwaTownUrl: CWA_TAISHAN_URL, forecast, errors };
}
