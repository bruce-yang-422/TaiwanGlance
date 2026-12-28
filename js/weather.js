import { apiSourceBadge, esc, fmt, liveBadge, unlockButton } from './util.js';
import { renderTemperatureChart, temperatureColor } from './weather-chart.js';
import { SCENIC_PLACES, cwaScenicUrl } from './cwa-weather.mjs';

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
      humidity: liveCurrent.relative_humidity_2m, fromCwaApi: false, fromEnvFile: false,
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

function scenicHours(hourly, start) {
  const end = taipeiTime(start) + 72 * HOUR;
  return hourly?.time?.flatMap((time, index) => {
    const timestamp = taipeiTime(time);
    return time >= start && timestamp < end && Number.isFinite(hourly.temperature_2m?.[index])
      ? [{ time, timestamp, index }] : [];
  }) ?? [];
}

function renderScenicHours({ id, name, hourly, hours }, date) {
  const day = hours.filter(({ time }) => time.startsWith(date));
  const intervals = day.filter(({ time }) => Number(time.slice(11, 13)) % 3 === 0);
  const slots = (intervals.length ? intervals : day).map(({ time, timestamp, index }) => {
    const [icon, description] = conditions(hourly, index);
    return { time, timestamp, icon, description,
      temperature: hourly.temperature_2m[index], apparent: hourly.apparent_temperature?.[index] };
  });
  const chart = renderTemperatureChart(slots, { id: `scenic-${id}`, label: `${name}${date} 溫度與體感預報` });
  return `<li><h4>${esc(name)}</h4>${chart}</li>`;
}

function renderScenicWeek(entries, today) {
  const dates = [...new Set(entries.flatMap(({ daily }) => daily?.time ?? []))].filter(date => date >= today).sort();
  if (!dates.length) return '<p class="weather-empty muted">一週預報暫時無法取得</p>';
  const headings = entries.map(({ name }) => `<th scope="col">${esc(name.replace(/遊客中心$/, ''))}</th>`).join('');
  const rows = dates.map(date => {
    const day = new Date(`${date}T00:00:00`);
    const cells = entries.map(({ daily }) => {
      const index = daily?.time?.indexOf(date) ?? -1;
      if (index < 0) return '<td class="muted">—</td>';
      const [icon, description] = conditions(daily, index);
      const high = daily.temperature_2m_max?.[index], low = daily.temperature_2m_min?.[index];
      return `<td><div class="scenic-week-condition">${weatherSymbol(icon)}${esc(description)}</div>
        <span class="scenic-week-range"><span class="sr-only">最高 </span><strong style="color:${temperatureColor(high)}">${degrees(high)}</strong>
        <span class="muted" aria-hidden="true">/</span><span class="sr-only">最低 </span>
        <strong style="color:${temperatureColor(low)}">${degrees(low)}</strong></span></td>`;
    }).join('');
    return `<tr><th scope="row"><time datetime="${esc(date)}">${day.getMonth() + 1}/${day.getDate()} ${WEEK[day.getDay()]}</time></th>${cells}</tr>`;
  }).join('');
  return `<table class="scenic-week-table">
    <caption class="sr-only">國家風景區一週天氣與高低溫預報</caption>
    <thead><tr><th scope="col">日期</th>${headings}</tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function renderScenicCurrent({ current, hourly, daily }, now) {
  const weather = currentWeather({ forecast: { current, hourly, daily } }, now);
  const { icon, description, temperature, apparentTemperature, humidity, time, hasReading } = weather;
  if (!Number.isFinite(temperature)) return '<p class="weather-empty muted">目前天氣暫時無法取得</p>';
  const details = [
    Number.isFinite(apparentTemperature) && `體感 ${degrees(apparentTemperature)}`,
    Number.isFinite(humidity) && `濕度 ${fmt(humidity, 0)}%`,
  ].filter(Boolean).join('・');
  return `<div class="weather-reading">
    ${weatherSymbol(icon)}<strong class="weather-current-temp" style="color:${temperatureColor(temperature)}">${degrees(temperature)}C</strong>
    <div class="weather-details">
      ${icon ? `<strong title="天氣狀況取自分時預報">${esc(description)}</strong>` : ''}
      ${details ? `<div>${details}</div>` : ''}
    </div>
  </div>
  <time class="muted scenic-observed" datetime="${esc(time)}+08:00">${hasReading ? '觀測' : '預報估計'} ${formatLocal(time).slice(5)}</time>`;
}

export function setupScenicForecasts({ disclosure, places, outlook, periods, dateField, dateSelect }) {
  places.innerHTML = Object.entries(SCENIC_PLACES).map(([id, name]) =>
    `<li><a href="${cwaScenicUrl(id)}" target="_blank" rel="noopener" aria-label="${esc(name)}中央氣象署完整預報">${esc(name)}</a>
      <div data-scenic="${id}"></div></li>`).join('');
  const locations = [...places.querySelectorAll('[data-scenic]')].map(card => ({
    card, id: card.dataset.scenic, name: SCENIC_PLACES[card.dataset.scenic],
  }));
  const buttons = [...periods.querySelectorAll('button')];
  let forecasts;
  let period = 'hourly';

  function entries() {
    return locations.map(location => {
      const data = forecasts?.[location.id];
      return { ...location, current: data?.current, hourly: data?.hourly ?? data, daily: data?.daily };
    });
  }

  function paintOutlook(data, now) {
    const today = now.slice(0, 10);
    if (period === 'daily') {
      dateField.hidden = true;
      outlook.innerHTML = renderScenicWeek(data, today);
      return;
    }
    const start = now.slice(0, 13) + ':00';
    const hourlyEntries = data.map(entry => ({ ...entry, hours: scenicHours(entry.hourly, start) }));
    const dates = [...new Set(hourlyEntries.flatMap(({ hours }) => hours.map(({ time }) => time.slice(0, 10))))].sort();
    const selection = dateSelect.value;
    dateSelect.replaceChildren(...dates.map(date => {
      const label = date.slice(5).split('-').map(Number).join('/');
      return new Option(date === today ? `今天 ${label}` : label, date);
    }));
    if (dates.includes(selection)) dateSelect.value = selection;
    dateField.hidden = !dates.length;
    outlook.innerHTML = dates.length
      ? `<ul class="weather-scenic-charts">${hourlyEntries.map(entry => renderScenicHours(entry, dateSelect.value)).join('')}</ul>`
      : '<p class="weather-empty muted">分時預報暫時無法取得</p>';
  }

  function paint() {
    if (!disclosure.open) return;
    const now = taipeiStamp();
    const data = entries();
    for (const entry of data) entry.card.innerHTML = renderScenicCurrent(entry, now);
    paintOutlook(data, now);
  }

  for (const button of buttons) {
    button.onclick = () => {
      period = button.value;
      for (const option of buttons) option.setAttribute('aria-pressed', option === button);
      paintOutlook(entries(), taipeiStamp());
    };
  }
  dateSelect.onchange = () => paintOutlook(entries(), taipeiStamp());
  disclosure.addEventListener('toggle', paint);
  return data => {
    forecasts = data;
    paint();
  };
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
  els.hourlyChart.innerHTML = renderTemperatureChart(slots);

  els.weekCards.innerHTML = renderWeeklyForecast(f, dateToday);
}

function renderWeeklyForecast(forecast, dateToday) {
  const daily = forecast?.daily;
  if (!daily?.time?.some(date => date >= dateToday)) return '<p class="weather-empty muted">一週預報暫時無法取得</p>';
  const highs = daily.temperature_2m_max, lows = daily.temperature_2m_min;
  const temperatures = [...highs, ...lows].filter(Number.isFinite);
  const weekMin = Math.min(...temperatures);
  const span = Math.max(...temperatures) - weekMin || 1;
  return daily.time.map((date, i) => {
    if (date < dateToday) return '';
    const d = new Date(date + 'T00:00:00');
    const [ic, ds] = conditions(daily, i);
    const hasRange = Number.isFinite(lows[i]) && Number.isFinite(highs[i]);
    const left = (lows[i] - weekMin) / span * 100;
    const width = (highs[i] - lows[i]) / span * 100;
    const probability = forecast.outlook?.[date]?.rainProbability;
    return `<div class="day-card ${date === dateToday ? 'today' : ''}">
      <time class="date" datetime="${esc(date)}">${d.getMonth() + 1}/${d.getDate()} ${WEEK[d.getDay()]}</time>
      ${weatherSymbol(ic)}<div class="desc">${esc(ds)}</div>
      <div class="temps"><span style="color:${temperatureColor(highs[i])}">${degrees(highs[i])}</span><span class="muted">/</span><span style="color:${temperatureColor(lows[i])}">${degrees(lows[i])}</span></div>
      ${hasRange ? `<div class="rangebar"><span style="left:${left}%;width:${width}%;background:linear-gradient(90deg,${temperatureColor(lows[i])},${temperatureColor(highs[i])})"></span></div>` : ''}
      ${validProbability(probability) ? `<span class="day-rain" title="白天降雨機率">雨 ${fmt(probability)}%</span>` : ''}
    </div>`;
  }).join('');
}
