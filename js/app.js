import { renderCalendar } from './calendar.js';
import { renderOverview, renderFinance, renderEnergy, renderWatch } from './finance.js';
import { renderNews } from './news.js';
import { renderWeather } from './weather.js';
import { isIntraday, renderGuide, loadSettings, saveSettings } from './guide.js';
import { AI_PROVIDERS } from './ai-providers.mjs';
import { esc, taipeiNow } from './util.js';
import { loadWatch, saveWatch, WATCH_GROUPS } from './watchlist.mjs';

const $ = id => document.getElementById(id);
const els = Object.fromEntries(['guideTitle','guideDate','guideMeta','guideNight','guideReminder','guideBody','marketRow','institutionsMeta','institutions',
  'marketOverviewNote','thermoMeta','thermometer','breadthBar','thermoVerdict','chipsMeta','futuresTable','chips','watchMeta','watchGroups','energyMeta','energyGuide',
  'crudeChart','commodities','energyLife','newsMeta','newsTabs','newsList','weatherMeta','weatherNow',
  'hourlyChart','weekCards','aqiLine','quakeLine','updatedAt'].map(id => [id, $(id)]));
const optionalSources = $('sources').querySelectorAll('[data-source]');

function updateSources({ finance, news, energy, weather }) {
  const snapshot = finance.intraday?.source ?? '';
  const visible = {
    cbc: finance.fx?.source === '中央銀行',
    // 舊的內建本機快照只有匯率數字，來源同樣是 ExchangeRate-API。
    'exchange-rate': Number.isFinite(finance.fx?.usdTwd) && [undefined, 'ExchangeRate-API'].includes(finance.fx.source),
    mis: snapshot.startsWith('證交所'),
    'yahoo-snapshot': snapshot.startsWith('Yahoo Finance'),
    'yahoo-commodities': Object.values(energy.commodities ?? {}).some(rows => rows?.length),
    pts: Object.values(news.categories ?? {}).some(items => items.some(item => item.source === '公視')),
    cwa: weather.source === '中央氣象署' || (!weather.source && Boolean(weather.cwaTownUrl)),
    'cwa-api': weather.forecast?.hourly?.source === 'cwa-opendata',
    'open-meteo-weather': weather.source === 'Open-Meteo',
  };
  for (const item of optionalSources) item.hidden = !visible[item.dataset.source];
}

const localPreview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
async function loadJson(name) {
  const options = { cache: 'no-cache' };
  let r = await fetch(`data/${localPreview ? 'local/' : ''}${name}.json`, options);
  if (localPreview && r.status === 404) r = await fetch(`data/${name}.json`, options);
  if (!r.ok) throw new Error(`無法讀取 data/${name}.json（${r.status}）`);
  return r.json();
}

let cache = null;
let lastRead = 0;
let refreshing = false;
const refreshButton = $('refreshBtn');
const dataWorkflow = $('dataWorkflow');
let returningFromWorkflow = false;
dataWorkflow.onclick = () => { returningFromWorkflow = true; };
async function refresh(force = false) {
  if (refreshing || (!force && Date.now() - lastRead < 30 * 60 * 1000)) return;
  refreshing = true;
  refreshButton.disabled = true;
  refreshButton.textContent = '讀取中…';
  try {
    const [finance, news, energy, weather] = await Promise.all(
      ['finance', 'news', 'energy', 'weather'].map(loadJson));
    const guideChanged = !cache || cache.finance.fetchedAt !== finance.fetchedAt || cache.news.fetchedAt !== news.fetchedAt ||
      cache.energy.fetchedAt !== energy.fetchedAt;
    cache = { finance, news, energy, weather };
    if (/^[\w.-]+\/[\w.-]+$/.test(finance.refreshRepository ?? '')) {
      dataWorkflow.href = `https://github.com/${finance.refreshRepository}/actions/workflows/update-data.yml`;
      dataWorkflow.hidden = false;
    } else {
      dataWorkflow.removeAttribute('href');
      dataWorkflow.hidden = true;
    }
    renderOverview(cache, els);
    els.updatedAt.textContent = `資料抓取 ${new Date(finance.fetchedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`;
    renderFinance(finance, els);
    renderEnergy(energy, els);
    renderNews(news, els);
    renderWeather(weather, els);
    updateSources(cache);
    if (guideChanged) renderGuide(cache, els);
    lastRead = Date.now();
  } catch (e) {
    els.updatedAt.textContent = '資料更新失敗';
    if (!lastRead) els.guideBody.textContent = `${e.message}。本機預覽請先執行 node scripts/fetch-data.mjs。`;
  } finally {
    refreshing = false;
    refreshButton.disabled = false;
    refreshButton.textContent = '讀取最新';
  }
}

refreshButton.onclick = () => refresh(true);

// 關注清單增刪（存 localStorage）
const watchForm = $('watchAdd');
watchForm.elements.group.innerHTML = WATCH_GROUPS.map(group => `<option value="${group.id}">${esc(group.title)}</option>`).join('');
document.addEventListener('click', e => {
  const code = e.target.dataset?.remove;
  if (!code) return;
  const watch = Object.fromEntries(Object.entries(loadWatch())
    .map(([id, codes]) => [id, codes.filter(symbol => symbol !== code)]));
  saveWatch(watch);
  if (cache) renderWatch(cache.finance, els);
});
watchForm.onsubmit = e => {
  e.preventDefault();
  const { code: codeField, group: groupField } = e.currentTarget.elements;
  const code = codeField.value.trim().toUpperCase(), group = groupField.value;
  if (!/^[0-9A-Z]{1,6}$/.test(code)) return;
  const w = loadWatch();
  if (!Object.hasOwn(w, group)) return;
  e.currentTarget.reset();
  if (Object.values(w).some(codes => codes.includes(code))) return;
  w[group].push(code);
  saveWatch(w);
  if (cache) renderWatch(cache.finance, els);
};

// 設定（AI 導讀金鑰）
const dialog = $('settingsDialog');
const settingsForm = $('settingsForm');
const fields = settingsForm.elements;
fields.provider.replaceChildren(...Object.entries(AI_PROVIDERS).map(([id, config]) => new Option(config.name, id)),
  new Option('自訂（OpenAI 相容）', 'custom'));
let settingsDraft;
function updateModelFields() {
  const config = AI_PROVIDERS[settingsDraft.provider];
  const selected = config?.models.find(model => model.id === fields.modelPreset.value);
  const needsModelId = !selected;
  $('modelIdSetting').hidden = !needsModelId;
  fields.model.disabled = !needsModelId;
  fields.model.required = needsModelId;
  $('modelInfo').hidden = !selected;
  if (selected) {
    $('modelPrice').textContent = selected.rates
      ? `標準付費每百萬 tokens 輸入 US$${selected.rates[0]}、輸出 US$${selected.rates[1]}。`
      : '費用較高，適合需要更深入整理的導讀。';
    $('modelPricing').href = selected.docs;
  }
}
function showProviderSettings(provider) {
  const config = AI_PROVIDERS[provider];
  const profile = settingsDraft.profiles[provider] ?? {};
  fields.provider.value = provider;
  fields.endpoint.value = config?.endpoint ?? profile.endpoint ?? '';
  fields.endpoint.readOnly = Boolean(config);
  fields.endpoint.required = !config;
  fields.endpoint.placeholder = config ? '' : 'https://…/v1/chat/completions';
  fields.apiKey.value = profile.apiKey ?? '';
  fields.apiKey.placeholder = config?.keyHint ?? '';
  const options = config?.models ?? [];
  fields.modelPreset.replaceChildren(...options.map((model, index) =>
    new Option(`${index === 0 ? '省費推薦' : '進階'} · ${model.name}`, model.id)), new Option('自訂模型代號', ''));
  $('modelPresetSetting').hidden = !config;
  fields.modelPreset.disabled = !config;
  const model = profile.model || options[0]?.id || '';
  const preset = options.some(option => option.id === model);
  fields.modelPreset.value = preset ? model : '';
  fields.model.value = preset ? '' : model;
  updateModelFields();
  fields.workspaceId.value = profile.workspaceId ?? '';
  $('workspaceSetting').hidden = provider !== 'claude';
}
function saveDraftProfile() {
  const provider = settingsDraft.provider;
  settingsDraft.profiles[provider] = {
    apiKey: fields.apiKey.value.trim(), model: fields.modelPreset.value || fields.model.value.trim(),
    ...(provider === 'custom' && { endpoint: fields.endpoint.value.trim() }),
    ...(provider === 'claude' && { workspaceId: fields.workspaceId.value.trim() }),
  };
}
$('settingsBtn').onclick = () => {
  settingsDraft = loadSettings();
  showProviderSettings(settingsDraft.provider);
  dialog.showModal();
};
fields.provider.onchange = () => {
  saveDraftProfile();
  settingsDraft.provider = fields.provider.value;
  showProviderSettings(settingsDraft.provider);
};
fields.modelPreset.onchange = updateModelFields;
settingsForm.onsubmit = event => {
  if (event.submitter?.value === 'cancel') return;
  saveDraftProfile();
  saveSettings(settingsDraft);
  if (cache) renderGuide(cache, els);
};

const weekday = '日一二三四五六';
const clock = $('taipeiClock');
let calendarDay = '';
let intraday = isIntraday();
function updateClock() {
  const n = taipeiNow();
  const day = `${n.getMonth() + 1}/${n.getDate()}`;
  clock.textContent = `${day}（週${weekday[n.getDay()]}） ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}（台北）`;
  if (calendarDay !== day) {
    calendarDay = day;
    renderCalendar($('calendarCard'));
  }
  const nextMode = isIntraday(n);
  if (cache && nextMode !== intraday) renderGuide(cache, els);
  intraday = nextMode;
}
updateClock();
refresh();
setInterval(updateClock, 60_000);
setInterval(() => refresh(), 60 * 60 * 1000); // 每小時更新，不做高頻輪詢
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    updateClock();
    refresh(returningFromWorkflow);
    returningFromWorkflow = false;
  }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
