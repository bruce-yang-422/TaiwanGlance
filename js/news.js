import { esc, scheduledBadge } from './util.js';
import { loadWatch, WATCH_GROUPS } from './watchlist.mjs';

const watchNames = new Map(WATCH_GROUPS.flatMap(group => group.symbols));
const aliases = {
  '2330': ['台積電', '臺積電', 'TSMC'],
  '1216': ['統一企業'],
  '5903': ['全家便利商店', '全家超商'],
  '9921': ['巨大機械', '巨大集團'],
};
// 「社會」為合併前的舊快照類別。
export const NEWS_CATEGORIES = ['焦點', '政治', '國際', '社會生活', '社會', '產經', '深度'];
// 報導者禁止將內容用於 AI 與資料探勘，因此不送入 AI 導讀，也不列入匯出。
export const AI_EXCLUDED_NEWS = '深度';
const policyTerms = ['出口管制', '升息', '降息', '關稅'];
const localTerms = ['泰山', '五股'];

function watchedTerms(finance) {
  return Object.values(loadWatch()).flat().flatMap(code => {
    const name = watchNames.get(code) ?? finance.stocks?.watch?.[code]?.name
      ?? finance.otcWatch?.[code]?.name ?? finance.intraday?.items?.[code]?.name;
    return aliases[code] ?? (name?.length > 1 ? [name] : []);
  });
}

function newsTags(item, symbols) {
  const text = `${item.title} ${item.summary ?? ''}`.toUpperCase();
  const groups = [['watch', symbols], ['policy', policyTerms], ['local', localTerms]];
  return groups.flatMap(([type, terms]) => [...new Set(terms)].filter(term => text.includes(term.toUpperCase()))
    .slice(0, 2).map(term => `<span class="news-keyword news-keyword-${type}">${esc(term)}</span>`)).join('');
}

function taipeiTime(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && value
    ? date.toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(5, 16).replace('-', '/') : '';
}

export function renderNews(news, els, finance = {}) {
  const categories = news.categories || {};
  const cats = NEWS_CATEGORIES.filter(c => categories[c]?.length);
  const update = taipeiTime(news.fetchedAt);
  els.newsMeta.innerHTML = `${update ? `更新 ${update}` : ''} ${scheduledBadge('新聞 RSS ')}`;
  const selected = els.newsTabs.querySelector('[aria-pressed="true"]')?.dataset.cat;
  const symbols = watchedTerms(finance);
  let current = cats.includes(selected) ? selected : cats[0];
  const visibleCount = 9;
  const draw = (keepExpanded = false) => {
    els.newsTabs.innerHTML = cats.map(c => `<button type="button" data-cat="${c}" aria-pressed="${c === current}">${c}</button>`).join('');
    const items = (categories[current] || []).filter(i => /^https?:\/\//i.test(i.link)).map(i => {
      const tags = newsTags(i, symbols);
      return `
      <li><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a>
      ${i.summary ? `<p class="news-summary">${esc(i.summary)}</p>` : ''}
      ${tags ? `<div class="news-keywords">${tags}</div>` : ''}
      <div class="meta">${i.category && i.category !== '焦點' ? `<span class="news-category">${esc(i.category)}</span>` : ''}
        ${esc(i.source === '中央社' ? '中央通訊社' : i.source)}${i.pubDate ? `・${taipeiTime(i.pubDate)}` : ''}${i.license ? `・<a href="https://creativecommons.org/licenses/by-nc-nd/3.0/tw/" target="_blank" rel="noopener license">${esc(i.license)}</a>` : ''}</div></li>`;
    });
    els.newsList.innerHTML = items.slice(0, visibleCount).join('') || '<li class="muted">目前無新聞</li>';
    const more = items.slice(visibleCount);
    els.newsMore.hidden = !more.length;
    if (!keepExpanded || !more.length) els.newsMore.open = false;
    els.newsMoreCount.textContent = `顯示其餘 ${more.length} 則新聞`;
    els.newsMoreList.innerHTML = more.join('');
    els.newsTabs.querySelectorAll('button').forEach(b => b.onclick = () => {
      current = b.dataset.cat;
      draw();
      els.newsTabs.querySelector('[aria-pressed="true"]')?.focus();
    });
  };
  draw(current === selected);
}
