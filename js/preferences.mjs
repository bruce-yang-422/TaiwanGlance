import { AI_PROVIDERS, DEFAULT_AI_PROVIDER } from './ai-providers.mjs';
import { DEFAULT_WEATHER_PLACE, WEATHER_PLACES, validCwaKey } from './cwa-weather.mjs';
import { MARKET_PROVIDERS, validMarketKey } from './market-providers.mjs';
import { WATCH_GROUPS } from './watchlist.mjs';

export const SETTINGS_KEY = 'tg-settings';
const PROVIDERS = [...Object.keys(AI_PROVIDERS), 'custom'];
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export const defaultSettings = () => ({
  guideEnabled: false, provider: DEFAULT_AI_PROVIDER, profiles: {}, weatherPlace: DEFAULT_WEATHER_PLACE, cwaApiKey: '', marketProviders: {},
});

export function loadSettings() {
  const defaults = defaultSettings();
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    if (!isRecord(saved)) return defaults;
    const preferences = {
      ...defaults,
      guideEnabled: saved.guideEnabled === true,
      weatherPlace: Object.hasOwn(WEATHER_PLACES, saved.weatherPlace) ? saved.weatherPlace : defaults.weatherPlace,
      cwaApiKey: validCwaKey(saved.cwaApiKey) ? saved.cwaApiKey : '',
      marketProviders: Object.fromEntries(Object.keys(MARKET_PROVIDERS).map(id => {
        const config = saved.marketProviders?.[id];
        return [id, { enabled: config?.enabled === true, apiKey: validMarketKey(id, config?.apiKey) ? config.apiKey : '' }];
      })),
    };
    if (isRecord(saved.profiles) && PROVIDERS.includes(saved.provider)) {
      return { ...preferences, provider: saved.provider, profiles: saved.profiles };
    }
    const endpoint = saved.endpoint?.trim().replace(/\/$/, '');
    const match = Object.entries(AI_PROVIDERS).find(([, config]) => config.endpoint === endpoint);
    const provider = endpoint ? match?.[0] ?? 'custom' : DEFAULT_AI_PROVIDER;
    const { apiKey, model, workspaceId } = saved;
    return { ...preferences, provider, profiles: { [provider]: { apiKey, model, workspaceId, endpoint } } };
  } catch {
    return defaults;
  }
}

export const saveSettings = settings => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

function endpointAllowed(endpoint) {
  if (!endpoint) return true;
  try {
    const url = new URL(endpoint);
    return !url.username && !url.password && ['https:', 'http:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function backupProfiles(profiles, includeApiKeys) {
  return Object.fromEntries(PROVIDERS.flatMap(provider => {
    const profile = profiles[provider];
    if (!isRecord(profile)) return [];
    const { model, apiKey, endpoint, workspaceId } = profile;
    return [[provider, {
      model: model ?? '',
      ...(provider === 'custom' && { endpoint: endpoint ?? '' }),
      ...(provider === 'claude' && { workspaceId: workspaceId ?? '' }),
      ...(includeApiKeys && { apiKey: apiKey ?? '' }),
    }]];
  }));
}

export function exportPreferences({ guideEnabled, provider, profiles, weatherPlace, cwaApiKey, marketProviders }, watch, includeApiKeys) {
  return JSON.stringify({
    format: 'TaiwanGlance', version: 1, includesApiKeys: includeApiKeys,
    preferences: {
      guideEnabled, provider, profiles: backupProfiles(profiles, includeApiKeys), weatherPlace,
      ...(includeApiKeys && { cwaApiKey }),
      marketProviders: Object.fromEntries(Object.keys(MARKET_PROVIDERS).map(id => {
        const config = marketProviders?.[id];
        return [id, { enabled: config?.enabled === true, ...(includeApiKeys && { apiKey: config?.apiKey ?? '' }) }];
      })),
    },
    watch,
  }, null, 2);
}

export function importPreferences(input, currentSettings) {
  let backup;
  try { backup = JSON.parse(input); } catch { throw new Error('無法讀取 JSON 檔案。'); }
  const preferences = backup?.preferences;
  if (backup?.format !== 'TaiwanGlance' || backup.version !== 1 ||
    typeof backup.includesApiKeys !== 'boolean' || !isRecord(preferences) || !isRecord(backup.watch) ||
    typeof preferences.guideEnabled !== 'boolean' || !PROVIDERS.includes(preferences.provider) ||
    !Object.hasOwn(WEATHER_PLACES, preferences.weatherPlace) || !isRecord(preferences.profiles)) {
    throw new Error('這個檔案的格式或版本不受支援。');
  }
  const { guideEnabled, provider, weatherPlace } = preferences;
  const cwaApiKey = backup.includesApiKeys ? preferences.cwaApiKey : currentSettings.cwaApiKey;
  if (cwaApiKey !== '' && !validCwaKey(cwaApiKey)) throw new Error('備份中的 CWA 金鑰格式不正確。');
  if (preferences.marketProviders !== undefined && !isRecord(preferences.marketProviders)) {
    throw new Error('備份中的市場資料設定格式不正確。');
  }
  const marketProviders = Object.fromEntries(Object.keys(MARKET_PROVIDERS).map(id => {
    const entry = preferences.marketProviders?.[id];
    const current = currentSettings.marketProviders?.[id] ?? { enabled: false, apiKey: '' };
    if (entry === undefined) return [id, current];
    if (!isRecord(entry) || typeof entry.enabled !== 'boolean') throw new Error('備份中的市場資料設定格式不正確。');
    const apiKey = backup.includesApiKeys ? entry.apiKey : current.apiKey;
    if (apiKey !== '' && !validMarketKey(id, apiKey)) throw new Error(`備份中的 ${MARKET_PROVIDERS[id].name} 權杖格式不正確。`);
    return [id, { enabled: entry.enabled, apiKey }];
  }));

  const profiles = {};
  for (const service of PROVIDERS) {
    const profile = preferences.profiles[service];
    const current = currentSettings.profiles[service];
    if (profile === undefined) {
      if (!backup.includesApiKeys && current) profiles[service] = { ...current };
      continue;
    }
    if (!isRecord(profile)) throw new Error('備份中的 AI 服務設定格式不正確。');
    const { model = '', endpoint = '', workspaceId = '', apiKey = '' } = profile;
    if (typeof model !== 'string' || /\s/.test(model) ||
      (service === 'custom' && (typeof endpoint !== 'string' || !endpointAllowed(endpoint))) ||
      (service === 'claude' && typeof workspaceId !== 'string') ||
      (backup.includesApiKeys && (typeof apiKey !== 'string' || /\s/.test(apiKey)))) {
      throw new Error('備份中的 AI 模型、端點或金鑰格式不正確。');
    }
    // 未匯入金鑰時，自訂服務的金鑰只留在原本的端點。
    const retainedKey = service !== 'custom' || endpoint === current?.endpoint ? current?.apiKey : undefined;
    profiles[service] = {
      model, apiKey: backup.includesApiKeys ? apiKey : retainedKey ?? '',
      ...(service === 'custom' && { endpoint }),
      ...(service === 'claude' && { workspaceId }),
    };
  }
  const codes = new Set();
  const watch = Object.fromEntries(WATCH_GROUPS.map(({ id }) => {
    const group = backup.watch[id];
    if (!Array.isArray(group)) throw new Error('備份缺少關注清單分組。');
    for (const code of group) {
      if (typeof code !== 'string' || !/^[0-9A-Z]{1,6}$/.test(code) || codes.has(code)) {
        throw new Error('備份中的關注清單含有不正確或重複的代號。');
      }
      codes.add(code);
    }
    return [id, group];
  }));
  return { settings: { guideEnabled, provider, profiles, weatherPlace, cwaApiKey, marketProviders }, watch };
}
