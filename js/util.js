// 共用工具：數字格式（去掉無意義尾隨零）、漲跌色、簡易 SVG 曲線圖
export const fmt = (n, digits = 2) => {
  if (n == null || !Number.isFinite(n)) return '—';
  const s = n.toLocaleString('zh-TW', { minimumFractionDigits: 0, maximumFractionDigits: digits });
  return s;
};
export const signed = (n, digits = 2) => n == null ? '—' : (n > 0 ? '+' : '') + fmt(n, digits);
export const pct = (part, whole) => whole ? part / whole * 100 : null;
export const cls = n => n > 0 ? 'up' : n < 0 ? 'down' : '';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const taipeiNow = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Taipei' }));

export function apiSourceBadge(source, detail = '資料', { fromEnvFile = false } = {}) {
  const label = esc(`${detail}由 ${source} 授權 API 取得`);
  const api = `<span class="api-source-badge" role="img" aria-label="${label}" title="${label}"><img src="icons/api-key.svg" alt=""></span>`;
  if (!fromEnvFile) return api;
  const envLabel = esc(`${source} API 金鑰來自本機環境檔（TaiwanGlance.env 或 .env）`);
  return `<span class="api-source-label">${api}<span class="api-source-badge api-source-env" role="img" aria-label="${envLabel}" title="${envLabel}"><img src="icons/env-file.svg" alt=""></span></span>`;
}

const statusBadge = (icon, label) =>
  `<span class="api-source-badge status-${icon}" role="img" aria-label="${esc(label)}" title="${esc(label)}"><img src="icons/${icon}.svg" alt=""></span>`;
export const liveBadge = source => statusBadge('live', `由瀏覽器直接向 ${source} 取得，免權杖`);
export const scheduledBadge = (detail = '此來源') => statusBadge('scheduled', `${detail}不開放瀏覽器直連，隨網站排程更新，填入權杖也不會更快`);
// target 對應設定對話框中的權杖欄位。
export const unlockButton = (target, text, source) => {
  const label = esc(`${text}：填入 ${source} 權杖即可解鎖，開啟設定`);
  return `<button type="button" class="unlock-button" data-unlock="${esc(target)}" aria-label="${label}" title="${label}"><img src="icons/locked.svg" alt="">${esc(text)}</button>`;
};

export function marketDirectionIcon(change) {
  const direction = cls(change);
  return direction ? `<img class="trend-icon" src="icons/trend-${direction}.svg" alt=""> ` : '';
}

// 多線曲線圖（時間顆粒用曲線，不用卡片）
export function lineChart(series, { width = 720, height = 200, unit = '', highlightRange = false, compact = false } = {}) {
  const all = series.flatMap(s => s.points.map(p => p.y)).filter(Number.isFinite);
  if (!all.length) return '<p class="muted">無資料</p>';
  const min = Math.min(...all), max = Math.max(...all), pad = (max - min) * 0.08 || 1;
  const [lo, hi] = [min - pad, max + pad];
  const n = Math.max(...series.map(s => s.points.length));
  const left = compact ? 5 : 44, right = width - (compact ? 5 : 12);
  const bottom = height - (compact ? 4 : 26);
  const X = i => left + i / Math.max(n - 1, 1) * (right - left);
  const Y = v => 12 + (hi - v) / (hi - lo) * (bottom - 12);
  const lines = series.map(s => {
    const commands = [];
    const plotted = [];
    let last = -1;
    s.points.forEach((point, index) => {
      if (!Number.isFinite(point.y)) return;
      const command = last >= 0 && last === index - 1 ? 'L' : 'M';
      commands.push(`${command}${X(index)},${Y(point.y)}`);
      plotted.push({ index, value: point.y });
      last = index;
    });
    if (last < 0) return '';
    const path = commands.join(' ');
    const rangePoints = highlightRange ? [...new Set([
      plotted.reduce((lowest, point) => point.value < lowest.value ? point : lowest),
      plotted.reduce((highest, point) => point.value > highest.value ? point : highest),
    ])].map(point => `<circle cx="${X(point.index)}" cy="${Y(point.value)}" r="${compact ? 3 : 4}" fill="var(--card)" stroke="${s.color}" stroke-width="2">
        <title>${esc(s.points[point.index].x)}：${fmt(point.value)}${unit}</title></circle>`).join('') : '';
    const filledArea = compact && plotted.length === s.points.length
      ? `<path d="${path} L${X(last)},${bottom} L${left},${bottom} Z" fill="${s.color}" opacity=".14"/>` : '';
    const endLabel = highlightRange ? '' : `<text x="${X(last) - 4}" y="${Y(s.points[last].y) - 6}" text-anchor="end" fill="${s.color}">${esc(s.label)} ${fmt(s.points[last].y)}${unit}</text>`;
    return `${filledArea}<path d="${path}" fill="none" stroke="${s.color}" stroke-width="2"/>${rangePoints}${endLabel}`;
  }).join('');
  const labels = series[0].points;
  const chartLabel = series.map(s => s.label).filter(Boolean).join('、') || '數據';
  const ticks = highlightRange ? [...new Set([max, (min + max) / 2, min])] : [max, min];
  const grid = compact ? '' : ticks.map(value =>
    (highlightRange ? `<line x1="${left}" x2="${right}" y1="${Y(value)}" y2="${Y(value)}" stroke="var(--border)"/>` : '') +
    `<text x="2" y="${Y(value) + 3}">${fmt(value, highlightRange ? 0 : 2)}</text>`).join('');
  const dates = compact ? '' : `<text x="${left}" y="${height - 4}">${esc(labels[0]?.x ?? '')}</text>
    <text x="${right}" y="${height - 4}" text-anchor="end">${esc(labels.at(-1)?.x ?? '')}</text>`;
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${esc(chartLabel)}趨勢">${grid}${lines}${dates}</svg>`;
}
export function sparkline(points, color = '#f5b942', label = '') {
  return lineChart([{ label, color, points }], { width: 220, height: 43, highlightRange: true, compact: true });
}
