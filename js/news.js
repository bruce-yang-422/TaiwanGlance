import { esc } from './util.js';

export function renderNews(news, els) {
  const cats = ['焦點', '政治', '國際', '社會', '產經'].filter(c => news.categories?.[c]?.length);
  els.newsMeta.textContent = news.fetchedAt ? `更新 ${new Date(news.fetchedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}` : '';
  let current = cats[0];
  const draw = () => {
    els.newsTabs.innerHTML = cats.map(c =>
      `<button type="button" data-cat="${c}" class="${c === current ? 'active' : ''}">${c}</button>`).join('');
    els.newsList.innerHTML = (news.categories[current] || []).map(i => `
      <li><a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.title)}</a>
      <div class="meta">${esc(i.source)}・${esc(i.category)}・${i.pubDate ? new Date(i.pubDate).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</div></li>`).join('')
      || '<li class="muted">目前無新聞</li>';
    els.newsTabs.querySelectorAll('button').forEach(b => b.onclick = () => { current = b.dataset.cat; draw(); });
  };
  draw();
}
