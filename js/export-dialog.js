// 匯出對話框：選擇格式與分類後複製或下載。
import { buildExport, toBriefing, toCsv, toJson, toTsv } from './export-data.mjs';

const $ = id => document.getElementById(id);
const dialog = $('exportDialog');
const form = $('exportForm');
const sectionList = $('exportSections');
const preview = $('exportPreview');
const status = $('exportStatus');
const actions = [$('exportCopy'), $('exportDownload')];
const FORMATS = {
  briefing: { file: toBriefing, extension: 'txt', type: 'text/plain', copied: '已複製，貼到 ChatGPT 等 AI 服務即可。' },
  csv: { file: toCsv, copy: toTsv, extension: 'csv', type: 'text/csv', copied: '已複製，在 Excel 選一個儲存格貼上就會自動分欄。' },
  json: { file: toJson, extension: 'json', type: 'application/json', copied: '已複製 JSON。' },
};
let data;

const format = () => FORMATS[form.elements.exportFormat.value];
const selection = () => {
  const ids = new Set([...sectionList.querySelectorAll('input:checked')].map(input => input.value));
  return { ...data, sections: data.sections.filter(section => ids.has(section.id)) };
};

function update() {
  const chosen = selection();
  const { file, copy = file } = format();
  const empty = !chosen.sections.length;
  preview.value = empty ? '' : copy(chosen);
  $('exportSize').textContent = empty ? '' : `約 ${preview.value.length.toLocaleString('zh-TW')} 字元`;
  for (const button of actions) button.disabled = empty;
  status.textContent = empty ? '請至少選擇一個分類。' : '';
}

export function openExport(source, missingHistory) {
  const opened = data = buildExport(source);
  $('exportPending').textContent = missingHistory ? '正在補抓自行加入股票的近 30 天資料…' : '';
  missingHistory?.then(groups => {
    if (data !== opened) return;
    $('exportPending').textContent = '';
    data = buildExport({ ...source, groups });
    if (dialog.open) update();
  });
  const unchecked = new Set([...sectionList.querySelectorAll('input:not(:checked)')].map(input => input.value));
  sectionList.replaceChildren(...data.sections.map(({ id, title, rows }) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = id;
    input.disabled = !rows.length;
    input.checked = rows.length > 0 && !unchecked.has(id);
    label.append(input, title);
    return label;
  }));
  update();
  dialog.showModal();
}

async function copyPreview() {
  try {
    await navigator.clipboard.writeText(preview.value);
    return true;
  } catch {
    // 非 HTTPS 或未授權剪貼簿時，改用選取文字的方式複製。
    $('exportPreviewBox').open = true;
    preview.focus();
    preview.select();
    return document.execCommand('copy');
  }
}

form.onchange = update;
$('exportCopy').onclick = async () => {
  const { copied } = format();
  status.textContent = await copyPreview() ? copied : '瀏覽器不允許自動複製，內容已選取，請手動複製。';
};
$('exportDownload').onclick = () => {
  const { file, extension, type } = format();
  const name = `taiwanglance-${data.exportedAt.replace(/[-:]/g, '').replace(' ', '-')}.${extension}`;
  const url = URL.createObjectURL(new Blob([file(selection())], { type: `${type};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = `已下載 ${name}`;
};
