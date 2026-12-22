// AI 導讀需由使用者在設定中啟用。
// 手動金鑰從瀏覽器設定讀取，本機 .env 金鑰則由 Node 預覽伺服器使用。
import { cls, esc, fmt, signed, taipeiNow } from './util.js';
import { latestCashDay, marketDateBadge, marketDay } from './market-time.js';
import { loadWatch, WATCH_GROUPS } from './watchlist.mjs';
import { AI_PROVIDERS, DEFAULT_AI_PROVIDER, guideRequest, guideResult } from './ai-providers.mjs';

export const SETTINGS_KEY = 'tg-settings';
export const loadSettings = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
    const guideEnabled = saved?.guideEnabled === true;
    if (saved?.profiles && (Object.hasOwn(AI_PROVIDERS, saved.provider) || saved.provider === 'custom')) return { ...saved, guideEnabled };
    if (saved) {
      const endpoint = saved.endpoint?.trim().replace(/\/$/, '');
      const match = Object.entries(AI_PROVIDERS).find(([, config]) => config.endpoint === endpoint);
      const provider = endpoint ? match?.[0] ?? 'custom' : DEFAULT_AI_PROVIDER;
      const { apiKey, model, workspaceId } = saved;
      return { guideEnabled, provider, profiles: { [provider]: { apiKey, model, workspaceId, endpoint } } };
    }
  } catch { /* 瀏覽器設定讀取失敗時使用預設供應商。 */ }
  return { guideEnabled: false, provider: DEFAULT_AI_PROVIDER, profiles: {} };
};
export const saveSettings = s => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

export const isIntraday = (n = taipeiNow()) => {
  const mins = n.getHours() * 60 + n.getMinutes();
  return n.getDay() >= 1 && n.getDay() <= 5 && mins >= 540 && mins <= 810; // 09:00–13:30
};
export const GUIDE_CACHE_KEY = 'tg-guide-cache-v1';
const guideCooldown = 10 * 60 * 1000;
let guideCache = {};
let pendingGuide;

export function cancelGuide() {
  pendingGuide?.abort();
}

function readGuideCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(GUIDE_CACHE_KEY));
    if (saved) guideCache = saved;
  } catch { /* 受限的瀏覽器仍可在這個分頁沿用導讀。 */ }
  return guideCache;
}

function saveGuideCache(value) {
  guideCache = value;
  try { localStorage.setItem(GUIDE_CACHE_KEY, JSON.stringify(value)); }
  catch { /* 受限的瀏覽器只保留分頁內的導讀。 */ }
}

export function renderSavedGuide(els, ifNew = false) {
  const { result } = readGuideCache();
  if (result?.text?.trim()) {
    if (!ifNew || els.guideBody.dataset.generatedAt !== String(result.generatedAt)) displayGuide(els, result, true);
    return true;
  }
  return false;
}
const upWords = '淨買超|買超|收漲|上漲|走升|升值|增加|漲(?!停)|[+▲]';
const downWords = '淨賣超|賣超|收跌|下跌|走低|貶值|減少|減碼|跌(?!停)|[-−▼]';
const quantity = '[\\d,]+(?:\\.\\d+)?(?:[ \\t]*(?:個百分點|億元|億|美元|台幣|點|元|家|檔|口|張|%|％))?';
const directionValue = new RegExp(`(${upWords}|${downWords})[ \\t]*(?:約[ \\t]*)?(${quantity})`, 'g');
const upward = new RegExp(`^(?:${upWords})$`);
const directionBefore = new RegExp(`(${upWords}|${downWords})[ \\t]*(?:約[ \\t]*)?$`);

function styleHighlights(root) {
  for (const mark of root.querySelectorAll('mark:not([class])')) {
    const value = mark.textContent.trim();
    const before = mark.previousSibling?.nodeType === Node.TEXT_NODE ? mark.previousSibling.textContent : '';
    const word = [...value.matchAll(directionValue)][0]?.[1] ?? (/^\d/.test(value) ? before.match(directionBefore)?.[1] : null);
    if (word) mark.className = upward.test(word) ? 'up' : 'down';
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (!walker.currentNode.parentElement.closest('mark')) nodes.push(walker.currentNode);
  }
  for (const node of nodes) {
    const text = node.textContent;
    const matches = [...text.matchAll(directionValue)];
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment();
    let offset = 0;
    for (const match of matches) {
      // 日期內的連字號與股票代號相鄰的符號不代表下跌。
      if (/[\d]/.test(text[match.index - 1] ?? '') && /^[+\-−]/.test(match[1])) continue;
      const mark = document.createElement('mark');
      mark.className = upward.test(match[1]) ? 'up' : 'down';
      mark.textContent = match[0];
      fragment.append(text.slice(offset, match.index), mark);
      offset = match.index + match[0].length;
    }
    if (offset) {
      fragment.append(text.slice(offset));
      node.replaceWith(fragment);
    }
  }
}

export function renderGuideContext(data, els) {
  const intraday = isIntraday();
  els.guideTitle.textContent = intraday ? '午間重點' : '每日導讀';
  const f = data.finance || {};
  const taiex = f.taiexHistory?.at(-1);
  const dataDate = taiex?.date || f.stocks?.date || '未知';
  const cashDay = latestCashDay(f);
  const today = marketDay(new Date());
  const indexSnapshot = f.intraday?.items?.t00;
  const snapshot = intraday && marketDay(indexSnapshot?.date || indexSnapshot?.time) === today ? indexSnapshot : null;
  els.guideDate.innerHTML = dataDate === '未知' ? '' : `${taiex?.date ? '加權收盤' : '個股收盤'} ${marketDateBadge(dataDate, cashDay)}${snapshot?.price ? '＋盤中快照' : ''}`;
  const night = f.futures?.night;
  const nightTradingDay = marketDay(night?.date);
  const earlierNight = Boolean(nightTradingDay && cashDay && nightTradingDay < cashDay);
  const prior = night?.last - night?.change;
  els.guideNight.innerHTML = Number.isFinite(night?.last) ? `<p class="guide-night"><strong>已公布夜盤</strong> ${marketDateBadge(nightTradingDay, cashDay, { prefix: '歸屬日 ' })} 台指期 ${fmt(night.last)}
    ${Number.isFinite(night.change) ? `<b class="${cls(night.change)}">${night.change > 0 ? '▲ ' : night.change < 0 ? '▼ ' : ''}${signed(night.change)}${prior > 0 ? `（${signed(night.change / prior * 100)}%）` : ''}</b>` : ''}
    ${nightTradingDay ? '<span class="muted">・該交易日日盤前的夜盤</span>' : '<span class="muted">・歸屬日未提供</span>'}</p>` : '';
  const fuel = data.energy?.cpc?.find(item => item.name === '95無鉛汽油');
  els.guideReminder.innerHTML = Number.isFinite(fuel?.price) ? `<p class="guide-alert"><strong>提醒</strong> 中油 95 無鉛汽油每公升 ${fmt(fuel.price)} 元${fuel.effective ? `（${esc(fuel.effective)} 生效）` : ''}。</p>` : '';
  return { intraday, f, taiex, dataDate, cashDay, today, snapshot, nightTradingDay, earlierNight, fuel };
}

function showCooldown(els) {
  if (renderSavedGuide(els)) return;
  els.guideMeta.textContent = '';
  els.guideBody.textContent = '10 分鐘內已嘗試更新導讀，請稍後再開啟。';
}

export async function renderGuide(data, els, { onlyIfEmpty = false } = {}) {
  const settings = loadSettings();
  if (!settings.guideEnabled || (pendingGuide && !pendingGuide.signal.aborted)) return;
  const controller = new AbortController();
  pendingGuide = controller;
  const { signal } = controller;
  const generate = () => generateGuide(data, els, settings, onlyIfEmpty, signal);
  try {
    if (navigator.locks) {
      await navigator.locks.request(GUIDE_CACHE_KEY, { ifAvailable: true }, lock => {
        if (!signal.aborted) return lock ? generate() : showCooldown(els);
      });
    } else {
      await generate();
    }
  } finally {
    if (pendingGuide === controller) pendingGuide = null;
  }
}

async function generateGuide(data, els, { provider, profiles }, onlyIfEmpty, signal) {
  const cached = readGuideCache();
  if (onlyIfEmpty && cached.result) return;
  if (Date.now() - cached.attemptedAt < guideCooldown) {
    showCooldown(els);
    return;
  }
  const { intraday, f, taiex, dataDate, cashDay, today, snapshot, nightTradingDay, earlierNight, fuel } = renderGuideContext(data, els);
  const config = AI_PROVIDERS[provider];
  const { endpoint, apiKey, model: selectedModel, workspaceId } = profiles[provider] ?? {};
  const model = selectedModel || (config ?? AI_PROVIDERS.openai).models[0].id;
  let local = false;
  if (!apiKey && config && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    local = await fetch('api/guide', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) })
      .then(async response => response.ok && (await response.json()).providers?.includes(provider))
      .catch(() => false);
  }
  if (signal.aborted || !loadSettings().guideEnabled) return;
  if (!apiKey && !local) {
    if (renderSavedGuide(els)) return;
    els.guideBody.innerHTML = '<p class="muted">請到「設定」填入 API key。本機預覽也能使用 .env 的金鑰。</p>';
    return;
  }
  const watchlist = loadWatch();
  const watch = Object.fromEntries(WATCH_GROUPS.map(({ id, title }) => [title, watchlist[id].flatMap(code => {
    const listed = f.stocks?.watch?.[code];
    const close = listed ?? f.otcWatch?.[code];
    const quote = intraday ? f.intraday?.items?.[code] : null;
    const quoteDay = marketDay(quote?.date || quote?.time);
    const sameDaySnapshot = quoteDay === today ? { ...quote, date: quoteDay } : undefined;
    return close || sameDaySnapshot ? [{
      code,
      close: close ? { ...close, date: marketDay(close.date ?? (listed ? f.stocks?.date : '')) } : undefined,
      snapshot: sameDaySnapshot,
    }] : [];
  })]));
  const summary = JSON.stringify({
    intraday, dataDate, today, latestCashTradingDay: cashDay,
    taiex, breadth: f.stockBreadth ?? f.stocks?.breadth,
    institutional: f.institutional, otcInstitutional: f.otcInstitutional, margin: f.margin,
    futures: f.futures, nightTradingDay, earlierNight, foreignFutures: f.foreignFutures, putCall: f.putCall,
    fx: f.fx, intradaySnapshot: snapshot?.price ? { ...snapshot, date: today, source: f.intraday.source } : undefined,
    listedStocksDate: f.stocks?.date, watch,
    energy: {
      crude: data.energy?.crude?.at(-1), fuel,
      power: data.energy?.taipower, natgas: data.energy?.commodities?.natgas?.at(-1),
    },
    newsHeadlines: Object.values(data.news?.categories || {}).flat().slice(0, 8).map(i => i.title),
  });
  const prompt = `你是台灣個人情勢儀表板的導讀員。用繁體中文、白話、專業語氣（不用網路梗）寫導讀，` +
    `用 <mark class="up">上漲或買超的重點</mark>、<mark class="down">下跌或賣超的重點</mark>、<mark>中性數字或一般提醒</mark>，每個標記用短詞並包含數字單位。` +
    (intraday
      ? '結構分兩塊：<h3>盤中資訊</h3>（當下走勢與個股快照，若無快照請直接說明）與 <h3>最近交易日收盤回顧</h3>（漲跌家數、法人與融資等已公布數據）。'
      : '第一行用 Markdown 的 # 寫一句結論。用六個 h3 標題分段：市場溫度、法人與融資、期貨氣氛、五組對照、能源原物料、新聞與生活。每段簡述一至兩句，六段合計不超過 500 個中文字。') +
    `標題用 <h3>標題</h3>，直接輸出正文，不使用程式碼區塊。` +
    `只依提供的市場、能源與新聞資料撰寫。不要把收盤漲跌家數當成盤中資料。不給投資建議、不預測漲跌。各來源的數據日期與盤中快照時間分開，勿合計不同交易日的法人金額。` +
    `期貨夜盤日期是期交所歸屬交易日，指該日日盤前的夜盤。引用夜盤時寫明歸屬日。earlierNight 為真時明示是前期資料。` +
    `整理個股時分開列出收盤與快照日期，平均只能用同日同盤別的行情。資料：${summary}`;
  try {
    const request = local
      ? { endpoint: 'api/guide', headers: { 'Content-Type': 'application/json' }, body: { provider, model, prompt } }
      : guideRequest(provider, { apiKey, endpoint, model, prompt, workspaceId, browser: true });
    // 各分頁共用請求時間。關頁中斷或 API 失敗也計入冷卻時間。
    const previous = readGuideCache();
    if (Date.now() - previous.attemptedAt < guideCooldown) {
      showCooldown(els);
      return;
    }
    const attemptedAt = Date.now();
    saveGuideCache({ ...previous, attemptedAt });
    if (previous.result) els.guideMeta.textContent += '・更新中…';
    else els.guideBody.innerHTML = '<p class="muted">導讀產生中…</p>';
    const response = await fetch(request.endpoint, {
      method: 'POST', headers: request.headers, redirect: 'error',
      body: JSON.stringify(request.body), signal: AbortSignal.any([signal, AbortSignal.timeout(50_000)]),
    });
    if (!response.ok) throw new Error(`API 回應 ${response.status}`);
    const payload = await response.json();
    if (signal.aborted || !loadSettings().guideEnabled) return;
    const { text, finishReason } = local ? payload : guideResult(provider, payload);
    if (finishReason === 'length') throw new Error('導讀未完整產生');
    if (typeof text !== 'string' || !text.trim()) throw new Error('API 未回傳導讀內容');
    const result = { text, generatedAt: Date.now(), dataDate: marketDay(dataDate), intraday };
    saveGuideCache({ attemptedAt, result });
    displayGuide(els, result);
  } catch (e) {
    if (signal.aborted || !loadSettings().guideEnabled) return;
    if (renderSavedGuide(els)) {
      els.guideMeta.textContent += '・本次更新失敗';
      return;
    }
    const hint = local ? '請確認本機 .env 的金鑰與模型權限。' :
      provider === 'claude' && e.message === 'API 回應 401' ? '請確認 Claude 金鑰、Workspace ID 及瀏覽器存取權限。若組織限制瀏覽器存取，可用本機 .env。' :
        '請確認設定中的端點、金鑰與模型。';
    els.guideBody.innerHTML = `<p class="muted">導讀產生失敗：${esc(e.message)}。${hint}</p>`;
  }
}

function displayGuide(els, { text, generatedAt, dataDate, intraday }, cached = false) {
  const timestamp = new Date(generatedAt).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(5, 16).replace('-', '/');
  const date = dataDate ? `・文中收盤基準 ${dataDate.replaceAll('-', '/')}` : '';
  els.guideMeta.textContent = `AI 導讀・${cached ? '沿用' : '產生'} ${timestamp}${date}・${intraday ? '盤中版' : '收盤版'}`;
  els.guideBody.dataset.generatedAt = String(generatedAt);
  // 只允許 mark/span/h3/p/br，其餘標籤跳脫。
  const formatted = esc(text.trim().replace(/^```(?:html|markdown)?\s*\r?\n|\r?\n```$/gi, ''))
    .replace(/&lt;(mark|span)\s+class=(&quot;|&#39;)(up|down)\2&gt;([\s\S]*?)&lt;\/\1&gt;/gi, '<mark class="$3">$4</mark>')
    .replace(/&lt;(\/?)(mark|h3|p|br)&gt;/gi, '<$1$2>')
    .replace(/^#{2,6}[ \t]+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^#[ \t]+(.+)$/m, '<div class="guide-headline">$1</div>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<mark>$1</mark>');
  const paragraphs = value => value.trim().split(/\n{2,}/).filter(Boolean)
    .map(p => /^<(?:p>|div class="guide-headline">)/.test(p) ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  const sections = formatted.split('<h3>');
  const intro = paragraphs(sections.shift());
  const sectionHtml = sections.map(section => {
    const headingEnd = section.indexOf('</h3>');
    if (headingEnd === -1) return `<section>${paragraphs(section)}</section>`;
    return `<section><h3>${section.slice(0, headingEnd)}</h3>${paragraphs(section.slice(headingEnd + 5))}</section>`;
  }).join('');
  els.guideBody.innerHTML = intro + (sectionHtml ? `<div class="guide-sections">${sectionHtml}</div>` : '')
    + '<p class="muted">只解釋數字代表什麼，不構成投資建議，也不預測漲跌。</p>';
  styleHighlights(els.guideBody);
}
