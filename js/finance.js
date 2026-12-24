import { apiSourceBadge, liveBadge, scheduledBadge, unlockButton, fmt, signed, cls, esc, lineChart, sparkline, marketDirectionIcon } from './util.js';
import { currentWeather, weatherSymbol } from './weather.js';
import { dataAgeBadge, latestCashDay, marketDateBadge, marketDay } from './market-time.js';
import { loadWatch, WATCH_GROUPS } from './watchlist.mjs';
import { renderScrap } from './scrap.mjs';
import { priceTrend } from './stock-history.mjs';
import { MARKET_PROVIDERS } from './market-providers.mjs';

const watchSymbols = new Map(WATCH_GROUPS.flatMap(({ symbols }) =>
  symbols.map(([code, name, role]) => [code, { name, role }])));
watchSymbols.set('0056', { name: '元大高股息', role: '防禦與存股資金指標' });

const stat = (label, value, sub = '', subCls = '') =>
  `<div class="stat"><div class="label">${label}</div><div class="value">${value}</div><div class="sub ${subCls}">${sub}</div></div>`;
const percentChange = (change, digits = 1) => Number.isFinite(change)
  ? `<span class="market-trend ${cls(change)}">${marketDirectionIcon(change)}${signed(change, digits)}%</span>` : '—';
const changeHtml = (change, base, digits = 2) => {
  if (change == null) return '';
  const p = base ? ` (${signed(change / base * 100)}%)` : '';
  return `<span class="market-trend ${cls(change)}">${marketDirectionIcon(change)}${signed(change, digits)}${p}</span>`;
};
const dateLabel = date => /^\d{4}-?\d{2}-?\d{2}$/.test(date ?? '') ? energyDate(date) : '';
const formatUpdate = date => {
  const value = new Date(date);
  return Number.isFinite(value.getTime()) && date
    ? value.toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(5, 16).replace('-', '/') : '';
};
const updateLabel = date => {
  const formatted = formatUpdate(date);
  return formatted ? `更新 ${formatted}` : '';
};
const fxLabel = value => dateLabel(value) || formatUpdate(value);
const snapshotDelay = finance => finance.intraday?.source?.match(/（([^）]*)）$/)?.[1];
export const snapshotTime = quote => {
  if (!quote?.time) return '';
  if (/^\d{2}:\d{2}(?::\d{2})?$/.test(quote.time)) return quote.time;
  const instant = new Date(quote.time);
  if (!Number.isFinite(instant.getTime())) return '';
  return instant.toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
};
export const returnPercent = quote => Number.isFinite(quote?.change) && quote.close - quote.change > 0
  ? quote.change / (quote.close - quote.change) * 100 : null;

export function renderOverview({ finance: f, energy, weather }, els) {
  const taiex = f.taiexHistory?.at(-1), tpex = f.tpexHistory?.at(-1);
  const cashDay = latestCashDay(f);
  const intra = f.intraday?.items?.t00;
  const futures = f.futures?.night ?? f.futures?.day;
  const current = currentWeather(weather);
  const wti = energyWindow(energy.crude).filter(row => Number.isFinite(row.wti));
  const latestWti = wti.at(-1);
  const crudeChange = wti.length > 1 && wti[0].wti > 0 ? (latestWti.wti / wti[0].wti - 1) * 100 : null;
  const crosses = [
    Number.isFinite(f.fx?.jpyTwd) && `日圓 ${fmt(f.fx.jpyTwd, 4)}`,
    Number.isFinite(f.fx?.cnyTwd) && `人民幣 ${fmt(f.fx.cnyTwd, 3)}`,
  ].filter(Boolean).join('・');
  const fxTime = dateLabel(f.fx?.updated) || formatUpdate(f.fx?.updated);
  const oilSub = [crudeChange != null && `近 30 天 ${percentChange(crudeChange)}`,
    Number.isFinite(latestWti?.brent) && `布蘭特 $${fmt(latestWti.brent)}`]
    .filter(Boolean).join('・');
  const weatherSub = [
    Number.isFinite(current.apparentTemperature) && `體感 ${fmt(current.apparentTemperature, 0)}°`,
    Number.isFinite(current.humidity) && `濕度 ${fmt(current.humidity, 0)}%`,
  ].filter(Boolean).join('・');
  const weatherBadge = current.fromCwaApi ? apiSourceBadge('中央氣象署 CWA', '預報氣溫', { fromEnvFile: current.fromEnvFile }) : '';
  els.marketRow.innerHTML = [
    stat(`加權指數 ${marketDateBadge(taiex?.date, cashDay)}${f.liveTaiex ? ` ${liveBadge('臺灣證券交易所')}` : ''}`, fmt(taiex?.close, 0), changeHtml(taiex?.change, taiex?.close - taiex?.change, 0)),
    stat(`櫃買指數 ${marketDateBadge(tpex?.date, cashDay)}`, fmt(tpex?.close),
      [changeHtml(tpex?.change, tpex?.close - tpex?.change), f.retainedFrom?.tpexHistory && '沿用前次資料'].filter(Boolean).join('・')),
    stat(`台指期${f.futures?.night ? '夜盤' : '日盤'} ${marketDateBadge(futures?.date, cashDay, { prefix: f.futures?.night ? '歸屬日 ' : '' })}`, fmt(futures?.last, 0),
      [changeHtml(futures?.change, futures?.last - futures?.change, 0), f.futures?.night && '該交易日日盤前的夜盤'].filter(Boolean).join('・')),
    stat(`美元／台幣 ${marketDateBadge(f.fx?.updated, '', { previous: '上次公布' })}`, fmt(f.fx?.usdTwd, 3), crosses || (fxTime ? `匯率資料 ${fxTime}` : '')),
    stat(`原油 WTI ${marketDateBadge(latestWti?.date, '', { previous: '上次公布' })}`, latestWti ? `$${fmt(latestWti.wti)}` : '—', oilSub, cls(crudeChange)),
    stat(`${weatherSymbol(current.icon)} ${esc(weather.placeName ?? '新北市泰山區')} ${esc(current.description === '—' ? '' : current.description)} ${marketDateBadge(current.time, '', { previous: '較早資料' })}`,
      Number.isFinite(current.temperature) ? `<span class="market-current-temp">${fmt(current.temperature, 0)}°C</span> ${weatherBadge}` : '—', weatherSub),
  ].join('');
  const intradayNote = intra?.price ? [
    `盤中加權（快照） ${fmt(intra.price)}`, changeHtml(intra.prevClose ? intra.price - intra.prevClose : null, intra.prevClose),
    marketDateBadge(intra.date || intra.time, cashDay, { previous: '較早快照' }), esc(snapshotTime(intra)), esc(snapshotDelay(f)),
  ].filter(Boolean).join('・') : '';
  els.marketOverviewNote.innerHTML = [
    '指數與期貨為已公布行情。',
    intradayNote && `<span class="market-intraday-note">${intradayNote}</span>`,
  ].filter(Boolean).join('');
}

export function renderInternational({ finnhub, fred, updatedAt, fromEnvFile = {}, locked = {} }, els) {
  const quotes = Object.entries(MARKET_PROVIDERS.finnhub.series).flatMap(([symbol, label]) => {
    const quote = finnhub?.[symbol];
    if (!quote) return [];
    const time = formatUpdate(quote.date);
    const percent = Number.isFinite(quote.percent) ? `（${signed(quote.percent)}%）` : '';
    const change = Number.isFinite(quote.change) ? `<span class="${cls(quote.change)}">${marketDirectionIcon(quote.change)}${signed(quote.change)}${percent}</span>` : '';
    return [`<li><div><strong>${label}</strong> <small class="muted">${symbol}</small>
      <div class="muted">美股報價 <time datetime="${esc(quote.date)}">${esc(time)}（台北）</time></div></div>
      <div class="international-value"><b>$${fmt(quote.price)}</b>${change}</div></li>`];
  });
  const rates = Object.entries(MARKET_PROVIDERS.fred.series).flatMap(([symbol, label]) => {
    const quote = fred?.[symbol];
    if (!quote) return [];
    const isYield = symbol === 'DGS10';
    const suffix = isYield ? ' 個百分點' : Number.isFinite(quote.percent) ? `（${signed(quote.percent)}%）` : '';
    const change = Number.isFinite(quote.change) ? `<span class="${cls(quote.change)}">${marketDirectionIcon(quote.change)}${signed(quote.change)}${suffix}</span>` : '';
    return [`<li><div><strong>${label}</strong>
      <div class="muted">FRED ${symbol}・日頻 ${dataAgeBadge(quote.date)}</div></div>
      <div class="international-value"><b>${fmt(quote.price)}${isYield ? '%' : ''}</b>${change}</div></li>`];
  });
  const sources = [
    quotes.length && `Finnhub ${apiSourceBadge('Finnhub', '報價', { fromEnvFile: fromEnvFile.finnhub })}`,
    rates.length && `FRED ${apiSourceBadge('FRED', '資料', { fromEnvFile: fromEnvFile.fred })}`,
  ].filter(Boolean);
  const unlock = !quotes.length && locked.finnhub && unlockButton('finnhub', '解鎖美股報價', 'Finnhub');
  els.internationalCard.hidden = !sources.length && !unlock;
  els.internationalList.innerHTML = [...quotes, ...rates].join('');
  els.internationalMeta.innerHTML = [...sources, updatedAt && updateLabel(updatedAt)].filter(Boolean).join('・') + (unlock ? ` ${unlock}` : '');
  els.internationalNote.textContent = [
    unlock && '可查看台積電 ADR、NVIDIA 與費半 ETF。',
    quotes.length && '美股報價可搭配關注清單的「外銷與 AI 引擎」觀察。',
    rates.length && '美債殖利率與廣義美元指數以 FRED 觀測日為準，公布日期可能較晚。',
  ].filter(Boolean).join(' ');
  els.fredNotice.hidden = !rates.length;
}

export const watchName = ({ code, s, i, api }) => watchSymbols.get(code)?.name || s?.name || api?.name || i?.name;

// 回傳 [法人, 上市淨買賣超, 上櫃淨買賣超]，單位為元。
export function institutionNets({ institutional: inst, otcInstitutional: otc }) {
  const netOf = (market, match) => market?.rows?.find(row => match.test(row.name))?.net;
  const listedDealers = (inst?.rows || []).filter(row => /^自營商[（(]/.test(row.name));
  const listedDealerTotal = netOf(inst, /^自營商(?:合計)?$/) ??
    (listedDealers.length ? listedDealers.reduce((sum, row) => sum + (row.net ?? 0), 0) : null);
  return [
    ['外資', netOf(inst, /^外資及陸資/), netOf(otc, /^外資及陸資合計$/)],
    ['投信', netOf(inst, /^投信$/), netOf(otc, /^投信$/)],
    ['自營商', listedDealerTotal, netOf(otc, /^自營商合計$/)],
    ['合計', netOf(inst, /^合計$/), netOf(otc, /^三大法人合計/)],
  ];
}

export function renderFinance(f, els) {
  const taiex = f.taiexHistory?.at(-1);
  const cashDay = latestCashDay(f);
  const futures = f.futures || {};
  const b = f.stockBreadth || f.stocks?.breadth || {};
  const hist = f.taiexHistory || [];
  const previousValues = hist.slice(0, -1).filter(r => r.value > 0).slice(-20);
  const avg20 = previousValues.length === 20 ? previousValues.reduce((sum, r) => sum + r.value, 0) / 20 : null;
  const volRatio = taiex?.value && avg20 ? taiex.value / avg20 : null;
  const largeCap = returnPercent(f.stocks?.watch?.['0050']);
  const midCap = returnPercent(f.stocks?.watch?.['0051']);
  const spread = largeCap != null && midCap != null ? largeCap - midCap : null;
  const spreadNote = spread > 0 ? '大型股相對強勢' : spread < 0 ? '中型股相對強勢' : '兩檔漲跌幅相近';
  const night = futures.night;
  const nightDate = dateLabel(night?.date);
  const closingIndex = nightDate ? hist.findLast(row => dateLabel(row.date) === nightDate) : null;
  const closingSpread = night?.last != null && closingIndex?.close != null ? night.last - closingIndex.close : null;
  const margin = f.margin;
  const marginAmount = margin?.marginAmount != null && margin?.marginAmountChange != null;
  const marginChange = marginAmount ? margin.marginAmountChange / 1e8 : margin?.marginChange;
  const marginBalance = marginAmount ? margin.marginAmount / 1e8 : margin?.marginLots;
  const marginUnit = marginAmount ? '億元' : '張';
  const advancingOrDeclining = (b.up ?? 0) + (b.down ?? 0);
  const breadthRatio = advancingOrDeclining ? b.up / advancingOrDeclining : null;
  const breadthNote = breadthRatio == null ? '' :
    breadthRatio > 0.65 ? '多數上市股票上漲' : breadthRatio < 0.35 ? '多數上市股票下跌' : '漲跌家數接近';
  const sessionDate = (value, prefix = '', late = '前期資料') => marketDateBadge(value, cashDay, { short: true, prefix, pill: true, previous: '', late });
  const marginPending = Boolean(cashDay && f.marginPendingDate === cashDay && marketDay(margin?.date) < cashDay);
  const breadthDate = b.date ?? f.stocks?.date;
  els.breadthBar.innerHTML = breadthRatio == null ? '' : `
    <div class="breadth-track" style="--advancing:${breadthRatio * 100}%"></div>
    <div class="breadth-key muted"><span>上漲 ${fmt(breadthRatio * 100, 0)}%</span>
      <span>${sessionDate(breadthDate, '收盤 ')}</span><span>下跌 ${fmt((1 - breadthRatio) * 100, 0)}%</span></div>`;
  const fetchedAt = formatUpdate(f.fetchedAt);
  els.thermoMeta.innerHTML = `${fetchedAt ? `抓取 ${fetchedAt}` : ''} ${scheduledBadge('市場統計')}`;
  els.thermometer.innerHTML = [
    stat(`${f.stockBreadth ? '漲跌家數（上市股票）' : '漲跌家數'} ${sessionDate(breadthDate)}`, `<span class="${cls((b.up ?? 0) - (b.down ?? 0))}">${fmt(b.up, 0)} 漲 / ${fmt(b.down, 0)} 跌</span>`, breadthNote),
    stat('漲停／跌停家數', `${fmt(b.limitUp, 0)} / ${fmt(b.limitDown, 0)}`, f.stockBreadth ? '上市股票統計' : '漲跌幅 ≥9.5% 估算'),
    stat(`成交金額 vs 近 20 日均量 ${sessionDate(taiex?.date)}`,
      taiex?.value ? `${fmt(taiex.value / 1e8, 0)} 億${volRatio != null ? `（${fmt(volRatio)} 倍）` : ''}` : '—',
      volRatio != null ? volRatio > 1.15 ? '量能高於近 20 日平均' : volRatio < 0.85 ? '量能低於近 20 日平均' : '量能接近近 20 日平均'
        : taiex?.value ? '近 20 日成交資料不足' : ''),
    stat(`0050 vs 0051 漲跌差距 ${spread != null ? sessionDate(f.stocks?.date) : ''}`, spread != null ? `<span class="${cls(spread)}">${signed(spread)} 個百分點</span>` : '—',
      spread == null ? '等候兩檔 ETF 的同日收盤資料' : `0050 ${signed(largeCap)}%・0051 ${signed(midCap)}%・${spreadNote}`),
    stat(`外資台指期淨部位 ${sessionDate(f.foreignFutures?.date)}`,
      f.foreignFutures?.netOI != null ? `<span class="${cls(f.foreignFutures.netOI)}">${signed(f.foreignFutures.netOI, 0)} 口</span>` : '—',
      f.foreignFutures?.netOI != null ? (f.foreignFutures.netOI < 0 ? '淨空單' : f.foreignFutures.netOI > 0 ? '淨多單' : '淨部位持平') : ''),
    stat(`Put/Call 未平倉比 ${sessionDate(f.putCall?.date)}`, f.putCall?.oiRatio != null ? `${fmt(f.putCall.oiRatio, 0)}%` : '—',
      f.putCall?.oiRatio != null ? '賣權／買權未平倉口數比' : ''),
    stat(`台指期夜盤與加權收盤差距 ${closingSpread != null ? sessionDate(night.date, '歸屬日 ') : ''}`,
      closingSpread != null ? `<span class="${cls(closingSpread)}">${signed(closingSpread, 0)} 點</span>` : '—',
      closingSpread != null ? '該交易日日盤前的夜盤，與同一歸屬日的加權收盤比較' : '等候同一交易日的兩筆行情'),
    stat(`美元／台幣 ${sessionDate(f.fx?.updated)}`, fmt(f.fx?.usdTwd, 3)),
    stat(`${marginAmount ? '融資餘額增減' : '融資張數增減'} ${sessionDate(margin?.date)}`,
      marginChange != null ? `<span class="${cls(marginChange)}">${signed(marginChange, marginAmount ? 1 : 0)} ${marginUnit}</span>（餘額 ${fmt(marginBalance, 0)} ${marginUnit}）` : '—',
      marginPending ? `${marketDateBadge(cashDay, '', { short: true, previous: '' })} 信用交易統計待公布` : ''),
  ].join('');
  els.thermoVerdict.textContent = '0050 追蹤大型股，0051 追蹤中型股。同日漲跌差距可用來觀察走勢有沒有擴及中型股。';

  // 法人與籌碼
  const inst = f.institutional;
  const otc = f.otcInstitutional;
  const hasListed = Boolean(inst?.rows?.length);
  const hasOtc = Boolean(otc?.rows?.length);
  const listedDate = dateLabel(inst?.date);
  const otcDate = dateLabel(otc?.date);
  const institutions = institutionNets(f);
  const sameDate = Boolean(hasListed && hasOtc && listedDate && listedDate === otcDate);
  const columns = [hasListed && '上市', hasOtc && '上櫃', sameDate && '合計'].filter(Boolean);
  const formatNet = value => `<td class="${cls(value)}">${value == null ? '—' : signed(value / 1e8, 1)}</td>`;
  els.institutionsMeta.innerHTML = `${updateLabel(f.fetchedAt)} ${scheduledBadge('法人買賣超')}`;
  els.institutions.innerHTML = columns.length ? `
    <table class="market-table"><thead><tr><th scope="col">法人</th>${columns.map(column => `<th scope="col">${column}</th>`).join('')}</tr></thead>
      <tbody>${institutions.map(([label, listed, overTheCounter]) => `<tr><th scope="row">${label}</th>
        ${hasListed ? formatNet(listed) : ''}${hasOtc ? formatNet(overTheCounter) : ''}${sameDate ? formatNet(listed != null && overTheCounter != null ? listed + overTheCounter : null) : ''}</tr>`).join('')}</tbody>
    </table>` : '<p class="muted">目前無三大法人買賣超資料</p>';
  const dates = [hasListed && listedDate && `上市 ${listedDate}`, hasOtc && otcDate && `上櫃 ${otcDate}`].filter(Boolean);
  if (dates.length) {
    els.institutions.insertAdjacentHTML('beforeend', `<p class="muted institution-dates">${dates.join('・')}${hasListed && hasOtc && !sameDate ? '・交易日不同，分列上市與上櫃' : ''}</p>`);
  }
  if (!hasListed) {
    const note = f.refreshRepository ? '公開版顯示上櫃開放資料。' : '目前缺少上市法人資料。';
    els.institutions.insertAdjacentHTML('beforeend', `<p class="muted institution-dates">${note}<a href="https://www.twse.com.tw/zh/trading/foreign/bfi82u.html">查詢證交所上市原表</a></p>`);
  }
  if (marginBalance != null) {
    const changeText = marginChange != null ? `<b class="${cls(marginChange)}">${marketDirectionIcon(marginChange)}${signed(marginChange, marginAmount ? 1 : 0)} ${marginUnit}</b>` : '';
    els.institutions.insertAdjacentHTML('beforeend', `<p class="institution-margin">
      上市${marginAmount ? '融資餘額' : '融資張數'} <strong>${fmt(marginBalance, 0)} ${marginUnit}</strong>
      ${changeText}<span class="muted">${margin.shortLots != null ? `・融券 ${fmt(margin.shortLots, 0)} 張` : ''}${margin.date ? `・${dateLabel(margin.date)}` : ''}</span>
    </p>`);
  }
  const contracts = futures.contracts ?? { TX: futures };
  const commonDate = session => {
    const dates = [...new Set(Object.values(contracts).filter(contract => contract[session]?.last != null || contract[session]?.noTrade)
      .map(contract => marketDay(contract[session].date)))];
    return dates.length === 1 ? dates[0] : '';
  };
  const dayDate = commonDate('day');
  const commonNightDate = commonDate('night');
  const sessions = (quote, sharedDate, prefix = '') => {
    if (!quote) return '—';
    const display = quote.noTrade ? '<span class="muted">無成交</span>'
      : quote.last == null ? '—' : `${fmt(quote.last)} ${percentChange(returnPercent({ close: quote.last, change: quote.change }), 2)}`;
    return display + (sharedDate ? '' : `<div>${sessionDate(quote.date, prefix)}</div>`);
  };
  els.futuresTable.innerHTML = `
    <table class="market-table"><thead><tr><th scope="col">契約</th><th scope="col">日盤 ${sessionDate(dayDate)}</th><th scope="col">夜盤 ${sessionDate(commonNightDate, '歸屬日 ')}</th></tr></thead>
      <tbody>${Object.entries({ TX: '台指期', TE: '電子期', TF: '金融期' }).filter(([code]) => contracts[code]?.day || contracts[code]?.night)
        .map(([code, label]) => `<tr><th scope="row">${label}</th><td>${sessions(contracts[code].day, dayDate)}</td><td>${sessions(contracts[code].night, commonNightDate, '歸屬日 ')}</td></tr>`).join('') || '<tr><td colspan="3">目前無期貨行情</td></tr>'}</tbody>
    </table>`;
  els.chipsMeta.innerHTML = `${fetchedAt ? `抓取 ${fetchedAt}` : ''} ${scheduledBadge('期交所資料')}`;
  els.chips.innerHTML = [
    stat('外資台指期淨未平倉', f.foreignFutures?.netOI != null ? `${signed(f.foreignFutures.netOI, 0)} 口` : '—', sessionDate(f.foreignFutures?.date, '部位 ')),
    stat('Put/Call 未平倉比', f.putCall?.oiRatio != null ? `${fmt(f.putCall.oiRatio)}%` : '—',
      [f.putCall?.volumeRatio != null && `成交量比 ${fmt(f.putCall.volumeRatio)}%`, sessionDate(f.putCall?.date)].filter(Boolean).join('・')),
  ].join('');
}

export function renderWatch(f, els, { fugle, fromEnvFile = {}, locked = {} } = {}) {
  const watch = loadWatch();
  const cashDay = latestCashDay(f);
  const intra = f.intraday?.items || {};
  const quoteFor = code => {
    const listed = f.stocks?.watch?.[code];
    const s = listed ?? f.otcWatch?.[code], i = intra[code];
    const closeDay = marketDay(s?.date ?? (listed ? f.stocks?.date : ''));
    const intradayDay = marketDay(i?.date || i?.time);
    // 同日已有正式收盤價時採收盤。較新的盤中快照可先補足尚未更新的個股收盤資料。
    const snapshot = Number.isFinite(i?.price) && (!Number.isFinite(s?.close) || Boolean(intradayDay && intradayDay > closeDay));
    const price = snapshot ? i.price : s?.close;
    const change = snapshot ? (Number.isFinite(i.prevClose) ? i.price - i.prevClose : null) : s?.change;
    const date = snapshot ? intradayDay : closeDay;
    const time = snapshot ? snapshotTime(i) : '';
    const quote = { code, listed, s, i, snapshot, price, change, date, time, history: f.watchHistory?.[code] ?? [] };
    const api = fugle?.[code];
    const fugleDay = marketDay(api?.date);
    if (!fugleDay || !Number.isFinite(api.price)) return quote;
    const apiTime = api.date.includes('T') ? snapshotTime({ time: api.date }) : '';
    // 正式收盤公布後，只有價位相同的 API 報價才可作為同日來源。
    const samePeriod = fugleDay === date && (snapshot ? apiTime && apiTime >= time : api.price === price);
    if (Number.isFinite(price) && fugleDay <= date && !samePeriod) return quote;
    const apiSnapshot = !Number.isFinite(s?.close) || fugleDay > closeDay;
    return { ...quote, snapshot: apiSnapshot, price: api.price, change: apiSnapshot ? api.change : change,
      date: fugleDay, time: apiSnapshot ? apiTime : '', api };
  };
  const quotesByCode = new Map([...new Set(Object.values(watch).flat())].map(code => [code, quoteFor(code)]));
  const quotes = [...quotesByCode.values()];
  const referenceDay = [cashDay, ...quotes.map(quote => quote.date)].sort().at(-1);
  const snapshotCount = quotes.filter(quote => quote.snapshot && quote.date === referenceDay).length;
  const fetched = formatUpdate(f.fetchedAt);
  els.watchMeta.innerHTML = [
    snapshotCount ? `盤中快照 ${snapshotCount}/${quotes.length} 檔` : '盤後收盤',
    fetched && `收盤資料抓取 ${fetched}`,
    quotes.some(quote => quote.snapshot && !quote.api) && esc(snapshotDelay(f)),
    f.retainedFrom?.otcWatch && '上櫃行情沿用前次資料',
  ].filter(Boolean).join('・') + (locked.fugle ? ` ${unlockButton('fugle', '解鎖盤中報價', '富果 Fugle')}` : '');
  const row = (quote, referenceDay) => {
    const { code, listed, s, snapshot, price, change, date, time, api } = quote;
    const base = price != null && change != null ? price - change : null;
    const symbol = esc(code);
    const reference = watchSymbols.get(code);
    const name = watchName(quote);
    const trends = [7, 30].flatMap(days => {
      const trend = priceTrend(quote.history, days);
      return trend ? [`<span title="${trend.from} 至 ${trend.to} 收盤，未還原除權息">近 ${days} 天 ${percentChange(trend.percent)}</span>`] : [];
    });
    const market = s ? (listed ? '上市' : '上櫃') : { TSE: '上市', OTC: '上櫃' }[api?.market] || '';
    return `<div class="watch-row"><div>${name ? `<strong>${esc(name)}</strong> <span class="muted">${symbol} ${market}</span>` : symbol}
        ${reference?.role ? `<div class="muted">${esc(reference.role)}</div>` : ''}
        ${date ? `<div class="muted">${marketDateBadge(date, referenceDay, { previous: snapshot ? '較早快照' : '最近交易日' })}${time ? ` ${esc(time)}` : ''}</div>` : ''}
        ${trends.length ? `<div class="watch-trends muted">${trends.join('')}</div>` : ''}</div>
      <div class="price"><div><div>${fmt(price)} ${api ? apiSourceBadge(MARKET_PROVIDERS.fugle.name, '報價', { fromEnvFile: fromEnvFile.fugle }) : ''} ${snapshot ? '<small class="muted">快照</small>' : ''}</div>
        <div class="watch-change">${changeHtml(change, base)}</div></div>
        <button type="button" data-remove="${symbol}" aria-label="移除 ${symbol}">移除</button></div></div>`;
  };
  const groups = WATCH_GROUPS.map(({ id, ...group }) => {
    const quotes = watch[id].map(code => quotesByCode.get(code));
    const date = quotes.map(quote => quote.date).sort().at(-1) || '';
    const sameDay = quotes.filter(quote => date && quote.date === date && Number.isFinite(quote.price));
    const useSnapshots = !sameDay.some(quote => !quote.snapshot);
    const changes = sameDay.filter(quote => quote.snapshot === useSnapshots)
      .map(quote => returnPercent({ close: quote.price, change: quote.change })).filter(Number.isFinite);
    const average = changes.length ? changes.reduce((sum, change) => sum + change, 0) / changes.length : null;
    return { id, ...group, date, useSnapshots, average, quotes, sampleSize: changes.length };
  });
  const groupHtml = groups.map(({ id, title, indicator, focus, date, useSnapshots, average, quotes, sampleSize }) => {
    const dateBadge = marketDateBadge(date, referenceDay, { short: true, previous: useSnapshots ? '較早快照' : '最近交易日' });
    return `
    <section class="watch-group" aria-labelledby="watch-${id}" data-watch-group="${id}">
      <div class="watch-heading"><h3 id="watch-${id}">${esc(title)}</h3>
        ${average == null ? '' : `<span class="watch-average muted">${dateBadge} ${useSnapshots ? '快照平均' : '收盤平均'} ${percentChange(average, 2)}${sampleSize < quotes.length ? `・${sampleSize}/${quotes.length} 檔` : ''}</span>`}
      </div>
      <p class="watch-notes muted">觀察 ${esc(indicator)}。${esc(focus)}</p>
      ${quotes.map(quote => row(quote, referenceDay)).join('') || '<p class="muted">尚無項目</p>'}
    </section>`;
  });
  els.watchGroups.innerHTML = [groupHtml.slice(0, 3), groupHtml.slice(3)]
    .map(column => `<div class="watch-column">${column.join('')}</div>`).join('');
  return groups;
}

export const COMMODITIES = {
  gold: ['黃金', '美元／盎司'], copper: ['銅', '美元／磅'], natgas: ['天然氣', '美元／MMBtu'],
  wheat: ['小麥', '美分／蒲式耳'], soybean: ['黃豆', '美分／蒲式耳'], corn: ['玉米', '美分／蒲式耳'],
};
// 有期貨日線時優先採用，否則使用世界銀行月均價（授權可公開轉載）。
export function commodityRows(e) {
  const daily = Object.entries(COMMODITIES).map(([code, [name, unit]]) => ({ name, unit, rows: energyWindow(e.commodities?.[code]) }))
    .filter(item => item.rows.length);
  if (daily.length) return { monthly: false, items: daily };
  const prices = e.daily?.monthlyPrices?.data ?? {};
  return { monthly: true, items: Object.entries(COMMODITIES).filter(([code]) => prices[code]?.length).map(([code, [name]]) =>
    ({ name, unit: { gold: '美元／盎司', natgas: '美元／MMBtu' }[code] ?? '美元／公噸', rows: prices[code] })) };
}
const OIL_SERIES = [
  ['wti', '西德州', '#f9bd36'], ['brent', '布蘭特', '#559cff'], ['dubai', '杜拜', '#35cdb5'],
];
export const POWER_LIGHT = { G: '綠燈・供電充裕', Y: '黃燈・供電吃緊', O: '橘燈・供電警戒', R: '紅燈・限電警戒', B: '黑燈・限電準備' };

function energyDate(date, short = false) {
  const match = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(date ?? '');
  return match ? (short ? `${match[2]}/${match[3]}` : `${match[1]}/${match[2]}/${match[3]}`) : '';
}

// 各油種的公布進度可能不同，分別取最近一筆有值的資料。
export const latestCrude = (rows, key) => rows?.findLast(row => Number.isFinite(row[key]));

export function energyWindow(rows) {
  if (!rows?.length) return [];
  const day = date => Date.parse(energyDate(date).replaceAll('/', '-') + 'T00:00:00Z');
  const cutoff = day(rows.at(-1)?.date) - 29 * 86_400_000;
  return rows.filter(row => day(row.date) >= cutoff);
}

// 台電發布時間使用民國年，如 115.12.24(四)18:00。
export function powerDay(power) {
  const published = /^(\d{3})\.(\d{1,2})\.(\d{1,2})/.exec(power?.publishTime ?? '');
  return published ? `${Number(published[1]) + 1911}-${published[2].padStart(2, '0')}-${published[3].padStart(2, '0')}` : '';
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

export function renderEnergy(e, els, localPreview) {
  const crude = energyWindow(e.crude);
  const lastCrudeDate = energyDate(crude.at(-1)?.date);
  els.energyMeta.innerHTML = `${updateLabel(e.fetchedAt)} ${scheduledBadge('能源署、中油與台電資料')}`;
  const series = OIL_SERIES.map(([key, label, color]) => {
    const points = crude.map(row => ({ x: energyDate(row.date, true), y: row[key] }));
    return { label, color, points, date: latestCrude(crude, key)?.date, ...priceSummary(points) };
  });
  const oilDates = [...new Set(series.map(item => item.date).filter(Boolean))];
  els.crudeChart.innerHTML = `<h3>國際原油（美元／桶） ${oilDates.length > 1 ? '' : dataAgeBadge(lastCrudeDate, '最新 ')}</h3>` +
    (crude.length ? `<ul class="oil-legend">${series.map(({ label, color, latest, change, high, low, date }) => `
       <li><i aria-hidden="true" style="background:${color}"></i><strong>${label}</strong>
         <b>${fmt(latest)}</b>${percentChange(change)}<span class="muted">高 ${fmt(high)}・低 ${fmt(low)}</span>${oilDates.length > 1 ? ` ${dataAgeBadge(date, '')}` : ''}</li>`).join('')}</ul>
      ${lineChart(series, { width: 600, height: 135, highlightRange: true })}
      <p class="muted energy-credit">${energyDate(crude[0].date)} 至 ${lastCrudeDate} ・ 圓點標示期間高低點${e.oilSources ? `・${OIL_SERIES.filter(([key]) => e.oilSources[key]).map(([, label]) => label).join('、')}現貨來自 EIA／FRED，其餘來自能源署` : ''}</p>`
      : '<p class="muted">國際原油資料暫時無法取得</p>');

  const { monthly, items: commodityItems } = commodityRows(e);
  const commoditySeries = commodityItems.flatMap(({ name, unit, rows }) => {
    if (!rows.length) return [];
    const points = rows.map(row => ({ x: monthly ? energyDate(row.date).slice(2, 7) : energyDate(row.date, true), y: row.close }));
    return [{ name, unit, points, date: energyDate(rows.at(-1).date), ...priceSummary(points) }];
  });
  const commodityCards = commoditySeries.map(({ name, unit, points, latest, change, high, low }) => {
    const color = change > 0 ? 'var(--up)' : change < 0 ? 'var(--down)' : 'var(--accent)';
    return `<div class="commodity-card">
      <div class="commodity-heading"><strong>${name}</strong>${percentChange(change)}</div>
      <div class="commodity-price"><b>${fmt(latest)}</b> <span class="muted">${unit}</span></div>
      ${sparkline(points, color, name)}
      <div class="commodity-range muted"><span>${points[0].x}–${points.at(-1).x}</span><span>高 ${fmt(high)}・低 ${fmt(low)}</span></div></div>`;
  });
  const latestCommodity = commoditySeries.map(item => marketDay(item.date)).sort().at(-1);
  els.commodities.innerHTML = `<h3>${monthly ? `原物料月均價 <span class="muted">${latestCommodity.slice(0, 7).replace('-', '/')} 平均</span>` : `原物料期貨 ${dataAgeBadge(latestCommodity, '最新 ')}`}</h3>` + (commodityCards.length
    ? `<div class="grid commodity-grid">${commodityCards.join('')}</div><p class="muted energy-credit">${monthly ? '近 12 個月走勢，百分比為比去年同月 ・ <a href="https://www.worldbank.org/en/research/commodity-markets" target="_blank" rel="noopener">世界銀行</a>（CC BY 4.0）' : '期貨日線 ・ 百分比為期間漲跌幅'}</p>`
    : `<p class="muted energy-credit">${localPreview ? '暫時無法取得期貨日線。' : '暫時無法取得原物料月均價。'}
       <a href="https://finance.yahoo.com/markets/commodities/">查看 Yahoo Finance 期貨行情</a></p>`);

  const fuel = [...(e.cpc || [])].sort((a, b) => a.name.localeCompare(b.name, 'zh-TW', { numeric: true }));
  const fuelDates = [...new Set(fuel.map(row => row.effective).filter(Boolean))];
  const power = e.taipower;
  els.energyLife.innerHTML = `
    <section class="energy-fuel">
      <h3>中油牌價 <span class="muted">元／公升</span> ${fuelDates.length === 1 ? marketDateBadge(fuelDates[0], '', { short: true, prefix: '生效 ', previous: '', pill: true }) : ''}</h3>
      ${fuel.length ? `<div class="grid fuel-grid">${fuel.map(row => stat(esc(row.name.replace('無鉛汽油', '')), fmt(row.price),
        fuelDates.length > 1 && row.effective ? `${esc(row.effective)} 生效` : '')).join('')}</div>`
        : '<p class="muted">中油牌價暫時無法取得</p>'}
    </section>
    <section class="energy-power">${stat(`台電預估備轉容量率 ${dataAgeBadge(powerDay(power), '發布 ')}`, power?.reserveRate != null ? `${fmt(power.reserveRate)}%` : '—',
      [POWER_LIGHT[power?.indicator], Number.isFinite(power?.currentLoad) && `目前用電 ${fmt(power.currentLoad, 1)} 萬瓩`,
        power?.publishTime && `發布 ${esc(power.publishTime)}`, e.retainedFrom?.taipower && '沿用前次資料'].filter(Boolean).join('・'))}</section>`;

  renderScrap(e.daily, document.getElementById('scrapPrices'));

  const biggest = commoditySeries.filter(item => Number.isFinite(item.change))
    .reduce((max, item) => !max || Math.abs(item.change) > Math.abs(max.change) ? item : max, null);
  els.energyHighlight.innerHTML = biggest ? `原物料最大變動 <strong>${biggest.name} ${percentChange(biggest.change, 2)}</strong> ${monthly ? '年變動' : dataAgeBadge(biggest.date)}` : '';
}
