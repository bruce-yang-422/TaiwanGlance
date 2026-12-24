// AI 導讀需由使用者在設定中啟用。
// 手動金鑰從瀏覽器設定讀取，環境變數檔的金鑰則由 Node 預覽伺服器使用。
import { apiSourceBadge, cls, esc, fmt, marketDirectionIcon, signed, taipeiNow } from './util.js';
import { dataAgeBadge, latestCashDay, marketDateBadge, marketDay } from './market-time.js';
import { AI_PROVIDERS, DEFAULT_AI_PROVIDER, guideRequest, guideResult } from './ai-providers.mjs';
import { commodityRows, latestCrude } from './finance.js';
import { AI_EXCLUDED_NEWS } from './news.js';
import { loadSettings } from './preferences.mjs';
import { RECYCLE_ITEMS, SCRAP_SERIES, recycleChange, scrapMonth } from './scrap.mjs';
import { priceTrend } from './stock-history.mjs';

export const isIntraday = (n = taipeiNow()) => {
  const mins = n.getHours() * 60 + n.getMinutes();
  return n.getDay() >= 1 && n.getDay() <= 5 && mins >= 540 && mins <= 810; // 09:00–13:30
};
export const GUIDE_CACHE_KEY = 'tg-guide-cache-v1';
const guideCooldown = 10 * 60 * 1000;
const sectionDateLabels = {
  市場溫度: ['漲跌家數 '], 法人與融資: ['上市法人 ', '上櫃法人 '], 期貨氣氛: ['夜盤 '],
  能源原物料: ['原油 '], 新聞與生活: ['新聞 '],
};
let guideCache = {};
let pendingGuide;
let latestGroups = [];

// 先在程式端算好方向、單位與比較基準，避免模型自行判斷正負號而寫反買賣超。
const round = (value, digits = 2) => Number.isFinite(value) ? Number(value.toFixed(digits)) : undefined;
const pct = (change, close) => Number.isFinite(change) && close - change ? round(change / (close - change) * 100) : undefined;
const yi = value => Number.isFinite(value) ? round(value / 1e8) : undefined;
const flow = value => Number.isFinite(value) ? `${value >= 0 ? '買超' : '賣超'} ${fmt(Math.abs(value / 1e8), 2)} 億元` : undefined;
const move = (value, unit, digits = 2) => Number.isFinite(value) ? `${value >= 0 ? '上漲' : '下跌'} ${fmt(Math.abs(value), digits)} ${unit}` : undefined;
const lots = (value, unit = '張') => Number.isFinite(value) ? `${value >= 0 ? '增加' : '減少'} ${fmt(Math.abs(value), 0)} ${unit}` : undefined;
const seriesChange = (rows, key, days) => {
  const list = (rows || []).filter(row => Number.isFinite(row?.[key]));
  const last = list.at(-1)?.[key];
  const base = list.length > 1 ? list[Math.max(0, list.length - 1 - days)][key] : undefined;
  return Number.isFinite(base) && base ? round((last - base) / base * 100) : undefined;
};
const institutionRows = rows => {
  const find = pattern => rows?.find(row => pattern.test(row.name))?.net;
  const dealers = (rows || []).filter(row => /^自營商\(/.test(row.name)).reduce((sum, row) => sum + row.net, 0);
  const total = find(/^(?:三大法人)?合計/);
  return { 外資: flow(find(/^外資及陸資合計/) ?? find(/^外資及陸資\(不含/)), 投信: flow(find(/^投信/)),
    自營商: flow(find(/^自營商合計/) ?? (dealers || undefined)), 三大法人合計: flow(total) };
};

export function guideFacts(data, { f, taiex, dataDate, snapshot, nightTradingDay, earlierNight, fuel, intraday }) {
  const history = f.taiexHistory || [];
  const values = history.map(row => row.value).filter(Number.isFinite);
  const recent = values.slice(-21, -1);
  const avgValue = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : NaN;
  const closes = history.map(row => row.close).filter(Number.isFinite);
  const high = Math.max(...closes);
  const low = Math.min(...closes);
  const tpex = f.tpexHistory?.at(-1);
  const breadth = f.stockBreadth ?? f.stocks?.breadth;
  const day = f.futures?.day;
  const night = f.futures?.night;
  const crude = data.energy?.crude || [];
  const commodities = commodityRows(data.energy ?? {});
  const steelScrap = data.energy?.daily?.steelScrap?.data;
  const recycle = data.energy?.daily?.recyclePrices?.data;
  const scrapIndexes = data.energy?.daily?.scrapIndexes?.data;
  const comparable = latestGroups.filter(group => Number.isFinite(group.average));
  const groupDate = comparable.map(group => group.date).sort().at(-1);
  const news = Object.entries(data.news?.categories || {}).filter(([category]) => category !== AI_EXCLUDED_NEWS).map(([category, items]) => ({
    分類: category,
    標題: items.slice(0, 5).map(item => {
      const summary = String(item.summary || '').replace(/^（[^）]*）/, '').trim().slice(0, 70);
      return summary ? `${item.title}｜${summary}` : item.title;
    }),
  }));
  return {
    時段: intraday ? '盤中（09:00–13:30）' : '盤後', 收盤基準日: dataDate,
    大盤: taiex && {
      日期: taiex.date, 加權指數: taiex.close, 漲跌: move(taiex.change, '點'), 漲跌幅: `${pct(taiex.change, taiex.close)}%`,
      成交金額: Number.isFinite(taiex.value) ? `${fmt(taiex.value / 1e8, 0)} 億元` : undefined,
      成交量對近20日均量: Number.isFinite(avgValue) && taiex.value ? `${round(taiex.value / avgValue)} 倍` : undefined,
      近5個交易日累計: `${seriesChange(history, 'close', 5)}%`, 近20個交易日累計: `${seriesChange(history, 'close', 20)}%`,
      [`近${closes.length}個交易日區間`]: closes.length ? `${fmt(low)}–${fmt(high)}，目前距高點 ${round((taiex.close - high) / high * 100)}%` : undefined,
      櫃買指數: tpex && { 日期: tpex.date, 收盤: tpex.close, 漲跌: move(tpex.change, '點'), 漲跌幅: `${pct(tpex.change, tpex.close)}%` },
    },
    盤中快照: snapshot?.price ? { 價格: snapshot.price, 時間: snapshot.time, 來源: f.intraday?.source } : undefined,
    漲跌家數: breadth && {
      日期: breadth.date ?? f.stocks?.date, 上漲: breadth.up, 下跌: breadth.down, 平盤: breadth.flat,
      漲停: breadth.limitUp, 跌停: breadth.limitDown,
      上漲家數占比: breadth.up + breadth.down ? `${round(breadth.up / (breadth.up + breadth.down + (breadth.flat || 0)) * 100, 1)}%` : undefined,
    },
    上市三大法人: f.institutional && { 日期: f.institutional.date, ...institutionRows(f.institutional.rows) },
    上櫃三大法人: f.otcInstitutional && { 日期: f.otcInstitutional.date, ...institutionRows(f.otcInstitutional.rows) },
    融資融券: f.margin && {
      日期: f.margin.date, 融資餘額: `${fmt(f.margin.marginLots, 0)} 張`, 融資: lots(f.margin.marginChange),
      融資金額: Number.isFinite(f.margin.marginAmount) ? `${fmt(yi(f.margin.marginAmount), 0)} 億元（${lots(yi(f.margin.marginAmountChange), '億元')}）` : undefined,
      融券餘額: `${fmt(f.margin.shortLots, 0)} 張`, 融券: lots(f.margin.shortChange),
      券資比: f.margin.marginLots ? `${round(f.margin.shortLots / f.margin.marginLots * 100)}%` : undefined,
    },
    台指期: {
      日盤: day && { 日期: day.date, 收盤: day.last, 漲跌: move(day.change, '點', 0) },
      夜盤: night && { 歸屬日: nightTradingDay, 說明: earlierNight ? '前期夜盤，非最新交易日' : '該歸屬日日盤前的夜盤', 收盤: night.last, 漲跌: move(night.change, '點', 0) },
      期現貨價差: day && taiex && day.date === taiex.date ? `${day.last - taiex.close >= 0 ? '正價差' : '逆價差'} ${fmt(Math.abs(day.last - taiex.close), 0)} 點` : undefined,
    },
    外資期貨: f.foreignFutures && {
      日期: f.foreignFutures.date,
      淨未平倉: `${f.foreignFutures.netOI >= 0 ? '淨多單' : '淨空單'} ${fmt(Math.abs(f.foreignFutures.netOI), 0)} 口`,
      當日交易: `${f.foreignFutures.netTrading >= 0 ? '淨買進' : '淨賣出'} ${fmt(Math.abs(f.foreignFutures.netTrading), 0)} 口`,
    },
    選擇權: f.putCall && { 日期: f.putCall.date, 成交量賣權買權比: `${f.putCall.volumeRatio}%`, 未平倉賣權買權比: `${f.putCall.oiRatio}%` },
    匯率: f.fx && { 美元兌台幣: round(f.fx.usdTwd, 3), 日圓兌台幣: round(f.fx.jpyTwd, 4), 人民幣兌台幣: round(f.fx.cnyTwd, 3), 更新: f.fx.updated },
    五組對照: groupDate && {
      日期: groupDate,
      各組: comparable.filter(group => group.date === groupDate).map(group => ({
        組別: group.title, 觀察重點: group.indicator, 解讀方式: group.focus,
        平均漲跌幅: `${round(group.average)}%`, 盤別: group.useSnapshots ? '盤中快照' : '收盤',
        個股: group.quotes.filter(quote => quote.date === groupDate && Number.isFinite(quote.price)).map(quote => {
          const name = quote.s?.name || quote.api?.name || quote.i?.name || quote.code;
          return `${name} ${quote.price}（${pct(quote.change, quote.price) >= 0 ? '漲' : '跌'} ${Math.abs(pct(quote.change, quote.price) ?? 0)}%）${[7, 30].map(days => {
            const trend = priceTrend(quote.history, days);
            return trend ? `，近${days}天${trend.percent >= 0 ? '漲' : '跌'} ${round(Math.abs(trend.percent))}%` : '';
          }).join('')}`;
        }),
      })),
    },
    能源原物料: {
      原油: crude.at(-1) && {
        ...Object.fromEntries([['wti', 'WTI'], ['brent', '布蘭特'], ['dubai', '杜拜']].map(([key, name]) => {
          const latest = latestCrude(crude, key);
          return [name, latest && `${latest[key]} 美元（${marketDay(latest.date)}）`];
        })),
        WTI近20個交易日變化: `${seriesChange(crude, 'wti', 20)}%`,
        布蘭特近5個交易日變化: `${seriesChange(crude, 'brent', 5)}%`,
      },
      [commodities.monthly ? '國際商品月均價比去年同月' : '國際期貨近20日變化']: Object.fromEntries(commodities.items.map(({ name, rows }) =>
        [commodities.monthly ? `${name}（${scrapMonth(rows.at(-1).date)}）` : name, `${seriesChange(rows, 'close', commodities.monthly ? 12 : Math.min(20, rows.length - 1))}%`])),
      中油牌價: (data.energy?.cpc || []).map(item => `${item.name} ${item.price} 元${item.effective ? `（${item.effective} 生效）` : ''}`),
      台電備轉容量率: data.energy?.taipower && `${data.energy.taipower.reserveRate}%（燈號 ${data.energy.taipower.indicator}；台電燈號 G 綠＝供電充裕（10% 以上）、Y 黃＝供電吃緊（6%–10%）、O 橘＝供電警戒（6% 以下））`,
      回收原料: (steelScrap || scrapIndexes || recycle) && {
        台灣回收牌價: recycle && Object.entries(recycle.prices).map(([name, price]) =>
          `${RECYCLE_ITEMS[name]} ${price} 元／公斤（${recycle.date}${recycleChange(recycle, name) ? `，較前次${move(recycleChange(recycle, name), '元', 1)}` : ''}）`),
        豐興廢鋼收購價: steelScrap && `${fmt(steelScrap.value, 0)} 元／噸（${steelScrap.date} 每週盤價，較前次${steelScrap.change ? move(steelScrap.change, '元', 0) : '平盤'}）`,
        美國廢料物價指數: Object.entries(SCRAP_SERIES).flatMap(([id, name]) => {
          const item = scrapIndexes?.[id];
          return item ? [`${name} ${scrapMonth(item.date)}：月增率 ${round(item.monthly, 1)}%、年增率 ${round(item.yearly, 1)}%`] : [];
        }),
        說明: '景氣輔助指標。牌價是大豐環保當日參考價；指數是美國每月資料，不是台灣回收價',
      },
      燃料提醒: fuel && `95 無鉛 ${fuel.price} 元`,
    },
    新聞: news,
  };
}

export function cancelGuide() {
  pendingGuide?.abort();
}

function readGuideCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(GUIDE_CACHE_KEY));
    if (saved) guideCache = saved;
  } catch { /* 受限的瀏覽器仍可在這個分頁沿用導讀。 */ }
  return guideCache;
}

function saveGuideCache(value) {
  guideCache = value;
  try { localStorage.setItem(GUIDE_CACHE_KEY, JSON.stringify(value)); }
  catch { /* 受限的瀏覽器只保留分頁內的導讀。 */ }
}

export function renderSavedGuide(els, ifNew = false) {
  const { result } = readGuideCache();
  if (result?.text?.trim()) {
    if (!ifNew || els.guideBody.dataset.generatedAt !== String(result.generatedAt)) displayGuide(els, result, true);
    return true;
  }
  return false;
}
const upWords = '淨買超|買超|收漲|上漲|走升|升值|增加|漲(?!停)|[+▲]';
const downWords = '淨賣超|賣超|收跌|下跌|走低|貶值|減少|減碼|跌(?!停)|[-−▼]';
const quantity = '[\\d,]+(?:\\.\\d+)?(?:[ \\t]*(?:個百分點|億元|億|美元|台幣|點|元|家|檔|口|張|%|％))?';
const directionValue = new RegExp(`(${upWords}|${downWords})[ \\t]*(?:約[ \\t]*)?(${quantity})`, 'g');
const upward = new RegExp(`^(?:${upWords})$`);
const directionBefore = new RegExp(`(${upWords}|${downWords})[ \\t]*(?:約[ \\t]*)?$`);

function styleHighlights(root) {
  // 以標記內的方向字詞為準，模型給錯 class 時也會依「買超／賣超」等字樣改正顏色。
  for (const mark of root.querySelectorAll('mark')) {
    const value = mark.textContent.trim();
    const before = mark.previousSibling?.nodeType === Node.TEXT_NODE ? mark.previousSibling.textContent : '';
    const word = [...value.matchAll(directionValue)][0]?.[1] ?? (/^\d/.test(value) ? before.match(directionBefore)?.[1] : null);
    if (word) mark.className = upward.test(word) ? 'up' : 'down';
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    if (!walker.currentNode.parentElement.closest('mark')) nodes.push(walker.currentNode);
  }
  for (const node of nodes) {
    const text = node.textContent;
    const matches = [...text.matchAll(directionValue)];
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment();
    let offset = 0;
    for (const match of matches) {
      // 日期內的連字號與股票代號相鄰的符號不代表下跌。
      if (/[\d]/.test(text[match.index - 1] ?? '') && /^[+\-−]/.test(match[1])) continue;
      const mark = document.createElement('mark');
      mark.className = upward.test(match[1]) ? 'up' : 'down';
      mark.textContent = match[0];
      fragment.append(text.slice(offset, match.index), mark);
      offset = match.index + match[0].length;
    }
    if (offset) {
      fragment.append(text.slice(offset));
      node.replaceWith(fragment);
    }
  }
}

function updateComparisonVisibility(els) {
  els.guideComparison.hidden = !els.guideGroups.childElementCount && !els.guideGroupSummary.childElementCount;
}

export function renderGuideComparison(groups, els) {
  latestGroups = groups;
  const dated = groups.filter(({ date, average }) => date && Number.isFinite(average));
  const date = dated.map(group => group.date).sort().at(-1);
  const latest = dated.filter(group => group.date === date);
  const useSnapshots = !latest.some(group => !group.useSnapshots);
  const comparable = latest.filter(group => group.useSnapshots === useSnapshots);
  const values = comparable.map(group => group.average);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
  els.guideComparisonMeta.innerHTML = date ? `組${useSnapshots ? '快照' : '收盤'}平均漲跌幅 ${dataAgeBadge(date)}` : '';
  els.guideGroups.innerHTML = date ? groups.map(({ id, title }) => {
    const value = comparable.find(group => group.id === id)?.average;
    const direction = cls(value);
    const rank = max > min && (value === max ? '最強' : value === min ? '最弱' : '');
    const bar = value ? `<span class="${direction}" style="--bar-width:${Math.abs(value) / scale * 50}%"></span>` : '';
    return `<li class="guide-group-row"><span class="guide-group-name">${esc(title)}${rank ? ` <small class="${value === max ? 'up' : 'down'}">${rank}</small>` : ''}</span>
      <span class="guide-group-track" aria-hidden="true">${bar}</span>
      <strong class="${direction}">${value == null ? '<span title="缺少可比較的同日資料">—</span>' : `${signed(value, 2)}%`}</strong></li>`;
  }).join('') : '';
  updateComparisonVisibility(els);
}

export function renderGuideContext(data, els) {
  const intraday = isIntraday();
  els.guideTitle.textContent = intraday ? '午間重點' : '每日導讀';
  const f = data.finance || {};
  const taiex = f.taiexHistory?.at(-1);
  const dataDate = taiex?.date || f.stocks?.date || '未知';
  const cashDay = latestCashDay(f);
  const today = marketDay(new Date());
  const indexSnapshot = f.intraday?.items?.t00;
  const snapshot = intraday && marketDay(indexSnapshot?.date || indexSnapshot?.time) === today ? indexSnapshot : null;
  els.guideDate.innerHTML = dataDate === '未知' ? '' : `${taiex?.date ? '加權收盤' : '個股收盤'} ${marketDateBadge(dataDate, cashDay)}${snapshot?.price ? '＋盤中快照' : ''}`;
  const night = f.futures?.night;
  const nightTradingDay = marketDay(night?.date);
  const earlierNight = Boolean(nightTradingDay && cashDay && nightTradingDay < cashDay);
  const prior = night?.last - night?.change;
  els.guideNight.innerHTML = Number.isFinite(night?.last) ? `<p class="guide-night"><strong>已公布夜盤</strong> ${marketDateBadge(nightTradingDay, cashDay, { prefix: '歸屬日 ' })} 台指期 ${fmt(night.last)}
    ${Number.isFinite(night.change) ? `<b class="${cls(night.change)}">${marketDirectionIcon(night.change)}${signed(night.change)}${prior > 0 ? `（${signed(night.change / prior * 100)}%）` : ''}</b>` : ''}
    ${nightTradingDay ? '<span class="muted">・該交易日日盤前的夜盤</span>' : '<span class="muted">・歸屬日未提供</span>'}</p>` : '';
  const fuel = data.energy?.cpc?.find(item => item.name === '95無鉛汽油');
  els.guideReminder.innerHTML = Number.isFinite(fuel?.price) ? `<p class="guide-alert"><strong>提醒</strong> 中油 95 無鉛汽油每公升 ${fmt(fuel.price)} 元${fuel.effective ? `（${esc(fuel.effective)} 生效）` : ''}。</p>` : '';
  return { intraday, f, taiex, dataDate, cashDay, today, snapshot, nightTradingDay, earlierNight, fuel };
}

export function buildGuidePrompt(facts, intraday) {
  const summary = JSON.stringify(facts);
  const sectionGuide = intraday
    ? '用三個 h3 標題分段：盤中資訊（加權指數與個股盤中快照；沒有快照就直接說明）、五組對照、最近交易日收盤回顧（漲跌家數、法人、融資與期貨等已公布數據）。'
    : '用六個 h3 標題分段，依序為：市場溫度、法人與融資、期貨氣氛、五組對照、能源原物料、新聞與生活。';
  return `你是台灣個人情勢儀表板的導讀員，讀者是關心台股、物價與生活的一般上班族，懂基本概念但不是專業交易員。` +
    `用繁體中文、白話但專業的語氣（不用網路梗）寫一份「深入淺出」的導讀：讓讀者看完知道今天發生什麼、這些數字代表什麼、和最近相比算不算特別。\n\n` +
    `【格式】\n` +
    `1. 第一行用 Markdown 的 # 寫一句結論（30 字內），點出今天最重要的一件事。\n` +
    `2. 接著寫一段 2–3 句的總覽（不加標題），把各面向串成一個故事，例如大盤、法人與期貨是否指向同一方向，哪裡出現分歧。\n` +
    `3. ${sectionGuide}標題寫成 <h3>標題</h3>。\n` +
    `4. 每段 3–4 句，依序寫：(a) 關鍵數字；(b) 白話解讀，說明這個數字為什麼重要，首次出現的術語用一句括號解釋（例如融資＝投資人借錢買股、逆價差＝期貨比現貨便宜、外資期貨淨空單、賣權買權比、券資比、備轉容量率燈號）；(c) 和資料中的近 5 日、近 20 日、均量或區間比較，說明是否異常；沒有比較基準的項目就省略比較，不要寫「資料未提供」「不能據此判定」這類說明。\n` +
    `5. 五組對照段：點名最強與最弱的組別和代表個股，有近 7 天與近 30 天漲跌時，說明當日走勢是延續還是反轉，並用該組的「觀察重點／解讀方式」說明這代表哪一塊經濟在動。\n` +
    `6. 新聞與生活段：從新聞挑 2–3 則和錢、物價、產業或日常生活最相關的，各用一句說明可能的影響面；八卦、一般社會案件，以及只是重述當日盤勢的新聞都略過，也不要評論新聞與資料之間的數字差異。\n` +
    `7. 全文約 900–1300 個中文字。直接輸出正文，不使用程式碼區塊。\n\n` +
    `【標記】用 <mark class="up">上漲、買超、增加的重點</mark>、<mark class="down">下跌、賣超、減少的重點</mark>、<mark>中性數字或提醒</mark>。每個標記是短詞並包含數字與單位，每段 2–4 個，不要整句標記。\n\n` +
    `【正確性】\n` +
    `- 只用下方資料，不補充資料以外的數字或事件。資料已換算好單位並寫好「買超／賣超」「上漲／下跌」「增加／減少」「淨多單／淨空單」等方向，引用時照抄方向字詞，不可自行改寫或反轉。\n` +
    `- 各項資料的日期不同時要寫明日期，不要合計不同交易日的數字；融資融券常晚一天公布。原油日期較舊時要說明是幾月幾日的資料。\n` +
    `- 期貨夜盤的「歸屬日」指該交易日日盤前的夜盤，引用時寫明歸屬日；標示為前期夜盤時要明說。不要把收盤漲跌家數當成盤中資料。\n` +
    `- 不給投資建議、不預測漲跌、不使用「建議買進／賣出」「可望反彈」這類說法；可以說明「市場通常怎麼解讀」這類數字。\n\n` +
    `資料：${summary}`;
}

function showCooldown(els, force) {
  if (renderSavedGuide(els)) {
    if (force) els.guideMeta.append('・另一個分頁正在更新');
    return;
  }
  els.guideMeta.textContent = '';
  els.guideBody.textContent = '10 分鐘內已嘗試更新導讀，請稍後再開啟。';
}

export async function renderGuide(data, els, { onlyIfEmpty = false, force = false } = {}) {
  const settings = loadSettings();
  if (!settings.guideEnabled || (pendingGuide && !pendingGuide.signal.aborted)) return;
  const controller = new AbortController();
  pendingGuide = controller;
  els.guideRerun.setAttribute('aria-busy', 'true');
  const { signal } = controller;
  const generate = () => generateGuide(data, els, settings, { onlyIfEmpty, force }, signal);
  try {
    if (navigator.locks) {
      await navigator.locks.request(GUIDE_CACHE_KEY, { ifAvailable: true }, lock => {
        if (!signal.aborted) return lock ? generate() : showCooldown(els, force);
      });
    } else {
      await generate();
    }
  } finally {
    if (pendingGuide === controller) pendingGuide = null;
    els.guideRerun.setAttribute('aria-busy', String(Boolean(pendingGuide)));
  }
}

async function generateGuide(data, els, { provider, profiles }, { onlyIfEmpty, force }, signal) {
  const cached = readGuideCache();
  if (onlyIfEmpty && cached.result) return;
  // 使用者主動重跑時略過冷卻時間，先還原標題列以清掉上次的狀態文字。
  if (force) renderSavedGuide(els);
  if (!force && Date.now() - cached.attemptedAt < guideCooldown) {
    showCooldown(els);
    return;
  }
  const { intraday, f, taiex, dataDate, snapshot, nightTradingDay, earlierNight, fuel } = renderGuideContext(data, els);
  const config = AI_PROVIDERS[provider];
  const { endpoint, apiKey, model: selectedModel, workspaceId } = profiles[provider] ?? {};
  const model = selectedModel || (config ?? AI_PROVIDERS.openai).models[0].id;
  let local = false;
  if (config && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    local = await fetch('api/guide', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) })
      .then(async response => {
        if (!response.ok) return false;
        const { providers, envFileProviders } = await response.json();
        return (apiKey ? envFileProviders : providers)?.includes(provider) === true;
      })
      .catch(() => false);
  }
  if (signal.aborted || !loadSettings().guideEnabled) return;
  if (!apiKey && !local) {
    if (renderSavedGuide(els)) {
      if (force) els.guideMeta.append('・請到「設定」填入 API key');
      return;
    }
    els.guideBody.innerHTML = '<p class="muted">請到「設定」填入 API key。本機預覽也能使用環境變數檔的金鑰。</p>';
    return;
  }
  const prompt = buildGuidePrompt(guideFacts(data, { f, taiex, dataDate, snapshot, nightTradingDay, earlierNight, fuel, intraday }), intraday);
  try {
    const request = local
      ? { endpoint: 'api/guide', headers: { 'Content-Type': 'application/json' }, body: { provider, model, prompt } }
      : guideRequest(provider, { apiKey, endpoint, model, prompt, workspaceId, browser: true });
    // 各分頁共用請求時間。關頁中斷或 API 失敗也計入冷卻時間。
    const previous = readGuideCache();
    if (!force && Date.now() - previous.attemptedAt < guideCooldown) {
      showCooldown(els);
      return;
    }
    const attemptedAt = Date.now();
    saveGuideCache({ ...previous, attemptedAt });
    if (previous.result) els.guideMeta.append('・更新中…');
    else els.guideBody.innerHTML = '<p class="muted">導讀產生中…</p>';
    const response = await fetch(request.endpoint, {
      method: 'POST', headers: request.headers, redirect: 'error',
      body: JSON.stringify(request.body), signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
    });
    if (!response.ok) throw new Error(`API 回應 ${response.status}`);
    const payload = await response.json();
    if (signal.aborted || !loadSettings().guideEnabled) return;
    const { text, finishReason } = local ? payload : guideResult(provider, payload);
    if (finishReason === 'length') throw new Error('導讀未完整產生');
    if (typeof text !== 'string' || !text.trim()) throw new Error('API 未回傳導讀內容');
    const crudeDate = marketDay(latestCrude(data.energy?.crude, 'wti')?.date ?? data.energy?.crude?.at(-1)?.date);
    const result = { text, generatedAt: Date.now(), dataDate: marketDay(dataDate), intraday,
      crudeDate, fromEnvFile: local && payload.fromEnvFile === true,
      sectionDates: {
        市場溫度: [marketDay(f.stockBreadth?.date ?? f.stocks?.date)],
        法人與融資: [marketDay(f.institutional?.date), marketDay(f.otcInstitutional?.date)],
        期貨氣氛: [nightTradingDay],
        能源原物料: [crudeDate],
        新聞與生活: [marketDay(data.news?.fetchedAt)],
      },
    };
    saveGuideCache({ attemptedAt, result });
    displayGuide(els, result);
  } catch (e) {
    if (signal.aborted || !loadSettings().guideEnabled) return;
    if (renderSavedGuide(els)) {
      els.guideMeta.append(`・本次更新失敗（${e.message}）`);
      return;
    }
    const hint = local ? '請確認本機環境變數檔的金鑰與模型權限。' :
      provider === 'claude' && e.message === 'API 回應 401' ? '請確認 Claude 金鑰、Workspace ID 及瀏覽器存取權限。若組織限制瀏覽器存取，可用本機環境變數檔。' :
        '請確認設定中的端點、金鑰與模型。';
    els.guideBody.innerHTML = `<p class="muted">導讀產生失敗：${esc(e.message)}。${hint}</p>`;
  }
}

function displayGuide(els, { text, generatedAt, dataDate, intraday, crudeDate, fromEnvFile, sectionDates }, cached = false) {
  const timestamp = new Date(generatedAt).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }).slice(5, 16).replace('-', '/');
  const date = dataDate ? `・文中收盤基準 ${dataDate.replaceAll('-', '/')}` : '';
  const meta = `AI 導讀・${cached ? '沿用' : '產生'} ${timestamp}${date}・${intraday ? '盤中版' : '收盤版'}`;
  const badge = apiSourceBadge('AI 服務', '導讀', { fromEnvFile: fromEnvFile === true });
  els.guideMeta.innerHTML = `${esc(meta)} ${badge}`;
  els.guideBody.dataset.generatedAt = String(generatedAt);
  // 先跳脫內容，再還原白名單標籤與模型常用的重點標記。
  const formatted = esc(text.trim().replace(/^```(?:html|markdown)?\s*\r?\n|\r?\n```$/gi, ''))
    .replace(/&lt;(mark|span)\s+class\s*=\s*(&quot;|&#39;)\s*(?:(?:mark\s+)?(up|down)|mark)\s*\2\s*&gt;([\s\S]*?)&lt;\/\1\s*&gt;/gi,
      (_, tag, quote, direction, content) => direction ? `<mark class="${direction.toLowerCase()}">${content}</mark>` : `<mark>${content}</mark>`)
    .replace(/&lt;(\/?)(mark|h3|p|br)&gt;/gi, '<$1$2>')
    .replace(/^#{2,6}[ \t]+(.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<mark>$1</mark>');
  const headline = /^#[ \t]+(.+)$/m;
  els.guideHeadline.innerHTML = formatted.match(headline)?.[1] ?? '';
  const paragraphs = value => value.trim().split(/\n{2,}/).filter(Boolean)
    .map(p => p.startsWith('<p>') ? p : `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  const sections = formatted.replace(headline, '').split('<h3>');
  const intro = paragraphs(sections.shift());
  const comparison = [];
  const sectionHtml = sections.flatMap(section => {
    const headingEnd = section.indexOf('</h3>');
    if (headingEnd === -1) return [`<section>${paragraphs(section)}</section>`];
    const heading = section.slice(0, headingEnd).trim();
    const body = paragraphs(section.slice(headingEnd + 5));
    if (/五組(?:對照|比較)/.test(heading)) {
      comparison.push(body);
      return [];
    }
    const labels = Object.hasOwn(sectionDateLabels, heading) ? sectionDateLabels[heading] : [];
    const dates = sectionDates?.[heading] ?? (heading === '能源原物料' ? [crudeDate] : []);
    const datesHtml = labels.map((label, index) => dataAgeBadge(dates[index], label)).filter(Boolean).join(' ');
    return [`<section><h3>${heading}${datesHtml ? ` ${datesHtml}` : ''}</h3>${body}</section>`];
  }).join('');
  els.guideGroupSummary.innerHTML = comparison.join('');
  updateComparisonVisibility(els);
  els.guideBody.innerHTML = intro + (sectionHtml ? `<div class="guide-sections">${sectionHtml}</div>` : '')
    + '<p class="guide-footnote muted">只解釋數字代表什麼，不構成投資建議，也不預測漲跌。</p>';
  styleHighlights(els.guideHeadline);
  styleHighlights(els.guideGroupSummary);
  styleHighlights(els.guideBody);
  const energy = [...els.guideBody.querySelectorAll('.guide-sections section > h3')]
    .find(heading => /能源|原物料/.test(heading.textContent))?.parentElement;
  els.energyAi.hidden = !energy;
  if (energy) {
    els.energyAiMeta.innerHTML = `產生 ${timestamp} ${dataAgeBadge(crudeDate, '原油至 ')} ${badge}`;
    els.energyAiBody.replaceChildren(...[...energy.children].slice(1).map(content => content.cloneNode(true)));
  }
}
