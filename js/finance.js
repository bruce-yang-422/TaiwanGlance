import { fmt, signed, cls, esc, lineChart, sparkline } from './util.js';
import { currentWeather } from './weather.js';
import { loadWatch, WATCH_GROUPS } from './watchlist.mjs';

const watchSymbols = new Map(WATCH_GROUPS.flatMap(({ symbols }) =>
  symbols.map(([code, name, role]) => [code, { name, role }])));
watchSymbols.set('0056', { name: '元大高股息', role: '防禦與存股資金指標' });

const stat = (label, value, sub = '', subCls = '') =>
  `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub ${subCls}">${sub}</div></div>`;
const changeHtml = (change, base) => {
  if (change == null) return '';
  const p = base ? ` (${signed(change / base * 100)}%)` : '';
  return `<span class="${cls(change)}">${signed(change)}${p}</span>`;
};
const snapshotTime = quote => {
  if (!quote?.time) return '';
  if (quote.date) return `${quote.date} ${quote.time}`;
  return new Date(quote.time).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
};

export function renderOverview({ finance: f, energy, weather }, els) {
  const taiex = f.taiexHistory?.at(-1), tpex = f.tpexHistory?.at(-1);
  const intra = f.intraday?.items?.t00;
  const futures = f.futures?.night ?? f.futures?.day;
  const current = currentWeather(weather);
  const wti = (energy.crude || []).filter(row => Number.isFinite(row.wti));
  const latestWti = wti.at(-1);
  const crudeChange = wti.length > 1 ? (latestWti.wti / wti[0].wti - 1) * 100 : null;
  const fxSource = f.fx?.source === '中央銀行'
    ? '<a href="https://data.gov.tw/dataset/7232">中央銀行</a>'
    : f.fx ? '<a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a>' : '';
  els.marketRow.innerHTML = [
    stat(`加權指數 ${taiex?.date ?? ''}`, fmt(taiex?.close), changeHtml(taiex?.change, taiex?.close - taiex?.change)),
    stat(`櫃買指數 ${tpex?.date ?? ''}`, fmt(tpex?.close),
      [changeHtml(tpex?.change, tpex?.close - tpex?.change), f.retainedFrom?.tpexHistory && '沿用前次資料'].filter(Boolean).join('<br>')),
    stat(`台指期${f.futures?.night ? '夜盤' : '日盤'} ${esc(futures?.date)}`, fmt(futures?.last, 0), changeHtml(futures?.change, futures?.last - futures?.change)),
    stat('美元／台幣', fmt(f.fx?.usdTwd, 3), [esc(f.fx?.updated), fxSource].filter(Boolean).join('<br>')),
    stat(`WTI 原油 ${esc(latestWti?.date)}`, latestWti ? `$${fmt(latestWti.wti)}` : '—',
      crudeChange != null ? `近 30 天 ${signed(crudeChange)}%` : '', cls(crudeChange)),
    stat(`${current.icon} 泰山區`, Number.isFinite(current.temperature) ? `${fmt(current.temperature, 0)}°C` : '—', current.description),
    intra?.price ? stat('盤中加權（快照）', fmt(intra.price), [changeHtml(intra.prevClose ? intra.price - intra.prevClose : null, intra.prevClose), esc(snapshotTime(intra)), esc(f.intraday.source)].filter(Boolean).join('<br>')) : '',
  ].join('');
}

export function renderFinance(f, els) {
  const taiex = f.taiexHistory?.at(-1);
  const futures = f.futures || {};
  const b = f.stockBreadth || f.stocks?.breadth || {};
  const hist = f.taiexHistory || [];
  const previousValues = hist.slice(0, -1).filter(r => r.value > 0).slice(-20);
  const avg20 = previousValues.length === 20 ? previousValues.reduce((sum, r) => sum + r.value, 0) / 20 : null;
  const volRatio = taiex?.value && avg20 ? taiex.value / avg20 : null;
  const tsmc = f.stocks?.watch?.['2330'];
  // 台積電貢獻估算：權重約 35%（估算值，面板標示估算）
  const tsmcBase = tsmc?.close - tsmc?.change;
  const tsmcContrib = tsmcBase > 0 && tsmc.change != null && taiex && taiex.date === f.stocks?.date
    ? (tsmc.change / tsmcBase) * taiex.close * 0.35 : null;
  const advancingOrDeclining = (b.up ?? 0) + (b.down ?? 0);
  const breadthRatio = advancingOrDeclining ? b.up / advancingOrDeclining : null;
  els.breadthBar.innerHTML = breadthRatio == null ? '' : `
    <div class="breadth-track" style="--advancing:${breadthRatio * 100}%"></div>
    <div class="breadth-key muted"><span>上漲 ${fmt(breadthRatio * 100, 0)}%</span><span>下跌 ${fmt((1 - breadthRatio) * 100, 0)}%</span></div>`;
  els.thermoMeta.textContent = f.stocks?.date ? `數據日期 ${f.stocks.date} 收盤` : '';
  els.thermometer.innerHTML = [
    stat('上漲／下跌家數', `${fmt(b.up, 0)} / ${fmt(b.down, 0)}`, `平盤 ${fmt(b.flat, 0)} 家`),
    stat('漲停／跌停家數', `${fmt(b.limitUp, 0)} / ${fmt(b.limitDown, 0)}`, f.stockBreadth ? '證交所上市股票統計' : '漲跌幅 ≥9.5% 估算'),
    stat('成交值 vs 20 日均量', volRatio ? `${fmt(volRatio)} 倍` : '—', taiex?.value ? `${fmt(taiex.value / 1e8, 0)} 億元` : ''),
    stat('台積電貢獻（估算）', tsmcContrib != null ? `${signed(tsmcContrib, 0)} 點` : '—',
      tsmcContrib != null && taiex?.change ? `約佔大盤漲跌 ${fmt(Math.abs(tsmcContrib / taiex.change * 100), 0)}%` : ''),
  ].join('');
  els.thermoVerdict.textContent = breadthRatio == null ? '' :
    breadthRatio > 0.65 ? '判讀：普漲格局，多數股票上漲。' :
    breadthRatio < 0.35 ? '判讀：普跌格局，多數股票下跌。' :
    '判讀：漲跌家數接近，指數表現主要由權值股決定，需對照台積電貢獻。';

  // 法人與籌碼
  const inst = f.institutional;
  const otc = f.otcInstitutional;
  const dateOf = market => String(market?.date ?? '').replaceAll('-', '');
  const netOf = (market, match) => market?.rows?.find(row => match.test(row.name))?.net;
  const listedDealers = (inst?.rows || []).filter(row => /^自營商[（(]/.test(row.name));
  const listedDealerTotal = netOf(inst, /^自營商(?:合計)?$/) ??
    (listedDealers.length ? listedDealers.reduce((sum, row) => sum + (row.net ?? 0), 0) : null);
  const institutions = [
    ['外資', netOf(inst, /^外資及陸資/), netOf(otc, /^外資及陸資合計$/)],
    ['投信', netOf(inst, /^投信$/), netOf(otc, /^投信$/)],
    ['自營商', listedDealerTotal, netOf(otc, /^自營商合計$/)],
    ['合計', netOf(inst, /^合計$/), netOf(otc, /^三大法人合計/)],
  ];
  const sameDate = Boolean(inst?.date && dateOf(inst) === dateOf(otc));
  const formatNet = value => `<td class="${cls(value)}">${value == null ? '—' : signed(value / 1e8, 1)}</td>`;
  els.institutionsMeta.textContent = [
    inst?.date && `上市 ${inst.date}`,
    otc?.date && `上櫃 ${otc.date}`,
  ].filter(Boolean).join('・');
  els.institutions.innerHTML = inst?.rows?.length || otc?.rows?.length ? `
    <table class="market-table"><thead><tr><th scope="col">法人</th><th scope="col">上市</th><th scope="col">上櫃</th><th scope="col">合計</th></tr></thead>
      <tbody>${institutions.map(([label, listed, overTheCounter]) => `<tr><th scope="row">${label}</th>
        ${formatNet(listed)}${formatNet(overTheCounter)}${formatNet(sameDate && listed != null && overTheCounter != null ? listed + overTheCounter : null)}</tr>`).join('')}</tbody>
    </table>` : '<p class="muted">目前無三大法人買賣超資料</p>';
  if (!inst?.rows?.length) {
    els.institutions.insertAdjacentHTML('beforeend', '<p class="muted"><a href="https://www.twse.com.tw/zh/trading/foreign/bfi82u.html">上市三大法人買賣金額原表</a></p>');
  }
  const sessions = quote => quote?.last == null ? '—'
    : `${fmt(quote.last)} ${changeHtml(quote.change, quote.last - quote.change)}`;
  const contracts = futures.contracts ?? { TX: futures };
  els.futuresTable.innerHTML = `
    <table class="market-table"><thead><tr><th scope="col">契約</th><th scope="col">日盤</th><th scope="col">夜盤</th></tr></thead>
      <tbody>${Object.entries({ TX: '台指期', TE: '電子期', TF: '金融期' }).filter(([code]) => contracts[code]?.day || contracts[code]?.night)
        .map(([code, label]) => `<tr><th scope="row">${label}</th><td>${sessions(contracts[code].day)}</td><td>${sessions(contracts[code].night)}</td></tr>`).join('') || '<tr><td colspan="3">目前無期貨行情</td></tr>'}</tbody>
    </table>`;
  els.chipsMeta.textContent = f.foreignFutures?.date ? `期交所・${f.foreignFutures.date}` : '';
  els.chips.innerHTML = [
    stat('融資餘額增減', f.margin ? `${signed(f.margin.marginChange, 0)} 張` : '—', f.margin ? `餘額 ${fmt(f.margin.marginLots, 0)} 張` : ''),
    stat('外資期貨淨未平倉', f.foreignFutures ? `${signed(f.foreignFutures.netOI, 0)} 口` : '—', f.foreignFutures?.date ?? ''),
    stat('Put/Call 未平倉比', f.putCall ? `${fmt(f.putCall.oiRatio)}%` : '—', f.putCall?.date ?? ''),
  ].join('');

  renderWatch(f, els);
}

export function renderWatch(f, els) {
  const watch = loadWatch();
  const intra = f.intraday?.items || {};
  els.watchMeta.textContent = [
    f.stocks?.date && `收盤 ${f.stocks.date}`,
    f.intraday?.source,
    f.retainedFrom?.otcWatch && '上櫃行情沿用前次資料',
  ].filter(Boolean).join('・');
  const row = code => {
    const listed = f.stocks?.watch?.[code];
    const s = listed ?? f.otcWatch?.[code], i = intra[code];
    const price = i?.price ?? s?.close;
    const change = i?.price ? (i.prevClose ? i.price - i.prevClose : null) : s?.change;
    const base = price != null && change != null ? price - change : null;
    const symbol = esc(code);
    const reference = watchSymbols.get(code);
    const name = reference?.name || s?.name || i?.name;
    const market = s ? (listed ? '上市' : '上櫃') : '';
    const date = i?.price ? snapshotTime(i) : (s?.date ?? (listed ? f.stocks?.date : ''));
    return `<div class="watch-row"><div>${name ? `<strong>${esc(name)}</strong> <span class="muted">${symbol} ${market}</span>` : symbol}
        ${reference?.role ? `<div class="muted">${esc(reference.role)}</div>` : ''}
        ${date ? `<div class="muted">${esc(date)}</div>` : ''}</div>
      <div class="price"><div><div>${fmt(price)} ${i?.price ? '<small class="muted">快照</small>' : ''}</div>
        <div class="watch-change">${changeHtml(change, base)}</div></div>
        <button type="button" data-remove="${symbol}" aria-label="移除 ${symbol}">移除</button></div></div>`;
  };
  const group = ({ id, title, indicator, focus }) => `
    <section class="watch-group" aria-labelledby="watch-${id}" data-watch-group="${id}">
      <h3 id="watch-${id}">${esc(title)}</h3>
      <dl class="watch-notes">
        <div><dt>主要觀察指標</dt><dd>${esc(indicator)}</dd></div>
        <div><dt>每天看盤重點</dt><dd>${esc(focus)}</dd></div>
      </dl>
      ${watch[id].map(row).join('') || '<p class="muted">尚無項目</p>'}
    </section>`;
  els.watchGroups.innerHTML = [WATCH_GROUPS.slice(0, 2), WATCH_GROUPS.slice(2)]
    .map(groups => `<div class="watch-column">${groups.map(group).join('')}</div>`).join('');
}

const COMMODITY_NAMES = { gold: '黃金', copper: '銅', natgas: '天然氣', wheat: '小麥', soybean: '黃豆', corn: '玉米' };
export function renderEnergy(e, els) {
  const crude = e.crude || [];
  els.energyMeta.textContent = crude.length ? `原油數據至 ${crude.at(-1).date}` : '';
  const chg30 = pts => pts.length > 1 && pts[0].y ? (pts.at(-1).y / pts[0].y - 1) * 100 : null;
  const wtiPts = crude.map(r => ({ x: r.date.slice(4), y: r.wti }));
  els.crudeChart.innerHTML = '<h3>國際原油（美元／桶，能源署）</h3>' + lineChart([
    { label: 'WTI', color: '#f5b942', points: wtiPts },
    { label: '杜拜', color: '#4da3ff', points: crude.map(r => ({ x: r.date.slice(4), y: r.dubai })) },
    { label: '布蘭特', color: '#f0524f', points: crude.map(r => ({ x: r.date.slice(4), y: r.brent })) },
  ]);
  els.commodities.innerHTML = Object.entries(e.commodities || {}).map(([name, rows]) => {
    const pts = rows.map(r => ({ x: r.date.slice(5), y: r.close }));
    const c = chg30(pts);
    return `<div class="stat"><div class="label">${COMMODITY_NAMES[name] || esc(name)}（近 30 天）</div>
      <div class="value">${fmt(pts.at(-1)?.y)}</div><div class="sub ${cls(c)}">${c != null ? signed(c) + '%' : ''}</div>
      ${sparkline(pts)}<div class="muted">Yahoo Finance</div></div>`;
  }).join('');
  const cpc95 = e.cpc?.find(r => r.name === '95無鉛汽油');
  els.energyLife.innerHTML = [
    ...(e.cpc || []).map(r => stat(`中油 ${esc(r.name)}`, `${fmt(r.price)} 元`, `生效 ${esc(r.effective)}`)),
    stat('台電備轉容量率', e.taipower?.reserveRate != null ? `${fmt(e.taipower.reserveRate)}%` : '—',
      [esc(e.taipower?.publishTime), e.retainedFrom?.taipower && '沿用前次資料'].filter(Boolean).join('<br>')),
  ].join('');
  const pricedWti = wtiPts.filter(p => Number.isFinite(p.y));
  const c = chg30(pricedWti);
  els.energyGuide.innerHTML = c == null ? '' :
    `<p>近 30 天 WTI 原油${c === 0 ? '持平' : `${c > 0 ? '上漲' : '下跌'} <mark>${fmt(Math.abs(c))}%</mark>`}，` +
    `最新一筆每桶 <mark>${fmt(pricedWti.at(-1).y)} 美元</mark>。` +
    (cpc95 ? `中油 95 無鉛汽油每公升 <mark>${fmt(cpc95.price)} 元</mark>（${esc(cpc95.effective)} 生效）。` : '') + '</p>';
}
