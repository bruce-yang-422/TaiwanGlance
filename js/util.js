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

// 多線曲線圖（時間顆粒用曲線，不用卡片）
export function lineChart(series, { width = 720, height = 200, unit = '' } = {}) {
  const all = series.flatMap(s => s.points.map(p => p.y)).filter(Number.isFinite);
  if (!all.length) return '<p class="muted">無資料</p>';
  const min = Math.min(...all), max = Math.max(...all), pad = (max - min) * 0.08 || 1;
  const [lo, hi] = [min - pad, max + pad];
  const n = Math.max(...series.map(s => s.points.length));
  const X = i => 44 + i / Math.max(n - 1, 1) * (width - 56);
  const Y = v => 12 + (hi - v) / (hi - lo) * (height - 40);
  const lines = series.map(s => {
    const pts = s.points.map((p, i) => `${X(i)},${Y(p.y)}`).join(' ');
    const last = s.points[s.points.length - 1];
    return `<polyline points="${pts}" fill="none" stroke="${s.color}" stroke-width="2"/>
      <text x="${X(s.points.length - 1) - 4}" y="${Y(last.y) - 6}" text-anchor="end" fill="${s.color}">${esc(s.label)} ${fmt(last.y)}${unit}</text>`;
  }).join('');
  const labels = series[0].points;
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img">
    <text x="2" y="${Y(max) + 3}">${fmt(max)}</text><text x="2" y="${Y(min) + 3}">${fmt(min)}</text>
    ${lines}
    <text x="44" y="${height - 4}">${esc(labels[0]?.x ?? '')}</text>
    <text x="${width - 12}" y="${height - 4}" text-anchor="end">${esc(labels[labels.length - 1]?.x ?? '')}</text>
  </svg>`;
}
export function sparkline(points, color = '#f5b942') {
  return lineChart([{ label: '', color, points }], { width: 300, height: 90 });
}
