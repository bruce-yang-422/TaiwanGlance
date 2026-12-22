import { esc, fmt } from './util.js';
import { renderTemperatureChart, temperatureColor } from './weather-chart.js';

// WMO weather_code -> 圖示與中文
const WMO = c =>
  c == null ? ['', '—'] : c === 0 ? ['☀️', '晴'] : c <= 2 ? ['🌤️', '晴時多雲'] : c === 3 ? ['☁️', '陰'] :
  c <= 48 ? ['🌫️', '霧'] : c <= 57 ? ['🌦️', '毛毛雨'] : c <= 67 ? ['🌧️', '雨'] :
  c <= 77 ? ['🌨️', '雪'] : c <= 82 ? ['🌦️', '短暫雨'] : c <= 86 ? ['🌨️', '雪'] : ['⛈️', '雷雨'];
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const taipeiStamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).replace(' ', 'T');
const taipeiTime = value => Date.parse(`${value}+08:00`);
const HOUR = 60 * 60 * 1000;
const CWA_URL = 'https://www.cwa.gov.tw/V8/C/W/Town/Town.html?TID=6501600';
const USGS_URL = 'https://earthquake.usgs.gov/earthquakes/map/';
const degrees = n => Number.isFinite(n) ? fmt(n, 0) + '°' : '—';
const formatLocal = time => esc(time?.replaceAll('-', '/').replace('T', ' ').slice(0, 16) ?? '');
const formatTaipei = value => Number.isFinite(new Date(value).getTime()) && value != null
  ? new Date(value).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(0, 16).replaceAll('-', '/') : '';
const WEATHER_SYMBOLS = {
  '☀️': 'sunny', '☁️': 'cloudy', '🌤️': 'partly', '🌦️': 'showers', '🌧️': 'rainy',
  '⛈️': 'thunder', '🌫️': 'foggy', '🌨️': 'snowy',
};

function weatherSymbol(icon) {
  return `<span aria-hidden="true" class="weather-symbol ${WEATHER_SYMBOLS[icon] ?? 'unknown'}">
    <span class="weather-symbol-sun"></span><span class="weather-symbol-cloud"></span><span class="weather-symbol-precipitation"></span>
  </span>`;
}

function conditions(series, index) {
  const description = series?.weather_description?.[index];
  if (!description) return WMO(series?.weather_code?.[index]);
  const icon = /雷/.test(description) ? '⛈️' : /雪/.test(description) ? '🌨️'
    : /雨/.test(description) ? '🌦️' : /霧/.test(description) ? '🌫️'
    : /晴.*雲|雲.*晴/.test(description) ? '🌤️' : /晴/.test(description) ? '☀️' : '☁️';
  return [icon, description];
}

export function currentWeather({ forecast }, stamp = taipeiStamp()) {
  const now = taipeiTime(stamp);
  const reading = forecast?.current;
  const age = now - taipeiTime(reading?.time);
  const hasReading = Number.isFinite(reading?.temperature) && age >= 0 && age < 2 * HOUR;
  const hourly = forecast?.hourly;
  const index = hourly?.time?.findLastIndex(time => {
    const elapsed = now - taipeiTime(time);
    return elapsed >= 0 && elapsed < 3 * HOUR;
  }) ?? -1;
  let [icon, description] = conditions(hourly, index);
  if (hasReading && description === '—') {
    const next = hourly?.time?.findIndex(time => {
      const lead = taipeiTime(time) - now;
      return lead >= 0 && lead <= HOUR;
    }) ?? -1;
    [icon, description] = conditions(hourly, next);
    if (description === '—') {
      const day = forecast.daily?.time?.indexOf(stamp.slice(0, 10)) ?? -1;
      [icon, description] = conditions(forecast.daily, day);
    }
  }
  return {
    icon, description, hasReading,
    time: hasReading ? reading.time : hourly?.time?.[index],
    temperature: hasReading ? reading.temperature : hourly?.temperature_2m?.[index],
    apparentTemperature: hasReading ? reading.apparentTemperature : hourly?.apparent_temperature?.[index],
    humidity: hasReading ? reading.humidity : hourly?.relative_humidity_2m?.[index],
    hourlyRain: hasReading ? reading.hourlyRain : null,
  };
}

function renderAirQuality(w, currentHour, els) {
  const air = w.aqi?.hourly;
  const aqiIndex = air?.time?.indexOf(currentHour) ?? -1;
  const aqi = air?.us_aqi?.[aqiIndex];
  const quality = aqi <= 50 ? '良好' : aqi <= 100 ? '普通' : aqi <= 150 ? '對敏感族群不健康'
    : aqi <= 200 ? '不健康' : aqi <= 300 ? '非常不健康' : '危害';
  const particles = [['PM2.5', air?.pm2_5?.[aqiIndex]], ['PM10', air?.pm10?.[aqiIndex]]]
    .filter(([, value]) => Number.isFinite(value))
    .map(([label, value]) => `<span>${label} ${fmt(value, 1)} μg/m³</span>`).join('');
  const source = '<p class="weather-credit">空氣品質資料 <a href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo／CAMS</a>（<a href="https://open-meteo.com/en/license">CC BY 4.0</a>）</p>';
  els.aqiLine.innerHTML = Number.isFinite(aqi)
    ? `<div class="weather-air-readings"><span><strong>新北市泰山區</strong> 空氣品質 AQI <b>${fmt(aqi, 0)}</b></span>
       <span>（${quality}）</span>${particles}<time datetime="${esc(currentHour)}+08:00">${formatLocal(currentHour)}</time></div>${source}`
    : `<p>空氣品質資料暫時無法取得</p>${source}`;
}

function renderEarthquakes(summary, els) {
  const source = `<a href="${USGS_URL}">USGS</a>`;
  if (!Number.isInteger(summary?.count)) {
    els.quakeLine.innerHTML = `台灣周邊地震資料暫時無法取得（${source}）。`;
    return;
  }
  if (summary.count === 0) {
    els.quakeLine.innerHTML = `近 7 日 ${source} 未列出台灣周邊規模 3.5 以上地震。`;
    return;
  }
  const latest = summary.latest;
  const eventLink = /^[a-z0-9_-]+$/i.test(latest?.id ?? '') ?
    `<a href="https://earthquake.usgs.gov/earthquakes/eventpage/${latest.id}">M${fmt(latest.magnitude, 1)}</a>` : '';
  els.quakeLine.innerHTML = `近 7 日台灣周邊規模 3.5 以上地震 ${fmt(summary.count, 0)} 筆${eventLink ? `，最近 ${eventLink} ・${formatTaipei(latest.time)}` : ''}（${source}）。`;
}

export function renderWeather(w, els) {
  const f = w.forecast;
  const now = taipeiStamp();
  const dateToday = now.slice(0, 10);
  const currentHour = now.slice(0, 13) + ':00';
  const update = formatTaipei(w.fetchedAt).slice(5);
  const source = w.source === 'Open-Meteo' ? 'Open-Meteo' : '中央氣象署鄉鎮預報';
  els.weatherMeta.textContent = [source, update && `更新 ${update}`].filter(Boolean).join('・');
  const hourlyCredit = f?.hourly?.source === 'cwa-opendata'
    ? ' ・ <a href="https://opendata.cwa.gov.tw/dataset/all/F-D0047-069">逐時預報開放資料</a>' : '';
  els.weatherSource.innerHTML = `${source} ・ <a href="${CWA_URL}">氣象署原頁</a>${hourlyCredit}`;
  renderAirQuality(w, currentHour, els);
  renderEarthquakes(w.earthquakes, els);

  const { icon, description, temperature, apparentTemperature, humidity, hourlyRain, hasReading, time } = currentWeather(w, now);
  const daily = f?.daily;
  const dayIndex = daily?.time?.indexOf(dateToday) ?? -1;
  const sun = f?.current?.time?.startsWith(dateToday)
    ? [f.current.sunrise, f.current.sunset]
    : [daily?.sunrise?.[dayIndex]?.slice(11, 16), daily?.sunset?.[dayIndex]?.slice(11, 16)];
  if (Number.isFinite(temperature)) {
    const details = [
      `體感 <b style="color:${temperatureColor(apparentTemperature)}">${degrees(apparentTemperature)}</b>`,
      Number.isFinite(humidity) && `濕度 ${fmt(humidity, 0)}%`,
      Number.isFinite(hourlyRain) && hourlyRain > 0 && `時雨量 ${fmt(hourlyRain, 1)} mm`,
    ].filter(Boolean).join('・');
    els.weatherNow.innerHTML = `<div class="weather-place"><strong>新北市泰山區</strong>
      <time datetime="${esc(time)}+08:00">${hasReading ? '' : '預報 '}${formatLocal(time)}</time></div>
      <div class="weather-reading">${weatherSymbol(icon)}
        <b class="weather-current-temp" style="color:${temperatureColor(temperature)}">${degrees(temperature)}C</b>
        <div class="weather-details"><strong>${esc(description)}</strong><div>${details}</div>
          ${sun.every(Boolean) ? `<div>日出 ${esc(sun[0])}・日落 ${esc(sun[1])}</div>` : ''}</div>
      </div>`;
  } else {
    els.weatherNow.textContent = '目前天氣資料暫時無法取得';
  }

  const hourly = f?.hourly;
  const hourStart = taipeiTime(currentHour);
  const slots = hourly?.time?.flatMap((time, index) => {
    const timestamp = taipeiTime(time);
    return timestamp >= hourStart && timestamp < hourStart + 12 * HOUR ? [{
      time, timestamp,
      temperature: hourly.temperature_2m?.[index],
      apparent: hourly.apparent_temperature?.[index],
    }] : [];
  }) ?? [];
  const dailyDescription = dayIndex >= 0 ? conditions(daily, dayIndex)[1] : '—';
  const change = slots.at(-1)?.temperature - slots[0]?.temperature;
  const trend = change < -1 ? '，接下來氣溫下降' : change > 1 ? '，接下來氣溫回升' : '';
  const today = f?.outlook?.[dateToday];
  const forecastIndex = hourly?.time?.indexOf(currentHour) ?? -1;
  const hourlySummary = hourly?.weather_summary?.[forecastIndex];
  const hourlyRainProbability = hourly?.rain_probability?.[forecastIndex];
  const rain = Number.isFinite(hourlyRainProbability) ? `逐 3 小時降雨機率 ${fmt(hourlyRainProbability)}%`
    : Number.isFinite(today?.rainProbability) ? `白天降雨機率 ${fmt(today.rainProbability)}%` : '';
  const uv = Number.isFinite(today?.uvIndex) ? `紫外線指數 ${fmt(today.uvIndex)}${today.uvLevel ? `（${today.uvLevel}）` : ''}` : '';
  const outlook = hourlySummary || (dailyDescription !== '—' ? `${dailyDescription}${trend}。` : '');
  const details = [rain, uv].filter(Boolean).join('・');
  els.hourlyChart.innerHTML = (outlook ? `<p class="weather-outlook">${esc(outlook)}</p>` : '') +
    (details ? `<p class="weather-outlook weather-probability">${esc(details)}</p>` : '') + renderTemperatureChart(slots);

  if (!daily?.time?.some(date => date >= dateToday)) {
    els.weekCards.innerHTML = '<p class="weather-empty">一週預報暫時無法取得</p>';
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
      ${weatherSymbol(ic)}<div class="desc">${esc(ds)}</div>
      <div class="temps"><span style="color:${temperatureColor(highs[i])}">${degrees(highs[i])}</span><span class="muted">/</span><span style="color:${temperatureColor(lows[i])}">${degrees(lows[i])}</span></div>
      ${hasRange ? `<div class="rangebar"><span style="left:${left}%;width:${width}%;background:linear-gradient(90deg,${temperatureColor(lows[i])},${temperatureColor(highs[i])})"></span></div>` : ''}
    </div>`;
  }).join('');
}
