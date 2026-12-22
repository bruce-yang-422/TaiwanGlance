import { esc } from './util.js';

function taipeiTime(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && value
    ? date.toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(5, 16).replace('-', '/') : '';
}

export function renderNews(news, els) {
  const categories = news.categories || {};
  const cats = ['焦點', '政治', '國際', '社會', '產經'].filter(c => categories[c]?.length);
  const sources = new Set(Object.values(categories).flat().map(item => item.source === '公視' ? '公視' : '中央通訊社'));
  const update = taipeiTime(news.fetchedAt);
  els.newsMeta.textContent = [...sources, update && `更新 ${update}`].filter(Boolean).join('・');
  const selected = els.newsTabs.querySelector('[aria-pressed="true"]')?.dataset.cat;
  let current = cats.includes(selected) ? selected : cats[0];
  const draw = () => {
    els.newsTabs.innerHTML = cats.map(c => `<button type="button" data-cat="${c}" aria-pressed="${c === current}">${c}</button>`).join('');
    els.newsList.innerHTML = (categories[current] || []).filter(i => /^https?:\/\//i.test(i.link)).map(i => `
      <li><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a>
      ${i.summary ? `<p class="news-summary">${esc(i.summary)}</p>` : ''}
      <div class="meta">${i.category && i.category !== '焦點' ? `<span class="news-category">${esc(i.category)}</span>` : ''}
        ${esc(i.source === '中央社' ? '中央通訊社' : i.source)}${i.pubDate ? `・${taipeiTime(i.pubDate)}` : ''}</div></li>`).join('')
      || '<li class="muted">目前無新聞</li>';
    els.newsTabs.querySelectorAll('button').forEach(b => b.onclick = () => {
      current = b.dataset.cat;
      draw();
      els.newsTabs.querySelector('[aria-pressed="true"]')?.focus();
    });
  };
  draw();
}
