import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { AI_PROVIDERS, DEFAULT_AI_PROVIDER, guideRequest, guideResult } from '../js/ai-providers.mjs';
import { loadCwaRainObservations, validCwaKey } from '../js/cwa-weather.mjs';
import { MARKET_PROVIDERS, fetchMarketData, validMarketKey } from '../js/market-providers.mjs';
import { loadLocalEnv } from './local-env.mjs';

const envFileKeys = loadLocalEnv([
  ...Object.values(AI_PROVIDERS).map(config => config.keyEnv),
  ...Object.values(MARKET_PROVIDERS).map(config => config.env),
]);

const root = new URL('../', import.meta.url);
const port = Number(process.argv[2] ?? 5501);
const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const apiKeys = new Map(Object.entries(AI_PROVIDERS).flatMap(([id, config]) => {
  const key = process.env[config.keyEnv]?.trim();
  return key && key !== 'sk-proj-.....' ? [[id, key]] : [];
}));
const guideEnvProviders = [...apiKeys.keys()].filter(id => envFileKeys.has(AI_PROVIDERS[id].keyEnv));
const marketEnvProviders = Object.entries(MARKET_PROVIDERS).flatMap(([id, { env }]) =>
  envFileKeys.has(env) && validMarketKey(id, process.env[env]?.trim()) ? [id] : []);
const guidePath = '/api/guide';
const marketPath = '/api/market-data';
const rainPath = '/api/weather-rain';
let rainRequest;
let rainExpiresAt = 0;
const mimeTypes = {
  html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript',
  json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json',
};
const siteFiles = /^\/(?:index\.html|sw\.js|manifest\.webmanifest|icons\/[a-z0-9-]+\.(?:svg|png)|css\/style\.css|js\/[a-z-]+\.m?js|data\/(?:local\/)?(?:finance|news|energy|weather)\.json)$/;

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function readLocalJson(request, response, tooLarge) {
  // 只接受同源網頁的請求，避免其他網站透過本機程序使用金鑰。
  if (request.headers.origin !== `http://${request.headers.host}` ||
      request.headers['content-type']?.split(';')[0] !== 'application/json') {
    return json(response, 403, { error: '僅接受本機預覽的請求' });
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 64 * 1024) {
      request.resume();
      return json(response, 413, { error: tooLarge });
    }
    chunks.push(chunk);
  }
  try {
    return { input: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch {
    return json(response, 400, { error: '無法讀取 JSON 資料' });
  }
}

async function generateGuide(request, response) {
  const payload = await readLocalJson(request, response, '導讀資料過長');
  if (!payload) return;
  const { input } = payload;
  const provider = input?.provider ?? DEFAULT_AI_PROVIDER;
  if (typeof provider !== 'string' || !Object.hasOwn(AI_PROVIDERS, provider)) {
    return json(response, 400, { error: '請選擇有官方端點的 AI 服務' });
  }
  const config = AI_PROVIDERS[provider];
  const apiKey = apiKeys.get(provider);
  if (!apiKey) return json(response, 503, { error: `請設定本機 ${config.keyEnv}` });
  const model = input?.model || config.models[0].id;
  if (typeof input?.prompt !== 'string' || !input.prompt.trim() ||
      typeof model !== 'string' || !/^[a-zA-Z0-9_.:-]{1,150}$/.test(model)) {
    return json(response, 400, { error: '請提供有效的模型與導讀資料' });
  }
  const controller = new AbortController();
  response.once('close', () => controller.abort());
  const { endpoint, headers, body } = guideRequest(provider, {
    apiKey, model, prompt: input.prompt,
    workspaceId: provider === 'claude' ? process.env.ANTHROPIC_WORKSPACE_ID?.trim() : undefined,
  });
  const upstream = await fetch(endpoint, {
    method: 'POST', redirect: 'error',
    headers, body: JSON.stringify(body),
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(85_000)]),
  });
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return json(response, upstream.status, { error: `${config.name} API 回應 ${upstream.status}` });
  }
  const result = guideResult(provider, await upstream.json());
  if (result.finishReason !== 'length' && (typeof result.text !== 'string' || !result.text.trim())) {
    return json(response, 502, { error: `${config.name} API 未回傳導讀內容` });
  }
  json(response, 200, { ...result, fromEnvFile: envFileKeys.has(config.keyEnv) });
}

async function readMarketData(request, response) {
  const payload = await readLocalJson(request, response, '市場資料請求過長');
  if (!payload) return;
  const { provider, apiKey = '', watchCodes } = payload.input ?? {};
  if (!Object.hasOwn(MARKET_PROVIDERS, provider) || typeof apiKey !== 'string') {
    return json(response, 400, { error: '請選擇有效的市場資料服務' });
  }
  const { env } = MARKET_PROVIDERS[provider];
  const fromEnvFile = marketEnvProviders.includes(provider);
  const envKey = process.env[env]?.trim();
  const key = fromEnvFile ? envKey : apiKey || envKey;
  if (!validMarketKey(provider, key)) return json(response, 200, { error: 'key' });
  const controller = new AbortController();
  response.once('close', () => controller.abort());
  const result = await fetchMarketData(provider, key, controller.signal, watchCodes);
  if (!response.destroyed) json(response, 200, { ...result, fromEnvFile });
}

async function readWeatherRain(request, response) {
  if (!await readLocalJson(request, response, '雨量請求過長')) return;
  const key = process.env.CWA_API_KEY?.trim();
  if (!validCwaKey(key)) return json(response, 200, {});
  if (Date.now() >= rainExpiresAt) {
    rainExpiresAt = Date.now() + 60_000;
    rainRequest = loadCwaRainObservations(key).catch(() => null);
  }
  const observations = await rainRequest;
  if (!response.destroyed) json(response, observations ? 200 : 502, observations ?? { error: '無法讀取測站雨量' });
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (!hosts.has(request.headers.host)) return json(response, 403, { error: '僅供本機預覽' });
  const path = request.url.split('?')[0];
  try {
    if (path === guidePath && request.method === 'GET') {
      return json(response, 200, { available: apiKeys.has(DEFAULT_AI_PROVIDER), providers: [...apiKeys.keys()], envFileProviders: guideEnvProviders });
    }
    if (path === guidePath && request.method === 'POST') return await generateGuide(request, response);
    if (path === marketPath && request.method === 'GET') return json(response, 200, { envFileProviders: marketEnvProviders });
    if (path === marketPath && request.method === 'POST') return await readMarketData(request, response);
    if (path === rainPath && request.method === 'POST') return await readWeatherRain(request, response);
    const file = path === '/' ? '/index.html' : path;
    // 靜態預覽僅提供已知網站資源，避免傳送環境變數檔或工作目錄中的其他檔案。
    if (!siteFiles.test(file) || !['GET', 'HEAD'].includes(request.method)) return json(response, 404, { error: '找不到頁面' });
    const body = await readFile(new URL(file.slice(1), root));
    response.writeHead(200, {
      'Content-Type': `${mimeTypes[file.split('.').at(-1)]}; charset=utf-8`, 'Content-Length': body.length,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    if (response.destroyed) return;
    if (error.code === 'ENOENT') return json(response, 404, { error: '找不到檔案' });
    json(response, 502, { error: path === guidePath ? '無法連線到 AI 服務'
      : path === marketPath ? '無法讀取市場資料' : '無法讀取本機檔案' });
  }
});
server.listen(port, '127.0.0.1', () => console.log(`TaiwanGlance 本機預覽 http://127.0.0.1:${port}/index.html`));
