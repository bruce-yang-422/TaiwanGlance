import { renderCalendar } from './calendar.js';
import { renderOverview, renderFinance, renderEnergy, renderInternational, renderWatch } from './finance.js';
import { renderNews } from './news.js';
import { renderObservedRain, renderWeather, taipeiStamp } from './weather.js';
import { GUIDE_CACHE_KEY, cancelGuide, isIntraday, renderGuide, renderGuideComparison, renderGuideContext, renderSavedGuide } from './guide.js';
import { AI_PROVIDERS } from './ai-providers.mjs';
import { DEFAULT_WEATHER_PLACE, WEATHER_PLACES, cwaTownUrl, loadCwaHourly, validCwaKey } from './cwa-weather.mjs';
import { SETTINGS_KEY, defaultSettings, exportPreferences, importPreferences, loadSettings, saveSettings } from './preferences.mjs';
import { applyOpenWeather, loadLatestTaiex, loadOpenWeather, loadStockHistory } from './open-data.mjs';
import { clearMarketKeys, focusMarketSetting, marketReadings, readMarketSettings, refreshMarketData, showMarketSettings } from './market-data.js';
import { readDashboardData, setupPwa } from './pwa.js';
import { openExport } from './export-dialog.js';
import { withSpotOil } from './market-providers.mjs';
import { esc, taipeiNow } from './util.js';
import { defaultWatch, loadWatch, saveWatch, WATCH_GROUPS } from './watchlist.mjs';

const $ = id => document.getElementById(id);
const els = Object.fromEntries(['guideTitle','guideDate','guideMeta','guideNight','guideReminder','guideBody','guideHeadline',
  'guideRerun','guideComparison','guideComparisonMeta','guideGroups','guideGroupSummary','marketRow','institutionsMeta','institutions',
  'marketOverviewNote','internationalCard','internationalMeta','internationalList','internationalNote','fredNotice','thermoMeta','thermometer','breadthBar','thermoVerdict','chipsMeta','futuresTable','chips','watchMeta','watchGroups','energyMeta','energyHighlight','energyAi','energyAiMeta','energyAiBody',
  'crudeChart','commodities','energyLife','newsMeta','newsTabs','newsList','newsMore','newsMoreCount','newsMoreList','weatherMeta','weatherNow','weatherOutlook',
  'hourlyChart','weatherRain','weatherObservedRain','weekCards','aqiLine','quakeLine','updatedAt'].map(id => [id, $(id)]));
const optionalSources = $('sources').querySelectorAll('[data-source]');
const wideDashboard = matchMedia('(min-width: 1500px) and (min-aspect-ratio: 3/2)');
const futuresCard = $('futuresCard');
const marketColumn = $('marketColumn');

function arrangeMarketCards() {
  (wideDashboard.matches ? marketColumn : $('finance')).append(futuresCard);
  (wideDashboard.matches ? marketColumn : $('newsColumn')).append(els.internationalCard);
}

wideDashboard.addEventListener('change', arrangeMarketCards);
arrangeMarketCards();

const weatherPlaces = $('weatherPlaces');
weatherPlaces.replaceChildren(...Object.entries(WEATHER_PLACES).map(([id, place]) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.value = id;
  button.textContent = place.name;
  return button;
}));

function updateSources({ finance, news, energy, weather }) {
  const snapshot = finance.intraday?.source ?? '';
  const visible = {
    cbc: finance.fx?.source === '中央銀行',
    // 舊的內建本機快照只有匯率數字，來源同樣是 ExchangeRate-API。
    'exchange-rate': Number.isFinite(finance.fx?.usdTwd) && [undefined, 'ExchangeRate-API'].includes(finance.fx.source),
    mis: snapshot.startsWith('證交所'),
    'yahoo-snapshot': snapshot.startsWith('Yahoo Finance'),
    'yahoo-commodities': Object.values(energy.commodities ?? {}).some(rows => rows?.length),
    ...Object.fromEntries(Object.entries({ pts: '公視', twreporter: '報導者' }).map(([id, name]) =>
      [id, Object.values(news.categories ?? {}).some(items => items.some(item => item.source === name))])),
    cwa: weather.source === '中央氣象署' || (!weather.source && Boolean(weather.cwaTownUrl)),
    'cwa-api': weather.forecast?.hourly?.source === 'cwa-opendata',
    'open-meteo-weather': weather.source === 'Open-Meteo' || Boolean(weather.live?.current || weather.live?.hourly || weather.live?.daily),
  };
  for (const item of optionalSources) item.hidden = !visible[item.dataset.source];
}

const localPreview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let cache = null;
let publishedEnergy; // 能源署等排程資料，FRED 停用時還原
let lastRead = 0;
let refreshing = false;
let usingSnapshots = false;
let readFailed = false;
let reconnectPending = false;
let guideEnabled = false;
let guideRequested = false;
const guideCard = $('guideCard');
const refreshButton = $('refreshBtn');
const exportButton = $('exportBtn');
const dataWorkflow = $('dataWorkflow');
const connectionStatus = $('connectionStatus');

function showConnectionStatus() {
  let message = '';
  if (!navigator.onLine) {
    message = cache ? '目前離線，顯示上次取得的資料。' : '目前離線，連線後可下載資料。';
  } else if (usingSnapshots || readFailed) {
    message = cache ? '部分資料暫時無法更新，顯示上次取得的資料。' : '暫時無法取得儀表板資料。';
  }
  connectionStatus.textContent = message;
  connectionStatus.hidden = !message;
}

let returningFromWorkflow = false;
dataWorkflow.onclick = () => { returningFromWorkflow = true; };
const cwaForecasts = new Map();
let activeCwaKey = '';
let watchGroups = [];
let shownWeather;
function paintWatch(finance, readings = marketReadings()) {
  watchGroups = renderWatch(finance, els, readings);
  renderGuideComparison(watchGroups, els);
}

function updateMarketView(id) {
  const readings = marketReadings();
  if (id === 'fugle') {
    if (cache) paintWatch(cache.finance, readings);
  } else {
    renderInternational(readings, els);
    if (id === 'fred' && cache) {
      cache.energy = withSpotOil(publishedEnergy, readings.fred);
      renderEnergy(cache.energy, els, localPreview);
      const settings = loadSettings();
      paintWeather(settings, cwaForecasts.get(settings.weatherPlace));
    }
  }
}

function weatherSnapshot(weatherPlace) {
  return weatherPlace === DEFAULT_WEATHER_PLACE ? cache.weather : cache.weather.locations?.[weatherPlace];
}

function paintObservedRain(weatherPlace) {
  const observation = cache.rainObservations?.[weatherPlace];
  renderObservedRain(observation, weatherSnapshot(weatherPlace)?.forecast?.current, els.weatherObservedRain);
  $('rainSource').hidden = !observation;
}

async function refreshRainObservations() {
  if (!localPreview || !navigator.onLine) return;
  const snapshot = cache;
  try {
    const response = await fetch('api/weather-rain', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return;
    const observations = await response.json();
    if (snapshot !== cache) return;
    snapshot.rainObservations = observations;
    paintObservedRain(loadSettings().weatherPlace);
  } catch { /* 保留已顯示的測站或鄉鎮觀測。 */ }
}

function paintWeather({ weatherPlace, cwaApiKey }, entry) {
  const place = WEATHER_PLACES[weatherPlace];
  const base = weatherSnapshot(weatherPlace);
  let weather = { fetchedAt: cache.weather.fetchedAt, earthquakes: cache.weather.earthquakes, ...base, placeName: `新北市${place.name}`, cwaTownUrl: cwaTownUrl(place) };
  if (entry?.hourly) weather.forecast = { ...weather.forecast, hourly: entry.hourly };
  weather = applyOpenWeather(weather, openWeather.get(weatherPlace), taipeiStamp());
  weather.cwaLocked = !cwaApiKey && weather.forecast?.hourly?.source !== 'cwa-opendata';
  $('weatherTitle').textContent = `氣象環境・${place.name}`;
  $('cwaSource').href = weather.cwaTownUrl;
  $('cwaSource').textContent = `中央氣象署${place.name}預報`;
  $('cwaStatus').textContent = entry?.status ?? '';
  for (const button of weatherPlaces.children) button.setAttribute('aria-pressed', button.value === weatherPlace);
  renderOverview({ ...cache, weather }, els);
  renderWeather(weather, els);
  shownWeather = weather;
  exportButton.disabled = false;
  paintObservedRain(weatherPlace);
  updateSources({ ...cache, weather });
}

const openWeather = new Map();
async function refreshOpenWeather(weatherPlace, force) {
  if (!navigator.onLine) return;
  const result = await loadOpenWeather(WEATHER_PLACES[weatherPlace], force);
  const previous = openWeather.get(weatherPlace);
  if (previous && Object.keys(result).every(key => result[key] === previous[key])) return;
  // 單一來源失敗時沿用這次瀏覽已取得的結果。
  openWeather.set(weatherPlace, {
    forecast: result.forecast ?? previous?.forecast,
    aqi: result.aqi ?? previous?.aqi, earthquakes: result.earthquakes ?? previous?.earthquakes,
  });
  const settings = loadSettings();
  if (cache && settings.weatherPlace === weatherPlace) paintWeather(settings, cwaForecasts.get(weatherPlace));
}

async function refreshLatestTaiex(force) {
  if (!navigator.onLine) return;
  const snapshot = cache;
  const history = await loadLatestTaiex(snapshot.finance.taiexHistory, force);
  if (!history || snapshot !== cache) return;
  snapshot.finance.taiexHistory = history;
  snapshot.finance.liveTaiex = true;
  renderFinance(snapshot.finance, els);
  paintWatch(snapshot.finance);
  const settings = loadSettings();
  paintWeather(settings, cwaForecasts.get(settings.weatherPlace));
  if (guideEnabled) renderGuideContext(snapshot, els);
}

function updateWeather(settings = loadSettings(), force = false) {
  if (!cache) return;
  refreshOpenWeather(settings.weatherPlace, force);
  const { cwaApiKey, weatherPlace } = settings;
  if (activeCwaKey !== cwaApiKey) {
    for (const entry of cwaForecasts.values()) entry.controller?.abort();
    cwaForecasts.clear();
    activeCwaKey = cwaApiKey;
  }
  const previous = cwaForecasts.get(weatherPlace);
  const hourly = weatherSnapshot(weatherPlace)?.forecast?.hourly;
  const currentHour = taipeiStamp().slice(0, 13) + ':00';
  if (localPreview && hourly?.fromEnvFile === true && hourly.time?.some((time, index) =>
    time >= currentHour && Number.isFinite(hourly.temperature_2m?.[index]))) {
    previous?.controller?.abort();
    cwaForecasts.delete(weatherPlace);
    paintWeather(settings, { status: `${WEATHER_PLACES[weatherPlace].name}逐時預報已使用本機環境檔的 CWA 金鑰。` });
    return;
  }
  const canFetch = navigator.onLine && cwaApiKey && !previous?.controller
    && (force || !previous || Date.now() - previous.checkedAt >= 60 * 60 * 1000);
  if (!canFetch) {
    paintWeather(settings, previous);
    return;
  }
  const place = WEATHER_PLACES[weatherPlace];
  const controller = new AbortController();
  const pending = { controller, hourly: previous?.hourly, status: `正在讀取${place.name}逐時預報…` };
  cwaForecasts.set(weatherPlace, pending);
  paintWeather(settings, pending);
  loadCwaHourly(cwaApiKey, place, { browser: true, signal: controller.signal }).then(
    hourly => ({ hourly: { ...hourly, fetchedAt: new Date().toISOString() }, status: `${place.name}逐時預報已使用 CWA API。` }),
    error => ({ status: /^HTTP 40[13]$/.test(error.message) ? 'CWA 金鑰驗證失敗，已使用公開預報。'
      : 'CWA API 暫時無法取得資料，已使用公開預報。' }),
  ).then(result => {
    if (controller.signal.aborted) return;
    cwaForecasts.set(weatherPlace, { ...result, checkedAt: Date.now() });
    const current = loadSettings();
    if (current.weatherPlace === weatherPlace && current.cwaApiKey === cwaApiKey) paintWeather(current, result);
  });
}

weatherPlaces.onclick = event => {
  const id = event.target.closest('button')?.value;
  if (!Object.hasOwn(WEATHER_PLACES, id)) return;
  const settings = loadSettings();
  if (settings.weatherPlace === id) return;
  settings.weatherPlace = id;
  saveSettings(settings);
  updateWeather(settings);
};

function updateGuideIfRequested() {
  if (!guideEnabled || !guideRequested || !cache || !navigator.onLine || usingSnapshots || readFailed
    || document.visibilityState !== 'visible') return;
  guideRequested = false;
  renderGuide(cache, els);
}

els.guideRerun.onclick = () => {
  if (cache && navigator.onLine) renderGuide(cache, els, { force: true });
};

function syncGuideSettings(enabled, requestGuide = true) {
  if (enabled === guideEnabled) return;
  guideEnabled = enabled;
  guideRequested = enabled && requestGuide;
  guideCard.hidden = !enabled;
  if (!enabled) {
    els.energyAi.hidden = true;
    cancelGuide();
    return;
  }
  lastActivity = Date.now();
  if (!renderSavedGuide(els)) {
    els.guideMeta.textContent = '';
    els.guideBody.innerHTML = `<p class="muted">${requestGuide ? '載入中…' : '導讀會在啟用的分頁更新。'}</p>`;
  }
  if (cache) {
    renderGuideContext(cache, els);
    if (!refreshing) updateGuideIfRequested();
  } else {
    refresh();
  }
}

async function refresh(force = false) {
  if (refreshing || (!force && Date.now() - lastRead < 30 * 60 * 1000)) return;
  refreshing = true;
  refreshButton.disabled = true;
  refreshButton.textContent = '讀取中…';
  try {
    if (navigator.onLine) refreshMarketData(loadSettings(), updateMarketView, force);
    const results = await Promise.all(
      ['finance', 'news', 'energy', 'weather'].map(name => readDashboardData(name, localPreview)));
    const [finance, news, , weather] = results.map(result => result.data);
    publishedEnergy = results[2].data;
    const energy = withSpotOil(publishedEnergy, marketReadings().fred);
    usingSnapshots = results.some(result => result.fromSnapshot);
    readFailed = false;
    cache = { finance, news, energy, weather, rainObservations: cache?.rainObservations };
    showConnectionStatus();
    if (/^[\w.-]+\/[\w.-]+$/.test(finance.refreshRepository ?? '')) {
      dataWorkflow.href = `https://github.com/${finance.refreshRepository}/actions/workflows/update-data.yml`;
      dataWorkflow.hidden = false;
    } else {
      dataWorkflow.removeAttribute('href');
      dataWorkflow.hidden = true;
    }
    els.updatedAt.textContent = `資料抓取 ${new Date(finance.fetchedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`;
    renderFinance(finance, els);
    paintWatch(finance);
    renderEnergy(energy, els, localPreview);
    renderNews(news, els, finance);
    updateWeather(loadSettings(), force);
    refreshRainObservations();
    if (guideEnabled) renderGuideContext(cache, els);
    // 導讀等直連的加權指數回來再產生，避免以前一日收盤為基準。
    refreshLatestTaiex(force).finally(updateGuideIfRequested);
    lastRead = Date.now();
  } catch {
    readFailed = true;
    showConnectionStatus();
    if (guideEnabled && !lastRead && !renderSavedGuide(els)) els.guideBody.textContent = '等候儀表板資料更新後產生導讀。';
  } finally {
    refreshing = false;
    refreshButton.disabled = false;
    refreshButton.textContent = '讀取最新';
    if (reconnectPending) {
      reconnectPending = false;
      if (navigator.onLine) refresh(true);
    }
  }
}

refreshButton.onclick = () => refresh(true);
// 自行加入的上市股票沒有預抓走勢，匯出時再補，最多 10 檔。
async function addMissingHistory(quotes) {
  const snapshot = cache;
  for (const { code } of quotes) {
    const rows = await loadStockHistory(code);
    if (rows.length) (snapshot.finance.watchHistory ??= {})[code] = rows;
  }
  if (snapshot === cache) paintWatch(snapshot.finance);
  return watchGroups;
}
exportButton.onclick = () => {
  const missing = navigator.onLine
    ? watchGroups.flatMap(group => group.quotes).filter(quote => quote.listed && !quote.history.length).slice(0, 10) : [];
  openExport({
    ...cache, weather: shownWeather, groups: watchGroups, readings: marketReadings(),
    rain: cache.rainObservations?.[loadSettings().weatherPlace],
  }, missing.length ? addMissingHistory(missing) : null);
};

// 關注清單增刪（存 localStorage）
const watchForm = $('watchAdd');
const watchEdit = $('watchEdit');
watchForm.elements.group.innerHTML = WATCH_GROUPS.map(group => `<option value="${group.id}">${esc(group.title)}</option>`).join('');
watchEdit.onclick = () => {
  const editing = watchForm.hidden;
  watchForm.hidden = !editing;
  watchEdit.setAttribute('aria-expanded', String(editing));
  const label = editing ? '完成編輯' : '新增／編輯關注清單';
  watchEdit.setAttribute('aria-label', label);
  watchEdit.title = label;
};
const updateWatch = watch => {
  saveWatch(watch);
  if (cache) {
    paintWatch(cache.finance);
    renderNews(cache.news, els, cache.finance);
  }
};
els.watchGroups.addEventListener('click', e => {
  const button = e.target.closest('button[data-remove]');
  if (!button || watchForm.hidden) return;
  const index = document.activeElement === button ? [...els.watchGroups.querySelectorAll('[data-remove]')].indexOf(button) : -1;
  const { remove: code } = button.dataset;
  const watch = Object.fromEntries(Object.entries(loadWatch())
    .map(([id, codes]) => [id, codes.filter(symbol => symbol !== code)]));
  updateWatch(watch);
  if (index >= 0) {
    const remaining = els.watchGroups.querySelectorAll('[data-remove]');
    (remaining[Math.min(index, remaining.length - 1)] ?? watchForm.elements.code).focus();
  }
});
watchForm.onsubmit = e => {
  e.preventDefault();
  if (watchForm.hidden) return;
  const { code: codeField, group: groupField } = e.currentTarget.elements;
  const code = codeField.value.trim().toUpperCase(), group = groupField.value;
  if (!/^[0-9A-Z]{1,6}$/.test(code)) return;
  const w = loadWatch();
  if (!Object.hasOwn(w, group)) return;
  e.currentTarget.reset();
  if (Object.values(w).some(codes => codes.includes(code))) return;
  w[group].push(code);
  updateWatch(w);
  if (navigator.onLine) refreshMarketData(loadSettings(), updateMarketView);
};

// 設定與備份
const dialog = $('settingsDialog');
const settingsForm = $('settingsForm');
const fields = settingsForm.elements;
const guideProviderSettings = $('guideProviderSettings');
const settingsFile = $('settingsFile');
const backupStatus = $('backupStatus');
fields.weatherPlace.replaceChildren(...Object.entries(WEATHER_PLACES).map(([id, place]) => new Option(place.name, id)));
fields.provider.replaceChildren(...Object.entries(AI_PROVIDERS).map(([id, config]) => new Option(config.name, id)),
  new Option('自訂（OpenAI 相容）', 'custom'));
let settingsDraft;
let watchDraft;
let clearGuideCache = false;

const settingsTabs = [...$('settingsTabs').children];
const settingsNotice = $('settingsNotice');
function showSettingsPanel(name) {
  for (const tab of settingsTabs) {
    const selected = tab.id === `settingsTab-${name}`;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  settingsForm.querySelector('.settings-body').scrollTop = 0;
}
$('settingsTabs').onclick = event => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) showSettingsPanel(tab.id.split('-')[1]);
};
$('settingsTabs').onkeydown = event => {
  const index = settingsTabs.indexOf(event.target);
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: settingsTabs.length - 1 }[event.key];
  if (index < 0 || next === undefined) return;
  event.preventDefault();
  const tab = settingsTabs.at(next % settingsTabs.length);
  showSettingsPanel(tab.id.split('-')[1]);
  tab.focus();
};
// 驗證失敗的欄位可能在其他分頁，先切過去瀏覽器才能聚焦並顯示訊息。
let invalidShown = false;
settingsForm.addEventListener('invalid', event => {
  const panel = event.target.closest('.settings-panel');
  if (invalidShown || !panel) return;
  invalidShown = true;
  setTimeout(() => { invalidShown = false; });
  if (panel.hidden) showSettingsPanel(panel.id.split('-')[1]);
}, true);

function showResetConfirm(open) {
  $('resetConfirm').hidden = !open;
  $('settingsActions').hidden = open;
}
function updateGuideSetting() {
  guideProviderSettings.hidden = !fields.guideEnabled.checked;
  guideProviderSettings.disabled = !fields.guideEnabled.checked;
}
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
  $('endpointSetting').hidden = Boolean(config);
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
function showSettings() {
  fields.guideEnabled.checked = settingsDraft.guideEnabled;
  fields.weatherPlace.value = settingsDraft.weatherPlace;
  fields.cwaApiKey.value = settingsDraft.cwaApiKey;
  fields.cwaApiKey.setCustomValidity('');
  showMarketSettings(settingsDraft);
  updateGuideSetting();
  showProviderSettings(settingsDraft.provider);
}

function readSettingsDraft() {
  settingsDraft.guideEnabled = fields.guideEnabled.checked;
  settingsDraft.weatherPlace = fields.weatherPlace.value;
  settingsDraft.cwaApiKey = fields.cwaApiKey.value.trim();
  saveDraftProfile();
  const key = settingsDraft.cwaApiKey;
  fields.cwaApiKey.setCustomValidity(key && !validCwaKey(key) ? '請輸入以 CWA- 開頭的有效格式授權碼。' : '');
  return fields.cwaApiKey.reportValidity() && readMarketSettings(settingsDraft);
}

function openSettings(panel = 'guide') {
  settingsDraft = loadSettings();
  watchDraft = null;
  fields.includeApiKeys.checked = false;
  backupStatus.textContent = '';
  settingsNotice.textContent = '';
  clearGuideCache = false;
  showResetConfirm(false);
  showSettings();
  showSettingsPanel(panel);
  dialog.showModal();
}
$('settingsBtn').onclick = () => openSettings();
$('settingsCancel').onclick = () => dialog.close();
$('settingsReset').onclick = () => { showResetConfirm(true); $('resetBack').focus(); };
$('resetBack').onclick = () => { showResetConfirm(false); $('settingsReset').focus(); };
// 清除只套用到草稿，按「儲存」才寫入，按「取消」可完整保留原設定。
function finishReset(message) {
  showSettings();
  showResetConfirm(false);
  settingsNotice.textContent = message;
  $('settingsSave').focus();
}
$('resetKeys').onclick = () => {
  fields.apiKey.value = '';
  fields.cwaApiKey.value = '';
  clearMarketKeys();
  readSettingsDraft();
  for (const profile of Object.values(settingsDraft.profiles)) if (profile) profile.apiKey = '';
  finishReset('金鑰已清空，按「儲存」後生效。');
};
$('resetAll').onclick = () => {
  settingsDraft = defaultSettings();
  watchDraft = defaultWatch();
  clearGuideCache = true;
  finishReset('已還原預設值，按「儲存」後生效。');
};
document.addEventListener('click', event => {
  const target = event.target.closest('[data-unlock]')?.dataset.unlock;
  if (!target) return;
  openSettings(target === 'cwa' ? 'weather' : 'market');
  if (target === 'cwa') {
    fields.cwaApiKey.focus();
    fields.cwaApiKey.scrollIntoView({ block: 'center' });
  } else focusMarketSetting(target);
});
fields.provider.onchange = () => {
  saveDraftProfile();
  settingsDraft.provider = fields.provider.value;
  showProviderSettings(settingsDraft.provider);
};
fields.modelPreset.onchange = updateModelFields;
fields.guideEnabled.onchange = updateGuideSetting;
fields.cwaApiKey.oninput = () => fields.cwaApiKey.setCustomValidity('');

$('exportSettings').onclick = () => {
  if (!settingsForm.reportValidity() || !readSettingsDraft()) return;
  const text = exportPreferences(settingsDraft, watchDraft ?? loadWatch(), fields.includeApiKeys.checked);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'taiwanglance-settings.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  backupStatus.textContent = '已匯出 JSON。';
};

$('importSettings').onclick = () => settingsFile.click();
settingsFile.onchange = async () => {
  const file = settingsFile.files[0];
  settingsFile.value = '';
  if (!file) return;
  const originalDraft = settingsDraft;
  try {
    const input = await file.text();
    if (!dialog.open || settingsDraft !== originalDraft) return;
    const imported = importPreferences(input, loadSettings());
    settingsDraft = imported.settings;
    watchDraft = imported.watch;
    clearGuideCache = false;
    settingsNotice.textContent = '';
    showSettings();
    backupStatus.textContent = settingsDraft.provider === 'custom'
      ? '已讀取備份，請核對自訂 API 端點，按「儲存」後套用。' : '已讀取備份，按「儲存」後套用。';
  } catch (error) {
    if (dialog.open && settingsDraft === originalDraft) backupStatus.textContent = error.message;
  }
};

settingsForm.onsubmit = event => {
  if (!readSettingsDraft()) {
    event.preventDefault();
    return;
  }
  if (watchDraft) updateWatch(watchDraft);
  saveSettings(settingsDraft);
  updateWeather(settingsDraft);
  updateMarketView('fugle');
  updateMarketView('finnhub');
  if (navigator.onLine) {
    refreshMarketData(settingsDraft, updateMarketView);
    if (settingsDraft.guideEnabled && guideEnabled && cache && !usingSnapshots && !readFailed) {
      renderGuide(cache, els, { onlyIfEmpty: true });
    }
  }
  syncGuideSettings(settingsDraft.guideEnabled);
  if (clearGuideCache) localStorage.removeItem(GUIDE_CACHE_KEY);
};

const weekday = '日一二三四五六';
const clock = $('taipeiClock');
let calendarDay = '';
let intraday = isIntraday();
function updateClock() {
  const n = taipeiNow();
  const day = `${n.getMonth() + 1}/${n.getDate()}`;
  clock.textContent = `${day}（週${weekday[n.getDay()]}） ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}（台北）`;
  const dayChanged = calendarDay !== day;
  if (dayChanged) {
    calendarDay = day;
    renderCalendar($('calendarCard'));
  }
  const nextMode = isIntraday(n);
  if (guideEnabled && cache && (nextMode !== intraday || dayChanged)) renderGuideContext(cache, els);
  intraday = nextMode;
}
const guideIdleTime = 60 * 60 * 1000;
let lastActivity = Date.now();
function recordActivity() {
  if (!guideEnabled) return false;
  const now = Date.now();
  const wasIdle = now - lastActivity >= guideIdleTime;
  lastActivity = now;
  if (!wasIdle) return false;
  guideRequested = true;
  refresh(true);
  return true;
}

for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) {
  document.addEventListener(type, event => {
    if (event.isTrusted && document.visibilityState === 'visible') recordActivity();
  }, { passive: true });
}

window.addEventListener('storage', event => {
  if (event.key === SETTINGS_KEY || event.key === null) {
    const settings = loadSettings();
    syncGuideSettings(settings.guideEnabled, false);
    updateWeather(settings);
    if (navigator.onLine) refreshMarketData(settings, updateMarketView);
  }
  if (guideEnabled && event.key === GUIDE_CACHE_KEY && event.newValue) renderSavedGuide(els, true);
});
window.addEventListener('offline', () => {
  showConnectionStatus();
  cancelGuide();
});
window.addEventListener('online', () => {
  if (refreshing) reconnectPending = true;
  else refresh(true);
});
setupPwa();
showConnectionStatus();
updateClock();
syncGuideSettings(loadSettings().guideEnabled);
updateMarketView('finnhub');
refresh();
setInterval(updateClock, 60_000);
setInterval(() => refresh(), 60 * 60 * 1000); // 每小時更新，不做高頻輪詢
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    updateClock();
    if (!recordActivity()) {
      if (!refreshing) updateGuideIfRequested();
      refresh(returningFromWorkflow);
    }
    returningFromWorkflow = false;
  }
});
