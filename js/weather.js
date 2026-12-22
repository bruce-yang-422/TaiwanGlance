import { fmt, esc, lineChart, taipeiNow } from './util.js';

// WMO weather_code -> 圖示與中文
const WMO = c =>
  c === 0 ? ['☀️', '晴'] : c <= 2 ? ['🌤️', '晴時多雲'] : c === 3 ? ['☁️', '陰'] :
  c <= 48 ? ['🌫️', '霧'] : c <= 57 ? ['🌦️', '毛毛雨'] : c <= 67 ? ['🌧️', '雨'] :
  c <= 77 ? ['🌨️', '雪'] : c <= 82 ? ['🌦️', '短暫雨'] : c <= 86 ? ['🌨️', '雪'] : ['⛈️', '雷雨'];
const tempColor = t => t >= 30 ? '#ef4444' : t >= 26 ? '#f97316' : t >= 22 ? '#f59e0b' :
  t >= 18 ? '#38bdf8' : t >= 14 ? '#3b82f6' : '#2563eb';
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

export function renderWeather(w, els) {
  const f = w.forecast;
  els.weatherMeta.innerHTML = `來源 ${esc(w.source || 'Open-Meteo')}・<a href="${esc(w.cwaTownUrl)}" target="_blank" rel="noopener">氣象署鄉鎮預報原頁</a>`;
  if (!f) { els.weatherNow.textContent = '天氣資料暫時無法取得'; return; }
  const now = taipeiNow();
  const hourIdx = Math.max(f.hourly.time.findIndex(t => new Date(t) > now) - 1, 0);
  const [icon, desc] = WMO(f.hourly.weather_code[hourIdx]);
  const temp = f.hourly.temperature_2m[hourIdx];
  els.weatherNow.innerHTML = `${icon} ${desc} <b style="color:${tempColor(temp)}">${fmt(temp, 0)}°</b>
    <span class="muted">體感 ${fmt(f.hourly.apparent_temperature[hourIdx], 0)}°</span>`;

  // 逐時曲線：未來 24 小時，溫度實線
  const pts = f.hourly.time.slice(hourIdx, hourIdx + 24).map((t, i) => ({
    x: t.slice(11, 13) + '時', y: f.hourly.temperature_2m[hourIdx + i],
  }));
  els.hourlyChart.innerHTML = lineChart([{ label: '溫度', color: '#f59e0b', points: pts }], { unit: '°' });

  const highs = f.daily.temperature_2m_max, lows = f.daily.temperature_2m_min;
  const weekMax = Math.max(...highs), weekMin = Math.min(...lows);
  els.weekCards.innerHTML = f.daily.time.map((date, i) => {
    const d = new Date(date + 'T00:00:00');
    const [ic, ds] = WMO(f.daily.weather_code[i]);
    const left = (lows[i] - weekMin) / (weekMax - weekMin) * 100;
    const width = (highs[i] - lows[i]) / (weekMax - weekMin) * 100;
    return `<div class="day-card ${i === 0 ? 'today' : ''}">
      <div class="date">${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）</div>
      <div class="icon">${ic}</div><div class="desc">${ds}</div>
      <div class="temps"><span style="color:${tempColor(highs[i])}">${fmt(highs[i], 0)}°</span>/<span style="color:${tempColor(lows[i])}">${fmt(lows[i], 0)}°</span></div>
      <div class="rangebar" style="background:linear-gradient(90deg,transparent ${left}%,#3b82f6 ${left}%,#f59e0b ${left + width}%,transparent ${left + width}%)"></div>
    </div>`;
  }).join('');

  const aqi = w.aqi?.hourly?.us_aqi?.[hourIdx];
  els.aqiLine.textContent = aqi != null
    ? `泰山區 AQI（美國標準，Open-Meteo）約 ${fmt(aqi, 0)}，${aqi <= 50 ? '良好' : aqi <= 100 ? '普通' : aqi <= 150 ? '對敏感族群不健康' : '不健康'}。`
    : '';
}
