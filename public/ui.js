import { houseDetails, localDay, questions, concerns, outcomeLabels, qualityLabels, warning } from './domain.js';
import { reportDay, previousOf } from './archive.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const paths = {
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z',
  dash: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  camera: 'M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1 M16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0',
  report: 'M5 2h10l4 4v16H5z M14 2v6h5 M9 12h6 M9 16h5',
  profile: 'M16 8a4 4 0 1 0-8 0 4 4 0 0 0 8 0M4 21a8 7 0 1 1 16 0',
  add: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18', check: 'm4 12 5 5L20 6',
  back: 'm14 6-6 6 6 6', next: 'm10 6 6 6-6 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 15v2',
  scan: 'M3 9V4a1 1 0 0 1 1-1h5 M15 3h5a1 1 0 0 1 1 1v5M21 15v5a1 1 0 0 1-1 1h-5M9 21H4a1 1 0 0 1-1-1v-5M2 12h20',
  history: 'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l4 2',
  folder: 'M2 6a2 2 0 0 1 2-2h6l3 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20',
  edit: 'm14 5 5 5M4 20l5-1L21 7l-4-4L5 15z',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 15h3',
  compare: 'M3 5h6v14H3zM15 5h6v14h-6zM12 2v20',
  info: 'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M12 11v5m0-9v.3',
  alert: 'M12 3 1.7 21H22L12 3z M12 10v4m0 3v.2',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  export: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  print: 'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1',
  cloud: 'M7 19a5 5 0 0 1-1-9.9A7.5 7.5 0 0 1 20 11a4.2 4.2 0 0 1-2 8H7',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  eye: 'M2 12Q12-3 22 12 12 27 2 12 M15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  picture: 'M3 4h18v16H3z M3 17l6-6 5 5 3-3 4 4 M16 9h.2',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  pin: 'M12 22s8-7 8-13A8 8 0 1 0 4 9c0 6 8 13 8 13zM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
};
export const icon = (name, size = 20) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
export const btn = (text, action, glyph, cls = 'outline', attr = '') =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${attr}>${glyph ? icon(glyph, 18) : ''}${esc(text)}</button>`;
export const link = (text, href, glyph, cls = 'link') =>
  `<a href="#${href}" class="btn ${cls}">${glyph ? icon(glyph, 18) : ''}${esc(text)}</a>`;
export const back = (label, href) => link(label, href, 'back', 'link back');
export const add = (label = '新建档案', cls = 'primary') => btn(label, 'add-house', 'add', cls);
export const options = (list, value) => list.map(item =>
  `<option${item === value ? ' selected' : ''}>${esc(item)}</option>`).join('');
export const head = (title, description = '', tools = '') => `<div class="heading">
  <div><h1>${esc(title)}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div>${tools}</div>`;
export const rowHead = (title, tools = '') => `<div class="rowhead"><h2>${esc(title)}</h2>${tools}</div>`;
export const actions = (...items) => `<div class="actions">${items.join('')}</div>`;
export const human = d => d ? d.slice(0, 10).replaceAll('-', '.') : '未填写';
export const date = value => new Date(value).toLocaleString('zh-CN', {year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
export const titleOf = r => (r.spot || r.house.name) + ' · ' + (r.concern || '检查记录');
export const due = r => !!r.followUp?.due && !r.followUp.done;
export const label = r => r.followUp?.done ? '已跟进' : due(r) ?
  (r.followUp.due < localDay() ? '已到期' : r.followUp.due === localDay() ? '今天跟进' : '待跟进') : '';
export const origin = r => ({
  local: '本机 AI 观察', record: '现场记录', demo: '旧版演示 · 未识别', live: '外部模型观察'
})[r.mode];
export const empty = (title, text, tools = '', glyph = 'folder') =>
  `<section class="empty surface">${icon(glyph, 36)}<h2>${esc(title)}</h2><p>${esc(text)}</p>${tools}</section>`;
export const danger = () => `<div class="urgent" role="alert">${icon('alert',24)}<div><strong>先撤离，暂停检查</strong><p>${esc(warning)}</p></div></div>`;
export const source = `<p class="source">样片来自 <a href="https://data.mendeley.com/datasets/5y9wdsg2zt/2" target="_blank" rel="noopener noreferrer">Çağlar Fırat Özgenel (2019)</a>，原图 Positive/00002.jpg，<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>。房屋与问答为示例。</p>`;
export function houseFacts(h) {
  return houseDetails(h).map(esc).join(' · ') || '房屋信息待补充';
}
export function houseLabel(r, name) {
  return name && name !== r.house.name ? name + '（检查时为“' + r.house.name + '”）' : r.house.name;
}
export function readableText(value, label) {
  const text = `<p class="description">${esc(value)}</p>`;
  return value.length > 110 || value.split('\n').length > 4 ?
    `<details class="full-description"><summary>${esc(label)}${icon('next',16)}</summary>${text}</details>` : text;
}
export const warningBox = `<div class="advice">${icon('alert')}<p>${warning}</p></div>`;
export function noteCaption(note) {
  if (!note) return '';
  const text = note.quality !== 'ok' ? qualityLabels[note.quality] +
    (note.kind === 'concrete' ? '，未运行识别' : '，仅作记录') : outcomeLabels[note.outcome];
  return `<span class="caption ${note.outcome === 'signal' ? 'marked' : ''}">${esc(text)}</span>`;
}
export function reportRow(r, home = true, name) {
  return `<a class="item" href="#report/${r.id}"><span class="symbol">${icon('report', 22)}</span>
    <span class="grow"><b>${esc(titleOf(r))}</b><small>${home && (r.spot || (name && name !== r.house.name)) ? esc(houseLabel(r,name)) + ' · ' : ''}${human(reportDay(r))} 观察 · ${origin(r)}${due(r) ? ' · ' + human(r.followUp.due) + ' 跟进' : ''}</small></span>
    ${label(r) ? `<span class="tag ${due(r) ? 'warm' : ''}">${label(r)}</span>` : ''}${icon('next', 17)}</a>`;
}
export function homeRow(h, reports, draft, choosing = false) {
  const rows = reports.filter(r => r.houseId === h.id);
  return `<div class="item home-row"><a href="#${choosing ? 'inspect' : 'house'}/${h.id}" class="grow rowlink">
    <span class="symbol">${icon('home', 23)}</span><span class="grow"><b>${esc(h.name)}</b>
    <small>${houseFacts(h)}</small></span></a><span class="count">${rows.length} 份报告</span>
    ${link(draft ? '继续草稿' : '发起检查', 'inspect/' + h.id, null, 'outline small')}</div>`;
}
export function qa(r) {
  const list = [...questions];
  if (r.concern) list.push({ key: 'detail', label: concerns[r.concern][0] });
  if (r.answers.urgency) list.unshift({ key: 'urgency', label: '紧急迹象' });
  return `<dl class="pairs">${list.map(q => `<div><dt>${q.label}</dt><dd>${esc(r.answers[q.key])}</dd></div>`).join('')}</dl>`;
}
export function compareLink(r, reports) {
  const other = previousOf(r, reports);
  const same = other && r.spot && r.spot === other.spot && r.concern === other.concern;
  return other ? link(same ? '对照上次' : '选择对照', 'compare/' + r.id + '/' + other.id, 'compare', 'outline') : '';
}
