// 農曆只跟系統拿數字，干支、月份與日期對照為中文。
// （部分手機 Intl 中文曆法名稱不全，會回傳拼音代碼，故不用 Intl 名稱）
import { taipeiNow } from './util.js';

const STEMS = '甲乙丙丁戊己庚辛壬癸', BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
const LUNAR_MONTHS = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '臘月'];
const LUNAR_DAYS = ['初一','初二','初三','初四','初五','初六','初七','初八','初九','初十',
  '十一','十二','十三','十四','十五','十六','十七','十八','十九','二十',
  '廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十'];
const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
// 節氣約略日期（月/日），僅供顯示當日節氣，±1 天誤差
const SOLAR_TERMS = [[1,5,'小寒'],[1,20,'大寒'],[2,4,'立春'],[2,19,'雨水'],[3,5,'驚蟄'],[3,20,'春分'],
  [4,4,'清明'],[4,20,'穀雨'],[5,5,'立夏'],[5,21,'小滿'],[6,5,'芒種'],[6,21,'夏至'],[7,7,'小暑'],[7,22,'大暑'],
  [8,7,'立秋'],[8,23,'處暑'],[9,7,'白露'],[9,23,'秋分'],[10,8,'寒露'],[10,23,'霜降'],[11,7,'立冬'],[11,22,'小雪'],
  [12,7,'大雪'],[12,21,'冬至']];

export function lunarText(date) {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-chinese', { year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(date);
    const get = t => parts.find(p => p.type === t)?.value;
    // en 格式 month 可能是 "11" 或閏月 "11bis"；year 為干支序年（relatedYear）
    const relatedYear = +get('relatedYear') || +get('year');
    const monthRaw = String(get('month') || '');
    const leap = /bis/i.test(monthRaw);
    const month = parseInt(monthRaw, 10), day = parseInt(get('day'), 10);
    if (!relatedYear || !month || !day) return '';
    const gz = STEMS[(relatedYear - 4) % 10] + BRANCHES[(relatedYear - 4) % 12];
    return `農曆 ${gz}年${leap ? '閏' : ''}${LUNAR_MONTHS[month - 1]}${LUNAR_DAYS[day - 1]}`;
  } catch { return ''; }
}

export function renderCalendar(el) {
  const now = taipeiNow();
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const term = SOLAR_TERMS.find(([tm, td]) => tm === m + 1 && td === d)?.[2];
  const firstDow = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const isoDate = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  let mini = '日一二三四五六'.split('').map(w => `<span>${w}</span>`).join('');
  mini += '<span></span>'.repeat(firstDow);
  for (let i = 1; i <= daysInMonth; i++) mini += `<span${i === d ? ' class="today" aria-current="date"' : ''}>${i}</span>`;
  el.innerHTML = `
    <div class="cal-top"><span>${y} 年 ${m + 1} 月</span><small>民國 ${y - 1911} 年</small></div>
    <div class="cal-today">
      <time class="cal-day" datetime="${isoDate}">${d}</time>
      <div class="cal-weekday">${WEEKDAYS[now.getDay()]}</div>
      <div class="cal-lunar">${lunarText(now)}</div>
      ${term ? `<div class="muted">今日${term}</div>` : ''}
    </div>
    <div class="cal-mini">${mini}</div>`;
}
