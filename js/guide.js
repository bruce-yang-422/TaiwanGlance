// AI 導讀（可選模組）：需使用者自備 API key，未設定時只顯示說明。
// 手動金鑰從瀏覽器設定讀取，本機 .env 金鑰則由 Node 預覽伺服器使用。
import { esc, taipeiNow } from './util.js';
import { loadWatch, WATCH_GROUPS } from './watchlist.mjs';
import { DEFAULT_GUIDE_MODEL, OPENAI_CHAT_URL, guideRequest } from './openai.mjs';

export const loadSettings = () => {
  try { return JSON.parse(localStorage.getItem('tg-settings')) || {}; } catch { return {}; }
};
export const saveSettings = s => localStorage.setItem('tg-settings', JSON.stringify(s));

export const isIntraday = (n = taipeiNow()) => {
  const mins = n.getHours() * 60 + n.getMinutes();
  return n.getDay() >= 1 && n.getDay() <= 5 && mins >= 540 && mins <= 810; // 09:00–13:30
};
let pendingGuide;

export async function renderGuide(data, els) {
  pendingGuide?.abort();
  const controller = new AbortController();
  pendingGuide = controller;
  const { signal } = controller;
  const intraday = isIntraday();
  els.guideTitle.textContent = intraday ? '午間重點' : '每日導讀';
  const f = data.finance || {};
  const taiex = f.taiexHistory?.at(-1);
  const dataDate = taiex?.date || f.stocks?.date || '未知';
  const snapshot = intraday ? f.intraday?.items?.t00 : null;
  const dataLabel = `加權指數 ${dataDate} 收盤${snapshot?.price ? '＋盤中快照' : ''}`;
  els.guideMeta.textContent = dataLabel;
  const { endpoint, apiKey, model: selectedModel } = loadSettings();
  const model = selectedModel || DEFAULT_GUIDE_MODEL;
  let local = false;
  if (!apiKey && !endpoint && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    local = await fetch('api/guide', { cache: 'no-store', signal })
      .then(async response => response.ok && (await response.json()).available === true)
      .catch(() => false);
  }
  if (signal.aborted) return;
  if (!apiKey && !local) {
    els.guideBody.innerHTML = `<p class="muted">AI 導讀未啟用。到「設定」填入你自己的 API key 後，` +
      `這裡會用白話整理${intraday ? '盤中資訊與昨日收盤回顧' : '今日市場重點'}。` +
      `未設定時請直接看下方市場溫度計與各面板。</p>`;
    pendingGuide = null;
    return;
  }
  els.guideBody.innerHTML = '<p class="muted">導讀產生中…</p>';
  const watchlist = loadWatch();
  const watch = Object.fromEntries(WATCH_GROUPS.map(({ id, title }) => [title, watchlist[id].flatMap(code => {
    const close = f.stocks?.watch?.[code] ?? f.otcWatch?.[code];
    const quote = intraday ? f.intraday?.items?.[code] : null;
    return close || quote ? [{ code, close, snapshot: quote || undefined }] : [];
  })]));
  const summary = JSON.stringify({
    intraday, dataDate,
    taiex, breadth: f.stockBreadth ?? f.stocks?.breadth,
    institutional: f.institutional, otcInstitutional: f.otcInstitutional, margin: f.margin,
    futures: f.futures, foreignFutures: f.foreignFutures, putCall: f.putCall,
    fx: f.fx, intradaySnapshot: snapshot?.price ? { ...snapshot, source: f.intraday.source } : undefined,
    listedStocksDate: f.stocks?.date, watch,
    newsHeadlines: Object.values(data.news?.categories || {}).flat().slice(0, 8).map(i => i.title),
  });
  const prompt = `你是台灣個人情勢儀表板的導讀員。用繁體中文、白話、專業語氣（不用網路梗）寫導讀，` +
    `關鍵數字用 <mark>標記</mark>，上漲數字用 <span class="up">、下跌用 <span class="down">。` +
    (intraday
      ? '結構分兩塊：<h3>盤中資訊</h3>（當下走勢與個股快照，若無快照請直接說明）與 <h3>最近交易日收盤回顧</h3>（漲跌家數、法人與融資等已公布數據）。'
      : '用四個 h3 標題分段：市場溫度、法人動向、期貨氣氛、關注清單相對表現。先用一兩句話概括最近一個交易日。') +
    `標題用 <h3>標題</h3>，直接輸出正文，不使用程式碼區塊。` +
    `只講股市經濟與新聞。不要把收盤漲跌家數當成盤中資料。不給投資建議、不預測漲跌。各來源的數據日期與盤中快照時間分開，勿合計不同交易日的法人金額。資料：${summary}`;
  try {
    const url = local ? 'api/guide' : endpoint || OPENAI_CHAT_URL;
    const headers = { 'Content-Type': 'application/json' };
    if (!local) headers.Authorization = `Bearer ${apiKey}`;
    const r = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(local ? { model, prompt } : guideRequest(model, prompt, url)),
      signal,
    });
    if (!r.ok) throw new Error(`API 回應 ${r.status}`);
    const j = await r.json();
    const text = local ? j.text : j.choices?.[0]?.message?.content;
    if (controller.signal.aborted) return;
    if (typeof text !== 'string' || !text.trim()) throw new Error('API 未回傳導讀內容');
    els.guideMeta.textContent = `${dataLabel}・產生 ${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`;
    // 只允許 mark/span/h3/p/br，其餘標籤跳脫
    const formatted = esc(text.trim().replace(/^```(?:html|markdown)?\s*\r?\n|\r?\n```$/gi, ''))
      .replace(/&lt;(\/?)(mark|h3|p|br)&gt;/g, '<$1$2>')
      .replace(/^#{1,6}[ \t]+(.+)$/gm, '<h3>$1</h3>')
      .replace(/&lt;span class=&quot;(up|down)&quot;&gt;/g, '<span class="$1">')
      .replace(/&lt;\/span&gt;/g, '</span>');
    const paragraphs = value => value.trim().split(/\n{2,}/).filter(Boolean)
      .map(p => p.startsWith('<p>') ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
    const sections = formatted.split('<h3>');
    const intro = paragraphs(sections.shift());
    const sectionHtml = sections.map(section => {
      const headingEnd = section.indexOf('</h3>');
      if (headingEnd === -1) return `<section>${paragraphs(section)}</section>`;
      return `<section><h3>${section.slice(0, headingEnd)}</h3>${paragraphs(section.slice(headingEnd + 5))}</section>`;
    }).join('');
    els.guideBody.innerHTML = intro + (sectionHtml ? `<div class="guide-sections">${sectionHtml}</div>` : '')
      + '<p class="muted">只解釋數字代表什麼，不構成投資建議，也不預測漲跌。</p>';
  } catch (e) {
    if (controller.signal.aborted) return;
    els.guideBody.innerHTML = `<p class="muted">導讀產生失敗：${esc(e.message)}。${local ? '請確認本機 .env 的金鑰與模型權限。' : '請確認設定中的端點、金鑰與模型。'}</p>`;
  } finally {
    if (pendingGuide === controller) pendingGuide = null;
  }
}
