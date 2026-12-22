import { MARKET_PROVIDERS, fetchMarketData, validMarketKey } from './market-providers.mjs';
import { apiSourceBadge, cls, fmt, signed } from './util.js';

const formSection = document.getElementById('marketSettings');
const fields = document.getElementById('marketProviderSettings');
const card = document.getElementById('marketDataCard');
const results = document.getElementById('marketDataList');
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
const messages = {
  key: local ? '請確認設定或本機 .env 中的權杖。' : '請在設定填入有效的權杖。',
  permission: '權杖或方案無法使用此資料。',
  limit: '已達服務的請求限制。',
  empty: '目前無可顯示的資料。',
  unavailable: '資料暫時無法取得。',
};
const rows = Object.entries(MARKET_PROVIDERS).map(([id, provider]) => {
  const switchLabel = document.createElement('label');
  switchLabel.className = 'guide-setting';
  const enabled = document.createElement('input');
  enabled.type = 'checkbox';
  enabled.setAttribute('role', 'switch');
  switchLabel.append(enabled, '啟用 ' + provider.name);
  const tokenLabel = document.createElement('label');
  const apiKey = document.createElement('input');
  apiKey.id = id + 'Token';
  apiKey.type = 'password';
  apiKey.autocomplete = 'off';
  apiKey.spellcheck = false;
  apiKey.placeholder = provider.env;
  apiKey.oninput = () => apiKey.setCustomValidity('');
  tokenLabel.append(provider.name + ' API 權杖', apiKey);
  fields.append(switchLabel, tokenLabel);

  const item = document.createElement('li');
  item.hidden = true;
  const title = document.createElement('strong');
  title.textContent = provider.label;
  const reading = document.createElement('div');
  reading.className = 'market-api-reading';
  reading.setAttribute('role', 'status');
  item.append(title, reading);
  results.append(item);
  const source = document.getElementById('marketSource-' + id);
  return { id, provider, enabled, apiKey, item, reading, source, apiState: null };
});

export function showMarketSettings(settings) {
  for (const row of rows) {
    const config = settings.marketProviders?.[row.id];
    row.enabled.checked = config?.enabled === true;
    row.apiKey.value = config?.apiKey ?? '';
    row.apiKey.setCustomValidity('');
  }
}

export function readMarketSettings(settings) {
  for (const row of rows) {
    const key = row.apiKey.value.trim();
    if (key && !validMarketKey(row.id, key)) {
      formSection.open = true;
      row.apiKey.setCustomValidity(row.id === 'fred' ? 'FRED 金鑰應為 32 位小寫英數字。' : '請輸入完整的 API 權杖。');
      row.apiKey.reportValidity();
      return false;
    }
  }
  settings.marketProviders = Object.fromEntries(rows.map(row => [row.id, {
    enabled: row.enabled.checked, apiKey: row.apiKey.value.trim(),
  }]));
  return true;
}

function showReading(row, { data, error }) {
  const { id, reading } = row;
  if (!data) {
    reading.classList.add('muted');
    reading.textContent = messages[error] ?? messages.unavailable;
    return;
  }
  reading.classList.remove('muted');
  const value = document.createElement('b');
  value.textContent = fmt(data.price) + (id === 'fred' ? '%' : ' ' + data.currency);
  const date = document.createElement('time');
  date.className = 'muted';
  date.dateTime = data.date;
  date.textContent = data.date.includes('T')
    ? new Date(data.date).toLocaleString('sv-SE', {timeZone:'Asia/Taipei'}).slice(0, 16).replaceAll('-', '/') + '（台北）'
    : (id === 'fred' ? '觀測日 ' : '交易日 ') + data.date.replaceAll('-', '/');
  reading.replaceChildren(value);
  reading.insertAdjacentHTML('beforeend', apiSourceBadge(row.provider.name));
  if (Number.isFinite(data.percent)) {
    const trend = document.createElement('span');
    trend.className = cls(data.percent);
    const arrow = data.percent > 0 ? '▲ ' : data.percent < 0 ? '▼ ' : '';
    trend.textContent = arrow + signed(data.percent) + '%';
    reading.append(trend);
  }
  reading.append(date);
}

export function refreshMarketData(settings, force = false) {
  let anyEnabled = false;
  let fredActive = false;
  for (const row of rows) {
    const { id, provider } = row;
    const config = settings.marketProviders?.[id];
    row.item.hidden = !config?.enabled;
    if (!config?.enabled) {
      row.apiState?.controller?.abort();
      row.apiState = null;
      row.reading.textContent = '';
      row.source.hidden = true;
      continue;
    }
    anyEnabled = true;
    row.source.hidden = Boolean(provider.localOnly && !local);
    fredActive ||= id === 'fred' && local;
    if (!local && provider.localOnly) {
      row.reading.classList.add('muted');
      row.reading.textContent = '請使用本機預覽啟用 FRED。';
      continue;
    }
    if (!local && !config.apiKey) {
      row.apiState?.controller?.abort();
      row.apiState = null;
      showReading(row, { error: 'key' });
      continue;
    }
    const previous = row.apiState;
    if (previous?.key === config.apiKey &&
        (previous.controller || (!force && Date.now() - previous.checkedAt < 60 * 60 * 1000))) continue;
    previous?.controller?.abort();
    const controller = new AbortController();
    const state = { key: config.apiKey, controller };
    row.apiState = state;
    row.reading.classList.add('muted');
    row.reading.textContent = '讀取中…';
    const useLocalServer = local && (provider.localOnly || !config.apiKey);
    const request = useLocalServer ? fetch('api/market-data', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify({ provider: id, apiKey: config.apiKey }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    }).then(response => response.ok ? response.json() : { error: 'unavailable' })
      : fetchMarketData(id, config.apiKey, controller.signal);
    request.catch(() => ({ error: 'unavailable' })).then(result => {
      if (controller.signal.aborted) return;
      row.apiState = { key: state.key, checkedAt: Date.now() };
      showReading(row, result);
    });
  }
  card.hidden = !anyEnabled;
  document.getElementById('fredNotice').hidden = !fredActive;
}
