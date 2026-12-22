import { fmt, signed, cls, esc, lineChart, sparkline } from './util.js';

export const DEFAULT_WATCH = {
  tech: ['2330', '2454', '2317', '2308', '3711', '2382', '2881', '2412', '0050'],
  life: ['1216', '2912', '5903', '2727', '2603', '2610', '1301', '2002'],
};
export const loadWatch = () => {
  try { return JSON.parse(localStorage.getItem('tg-watch')) || structuredClone(DEFAULT_WATCH); }
  catch { return structuredClone(DEFAULT_WATCH); }
};
export const saveWatch = w => localStorage.setItem('tg-watch', JSON.stringify(w));

const stat = (label, value, sub = '', subCls = '') =>
  `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub ${subCls}">${sub}</div></div>`;
const changeHtml = (change, base) => {
  if (change == null) return '';
  const p = base ? ` (${signed(change / base * 100)}%)` : '';
  return `<span class="${cls(change)}">${signed(change)}${p}</span>`;
};

export function renderFinance(f, els) {
  const taiex = f.taiexHistory?.at(-1), tpex = f.tpexHistory?.at(-1);
  const intra = f.intraday?.items?.t00;
  const fut = f.futures || {};
  els.marketRow.innerHTML = [
    stat(`加權指數 ${taiex?.date ?? ''}`, fmt(taiex?.close), changeHtml(taiex?.change, taiex?.close - taiex?.change)),
    stat(`櫃買指數 ${tpex?.date ?? ''}`, fmt(tpex?.close), changeHtml(tpex?.change, tpex?.close - tpex?.change)),
    stat(`台指期日盤 ${fut.day?.month ?? ''}`, fmt(fut.day?.last, 0), changeHtml(fut.day?.change, fut.day?.last - fut.day?.change)),
    stat(`台指期夜盤 ${fut.night?.month ?? ''}`, fmt(fut.night?.last, 0), changeHtml(fut.night?.change, fut.night?.last - fut.night?.change)),
    stat('美元／台幣', fmt(f.fx?.usdTwd, 3), esc(f.fx?.updated ?? '')),
    intra?.price ? stat('盤中加權（快照）', fmt(intra.price), `${changeHtml(intra.price - intra.prevClose, intra.prevClose)}<br>${esc(f.intraday.source)}`) : '',
  ].join('');

  // 市場溫度計
  const b = f.stocks?.breadth || {};
  const hist = f.taiexHistory || [];
  const avg20 = hist.slice(-21, -1).reduce((s, r) => s + (r.value || 0), 0) / Math.max(hist.slice(-21, -1).length, 1);
  const volRatio = taiex?.value && avg20 ? taiex.value / avg20 : null;
  const tsmc = f.stocks?.watch?.['2330'];
  // 台積電貢獻估算：權重約 35%（估算值，面板標示估算）
  const tsmcContrib = tsmc && taiex ? (tsmc.change / (tsmc.close - tsmc.change)) * taiex.close * 0.35 : null;
  els.thermoMeta.textContent = f.stocks?.date ? `數據日期 ${f.stocks.date} 收盤` : '';
  els.thermometer.innerHTML = [
    stat('上漲／下跌家數', `${fmt(b.up, 0)} / ${fmt(b.down, 0)}`, `平盤 ${fmt(b.flat, 0)} 家`),
    stat('漲停／跌停家數', `${fmt(b.limitUp, 0)} / ${fmt(b.limitDown, 0)}`, '漲跌幅 ≥9.5% 估算'),
    stat('成交值 vs 20 日均量', volRatio ? `${fmt(volRatio)} 倍` : '—', taiex?.value ? `${fmt(taiex.value / 1e8, 0)} 億元` : ''),
    stat('台積電貢獻（估算）', tsmcContrib != null ? `${signed(tsmcContrib, 0)} 點` : '—',
      tsmcContrib != null && taiex?.change ? `約佔大盤漲跌 ${fmt(Math.abs(tsmcContrib / taiex.change * 100), 0)}%` : ''),
  ].join('');
  const breadthRatio = b.up && b.down ? b.up / (b.up + b.down) : null;
  els.thermoVerdict.textContent = breadthRatio == null ? '' :
    breadthRatio > 0.65 ? '判讀：普漲格局，多數股票上漲。' :
    breadthRatio < 0.35 ? '判讀：普跌格局，多數股票下跌。' :
    '判讀：漲跌家數接近，指數表現主要由權值股決定，需對照台積電貢獻。';

  // 法人與籌碼
  const inst = f.institutional;
  const netOf = name => inst?.rows?.find(r => r.name.includes(name))?.net;
  const yi = v => v == null ? '—' : `${signed(v / 1e8, 0)} 億`;
  els.chipsMeta.textContent = inst?.date ? `數據日期 ${inst.date}` : '';
  els.chips.innerHTML = [
    stat('外資買賣超', yi(netOf('外資及陸資')), '', cls(netOf('外資及陸資'))),
    stat('投信買賣超', yi(netOf('投信')), '', cls(netOf('投信'))),
    stat('三大法人合計', yi(netOf('合計')), '', cls(netOf('合計'))),
    stat('融資餘額增減', f.margin ? `${signed(f.margin.marginChange, 0)} 張` : '—', f.margin ? `餘額 ${fmt(f.margin.marginLots, 0)} 張` : ''),
    stat('外資期貨淨未平倉', f.foreignFutures ? `${signed(f.foreignFutures.netOI, 0)} 口` : '—', f.foreignFutures?.date ?? ''),
    stat('Put/Call 未平倉比', f.putCall ? `${fmt(f.putCall.oiRatio)}%` : '—', f.putCall?.date ?? ''),
  ].join('');

  renderWatch(f, els);
}

export function renderWatch(f, els) {
  const watch = loadWatch();
  const all = { ...(f.otcWatch || {}), ...(f.stocks?.watch || {}) };
  const intra = f.intraday?.items || {};
  els.watchMeta.textContent = f.stocks?.date ? `收盤 ${f.stocks.date}；盤中快照來源：${f.intraday?.source ?? '無'}` : '';
  const row = code => {
    const s = all[code], i = intra[code];
    const price = i?.price ?? s?.close;
    const change = i?.price && i?.prevClose ? i.price - i.prevClose : s?.change;
    const base = price != null && change != null ? price - change : null;
    return `<div class="watch-row"><span>${esc(s?.name || i?.name || code)} <span class="muted">${code}</span></span>
      <span class="price">${fmt(price)} ${changeHtml(change, base)}
      <button type="button" data-remove="${code}" aria-label="移除 ${code}">×</button></span></div>`;
  };
  els.watchTech.innerHTML = watch.tech.map(row).join('') || '<p class="muted">尚無項目</p>';
  els.watchLife.innerHTML = watch.life.map(row).join('') || '<p class="muted">尚無項目</p>';
}

const COMMODITY_NAMES = { gold: '黃金', copper: '銅', natgas: '天然氣', wheat: '小麥', soybean: '黃豆', corn: '玉米' };
export function renderEnergy(e, els) {
  const crude = e.crude || [];
  els.energyMeta.textContent = crude.length ? `原油數據至 ${crude.at(-1).date}` : '';
  const chg30 = pts => pts.length > 1 ? (pts.at(-1).y / pts[0].y - 1) * 100 : null;
  const wtiPts = crude.map(r => ({ x: r.date.slice(4), y: r.wti }));
  els.crudeChart.innerHTML = '<h3>國際原油（美元／桶，能源署）</h3>' + lineChart([
    { label: 'WTI', color: '#f5b942', points: wtiPts },
    { label: '杜拜', color: '#4da3ff', points: crude.map(r => ({ x: r.date.slice(4), y: r.dubai })) },
    { label: '布蘭特', color: '#f0524f', points: crude.map(r => ({ x: r.date.slice(4), y: r.brent })) },
  ]);
  els.commodities.innerHTML = Object.entries(e.commodities || {}).map(([name, rows]) => {
    const pts = rows.map(r => ({ x: r.date.slice(5), y: r.close }));
    const c = chg30(pts);
    return `<div class="stat"><div class="label">${COMMODITY_NAMES[name] || name}（近 30 天）</div>
      <div class="value">${fmt(pts.at(-1)?.y)}</div><div class="sub ${cls(c)}">${c != null ? signed(c) + '%' : ''}</div>
      ${sparkline(pts)}</div>`;
  }).join('');
  const cpc95 = e.cpc?.find(r => r.name === '95無鉛汽油');
  els.energyLife.innerHTML = [
    ...(e.cpc || []).map(r => stat(`中油 ${r.name}`, `${fmt(r.price)} 元`, `生效 ${r.effective}`)),
    stat('台電備轉容量率', e.taipower?.reserveRate != null ? `${fmt(e.taipower.reserveRate)}%` : '—', esc(e.taipower?.publishTime ?? '')),
  ].join('');
  // 無 AI key 時的數據摘要（有 key 時由 guide 模組覆寫）
  const c = chg30(wtiPts);
  els.energyGuide.innerHTML = c == null ? '' :
    `<p>近 30 天 WTI 原油${c >= 0 ? '上漲' : '下跌'} <mark>${fmt(Math.abs(c))}%</mark>，` +
    `目前每桶 <mark>${fmt(wtiPts.at(-1).y)} 美元</mark>。` +
    (cpc95 ? `中油 95 無鉛汽油每公升 <mark>${fmt(cpc95.price)} 元</mark>（${cpc95.effective} 生效），油價走勢會影響後續牌價調整方向。` : '') + '</p>';
}
