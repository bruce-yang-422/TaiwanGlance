import { MARKET_PROVIDERS, fetchMarketData, validMarketKey } from './market-providers.mjs';
import { loadWatch } from './watchlist.mjs';

const formSection = document.getElementById('marketSettings');
const fields = document.getElementById('marketProviderSettings');
const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
const messages = {
  key: local ? '請確認設定或本機環境變數檔中的權杖。' : '請在設定填入有效的權杖。',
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
  const status = document.createElement('p');
  status.className = 'muted';
  status.id = id + 'TokenStatus';
  status.setAttribute('role', 'status');
  apiKey.setAttribute('aria-describedby', status.id);
  fields.append(switchLabel, tokenLabel, status);
  const source = document.getElementById('marketSource-' + id);
  return { id, provider, enabled, apiKey, status, source, apiState: null, data: null };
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

export function marketReadings() {
  const readings = Object.fromEntries(rows.map(({ id, data }) => [id, data]));
  readings.fromEnvFile = Object.fromEntries(rows.map(({ id, apiState }) => [id, apiState?.fromEnvFile === true]));
  readings.updatedAt = Math.max(0, ...rows.filter(row => row.id !== 'fugle' && row.data).map(row => row.apiState?.checkedAt ?? 0));
  return readings;
}

function clearReading(row) {
  const hadData = Boolean(row.data);
  row.data = null;
  row.source.hidden = true;
  return hadData;
}

export function refreshMarketData(settings, onChange, force = false) {
  let envProviders;
  for (const row of rows) {
    const { id, provider } = row;
    const config = settings.marketProviders?.[id];
    const watchCodes = id === 'fugle' ? [...new Set(Object.values(loadWatch()).flat())] : undefined;
    if (!config?.enabled || watchCodes?.length === 0) {
      row.apiState?.controller?.abort();
      row.apiState = null;
      row.status.textContent = '';
      if (clearReading(row)) onChange(id);
      continue;
    }
    if (!local && provider.localOnly) {
      row.status.textContent = '請使用本機預覽啟用 FRED。';
      continue;
    }
    if (!local && !config.apiKey) {
      row.apiState?.controller?.abort();
      row.apiState = null;
      row.status.textContent = messages.key;
      if (clearReading(row)) onChange(id);
      continue;
    }
    const previous = row.apiState;
    const watchKey = watchCodes?.join(',');
    if (previous?.key === config.apiKey && previous.watchKey === watchKey &&
        (previous.controller || (!force && Date.now() - previous.checkedAt < 60 * 60 * 1000))) continue;
    previous?.controller?.abort();
    if (previous?.key !== config.apiKey && clearReading(row)) onChange(id);
    const controller = new AbortController();
    const state = { key: config.apiKey, watchKey, controller, checkedAt: row.data ? previous?.checkedAt : undefined,
      fromEnvFile: row.data && previous?.fromEnvFile };
    row.apiState = state;
    row.status.textContent = '讀取中…';
    const { signal } = controller;
    const apiKey = config.apiKey;
    const readDirect = () => fetchMarketData(id, apiKey, signal, watchCodes);
    const readLocal = (manualKey = '') => fetch('api/market-data', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify({ provider: id, apiKey: manualKey, watchCodes }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    }).then(response => response.ok ? response.json() : { error: 'unavailable' });
    let request;
    if (!local) {
      request = readDirect();
    } else if (provider.localOnly || !apiKey) {
      request = readLocal(apiKey);
    } else {
      envProviders ??= fetch('api/market-data', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
        .then(async response => response.ok ? (await response.json()).envFileProviders ?? [] : [])
        .catch(() => []);
      request = envProviders.then(providers => {
        if (signal.aborted) return {};
        return providers.includes(id) ? readLocal() : readDirect();
      });
    }
    request.catch(() => ({ error: 'unavailable' })).then(({ data, error, missing, fromEnvFile }) => {
      if (controller.signal.aborted) return;
      row.apiState = { key: state.key, watchKey: state.watchKey, checkedAt: Date.now(), fromEnvFile: data && fromEnvFile === true };
      const hadData = Boolean(row.data);
      row.data = data ?? null;
      row.source.hidden = !data;
      row.status.textContent = data ? `已取得${provider.label}資料。${missing ? `另有 ${missing} 筆暫時無法取得。` : ''}` : messages[error] ?? messages.unavailable;
      if (data || hadData) onChange(id);
    });
  }
}
