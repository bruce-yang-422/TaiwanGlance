import { fmt, signed, cls, esc, lineChart, sparkline } from './util.js';
import { currentWeather } from './weather.js';
import { loadWatch, WATCH_GROUPS } from './watchlist.mjs';

const watchSymbols = new Map(WATCH_GROUPS.flatMap(({ symbols }) =>
  symbols.map(([code, name, role]) => [code, { name, role }])));
watchSymbols.set('0056', { name: '元大高股息', role: '防禦與存股資金指標' });

const stat = (label, value, sub = '', subCls = '') =>
  `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub ${subCls}">${sub}</div></div>`;
const direction = change => change > 0 ? '<span aria-hidden="true">▲</span> ' : change < 0 ? '<span aria-hidden="true">▼</span> ' : '';
const percentChange = change => Number.isFinite(change)
  ? `<span class="market-trend ${cls(change)}">${direction(change)}${signed(change, 1)}%</span>` : '—';
const changeHtml = (change, base) => {
  if (change == null) return '';
  const p = base ? ` (${signed(change / base * 100)}%)` : '';
  return `<span class="market-trend ${cls(change)}">${direction(change)}${signed(change)}${p}</span>`;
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

const COMMODITIES = {
  gold: ['黃金', '美元／盎司'], copper: ['銅', '美元／磅'], natgas: ['天然氣', '美元／MMBtu'],
  wheat: ['小麥', '美分／蒲式耳'], soybean: ['黃豆', '美分／蒲式耳'], corn: ['玉米', '美分／蒲式耳'],
};
const OIL_SERIES = [
  ['wti', '西德州', '#f9bd36'], ['brent', '布蘭特', '#559cff'], ['dubai', '杜拜', '#35cdb5'],
];
const POWER_LIGHT = { G: '綠燈・供電充裕', Y: '黃燈・供電吃緊', O: '橘燈・供電警戒', R: '紅燈・限電警戒', B: '黑燈・限電準備' };

function energyDate(date, short = false) {
  const match = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(date ?? '');
  return match ? (short ? `${match[2]}/${match[3]}` : `${match[1]}/${match[2]}/${match[3]}`) : '';
}

function energyWindow(rows) {
  if (!rows?.length) return [];
  const day = date => Date.parse(energyDate(date).replaceAll('/', '-') + 'T00:00:00Z');
  const cutoff = day(rows.at(-1)?.date) - 29 * 86_400_000;
  return rows.filter(row => day(row.date) >= cutoff);
}

function priceSummary(points) {
  const prices = points.map(point => point.y).filter(Number.isFinite);
  return {
    latest: prices.at(-1),
    change: prices.length > 1 && prices[0] ? (prices.at(-1) / prices[0] - 1) * 100 : null,
    high: prices.length ? Math.max(...prices) : null,
    low: prices.length ? Math.min(...prices) : null,
  };
}

export function renderEnergy(e, els) {
  const crude = energyWindow(e.crude);
  const lastCrudeDate = energyDate(crude.at(-1)?.date);
  els.energyMeta.textContent = lastCrudeDate ? `原油數據至 ${lastCrudeDate}` : '';
  const series = OIL_SERIES.map(([key, label, color]) => {
    const points = crude.map(row => ({ x: energyDate(row.date, true), y: row[key] }));
    return { label, color, points, ...priceSummary(points) };
  });
  els.crudeChart.innerHTML = '<h3>國際原油（美元／桶）</h3>' +
    (crude.length ? `<ul class="oil-legend">${series.map(({ label, color, latest, change, high, low }) => `
       <li><i aria-hidden="true" style="background:${color}"></i><strong>${label}</strong>
         <b>${fmt(latest)}</b>${percentChange(change)}<span class="muted">高 ${fmt(high)}・低 ${fmt(low)}</span></li>`).join('')}</ul>
      ${lineChart(series, { highlightRange: true })}
      <p class="muted energy-credit">能源署開放資料 ・ ${energyDate(crude[0].date)} 至 ${lastCrudeDate} ・ 圓點標示期間高低點</p>`
      : '<p class="muted">國際原油資料暫時無法取得</p>');

  const commodityCards = Object.entries(COMMODITIES).flatMap(([code, [name, unit]]) => {
    const rows = energyWindow(e.commodities?.[code]);
    if (!rows.length) return [];
    const points = rows.map(row => ({ x: energyDate(row.date, true), y: row.close }));
    const { latest, change, high, low } = priceSummary(points);
    const color = change > 0 ? 'var(--up)' : change < 0 ? 'var(--down)' : 'var(--accent)';
    return [`<div class="commodity-card">
      <div class="commodity-heading"><strong>${name}</strong>${percentChange(change)}</div>
      <div class="commodity-price"><b>${fmt(latest)}</b> <span class="muted">${unit}</span></div>
      ${sparkline(points, color, name)}
      <div class="commodity-range muted"><span>${points[0].x}</span><span>${points.at(-1).x}</span></div>
      <div class="commodity-extrema muted">高 ${fmt(high)}・低 ${fmt(low)}</div></div>`];
  });
  els.commodities.innerHTML = '<h3>原物料期貨</h3>' + (commodityCards.length
    ? `<div class="grid commodity-grid">${commodityCards.join('')}</div><p class="muted energy-credit">期貨日線 ・ <a href="https://finance.yahoo.com/commodities/">Yahoo Finance</a> ・ 百分比為期間漲跌幅</p>`
    : '<p class="muted energy-credit">期貨日線可在 <a href="https://finance.yahoo.com/commodities/">Yahoo Finance</a> 查看。</p>');

  const fuel = [...(e.cpc || [])].sort((a, b) => a.name.localeCompare(b.name, 'zh-TW', { numeric: true }));
  const fuelDates = [...new Set(fuel.map(row => row.effective).filter(Boolean))];
  const power = e.taipower;
  els.energyLife.innerHTML = `
    <section class="energy-fuel"><h3 class="sr-only">中油牌價</h3>
      ${fuel.length ? `<div class="grid fuel-grid">${fuel.map(row => stat(esc(row.name.replace('無鉛汽油', '')), fmt(row.price),
        fuelDates.length <= 1 ? '元／公升' : `元／公升・${esc(row.effective)} 生效`)).join('')}</div>
        ${fuelDates.length === 1 ? `<p class="muted energy-credit">中油牌價生效日 ${esc(fuelDates[0])}・依中油公告</p>` : ''}`
        : '<p class="muted">中油牌價暫時無法取得</p>'}
    </section>
    <section class="energy-power">${stat('台電預估備轉容量率', power?.reserveRate != null ? `${fmt(power.reserveRate)}%` : '—',
      [POWER_LIGHT[power?.indicator], Number.isFinite(power?.currentLoad) && `目前用電 ${fmt(power.currentLoad, 1)} 萬瓩`,
        power?.publishTime && `發布 ${esc(power.publishTime)}`, e.retainedFrom?.taipower && '沿用前次資料'].filter(Boolean).join('・'))}</section>`;

  const cpc95 = e.cpc?.find(r => r.name === '95無鉛汽油');
  const { latest, change: c } = series[0];
  els.energyGuide.innerHTML = c == null ? '' :
    `<p>近 30 天 WTI 原油${c === 0 ? '持平' : `${c > 0 ? '上漲' : '下跌'} <mark>${fmt(Math.abs(c))}%</mark>`}，` +
    `最新一筆每桶 <mark>${fmt(latest)} 美元</mark>。` +
    (cpc95 ? `中油 95 無鉛汽油每公升 <mark>${fmt(cpc95.price)} 元</mark>（${esc(cpc95.effective)} 生效）。` : '') + '</p>';
}
