import { esc } from './util.js';

export function renderNews(news, els) {
  const categories = news.categories || {};
  const cats = ['焦點', '政治', '國際', '社會', '產經'].filter(c => categories[c]?.length);
  els.newsMeta.textContent = news.fetchedAt ? `更新 ${new Date(news.fetchedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}` : '';
  const selected = els.newsTabs.querySelector('[aria-pressed="true"]')?.dataset.cat;
  let current = cats.includes(selected) ? selected : cats[0];
  const draw = () => {
    els.newsTabs.innerHTML = cats.map(c => `<button type="button" data-cat="${c}" aria-pressed="${c === current}">${c}</button>`).join('');
    els.newsList.innerHTML = (categories[current] || []).filter(i => /^https?:\/\//i.test(i.link)).map(i => `
      <li><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a>
      <div class="meta">${esc(i.source === '中央社' ? '中央通訊社' : i.source)}${i.pubDate ? `・${new Date(i.pubDate).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : ''}</div></li>`).join('')
      || '<li class="muted">目前無新聞</li>';
    els.newsTabs.querySelectorAll('button').forEach(b => b.onclick = () => {
      current = b.dataset.cat;
      draw();
      els.newsTabs.querySelector('[aria-pressed="true"]')?.focus();
    });
  };
  draw();
}
