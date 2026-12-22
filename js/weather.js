import { esc, fmt, lineChart } from './util.js';

// WMO weather_code -> 圖示與中文
const WMO = c =>
  c == null ? ['', '—'] : c === 0 ? ['☀️', '晴'] : c <= 2 ? ['🌤️', '晴時多雲'] : c === 3 ? ['☁️', '陰'] :
  c <= 48 ? ['🌫️', '霧'] : c <= 57 ? ['🌦️', '毛毛雨'] : c <= 67 ? ['🌧️', '雨'] :
  c <= 77 ? ['🌨️', '雪'] : c <= 82 ? ['🌦️', '短暫雨'] : c <= 86 ? ['🌨️', '雪'] : ['⛈️', '雷雨'];
const tempColor = t => t >= 30 ? '#ef4444' : t >= 26 ? '#f97316' : t >= 22 ? '#f59e0b' :
  t >= 18 ? '#38bdf8' : t >= 14 ? '#3b82f6' : '#2563eb';
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const taipeiStamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).replace(' ', 'T');
const taipeiTime = value => Date.parse(`${value}+08:00`);
const HOUR = 60 * 60 * 1000;
const cwaTownLink = '<a href="https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6501600">中央氣象署泰山區</a>';

function conditions(series, index) {
  const description = series?.weather_description?.[index];
  if (!description) return WMO(series?.weather_code?.[index]);
  const icon = /雷/.test(description) ? '⛈️' : /雪/.test(description) ? '🌨️'
    : /雨/.test(description) ? '🌦️' : /霧/.test(description) ? '🌫️'
    : /晴.*雲|雲.*晴/.test(description) ? '🌤️' : /晴/.test(description) ? '☀️' : '☁️';
  return [icon, description];
}

export function currentWeather({ forecast }, currentHour = taipeiStamp().slice(0, 13) + ':00') {
  const now = taipeiTime(currentHour);
  const reading = forecast?.current;
  const age = now - taipeiTime(reading?.time);
  const hasReading = Number.isFinite(reading?.temperature) && age >= 0 && age < 2 * HOUR;
  const hourly = forecast?.hourly;
  const index = hourly?.time?.findLastIndex(time => {
    const elapsed = now - taipeiTime(time);
    return elapsed >= 0 && elapsed < 3 * HOUR;
  }) ?? -1;
  const [icon, description] = conditions(hourly, index);
  return {
    icon, description, hasReading,
    time: hasReading ? reading.time : hourly?.time?.[index],
    temperature: hasReading ? reading.temperature : hourly?.temperature_2m?.[index],
    apparentTemperature: hasReading ? reading.apparentTemperature : hourly?.apparent_temperature?.[index],
    humidity: hasReading ? reading.humidity : hourly?.relative_humidity_2m?.[index],
    hourlyRain: hasReading ? reading.hourlyRain : null,
  };
}

export function renderWeather(w, els) {
  const f = w.forecast;
  const now = taipeiStamp();
  const dateToday = now.slice(0, 10);
  const currentHour = now.slice(0, 13) + ':00';
  els.weatherMeta.innerHTML = w.source === 'Open-Meteo'
    ? '<a href="https://open-meteo.com/">Open-Meteo</a>・<a href="https://open-meteo.com/en/license">CC BY 4.0</a>・' + cwaTownLink
    : cwaTownLink;

  const aqiIndex = w.aqi?.hourly?.time?.indexOf(currentHour) ?? -1;
  const air = w.aqi?.hourly;
  const aqi = air?.us_aqi?.[aqiIndex];
  const particles = [['PM2.5', air?.pm2_5?.[aqiIndex]], ['PM10', air?.pm10?.[aqiIndex]]]
    .filter(([, value]) => Number.isFinite(value))
    .map(([label, value]) => `${label} ${fmt(value, 1)} µg/m³`);
  els.aqiLine.innerHTML = Number.isFinite(aqi)
    ? `AQI（美國標準）<strong>${fmt(aqi, 0)}</strong>（${aqi <= 50 ? '良好' : aqi <= 100 ? '普通' : aqi <= 150 ? '對敏感族群不健康' : aqi <= 200 ? '不健康' : aqi <= 300 ? '非常不健康' : '危害'}）${particles.length ? '・' + particles.join('・') : ''}・<a href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo／CAMS</a>`
    : 'AQI 暫時無法取得';

  const { icon, description, temperature, apparentTemperature, humidity, hourlyRain, hasReading, time } = currentWeather(w, currentHour);
  const degrees = n => Number.isFinite(n) ? fmt(n, 0) + '°' : '—';
  const daily = f?.daily;
  const dayIndex = daily?.time?.indexOf(dateToday) ?? -1;
  const sun = f?.current?.time?.startsWith(dateToday)
    ? [f.current.sunrise, f.current.sunset]
    : [daily?.sunrise?.[dayIndex]?.slice(11, 16), daily?.sunset?.[dayIndex]?.slice(11, 16)];
  const readingLabel = time ? `${hasReading ? '現況' : '預報'} ${esc(time.slice(5).replace('T', ' '))}` : '';
  if (Number.isFinite(temperature)) {
    els.weatherNow.innerHTML = `<div class="weather-reading"><span aria-hidden="true">${icon}</span><b style="color:${tempColor(temperature)}">${degrees(temperature)}</b>
      <div><strong>${esc(description)}</strong> <span class="muted">${readingLabel}</span>
      <div class="muted">體感 ${degrees(apparentTemperature)}${Number.isFinite(humidity) ? `・濕度 ${fmt(humidity, 0)}%` : ''}
        ${Number.isFinite(hourlyRain) ? `・時雨量 ${fmt(hourlyRain, 1)} mm` : ''}</div>
      ${sun.every(Boolean) ? `<div class="muted">日出 ${esc(sun[0])}・日落 ${esc(sun[1])}</div>` : ''}</div></div>`;
  } else {
    els.weatherNow.textContent = '目前天氣資料暫時無法取得';
  }

  const hourly = f?.hourly;
  const hourStart = taipeiTime(currentHour);
  const slots = hourly?.time?.flatMap((time, index) => {
    const elapsed = taipeiTime(time) - hourStart;
    return elapsed >= 0 && elapsed < 12 * HOUR ? [{ time, index }] : [];
  }) ?? [];
  const hourlyPoints = values => slots.map(({ time, index }) => ({ x: time.slice(11, 13) + '時', y: values?.[index] }));
  els.hourlyChart.innerHTML = slots.length
    ? '<div class="weather-legend muted">未來 12 小時 <span class="solid-line">溫度</span><span class="dashed-line">體感</span></div>' +
      lineChart([
        { label: '溫度', color: '#f9bd36', points: hourlyPoints(hourly.temperature_2m) },
        { label: '體感', color: '#8594a2', dashed: true, points: hourlyPoints(hourly.apparent_temperature) },
      ], { unit: '°' })
    : '<p class="muted">逐時預報暫時無法取得</p>';

  if (!daily?.time?.some(date => date >= dateToday)) {
    els.weekCards.innerHTML = '<p class="muted">一週預報暫時無法取得</p>';
    return;
  }
  const highs = daily.temperature_2m_max, lows = daily.temperature_2m_min;
  const temperatures = [...highs, ...lows].filter(Number.isFinite);
  const weekMin = Math.min(...temperatures);
  const span = Math.max(...temperatures) - weekMin || 1;
  els.weekCards.innerHTML = daily.time.map((date, i) => {
    if (date < dateToday) return '';
    const d = new Date(date + 'T00:00:00');
    const [ic, ds] = conditions(daily, i);
    const hasRange = Number.isFinite(lows[i]) && Number.isFinite(highs[i]);
    const left = (lows[i] - weekMin) / span * 100;
    const width = (highs[i] - lows[i]) / span * 100;
    return `<div class="day-card ${date === dateToday ? 'today' : ''}">
      <div class="date">${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）</div>
      <div class="icon">${ic}</div><div class="desc">${esc(ds)}</div>
      <div class="temps"><span style="color:${tempColor(highs[i])}">${degrees(highs[i])}</span>/<span style="color:${tempColor(lows[i])}">${degrees(lows[i])}</span></div>
      ${hasRange ? `<div class="rangebar" style="background:linear-gradient(90deg,transparent ${left}%,#3b82f6 ${left}%,#f59e0b ${left + width}%,transparent ${left + width}%)"></div>` : ''}
    </div>`;
  }).join('');
}
