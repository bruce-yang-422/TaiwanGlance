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

async function loadHourlyApi(apiKey) {
  const url = new URL('https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-069');
  url.searchParams.set('LocationName', '泰山區');
  const response = await fetch(url, {
    headers: { Authorization: apiKey }, redirect: 'error', signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const town = data.records?.Locations?.flatMap(group => group.Location ?? [])
    .find(location => location.LocationName === '泰山區');
  const elements = new Map(town?.WeatherElement?.map(element => [element.ElementName, element.Time]));
  const byTime = (name, field) => new Map(elements.get(name)?.map(row => [row.DataTime, row.ElementValue?.[0]?.[field]]));
  const temperature = byTime('溫度', 'Temperature');
  const apparent = byTime('體感溫度', 'ApparentTemperature');
  const humidity = byTime('相對濕度', 'RelativeHumidity');
  const intervals = (name, field, stamp) => elements.get(name)
    ?.find(row => row.StartTime <= stamp && stamp < row.EndTime)?.ElementValue?.[0]?.[field] ?? null;
  const stamps = [...temperature.keys()].filter(stamp => Number.isFinite(Date.parse(stamp)) && stamp.endsWith('+08:00')).sort();
  if (!stamps.some(stamp => numberOrNull(temperature.get(stamp)) != null)) throw new Error('缺少泰山區逐時溫度');
  return {
    source: 'cwa-opendata',
    time: stamps.map(stamp => stamp.slice(0, 16)),
    temperature_2m: stamps.map(stamp => numberOrNull(temperature.get(stamp))),
    apparent_temperature: stamps.map(stamp => numberOrNull(apparent.get(stamp))),
    relative_humidity_2m: stamps.map(stamp => numberOrNull(humidity.get(stamp))),
    weather_description: stamps.map(stamp => intervals('天氣現象', 'Weather', stamp)),
    weather_summary: stamps.map(stamp => intervals('天氣預報綜合描述', 'WeatherDescription', stamp)),
    rain_probability: stamps.map(stamp => numberOrNull(intervals('3小時降雨機率', 'ProbabilityOfPrecipitation', stamp))),
  };
}

export async function loadCwaWeather(get, now, apiKey) {
  const anchor = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' });
  const weekTable = `${CWA_ORIGIN}/V8/C/W/Town/MOD/Week/${TOWN_ID}_Week_PC.html`;
  const sources = {
    current: [`${CWA_ORIGIN}/Data/js/GT/TableData_GT_T_${COUNTY_ID}.js`, parseCurrent],
    hourly: [`${CWA_ORIGIN}/Data/js/3hr/ChartData_3hr_T_${COUNTY_ID}.js`, parseHourly],
    daily: [`${CWA_ORIGIN}/Data/js/week/ChartData_Week_T_${COUNTY_ID}.js`, parseDaily],
    outlook: [weekTable, parseOutlook],
  };
  const forecast = {};
  const errors = [];
  await Promise.all(Object.entries(sources).map(async ([part, [path, parse]]) => {
    if (part === 'hourly' && apiKey && apiKey !== 'CWA-....') {
      try {
        forecast[part] = await loadHourlyApi(apiKey);
        return;
      } catch (err) {
        errors.push(`CWA OpenData: ${/^HTTP \d{3}$/.test(err.message) ? err.message : '無法讀取逐時預報'}，改讀公開預報頁`);
      }
    }
    try {
      forecast[part] = parse(await get(path, 'text', true), anchor);
    } catch (err) {
      errors.push(`CWA ${part}: ${err.message}`);
    }
  }));
  return { source: '中央氣象署', cwaTownUrl: CWA_TAISHAN_URL, forecast, errors };
}
