import { apiSourceBadge, esc, fmt, liveBadge, unlockButton } from './util.js';
import { renderTemperatureChart, temperatureColor } from './weather-chart.js';

// WMO weather_code -> 圖示與中文
const WMO = c =>
  c == null ? ['', '—'] : c === 0 ? ['sunny', '晴'] : c <= 2 ? ['partly', '晴時多雲'] : c === 3 ? ['cloudy', '陰'] :
  c <= 48 ? ['foggy', '霧'] : c <= 57 ? ['showers', '毛毛雨'] : c <= 67 ? ['rainy', '雨'] :
  c <= 77 ? ['snowy', '雪'] : c <= 82 ? ['showers', '短暫雨'] : c <= 86 ? ['snowy', '雪'] : ['thunder', '雷雨'];
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export const taipeiStamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).replace(' ', 'T');
const taipeiTime = value => Date.parse(`${value}+08:00`);
const HOUR = 60 * 60 * 1000;
const degrees = n => Number.isFinite(n) ? fmt(n, 0) + '°' : '—';
const formatLocal = time => esc(time?.replaceAll('-', '/').replace('T', ' ').slice(0, 16) ?? '');
const formatTaipei = value => Number.isFinite(new Date(value).getTime()) && value != null
  ? new Date(value).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(0, 16).replaceAll('-', '/') : '';
export function weatherSymbol(icon) {
  return icon ? `<img class="weather-symbol" src="icons/weather-${esc(icon)}.svg" alt="">` : '';
}

export function conditions(series, index) {
  const description = series?.weather_description?.[index];
  if (!description) return WMO(series?.weather_code?.[index]);
  const icon = /雷/.test(description) ? 'thunder' : /雪/.test(description) ? 'snowy'
    : /雨/.test(description) ? 'showers' : /霧/.test(description) ? 'foggy'
    : /晴.*雲|雲.*晴/.test(description) ? 'partly' : /晴/.test(description) ? 'sunny' : 'cloudy';
  return [icon, description];
}

export function currentWeather({ forecast, liveCurrent }, stamp = taipeiStamp()) {
  if (liveCurrent) {
    const [icon, description] = WMO(liveCurrent.weather_code);
    return {
      icon, description, hasReading: false, fromOpenMeteo: true, time: liveCurrent.time,
      temperature: liveCurrent.temperature_2m, apparentTemperature: liveCurrent.apparent_temperature,
      humidity: liveCurrent.relative_humidity_2m, hourlyRain: null, fromCwaApi: false, fromEnvFile: false,
    };
  }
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
  const temperature = hasReading ? reading.temperature : hourly?.temperature_2m?.[index];
  return {
    icon, description, hasReading,
    time: hasReading ? reading.time : hourly?.time?.[index],
    temperature,
    fromCwaApi: !hasReading && Number.isFinite(temperature) && hourly?.source === 'cwa-opendata',
    fromEnvFile: hourly?.fromEnvFile === true,
    apparentTemperature: hasReading ? reading.apparentTemperature : hourly?.apparent_temperature?.[index],
    humidity: hasReading ? reading.humidity : hourly?.relative_humidity_2m?.[index],
    hourlyRain: hasReading ? reading.hourlyRain : null,
  };
}

export function airQuality(w, currentHour) {
  const air = w.aqi?.hourly;
  const aqiIndex = air?.time?.indexOf(currentHour) ?? -1;
  const aqi = air?.us_aqi?.[aqiIndex];
  const quality = aqi <= 50 ? '良好' : aqi <= 100 ? '普通' : aqi <= 150 ? '對敏感族群不健康'
    : aqi <= 200 ? '不健康' : aqi <= 300 ? '非常不健康' : '危害';
  return { aqi, quality, pm25: air?.pm2_5?.[aqiIndex], pm10: air?.pm10?.[aqiIndex] };
}

function renderAirQuality(w, currentHour, els) {
  const { aqi, quality, pm25, pm10 } = airQuality(w, currentHour);
  const particles = [['PM2.5', pm25], ['PM10', pm10]]
    .filter(([, value]) => Number.isFinite(value))
    .map(([label, value]) => `<span>${label} ${fmt(value, 1)} μg/m³</span>`).join('');
  els.aqiLine.innerHTML = Number.isFinite(aqi)
    ? `<div class="weather-air-readings"><span><strong>${esc(w.placeName ?? '新北市泰山區')}</strong> 空氣品質 AQI <b>${fmt(aqi, 0)}</b></span>
       <span>（${quality}）</span>${particles}<time datetime="${esc(currentHour)}+08:00">${formatLocal(currentHour)}</time>${w.live?.aqi ? liveBadge('Open-Meteo') : ''}</div>`
    : '<p>空氣品質資料暫時無法取得</p>';
}

function renderEarthquakes(summary, els, live) {
  const badge = live ? ` ${liveBadge('USGS')}` : '';
  if (!Number.isInteger(summary?.count)) {
    els.quakeLine.textContent = '台灣周邊地震資料暫時無法取得。';
    return;
  }
  if (summary.count === 0) {
    els.quakeLine.innerHTML = `近 7 日台灣周邊無規模 3.5 以上地震紀錄。${badge}`;
    return;
  }
  const latest = summary.latest;
  const eventLink = /^[a-z0-9_-]+$/i.test(latest?.id ?? '') ?
    `<a href="https://earthquake.usgs.gov/earthquakes/eventpage/${latest.id}">M${fmt(latest.magnitude, 1)}</a>` : '';
  els.quakeLine.innerHTML = `近 7 日台灣周邊規模 3.5 以上地震 ${fmt(summary.count, 0)} 筆${eventLink ? `，最近 ${eventLink} ・${formatTaipei(latest.time)}` : ''}。${badge}`;
}

const validProbability = value => Number.isFinite(value) && value >= 0 && value <= 100;

function renderRainForecast(forecast, now) {
  const instant = taipeiTime(now);
  const day = now.slice(0, 10);
  const hourly = forecast?.hourly;
  const periods = (hourly?.rain_periods ?? []).filter(({ start, end, probability }) =>
    validProbability(probability) && Date.parse(end) > instant && Date.parse(start) < instant + 12 * HOUR)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start)).slice(0, 4);
  const heading = '<h3>降雨機率</h3>';
  const meter = probability => `<strong>${fmt(probability)}%</strong><span class="rain-track" aria-hidden="true" style="--rain-probability:${probability}%"></span>`;
  if (periods.length) {
    return `${heading}<ul class="rain-periods">${periods.map(({ start, end, probability }) => {
      const active = Date.parse(start) <= instant;
      const tomorrow = formatTaipei(start).slice(0, 10) !== day.replaceAll('-', '/') && !active ? '明日 ' : '';
      const title = `${formatTaipei(start)}–${formatTaipei(end)}`;
      return `<li class="rain-period${active ? ' current' : ''}"${active ? ' aria-current="time"' : ''}>
        <time datetime="${esc(start)}" title="${esc(title)}">${tomorrow}${formatTaipei(start).slice(11, 13)}–${formatTaipei(end).slice(11, 13)} 時</time>${meter(probability)}</li>`;
    }).join('')}</ul>`;
  }
  const index = hourly?.time?.indexOf(now.slice(0, 13) + ':00') ?? -1;
  const hourProbability = hourly?.rain_probability?.[index];
  const fromHourly = validProbability(hourProbability);
  const probability = fromHourly ? hourProbability : forecast?.outlook?.[day]?.rainProbability;
  return heading + (validProbability(probability)
    ? `<div class="rain-period current"><span>${fromHourly ? '逐 3 小時預報' : '今日白天預報'}</span>${meter(probability)}</div>`
    : '<p class="muted">暫無降雨機率預報</p>');
}

export function renderObservedRain(observation, townshipReading, element) {
  const heading = '<h3>實測雨量</h3>';
  const validRain = value => value === 'trace' || (Number.isFinite(value) && value >= 0);
  const periods = [['近 1 小時', observation?.hourly], ['近 3 小時', observation?.threeHours], ['近 24 小時', observation?.day]]
    .filter(([, value]) => validRain(value));
  const useStation = periods.length > 0 && Number.isFinite(Date.parse(observation?.time));
  const useTownship = validRain(townshipReading?.hourlyRain) && Number.isFinite(taipeiTime(townshipReading?.time));
  const time = useStation ? observation.time : useTownship ? `${townshipReading.time}+08:00` : '';
  const source = useStation ? `${esc(observation.station)}站` : '鄉鎮觀測';
  const amounts = useStation ? periods : [['近 1 小時', townshipReading?.hourlyRain]];
  const age = Date.now() - Date.parse(time);
  element.innerHTML = heading + (time
    ? `<dl class="observed-rain">${amounts.map(([label, value]) => `<div><dt>${label}</dt><dd>${value === 'trace' ? '雨跡' : `${fmt(value, 1)} mm`}</dd></div>`).join('')}</dl>
       <p class="muted">${source}・<time datetime="${esc(time)}">${formatTaipei(time).slice(5)}</time>${age > 2 * HOUR ? '・較早觀測' : ''}</p>`
    : '<p class="muted">暫無實測資料</p>');
}

export function renderWeather(w, els) {
  const f = w.forecast;
  const now = taipeiStamp();
  const dateToday = now.slice(0, 10);
  const currentHour = now.slice(0, 13) + ':00';
  renderAirQuality(w, currentHour, els);
  renderEarthquakes(w.earthquakes, els, w.live?.earthquakes);

  const { icon, description, temperature, apparentTemperature, humidity, hasReading, fromCwaApi, fromEnvFile, fromOpenMeteo, time } = currentWeather(w, now);
  const daily = f?.daily;
  const dayIndex = daily?.time?.indexOf(dateToday) ?? -1;
  const sun = f?.current?.time?.startsWith(dateToday)
    ? [f.current.sunrise, f.current.sunset]
    : [daily?.sunrise?.[dayIndex]?.slice(11, 16), daily?.sunset?.[dayIndex]?.slice(11, 16)];
  if (Number.isFinite(temperature)) {
    const details = [
      `體感 <b style="color:${temperatureColor(apparentTemperature)}">${degrees(apparentTemperature)}</b>`,
      Number.isFinite(humidity) && `濕度 ${fmt(humidity, 0)}%`,
    ].filter(Boolean).join('・');
    els.weatherNow.innerHTML = `<div class="weather-place"><strong>${esc(w.placeName ?? '新北市泰山區')}</strong>
      <time datetime="${esc(time)}+08:00">${hasReading ? '' : fromOpenMeteo ? '模式估計 ' : '預報 '}${formatLocal(time)}</time>
      ${fromOpenMeteo ? liveBadge('Open-Meteo') : ''}
      ${fromCwaApi ? apiSourceBadge('中央氣象署 CWA', '預報氣溫', { fromEnvFile }) : ''}</div>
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
  const hasApiForecast = hourly?.source === 'cwa-opendata' && slots.some(slot => Number.isFinite(slot.temperature));
  const update = formatTaipei((hasApiForecast ? hourly.fetchedAt : null) ?? w.fetchedAt).slice(5);
  els.weatherMeta.innerHTML = [
    hasApiForecast && apiSourceBadge('中央氣象署 CWA', '逐時預報', { fromEnvFile }),
    update && `更新 ${update}`,
    (w.live?.hourly || w.live?.daily) && `預報後備 ${liveBadge('Open-Meteo')}`,
  ].filter(Boolean).join('・');
  const dailyDescription = dayIndex >= 0 ? conditions(daily, dayIndex)[1] : '—';
  const change = slots.at(-1)?.temperature - slots[0]?.temperature;
  const trend = change < -1 ? '，接下來氣溫下降' : change > 1 ? '，接下來氣溫回升' : '';
  const today = f?.outlook?.[dateToday];
  const forecastIndex = hourly?.time?.indexOf(currentHour) ?? -1;
  const hourlySummary = hourly?.weather_summary?.[forecastIndex];
  const uv = Number.isFinite(today?.uvIndex) ? `紫外線指數 ${fmt(today.uvIndex)}${today.uvLevel ? `（${today.uvLevel}）` : ''}` : '';
  const outlook = hourlySummary ? `<details class="weather-outlook"><summary>逐時預報詳情</summary><p>${esc(hourlySummary)}</p></details>`
    : dailyDescription !== '—' ? `<p class="weather-outlook">${esc(dailyDescription + trend)}。</p>` : '';
  els.weatherOutlook.innerHTML = (uv ? `<p class="weather-outlook">${esc(uv)}</p>` : '') + outlook;
  els.weatherRain.innerHTML = renderRainForecast(f, now)
    + (w.cwaLocked ? unlockButton('cwa', '解鎖逐 3 小時降雨機率', '中央氣象署 CWA') : '');
  renderObservedRain(w.rainObservation, f?.current, els.weatherObservedRain);
  els.hourlyChart.innerHTML = renderTemperatureChart(slots);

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
    const probability = f.outlook?.[date]?.rainProbability;
    return `<div class="day-card ${date === dateToday ? 'today' : ''}">
      <time class="date" datetime="${esc(date)}">${d.getMonth() + 1}/${d.getDate()} ${WEEK[d.getDay()]}</time>
      ${weatherSymbol(ic)}<div class="desc">${esc(ds)}</div>
      <div class="temps"><span style="color:${temperatureColor(highs[i])}">${degrees(highs[i])}</span><span class="muted">/</span><span style="color:${temperatureColor(lows[i])}">${degrees(lows[i])}</span></div>
      ${hasRange ? `<div class="rangebar"><span style="left:${left}%;width:${width}%;background:linear-gradient(90deg,${temperatureColor(lows[i])},${temperatureColor(highs[i])})"></span></div>` : ''}
      ${validProbability(probability) ? `<span class="day-rain" title="白天降雨機率">雨 ${fmt(probability)}%</span>` : ''}
    </div>`;
  }).join('');
}
