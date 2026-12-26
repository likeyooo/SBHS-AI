import { actions, add, back, btn, compareLink, date, due, empty, esc, head, homeRow, houseFacts, houseLabel, human, icon,
  label, link, noteCaption, origin, qa, readableText, reportRow, rowHead, source, titleOf, warningBox } from './ui.js';
import { disclaimer, localDay, warning } from './domain.js';
import { sorted, reportDay } from './archive.js';
import { describeTime } from './compare.js';

const start = () => link('发起检查', 'inspect', 'camera', 'primary');
export const noHouses = () => empty('还没有房屋档案', '给房屋取个名字，就能把每次检查保存在一起。', add(), 'home');
// The outer hit area stays still while the glass and its landscape move together.
const card = (kind, contents) => `<div class="card-slot"><div class="card-plane">
  <section class="glass-card ${kind}">${contents}</section>
</div></div>`;

const quick = () => card('quick', `
  ${rowHead('照片快速观察', '<span class="hint">无需建档</span>')}
  <div class="drop" id="quick-drop">
    <span class="scan-icon">${icon('scan', 30)}</span>
    <div><strong>选一张混凝土近景</strong><p>支持 JPG、PNG、WebP，最大 20 MB</p></div>
    <div class="actions"><label class="btn primary file">${icon('picture', 18)}选择照片<input id="quick-file" type="file" accept="image/jpeg,image/png,image/webp"></label>
    ${btn('试用样片', 'quick-example', null, 'plain')}</div>
  </div>`);

function intro() {
  return card('guidance', `
    ${rowHead('检查前须知', link('使用说明', 'guide'))}
    <div class="intro-list">
    <details open><summary>${icon('camera')}怎样拍清楚疑点？${icon('next', 16)}</summary>
      <p>确保环境安全。先拍一张能看清位置的全景，再正对表面拍一张光线均匀的近景。</p></details>
    <details><summary>${icon('eye')}本机 AI 能看出什么？${icon('next',16)}</summary>
      <p>仅提示裸露混凝土选区中的疑似裂纹纹理。它会误认、漏检，不能判定房屋安全。</p></details>
    <details><summary>${icon('alert')}遇到哪些情况应立即撤离？${icon('next',16)}</summary><p>${warning}</p></details>
    </div>`);
}

export function dashboard(state, drafts, user) {
  const names = new Map(state.houses.map(h => [h.id,h.name]));
  const fresh = !state.houses.length;
  const todo = state.reports.filter(due).sort((a, b) => a.followUp.due.localeCompare(b.followUp.due));
  const d = state.houses.filter(h => drafts.includes(h.id));
  const first = d[0];
  const primary = fresh ? btn('发起检查','start-check','camera','primary') :
    d.length === 1 ? link('继续检查', 'inspect/' + first.id, 'edit', 'primary') :
    d.length ? link('选择草稿','inspect','edit','primary') :
    state.houses.length === 1 ? link('发起检查', 'inspect/' + state.houses[0].id, 'camera', 'primary') : start();
  const tools = fresh ? btn('查看示例报告', 'example', 'report', 'paper') : add('新建档案', 'paper');
  const summary = fresh ? '记录房屋现状，用本机 AI 辅助观察混凝土裂纹，<br class="wide">生成一份可以长期对照的检查报告。' :
    `已建档 <b>${state.houses.length}</b> 栋房屋，保存 <b>${state.reports.length}</b> 份报告。<br>${first ? '还有 ' + d.length + ' 份未完成的检查草稿。' :
      todo.length ? '有 ' + todo.length + ' 项跟进计划，最近一次在 ' + human(todo[0].followUp.due) + '。' : '记录每次发现，回看同一位置的变化。'}`;
  const recent = sorted(state.reports).slice(0, 4);
  return `<section class="hero${fresh ? '' : ' compact'}">
    <div class="hero-content"><h1>${fresh ? '自建房安全助手' : '我的房屋工作台'}</h1>
    <p>${summary}</p>${actions(primary, tools)}
    <div class="private">${icon(user ? 'cloud' : 'lock', 15)}${user ? '保存在个人账号 · 本机 AI 处理照片' : '无需登录 · 资料仅存于此浏览器'}</div></div>
    </section>
    ${fresh ? '' : `<div class="home-grid workspace">
      ${card('archive', `${rowHead('房屋档案', link('全部档案', 'houses'))}
      <div class="rows">${[...d, ...state.houses.filter(h => !drafts.includes(h.id))].slice(0, 4)
        .map(h => homeRow(h, state.reports, drafts.includes(h.id))).join('')}</div>`)}
      ${card('recent', `${rowHead(todo.length ? '跟进计划' : '最近报告', todo.length ? link('全部跟进', 'reports/follow') : link('全部报告', 'reports'))}
        <div class="rows">${todo.length ? todo.slice(0,4).map(r => `<a class="item" href="#report/${r.id}">
        <div class="grow"><b>${esc(titleOf(r))}</b><small>${esc(names.get(r.houseId) || r.house.name)} · ${human(r.followUp.due)} 跟进</small></div>
        <span class="tag warm">${label(r)}</span>${icon('next', 17)}</a>`).join('') :
        recent.length ? recent.map(r => reportRow(r,true,names.get(r.houseId))).join('') : `<p class="quiet">完成首次检查后，可在这里查看报告和安排跟进。</p>`}</div>
      `)}</div>`}
    <div class="home-grid discover">${quick()}${intro()}</div>`;
}

export function housePage(h, all, draft) {
  const list = sorted(all.filter(r => r.houseId === h.id));
  return `${back('房屋档案', 'houses')}
    ${head(h.name, '', actions(btn('编辑档案','edit-house','edit'), link(draft ? '继续草稿' : '发起检查','inspect/' + h.id,'camera','primary')))}
    <dl class="house-facts surface">${[
      ['所在地区', h.region || '未填写'], ['建成年份', h.year || '未知'], ['地上层数', h.floors ? h.floors + ' 层' : '未填写'],
      ['房屋结构', h.structure], ['建档时间', human(localDay(new Date(h.createdAt)))]
    ].map(([k,v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <section class="section">${rowHead('历次检查 · ' + list.length, list.length > 1 ? compareLink(list[0], list) : '')}
    ${list.length ? `<div class="rows">${list.map(r => reportRow(r, false)).join('')}</div>` :
      empty('还没有检查报告', '选择一处异常，留下现场记录，方便下次对照。', link(draft ? '继续草稿' : '开始检查','inspect/' + h.id,'camera','outline'), 'report')}</section>
    <div class="end">${btn('删除房屋档案', 'remove-house', 'trash', 'danger-link')}</div>`;
}
export function reportLibrary(state) {
  const statuses = ['待跟进','已到期','今天跟进','已跟进','现场记录','本机 AI 观察','优先安排专业复核'];
  if (state.reports.some(r => r.mode === 'live')) statuses.push('外部模型观察');
  return head('检查报告', '可搜索房屋、位置、现场描述和跟进备注。', start()) +
    (!state.reports.length ? empty('还没有检查报告', '先看看一份带照片和跟进建议的示例报告。', btn('查看示例报告','example','report'), 'report') :
    `<div class="filters"><label class="search">${icon('search',18)}<input type="search" id="search" autocomplete="off" aria-label="搜索报告" placeholder="搜索房屋、位置、描述或备注"></label>
    <select id="filter-house" aria-label="筛选房屋"><option value="">全部房屋</option>
    ${state.houses.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('')}</select>
    <select id="filter-state" aria-label="筛选状态"><option value="">全部状态</option>
    ${statuses.map(s => `<option>${s}</option>`).join('')}</select>
    </div><div class="result-bar"><span class="hint" role="status" id="result-count"></span>
    ${btn('清空筛选','reset-filter',null,'link','hidden')}</div><div id="results"></div>`);
}

export function matchingReports(reports, search, house, status, houses = []) {
  const names = new Map(houses.map(h => [h.id,h.name]));
  const term = search.trim().toLowerCase();
  const rows = sorted(reports.filter(r => (!house || house === r.houseId) && (!status ||
    (status === '待跟进' && due(r)) || status === label(r) || status === origin(r) || status === r.priority) &&
    [names.get(r.houseId), r.house.name, r.spot, r.description, r.concern, r.followUp?.note].join(' ').toLowerCase().includes(term)));
  return ['待跟进','已到期','今天跟进'].includes(status) ?
    rows.sort((a,b) => a.followUp.due.localeCompare(b.followUp.due)) : rows;
}
export function reportResults(rows, houses = []) {
  const names = new Map(houses.map(h => [h.id,h.name]));
  return rows.length ? `<div class="rows">${rows.map(r => reportRow(r,true,names.get(r.houseId))).join('')}</div>` :
    empty('没有符合条件的报告', '请更换搜索词或清空上方筛选条件。', '', 'search');
}
export function filterReports(reports, search, house, status, houses) {
  return reportResults(matchingReports(reports,search,house,status,houses), houses);
}
export function media(r, i, interactive = true) {
  const note = r.notes?.[i];
  return `<figure><button type="button" class="zoom" data-action="zoom" data-id="${r.id}" data-i="${i}" aria-label="放大查看照片 ${i+1}" ${interactive ? '' : 'disabled'}>
    <img src="${r.photos[i]}" alt="${esc(titleOf(r))}，第 ${i+1} 张现场照片"></button>
    <figcaption><b>照片 ${i+1}${note ? (note.kind === 'concrete' ? ' · 混凝土近景' : ' · 全景或其他') : ''}</b>
    ${noteCaption(note)}</figcaption></figure>`;
}
function followSummary(r) {
  const f = r.followUp ?? {};
  const when = f.due ? '计划日期 ' + human(f.due) : '尚未安排跟进日期';
  const toggle = f.done || f.due ? btn(f.done ? '撤销完成' : '标记已跟进','toggle-follow',f.done ? 'history' : 'check','outline small') : '';
  return `<section id="follow" class="surface" aria-label="跟进记录">
    <div class="review-line"><div class="grow"><b>${f.done ? '已跟进' : f.due ? label(r) : '跟进记录'}</b>
      ${!f.done || f.due ? `<small>${when}</small>` : ''}</div>
    ${actions(btn('编辑跟进', 'follow','edit','link'),toggle)}</div>
    ${f.note ? readableText(f.note,'查看完整跟进备注') : ''}</section>`;
}
export function reportPage(r, reports, sample = false, backTo = 'reports', name) {
  const local = r.mode === 'local', old = r.mode === 'demo' || !r.concern;
  const links = sample ? actions(btn('下载示例 PDF', 'pdf', 'export'),link('检查自己的房屋','inspect','camera','primary')) :
    actions(compareLink(r, reports),btn('下载 PDF','pdf','export'),link('复查此处','inspect/' + r.houseId + '/' + r.id, 'camera','primary'));
  return `<div class="report">
    ${sample ? back('工作台', 'dashboard') : back(backTo === 'reports/follow' ? '全部跟进' : '返回报告列表', backTo)}
    ${head(sample ? '示例报告' : titleOf(r), sample ? '使用真实样片在本机运行，不会保存到你的档案。' : human(reportDay(r)) + ' 观察 · ' + houseLabel(r,name), links)}
    ${sample ? '' : followSummary(r)}
    <article class="paper-sheet">
      <div class="sheet-title"><span class="tag">${origin(r)}</span> <small>${sample ? '仅供体验' : '已保存 · ' + date(r.createdAt)}</small></div>
      <h2>${esc(r.priority)}</h2><p>${esc(r.priorityBasis)}</p>
      <section class="finding"><h3>${local ? '本机 AI 看到了什么' : old ? '历史报告摘要' : '观察摘要'}</h3>
      <p>${esc(r.summary)}</p>${r.mode === 'live' ? list(r.observations) : ''}
      ${local ? '<small>仅观察选定区域。接缝、阴影和划痕也可能产生类似纹理。</small>' : ''}</section>
      <div class="photo-grid">${r.photos.map((_,i) => media(r, i)).join('')}</div>
      ${sample ? source : ''}
      <section class="report-part"><h3>现场记录</h3><p class="house-info"><b>${esc(r.house.name)}</b> · ${houseFacts(r.house)}</p>
      ${r.spot ? `<p><b>${esc(r.spot)} · ${esc(r.concern)}</b></p>` : ''}
      <p class="description">${esc(r.description)}</p>${qa(r)}</section>
      <section class="report-part"><h3>接下来可以做什么</h3>${list(r.suggestions)}</section>
      <section class="report-part limits"><h3>观察局限</h3>${list(r.uncertainties)}<p>${disclaimer}</p></section>
      ${warningBox}
    </article>
    ${sample ? '' : `<div class="end report-actions">${link('查看房屋档案','house/' + r.houseId, 'home')}
    ${btn('打印','print','print','link')}${btn('导出 JSON','export-report','export','link')}
    ${btn('删除报告','remove-report','trash','danger-link')}</div>`}
    </div>`;
}
function list(items) {
  return '<ul>' + items.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul>';
}

export function comparison(a, b, reports) {
  const choices = sorted(reports.filter(r => r.houseId === a.houseId));
  const side = (record, other, name, caption) => `<section>
    <label>${caption}<select data-compare="${name}">${choices.map(r =>
      `<option value="${r.id}"${r.id===record.id?' selected':''}${r.id===other.id?' disabled':''}>${human(reportDay(r))} · ${esc(r.spot || r.house.name)} · ${esc(r.concern || '记录')} · ${date(r.createdAt)} 保存</option>`).join('')}</select></label>
    <small class="pair-time">${describeTime(record)}</small>
    <div class="compare-images" data-side="${name}">${media(record,0)}</div>
    ${record.photos.length > 1 ? `<div class="actions thumbs">${record.photos.map((_, i) =>
      `<button data-action="compare-pic" data-side="${name}" data-i="${i}" aria-pressed="${i === 0}">照片 ${i+1}</button>`).join('')}</div>` : ''}
    <h3>${esc(titleOf(record))}</h3>${readableText(record.description,'查看完整描述')}
    <p>${esc(record.answers.change)} · ${esc(record.priority)}</p>
    ${link('查看报告', 'report/' + record.id, 'report')}</section>`;
  return back('返回报告','report/' + a.id) + head('历次对照', a.house.name + ' · 请对照相同位置与拍摄角度，不能由画面估算变化尺寸。',btn('滑动对照','slider','compare','primary')) +
    (a.spot && a.spot === b.spot && a.concern === b.concern ? '' : '<p class="advice">两份记录的位置或现象不完全相同，请先核对照片。</p>') +
    `<div class="comparison surface">${side(b,a,'b','对照记录')}${side(a,b,'a','当前记录')}</div>`;
}
