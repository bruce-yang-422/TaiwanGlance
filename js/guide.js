// AI 導讀（可選模組）：需使用者自備 API key，未設定時只顯示說明。
// 金鑰存 localStorage，只送往使用者指定的 OpenAI 相容端點。
import { esc, taipeiNow } from './util.js';

export const loadSettings = () => {
  try { return JSON.parse(localStorage.getItem('tg-settings')) || {}; } catch { return {}; }
};
export const saveSettings = s => localStorage.setItem('tg-settings', JSON.stringify(s));

const isIntraday = () => {
  const n = taipeiNow(), mins = n.getHours() * 60 + n.getMinutes();
  return n.getDay() >= 1 && n.getDay() <= 5 && mins >= 540 && mins <= 810; // 09:00–13:30
};

export async function renderGuide(data, els) {
  const intraday = isIntraday();
  els.guideTitle.textContent = intraday ? '午間重點' : '每日導讀';
  const f = data.finance || {};
  const dataDate = f.stocks?.date || f.taiexHistory?.at(-1)?.date || '未知';
  els.guideMeta.textContent = `數據日期 ${dataDate} 收盤${intraday ? '＋盤中快照' : ''}・產生 ${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`;
  const { endpoint, apiKey, model } = loadSettings();
  if (!apiKey) {
    els.guideBody.innerHTML = `<p class="muted">AI 導讀未啟用。到「設定」填入你自己的 API key 後，` +
      `這裡會用白話整理${intraday ? '盤中資訊與昨日收盤回顧' : '今日市場重點'}。` +
      `未設定時請直接看下方市場溫度計與各面板。</p>`;
    return;
  }
  els.guideBody.innerHTML = '<p class="muted">導讀產生中…</p>';
  const summary = JSON.stringify({
    intraday, dataDate,
    taiex: f.taiexHistory?.at(-1), breadth: f.stocks?.breadth,
    institutional: f.institutional?.rows, margin: f.margin,
    futures: f.futures, foreignFutures: f.foreignFutures, putCall: f.putCall,
    fx: f.fx, intradaySnapshot: f.intraday,
    watch: { ...(f.otcWatch || {}), ...(f.stocks?.watch || {}) },
    newsHeadlines: Object.values(data.news?.categories || {}).flat().slice(0, 8).map(i => i.title),
  });
  const prompt = `你是台灣個人情勢儀表板的導讀員。用繁體中文、白話、專業語氣（不用網路梗）寫導讀，` +
    `關鍵數字用 <mark>標記</mark>，上漲數字用 <span class="up">、下跌用 <span class="down">。` +
    (intraday
      ? '結構分兩塊：<h3>盤中資訊</h3>（當下走勢、漲跌家數判讀、科技組與生活組對照）與 <h3>昨日收盤回顧</h3>（法人、融資等收盤數據）。只講股市經濟與新聞，不要提天氣、AQI、備轉容量。'
      : '結構：今天發生什麼、錢往哪流、夜盤氣氛、出口與內需對照。') +
    `不給投資建議、不預測漲跌。數據日期與盤中快照時間分清楚。資料：${summary}`;
  try {
    const r = await fetch(endpoint || 'https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: model || 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }] }),
    });
    if (!r.ok) throw new Error(`API 回應 ${r.status}`);
    const j = await r.json();
    const text = j.choices?.[0]?.message?.content || '';
    // 只允許 mark/span/h3/p/br，其餘標籤跳脫
    els.guideBody.innerHTML = esc(text)
      .replace(/&lt;(\/?)(mark|h3|p|br)&gt;/g, '<$1$2>')
      .replace(/&lt;span class=&quot;(up|down)&quot;&gt;/g, '<span class="$1">')
      .replace(/&lt;\/span&gt;/g, '</span>')
      .split(/\n{2,}/).map(p => p.startsWith('<h3>') ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')
      + '<p class="muted">只解釋數字代表什麼，不構成投資建議，也不預測漲跌。</p>';
  } catch (e) {
    els.guideBody.innerHTML = `<p class="muted">導讀產生失敗：${esc(e.message)}。請確認設定中的端點與金鑰。</p>`;
  }
}
