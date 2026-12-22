import { fmt, lineChart } from './util.js';

// WMO weather_code -> 圖示與中文
const WMO = c =>
  c == null ? ['', '—'] : c === 0 ? ['☀️', '晴'] : c <= 2 ? ['🌤️', '晴時多雲'] : c === 3 ? ['☁️', '陰'] :
  c <= 48 ? ['🌫️', '霧'] : c <= 57 ? ['🌦️', '毛毛雨'] : c <= 67 ? ['🌧️', '雨'] :
  c <= 77 ? ['🌨️', '雪'] : c <= 82 ? ['🌦️', '短暫雨'] : c <= 86 ? ['🌨️', '雪'] : ['⛈️', '雷雨'];
const tempColor = t => t >= 30 ? '#ef4444' : t >= 26 ? '#f97316' : t >= 22 ? '#f59e0b' :
  t >= 18 ? '#38bdf8' : t >= 14 ? '#3b82f6' : '#2563eb';
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const taipeiStamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).replace(' ', 'T');

export function currentWeather({ forecast }, currentHour = taipeiStamp().slice(0, 13) + ':00') {
  const hourly = forecast?.hourly;
  const index = hourly?.time?.indexOf(currentHour) ?? -1;
  const [icon, description] = WMO(hourly?.weather_code?.[index]);
  return { index, icon, description, temperature: hourly?.temperature_2m?.[index] };
}

export function renderWeather(w, els) {
  const f = w.forecast;
  const now = taipeiStamp();
  const dateToday = now.slice(0, 10);
  const currentHour = now.slice(0, 13) + ':00';
  els.weatherMeta.innerHTML = '<a href="https://open-meteo.com/">Open-Meteo</a>・' +
    '<a href="https://open-meteo.com/en/license">CC BY 4.0</a>・' +
    '<a href="https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6501600">氣象署鄉鎮預報</a>';

  const aqiIndex = w.aqi?.hourly?.time?.indexOf(currentHour) ?? -1;
  const air = w.aqi?.hourly;
  const aqi = air?.us_aqi?.[aqiIndex];
  const particles = [['PM2.5', air?.pm2_5?.[aqiIndex]], ['PM10', air?.pm10?.[aqiIndex]]]
    .filter(([, value]) => Number.isFinite(value))
    .map(([label, value]) => `${label} ${fmt(value, 1)} µg/m³`);
  els.aqiLine.innerHTML = Number.isFinite(aqi)
    ? `AQI（美國標準）<strong>${fmt(aqi, 0)}</strong>（${aqi <= 50 ? '良好' : aqi <= 100 ? '普通' : aqi <= 150 ? '對敏感族群不健康' : aqi <= 200 ? '不健康' : aqi <= 300 ? '非常不健康' : '危害'}）${particles.length ? '・' + particles.join('・') : ''}・<a href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo／CAMS</a>`
    : 'AQI 暫時無法取得';

  const { index: hourIdx, icon, description, temperature } = currentWeather(w, currentHour);
  if (hourIdx < 0) {
    els.weatherNow.textContent = '天氣資料暫時無法取得';
    els.hourlyChart.innerHTML = '';
    els.weekCards.innerHTML = '';
    return;
  }
  const degrees = n => Number.isFinite(n) ? fmt(n, 0) + '°' : '—';
  const humidity = f.hourly.relative_humidity_2m?.[hourIdx];
  const dayIndex = f.daily.time.indexOf(dateToday);
  const sun = [f.daily.sunrise?.[dayIndex], f.daily.sunset?.[dayIndex]];
  els.weatherNow.innerHTML = `<div class="weather-reading"><span aria-hidden="true">${icon}</span><b style="color:${tempColor(temperature)}">${degrees(temperature)}</b>
    <div><strong>${description}</strong><div class="muted">體感 ${degrees(f.hourly.apparent_temperature[hourIdx])}${Number.isFinite(humidity) ? `・濕度 ${fmt(humidity, 0)}%` : ''}</div>
    ${sun.every(Boolean) ? `<div class="muted">日出 ${sun[0].slice(11, 16)}・日落 ${sun[1].slice(11, 16)}</div>` : ''}</div></div>`;

  const hourlyPoints = values => f.hourly.time.slice(hourIdx, hourIdx + 12).map((time, i) => ({
    x: time.slice(11, 13) + '時', y: values[hourIdx + i],
  }));
  els.hourlyChart.innerHTML = '<div class="weather-legend muted">未來 12 小時 <span class="solid-line">溫度</span><span class="dashed-line">體感</span></div>' +
    lineChart([
      { label: '溫度', color: '#f9bd36', points: hourlyPoints(f.hourly.temperature_2m) },
      { label: '體感', color: '#8594a2', dashed: true, points: hourlyPoints(f.hourly.apparent_temperature) },
    ], { unit: '°' });

  const highs = f.daily.temperature_2m_max, lows = f.daily.temperature_2m_min;
  const temperatures = [...highs, ...lows].filter(Number.isFinite);
  const weekMin = Math.min(...temperatures);
  const span = Math.max(...temperatures) - weekMin || 1;
  els.weekCards.innerHTML = f.daily.time.map((date, i) => {
    if (date < dateToday) return '';
    const d = new Date(date + 'T00:00:00');
    const [ic, ds] = WMO(f.daily.weather_code[i]);
    const hasRange = Number.isFinite(lows[i]) && Number.isFinite(highs[i]);
    const left = (lows[i] - weekMin) / span * 100;
    const width = (highs[i] - lows[i]) / span * 100;
    return `<div class="day-card ${date === dateToday ? 'today' : ''}">
      <div class="date">${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）</div>
      <div class="icon">${ic}</div><div class="desc">${ds}</div>
      <div class="temps"><span style="color:${tempColor(highs[i])}">${degrees(highs[i])}</span>/<span style="color:${tempColor(lows[i])}">${degrees(lows[i])}</span></div>
      ${hasRange ? `<div class="rangebar" style="background:linear-gradient(90deg,transparent ${left}%,#3b82f6 ${left}%,#f59e0b ${left + width}%,transparent ${left + width}%)"></div>` : ''}
    </div>`;
  }).join('');
}
