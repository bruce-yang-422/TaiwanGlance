import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { DEFAULT_GUIDE_MODEL, OPENAI_CHAT_URL, guideRequest } from '../js/openai.mjs';
import { loadLocalEnv } from './local-env.mjs';

loadLocalEnv();

const root = new URL('../', import.meta.url);
const port = Number(process.argv[2] ?? 5502);
const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const key = process.env.OPENAI_API_KEY?.trim();
const apiKey = key && key !== 'sk-proj-.....' ? key : '';
const guidePath = '/api/guide';
const mimeTypes = {
  html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript',
  json: 'application/json', svg: 'image/svg+xml', webmanifest: 'application/manifest+json',
};
const siteFiles = /^\/(?:index\.html|sw\.js|icon\.svg|manifest\.webmanifest|css\/style\.css|js\/[a-z-]+\.m?js|data\/(?:local\/)?(?:finance|news|energy|weather)\.json)$/;

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function generateGuide(request, response) {
  // 只接受同源網頁的請求，避免其他網站透過本機程序使用金鑰。
  if (request.headers.origin !== `http://${request.headers.host}` ||
      request.headers['content-type']?.split(';')[0] !== 'application/json') {
    return json(response, 403, { error: '僅接受本機預覽的請求' });
  }
  if (!apiKey) return json(response, 503, { error: '請設定本機 OPENAI_API_KEY' });
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 64 * 1024) {
      request.resume();
      return json(response, 413, { error: '導讀資料過長' });
    }
    chunks.push(chunk);
  }
  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return json(response, 400, { error: '無法讀取導讀資料' });
  }
  const model = input?.model || DEFAULT_GUIDE_MODEL;
  if (typeof input?.prompt !== 'string' || !input.prompt.trim() ||
      typeof model !== 'string' || !/^[a-zA-Z0-9_.:-]{1,150}$/.test(model)) {
    return json(response, 400, { error: '請提供有效的模型與導讀資料' });
  }
  const controller = new AbortController();
  response.once('close', () => controller.abort());
  const upstream = await fetch(OPENAI_CHAT_URL, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(guideRequest(model, input.prompt)),
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]),
  });
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return json(response, upstream.status, { error: `OpenAI API 回應 ${upstream.status}` });
  }
  const data = await upstream.json();
  const choice = data.choices?.[0];
  const text = choice?.message?.content;
  if (typeof text !== 'string' || !text.trim()) return json(response, 502, { error: 'OpenAI API 未回傳導讀內容' });
  json(response, 200, { text, finishReason: choice.finish_reason });
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (!hosts.has(request.headers.host)) return json(response, 403, { error: '僅供本機預覽' });
  const path = request.url.split('?')[0];
  try {
    if (path === guidePath && request.method === 'GET') return json(response, 200, { available: Boolean(apiKey) });
    if (path === guidePath && request.method === 'POST') return await generateGuide(request, response);
    const file = path === '/' ? '/index.html' : path;
    // 靜態預覽僅提供已知網站資源，避免傳送 .env 或工作目錄中的其他檔案。
    if (!siteFiles.test(file) || !['GET', 'HEAD'].includes(request.method)) return json(response, 404, { error: '找不到頁面' });
    const body = await readFile(new URL(file.slice(1), root));
    response.writeHead(200, {
      'Content-Type': `${mimeTypes[file.split('.').at(-1)]}; charset=utf-8`, 'Content-Length': body.length,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    if (response.destroyed) return;
    if (error.code === 'ENOENT') return json(response, 404, { error: '找不到檔案' });
    json(response, 502, { error: path === guidePath ? '無法使用 OpenAI API' : '無法讀取本機檔案' });
  }
});
server.listen(port, '127.0.0.1', () => console.log(`TaiwanGlance 本機預覽 http://127.0.0.1:${port}/`));
