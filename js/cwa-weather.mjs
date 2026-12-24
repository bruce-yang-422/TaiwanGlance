const CWA_ORIGIN = 'https://www.cwa.gov.tw';

export const WEATHER_PLACES = {
  taishan: { name: '泰山區', townId: '6501600', rainStation: 'C1AI60', latitude: 25.06, longitude: 121.42 },
  wugu: { name: '五股區', townId: '6501500', rainStation: 'C0AI00', latitude: 25.0827, longitude: 121.4383 },
  luzhou: { name: '蘆洲區', townId: '6501400', rainStation: 'C0AD30', latitude: 25.086664, longitude: 121.465658 },
};
export const DEFAULT_WEATHER_PLACE = 'taishan';
export const cwaTownUrl = place => `${CWA_ORIGIN}/V8/C/W/Town/Town.html?TID=${place.townId}`;
export const validCwaKey = value => typeof value === 'string' && /^CWA-[A-Za-z0-9-]+$/.test(value);

export function numberOrNull(value) {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return Number.isFinite(number) ? number : null;
}

export async function loadCwaHourly(apiKey, place, { signal, browser = false } = {}) {
  const url = new URL('https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-D0047-069');
  url.searchParams.set('LocationName', place.name);
  // The browser endpoint rejects preflight for Authorization headers. Query auth is supported by CWA.
  if (browser) url.searchParams.set('Authorization', apiKey);
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(url, {
    headers: browser ? undefined : { Authorization: apiKey }, redirect: 'error',
    cache: 'no-store', referrerPolicy: 'no-referrer', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const town = data.records?.Locations?.flatMap(group => group.Location ?? [])
    .find(location => location.LocationName === place.name);
  const elements = new Map(town?.WeatherElement?.map(element => [element.ElementName, element.Time]));
  const byTime = (name, field) => new Map(elements.get(name)?.map(row => [row.DataTime, row.ElementValue?.[0]?.[field]]));
  const temperature = byTime('溫度', 'Temperature');
  const apparent = byTime('體感溫度', 'ApparentTemperature');
  const humidity = byTime('相對濕度', 'RelativeHumidity');
  const intervals = (name, field, stamp) => elements.get(name)
    ?.find(row => row.StartTime <= stamp && stamp < row.EndTime)?.ElementValue?.[0]?.[field] ?? null;
  const stamps = [...temperature.keys()].filter(stamp => Number.isFinite(Date.parse(stamp)) && stamp.endsWith('+08:00')).sort();
  if (!stamps.some(stamp => numberOrNull(temperature.get(stamp)) != null)) throw new Error('缺少逐時溫度');
  const rainPeriods = (elements.get('3小時降雨機率') ?? []).flatMap(row => {
    const { StartTime: start, EndTime: end } = row;
    const probability = numberOrNull(row.ElementValue?.[0]?.ProbabilityOfPrecipitation);
    return probability != null && probability >= 0 && probability <= 100 && Date.parse(start) < Date.parse(end)
      ? [{ start, end, probability }] : [];
  });
  return {
    source: 'cwa-opendata',
    time: stamps.map(stamp => stamp.slice(0, 16)),
    temperature_2m: stamps.map(stamp => numberOrNull(temperature.get(stamp))),
    apparent_temperature: stamps.map(stamp => numberOrNull(apparent.get(stamp))),
    relative_humidity_2m: stamps.map(stamp => numberOrNull(humidity.get(stamp))),
    weather_description: stamps.map(stamp => intervals('天氣現象', 'Weather', stamp)),
    weather_summary: stamps.map(stamp => intervals('天氣預報綜合描述', 'WeatherDescription', stamp)),
    rain_probability: stamps.map(stamp => numberOrNull(intervals('3小時降雨機率', 'ProbabilityOfPrecipitation', stamp))),
    rain_periods: rainPeriods,
  };
}

export async function loadCwaRainObservations(apiKey) {
  const url = new URL('https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0002-001');
  const places = Object.entries(WEATHER_PLACES);
  url.searchParams.set('StationId', places.map(([, place]) => place.rainStation).join(','));
  const response = await fetch(url, {
    headers: { Authorization: apiKey }, redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const stations = new Map((data.records?.Station ?? []).map(station => [station.StationId, station]));
  function accumulation(value, hours) {
    if (value === 'T') return 'trace';
    const number = numberOrNull(value);
    if (number === -98 && hours <= 6) return 0;
    return number != null && number >= 0 ? number : null;
  }
  return Object.fromEntries(places.flatMap(([id, place]) => {
    const station = stations.get(place.rainStation);
    const time = station?.ObsTime?.DateTime;
    if (!Number.isFinite(Date.parse(time))) return [];
    const rainfall = station.RainfallElement;
    return [[id, {
      station: station.StationName, time,
      hourly: accumulation(rainfall?.Past1hr?.Precipitation, 1),
      threeHours: accumulation(rainfall?.Past3hr?.Precipitation, 3),
      day: accumulation(rainfall?.Past24hr?.Precipitation, 24),
    }]];
  }));
}
