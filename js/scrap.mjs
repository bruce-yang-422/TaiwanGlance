// 回收原料：景氣輔助指標。本機有大豐牌價時以牌價為主，美國生產者物價指數為輔。
import { esc, fmt, marketDirectionIcon, signed, cls } from './util.js';
import { dataAgeBadge } from './market-time.js';

export const SCRAP_SERIES = {
  WPU091203: '紙箱', WPU102301: '紅銅', WPU1012: '廢鐵', WPU101212: '白鐵', WPU102302: '鋁',
};
export const RECYCLE_ITEMS = { 紙箱: '紙箱', 紅銅: '紅銅(A級)', 廢鐵: '廢鐵', 白鐵: '白鐵', 鋁: '軟鋁' };
// 前一次不同日期的牌價，用來計算漲跌。
export const recycleChange = (recycle, name) => {
  const base = recycle?.history.findLast(entry => entry.date < recycle.date && entry.prices[name])?.prices[name];
  return base ? Math.round((recycle.prices[name] - base) * 100) / 100 : null;
};
export const scrapMonth = date => `${date.slice(0, 4)}/${date.slice(5, 7)}`;

const change = (value, digits = 1) => Number.isFinite(value)
  ? `<span class="market-trend ${cls(value)}">${marketDirectionIcon(value)}${signed(value, digits)}%</span>` : '—';

export function renderScrap(daily, element) {
  const steel = daily?.steelScrap?.data;
  const data = daily?.scrapIndexes?.data ?? {};
  const recycle = daily?.recyclePrices?.data;
  const indexes = Object.entries(SCRAP_SERIES).filter(([id]) => data[id]);
  const items = Object.entries(SCRAP_SERIES).filter(([id, name]) => data[id] || recycle?.prices[name]);
  element.hidden = !steel && !items.length;
  if (element.hidden) return;
  const card = (label, badge, value, sub) => `<div class="stat"><div class="label">${label} ${badge}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  const cards = items.map(([id, name]) => {
    const item = data[id];
    const price = recycle?.prices[name];
    if (price) {
      const moved = recycleChange(recycle, name);
      return card(RECYCLE_ITEMS[name], dataAgeBadge(recycle.date, ''), `${fmt(price, price % 1 ? 1 : 0)} <small class="muted">元／公斤</small>${moved ? ` <small class="${cls(moved)}">${marketDirectionIcon(moved)}${signed(moved, 1)}</small>` : ''}`,
        item ? `美國指數 月 ${change(item.monthly)}・年 ${change(item.yearly)}` : '');
    }
    return card(name, `<span class="market-date">${esc(scrapMonth(item.date))}</span>`, change(item.monthly), `月增率・年增 ${change(item.yearly)}`);
  });
  if (steel) {
    const base = steel.value - steel.change;
    cards.unshift(card('豐興廢鋼收購價', dataAgeBadge(steel.date, ''), `${fmt(steel.value, 0)} <small class="muted">元／噸</small>`,
      steel.change ? `<span class="${cls(steel.change)}">${marketDirectionIcon(steel.change)}${signed(steel.change, 0)}（${signed(steel.change / base * 100, 1)}%）</span> 較前次盤價` : '較前次平盤'));
  }
  element.innerHTML = `<h3>回收原料 <span class="muted">景氣輔助指標</span></h3><div class="grid scrap-grid">${cards.join('')}</div>
    <p class="muted energy-credit">${[
      recycle && '牌價為<a href="https://www.df-recycle.com/recycle-price" target="_blank" rel="noopener">大豐環保</a>當日參考價',
      indexes.length && `${recycle ? '美國指數' : '紙箱、紅銅、廢鐵、白鐵、鋁'}為美國廢料生產者物價指數，每月公布，不是台灣回收價（<a href="https://www.bls.gov/ppi/" target="_blank" rel="noopener">美國勞工統計局 BLS</a>）`,
      steel && '豐興盤價由<a href="https://juyi-steel.tw/steel-price-trends/" target="_blank" rel="noopener">聚毅鋼鐵</a>彙整',
      !recycle && '台灣當日回收牌價請見<a href="https://www.df-recycle.com/recycle-price" target="_blank" rel="noopener">大豐環保</a>',
    ].filter(Boolean).join('・')}。</p>`;
}
