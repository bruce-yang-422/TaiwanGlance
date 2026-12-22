import { esc, fmt } from './util.js';

export function temperatureColor(value) {
  if (!Number.isFinite(value)) return 'var(--muted)';
  return value >= 26 ? 'var(--weather-hot)' : value >= 22 ? 'var(--weather-warm)'
    : value >= 18 ? 'var(--weather-mild)' : value >= 14 ? 'var(--weather-cool)' : 'var(--weather-cold)';
}

function pointsWithGaps(slots, key, x, y) {
  const segments = [];
  let segment = [];
  for (const slot of slots) {
    if (Number.isFinite(slot[key])) {
      segment.push({ ...slot, value: slot[key], x: x(slot.timestamp), y: y(slot[key]) });
    } else if (segment.length) {
      segments.push(segment);
      segment = [];
    }
  }
  if (segment.length) segments.push(segment);
  return segments;
}

function curve(points) {
  let path = `M${points[0].x},${points[0].y}`;
  for (let index = 1; index < points.length; index++) {
    const previous = points[index - 1];
    const point = points[index];
    const middle = (previous.x + point.x) / 2;
    path += ` C${middle},${previous.y} ${middle},${point.y} ${point.x},${point.y}`;
  }
  return path;
}

export function renderTemperatureChart(slots) {
  const temperatures = slots.map(slot => slot.temperature).filter(Number.isFinite);
  const all = [...temperatures, ...slots.map(slot => slot.apparent).filter(Number.isFinite)];
  if (!all.length) return '<p class="muted">逐時預報暫時無法取得</p>';

  const width = 640, height = 232;
  const left = 47, right = width - 24, top = 27, bottom = height - 28;
  const low = Math.floor(Math.min(...all)) - 1;
  const high = Math.ceil(Math.max(...all)) + 1;
  const first = slots[0].timestamp, last = slots.at(-1).timestamp;
  const timeSpan = Math.max(last - first, 3_600_000);
  const x = time => left + (time - first) / timeSpan * (right - left);
  const y = value => top + (high - value) / (high - low) * (bottom - top);
  const solid = pointsWithGaps(slots, 'temperature', x, y);
  const dashed = pointsWithGaps(slots, 'apparent', x, y);

  const grid = [low, Math.round((low + high) / 2), high].map(value =>
    `<line x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}" class="weather-gridline"/>
     <text x="${left - 13}" y="${y(value)}" text-anchor="end" dominant-baseline="central">${value}°</text>`).join('');
  const labels = slots.filter((slot, index) => {
    if (index === 0 || index === slots.length - 1) return true;
    return index % 2 === 0 && last - slot.timestamp > 3_600_000;
  }).map(slot => {
    const label = slot.time.slice(11, 13) + '時';
    return `<text x="${x(slot.timestamp)}" y="${height - 5}" text-anchor="middle">${label}</text>`;
  }).join('');
  const stops = [...new Set([high, 26, 22, 18, 14, low])]
    .filter(value => value >= low && value <= high).sort((a, b) => b - a)
    .map(value => `<stop offset="${(high - value) / (high - low)}" stop-color="${temperatureColor(value)}"/>`).join('');

  const areas = solid.filter(points => points.length > 1).map(points =>
    `<path d="${curve(points)} L${points.at(-1).x},${bottom} L${points[0].x},${bottom} Z" fill="url(#weather-area)" opacity=".13"/>`).join('');
  const apparent = dashed.filter(points => points.length > 1).map(points =>
    `<path d="${curve(points)}" class="weather-apparent"/>`).join('');
  const actual = solid.map(points => {
    const dots = points.map((point, index) => {
      const label = fmt(point.value, 0) + '°';
      const shown = index % 2 === 0 || index === points.length - 1;
      const tip = `${point.time.slice(11, 16)} 溫度 ${label}${Number.isFinite(point.apparent) ? `，體感 ${fmt(point.apparent, 0)}°` : ''}`;
      const color = temperatureColor(point.value);
      return `<circle cx="${point.x}" cy="${point.y}" r="${shown ? 3.9 : 2.8}" fill="var(--card)" stroke="${color}" stroke-width="2"><title>${esc(tip)}</title></circle>
       ${shown ? `<text x="${point.x}" y="${point.y - 11}" text-anchor="middle" class="weather-point-label" style="fill:${color}">${label}</text>` : ''}`;
    }).join('');
    return `<path d="${curve(points)}" fill="none" stroke="url(#weather-temperature)" stroke-width="2.6"/>${dots}`;
  }).join('');
  const extremes = temperatures.length ? [['最高', Math.max(...temperatures)], ['最低', Math.min(...temperatures)]]
    .map(([label, value]) => `<span>${label} <strong style="color:${temperatureColor(value)}">${fmt(value, 0)}°</strong></span>`).join('') : '';

  return `<div class="weather-chart-heading">
      <div class="weather-legend"><span class="solid-line">溫度</span><span class="dashed-line">體感</span></div>
      <div class="weather-chart-range"><span>未來 12 小時</span>${extremes}</div>
    </div>
    <svg class="weather-chart" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="未來 12 小時溫度與體感溫度趨勢">
      <defs>
        <linearGradient id="weather-temperature" gradientUnits="userSpaceOnUse" x1="0" y1="${top}" x2="0" y2="${bottom}">${stops}</linearGradient>
        <linearGradient id="weather-area" gradientUnits="userSpaceOnUse" x1="0" y1="${top}" x2="0" y2="${bottom}">
          <stop stop-color="var(--weather-warm)"/><stop offset="1" stop-color="var(--weather-mild)"/>
        </linearGradient>
      </defs>
      ${grid}${areas}${apparent}${actual}${labels}
    </svg>`;
}
