export const WATCH_GROUPS = [
  {
    id: 'exports',
    title: '外銷與 AI 引擎',
    indicator: '台灣出口動能、全球 AI 與科技資本支出',
    focus: '決定大盤指數方向與 GDP 成長主力；強勢代表外需仍在擴張。',
    symbols: [
      ['2330', '台積電'], ['2317', '鴻海'], ['2382', '廣達'],
      ['2454', '聯發科'], ['2308', '台達電'], ['3711', '日月光投控'],
    ],
  },
  {
    id: 'manufacturing',
    title: '製造業景氣循環',
    indicator: '全球終端需求、原物料報價與歐美庫存循環',
    focus: '低檔橫盤代表仍在去庫存；若放量轉強，代表一般製造業與消費全面復甦。',
    symbols: [['2303', '聯電'], ['1301', '台塑'], ['2002', '中鋼'], ['9921', '巨大']],
  },
  {
    id: 'logistics',
    title: '貿易與物流溫度',
    indicator: '實體商品出口量（海運）、電子急單與旅遊人流（空運）',
    focus: '用來驗證科技業的訂單是不是真的在出貨、拉貨力道紮不紮實。',
    symbols: [['2603', '長榮'], ['2610', '華航']],
  },
  {
    id: 'consumption',
    title: '內需消費與通膨',
    indicator: '台灣本地薪資購買力、物價轉嫁能力與大額消費意願',
    focus: '統一/超商看基本剛性需求；王品/和泰車看民眾手頭寬裕度。',
    symbols: [['1216', '統一'], ['2912', '統一超'], ['5903', '全家'], ['2727', '王品'], ['2207', '和泰車']],
  },
  {
    id: 'risk',
    title: '資金與風險偏好',
    indicator: '大盤與中型股相對強弱、資本市場熱度與防禦避險情緒',
    focus: '比較 0050 與 0051，觀察漲勢是否擴及中型股。大盤回檔時，看高股息 ETF 與中華電是否相對抗跌。',
    symbols: [
      ['0050', '元大台灣50', '外資與超大型權值基準'],
      ['0051', '元大中型100', '內資與二線龍頭溫度計'],
      ['00878', '國泰永續高股息', '防禦與存股資金指標'],
      ['2881', '富邦金', '金融與資本市場熱度'],
      ['2412', '中華電', '避險指標'],
    ],
  },
];

export const DEFAULT_WATCH_CODES = WATCH_GROUPS.flatMap(({ symbols }) => symbols.map(([code]) => code));
const defaultGroups = Object.fromEntries(WATCH_GROUPS.map(({ id, symbols }) => [id, symbols.map(([code]) => code)]));
export const defaultWatch = () => structuredClone(defaultGroups);
const normalizeCodes = codes => Array.isArray(codes)
  ? [...new Set(codes.filter(code => typeof code === 'string' && /^[0-9A-Z]{1,6}$/.test(code)))] : [];

function migrateWatch(saved) {
  const tech = normalizeCodes(saved.tech);
  const life = normalizeCodes(saved.life);
  const selected = new Set([...tech, ...life, '0051']);
  if (!selected.has('0056')) selected.add('00878');
  const watch = Object.fromEntries(Object.entries(defaultGroups).map(([group, codes]) => {
    const ordered = codes.map(code => code === '00878' && !selected.has('00878') ? '0056' : code);
    return [group, ordered.filter(code => selected.has(code))];
  }));
  const placed = new Set(Object.values(watch).flat());
  for (const [group, codes] of [['exports', tech], ['consumption', life]]) {
    for (const code of codes) {
      if (placed.has(code)) continue;
      watch[code === '0056' ? 'risk' : group].push(code);
      placed.add(code);
    }
  }
  return watch;
}

export function loadWatch() {
  try {
    const saved = JSON.parse(localStorage.getItem('tg-watch'));
    if (Array.isArray(saved?.tech) || Array.isArray(saved?.life)) return migrateWatch(saved);
    if (saved && WATCH_GROUPS.some(({ id }) => Array.isArray(saved[id]))) {
      return Object.fromEntries(WATCH_GROUPS.map(({ id }) => [
        id, Array.isArray(saved[id]) ? normalizeCodes(saved[id]) : [...defaultGroups[id]],
      ]));
    }
  } catch { /* 本機設定不可用時採用預設清單。 */ }
  return defaultWatch();
}

export const saveWatch = watch => localStorage.setItem('tg-watch', JSON.stringify(watch));
