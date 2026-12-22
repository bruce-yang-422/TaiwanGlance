import { renderCalendar } from './calendar.js';
import { renderFinance, renderEnergy, loadWatch, saveWatch } from './finance.js';
import { renderNews } from './news.js';
import { renderWeather } from './weather.js';
import { renderGuide, loadSettings, saveSettings } from './guide.js';

const $ = id => document.getElementById(id);
const els = Object.fromEntries(['guideTitle','guideMeta','guideBody','marketRow','thermoMeta','thermometer',
  'thermoVerdict','chipsMeta','chips','watchMeta','watchTech','watchLife','energyMeta','energyGuide',
  'crudeChart','commodities','energyLife','newsMeta','newsTabs','newsList','weatherMeta','weatherNow',
  'hourlyChart','weekCards','aqiLine','updatedAt'].map(id => [id, $(id)]));

async function loadJson(name) {
  // 優先讀預抓的 data/*.json（GitHub Actions 每小時產生）；沒有就嘗試直抓（多數會被 CORS 擋，誠實顯示）
  const r = await fetch(`data/${name}.json`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`data/${name}.json 不存在（${r.status}），請先執行 node scripts/fetch-data.mjs 或啟用 GitHub Actions`);
  return r.json();
}

let cache = null;
async function refresh(force = false) {
  const last = +localStorage.getItem('tg-last-fetch') || 0;
  if (!force && cache && Date.now() - last < 30 * 60 * 1000) return; // 開啟時資料逾 30 分鐘才更新
  try {
    const [finance, news, energy, weather] = await Promise.all(
      ['finance', 'news', 'energy', 'weather'].map(loadJson));
    cache = { finance, news, energy, weather };
    localStorage.setItem('tg-last-fetch', Date.now());
    els.updatedAt.textContent = `資料抓取 ${new Date(finance.fetchedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`;
    renderFinance(finance, els);
    renderEnergy(energy, els);
    renderNews(news, els);
    renderWeather(weather, els);
    renderGuide(cache, els);
  } catch (e) {
    els.guideBody.innerHTML = `<p class="muted">${e.message}</p>`;
  }
}

document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === `tab-${b.dataset.tab}`));
});
$('refreshBtn').onclick = () => refresh(true);

// 關注清單增刪（存 localStorage）
document.addEventListener('click', e => {
  const code = e.target.dataset?.remove;
  if (!code) return;
  const w = loadWatch();
  w.tech = w.tech.filter(c => c !== code); w.life = w.life.filter(c => c !== code);
  saveWatch(w); if (cache) renderFinance(cache.finance, els);
});
$('watchAdd').onsubmit = e => {
  e.preventDefault();
  const code = e.target.code.value.trim(), group = e.target.group.value;
  if (!code) return;
  const w = loadWatch();
  if (!w.tech.includes(code) && !w.life.includes(code)) w[group].push(code);
  saveWatch(w); e.target.reset();
  if (cache) renderFinance(cache.finance, els);
};

// 設定（AI 導讀金鑰）
const dialog = $('settingsDialog');
$('settingsBtn').onclick = () => {
  const s = loadSettings();
  dialog.querySelector('[name=endpoint]').value = s.endpoint || '';
  dialog.querySelector('[name=apiKey]').value = s.apiKey || '';
  dialog.querySelector('[name=model]').value = s.model || '';
  dialog.showModal();
};
$('settingsSave').onclick = () => {
  saveSettings({
    endpoint: dialog.querySelector('[name=endpoint]').value.trim(),
    apiKey: dialog.querySelector('[name=apiKey]').value.trim(),
    model: dialog.querySelector('[name=model]').value.trim(),
  });
  if (cache) renderGuide(cache, els);
};

renderCalendar($('calendarCard'));
refresh();
setInterval(() => refresh(), 60 * 60 * 1000); // 每小時更新，不做高頻輪詢
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
