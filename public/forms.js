import { actions, back, btn, danger, esc, head, human, icon, noteCaption, options, readableText, warningBox } from './ui.js';
import { mayCompleteFollowUp, reportDay } from './archive.js';
import { concerns, emergency, localDay, observationScope, questions, structures } from './domain.js';

export const submit = (label, glyph) => `<button class="btn primary" type="submit">${glyph ? icon(glyph, 18) : ''}${esc(label)}</button>`;
export const error = '<p class="error" role="alert"></p>';
export const dialogTitle = text => `<div class="rowhead"><h2 id="dialog-title">${esc(text)}</h2>
  <button aria-label="关闭" type="button" data-action="close" class="circle">${icon('close')}</button></div>`;
export const cancel = btn('取消', 'close', '', 'plain');
export function houseForm(h = {}, inspect = false) {
  return dialogTitle(h.id ? '编辑房屋档案' : '新建房屋档案') + `<form id="house-form" class="stack" data-inspect="${inspect}">
    <p>${h.id ? '已有报告将保留检查当时的房屋信息。' : '只需填写房屋昵称。请勿填写详细门牌。'}</p>
    <label>房屋名称<input name="name" required maxlength="50" value="${esc(h.name)}" placeholder="如 老家两层小楼" autofocus></label>
    <details class="house-extra" ${h.id ? 'open' : ''}><summary>补充房屋信息（选填）${icon('next',16)}</summary>
    <div class="stack"><label>所在地区<input name="region" maxlength="100" value="${esc(h.region)}" placeholder="填写到区县即可"></label>
    <div class="cols"><label>建成年份<input name="year" type="number" inputmode="numeric" min="1800" max="${new Date().getFullYear()}" value="${esc(h.year)}" placeholder="如 2008"></label>
      <label>地上层数<input name="floors" type="number" inputmode="numeric" min="1" max="100" value="${esc(h.floors)}" placeholder="如 2"></label></div>
    <label>结构类型<select name="structure">${options(structures, h.structure || '不确定')}</select></label></div></details>
    ${error}${actions(cancel, submit(inspect ? '保存并开始检查' : '保存档案','check'))}</form>`;
}

function dueField(due, schedule = false) {
  return `<div class="due-field"><div class="due-controls">
    <label>跟进日期（选填）<input name="due" type="date" ${schedule ? `min="${localDay()}"` : ''} value="${esc(due)}"></label>
    <div class="actions">${btn('7 天后','set-due',null,'outline small','data-days="7"')}
      ${btn('30 天后','set-due',null,'outline small','data-days="30"')}${btn('清除日期','set-due',null,'link')}</div>
    </div><p class="hint">日期仅用于工作台提醒，不会发送通知。</p></div>`;
}
export function followForm(f) {
  return dialogTitle('编辑跟进') + `<form id="follow-form" class="stack">
    ${dueField(f.due)}
    <label>跟进备注<textarea name="note" rows="4" maxlength="800" placeholder="记录专业人员反馈或下一步安排">${esc(f.note)}</textarea></label>
    <label class="check"><input type="checkbox" name="done" ${f.done ? 'checked' : ''}>已完成这次跟进</label>
    ${error}${actions(cancel,submit('保存跟进'))}</form>`;
}
function radios(name, label, values, selected) {
  return `<fieldset class="choices"><legend>${esc(label)}</legend><div>${values.map(v =>
    `<label><input name="${name}" type="radio" value="${esc(v)}" ${v===selected?'checked':''} required><span>${esc(v)}</span></label>`).join('')}</div></fieldset>`;
}
export const sampleDraft = () => ({
  step: 3, concern:'裂纹', spot:'一层东墙', observedAt:localDay(), due:'',
  description:'一层东墙靠近窗户的位置有一条斜向痕迹，第一次拍照记录。',
  photos: ['/vision/example.jpg'],
  answers:{ onset:'刚刚发现',change:'没有持续观察',event:'没有或不清楚',
    location:'墙面或门窗周边',detail:'斜向或阶梯状',urgency:emergency[0] }
});
export function newDraft(houseId, previous) {
  return { houseId, referenceId: previous?.id ?? null, step: 1, concern: previous?.concern || '裂纹', spot: previous?.spot || '',
    description: '', observedAt: localDay(), due: '', answers: {}, photos: [], notes: [] };
}
function stepOne(draft, spots, reference) {
  return `${radios('urgency','现在有明显倾斜、突发变形、持续异响或落物吗？',emergency,draft.answers.urgency)}
    <div id="urgent" ${draft.answers.urgency===emergency[2]?'':'hidden'}>${danger()}</div>
    <fieldset id="first-fields" class="stack" ${draft.answers.urgency===emergency[2]?'hidden disabled':''}>
      ${referencePanel(reference,1)}
      ${radios('concern','这次主要记录什么？',Object.keys(concerns),draft.concern)}
      <div class="cols"><label>具体位置<input name="spot" required maxlength="50" list="spots" placeholder="如 一层客厅东墙" value="${esc(draft.spot)}"></label>
        <datalist id="spots">${options(spots)}</datalist>
        <label>观察日期<input name="observedAt" type="date" min="1900-01-01" max="${localDay()}" value="${esc(draft.observedAt)}" required></label></div>
      <label>现场描述<textarea name="description" rows="3" maxlength="1500" placeholder="写下你看见的现象和变化，无法确定的部分可以注明。" required>${esc(draft.description)}</textarea></label>
    </fieldset>`;
}
function thumbnail(photo, i) {
  return `<button type="button" class="thumb" data-action="zoom" data-i="${i}" aria-label="放大查看照片 ${i+1}"><img src="${photo}" alt="现场照片 ${i+1}"></button>`;
}
export function inspectPhotos(d) {
  return d.photos.map((photo, i) => `<div class="photo-row">${thumbnail(photo, i)}
    <div class="grow"><b>照片 ${i + 1} · ${d.notes[i].kind==='concrete'?'混凝土近景':'全景或其他'}</b>${noteCaption(d.notes[i])}
    ${d.concern === '裂纹' || d.notes[i].kind === 'concrete'
      ? btn(d.notes[i].kind==='concrete' ? '调整选区' : '选择混凝土区域','edit-photo','scan','link',`data-i="${i}"`) : ''}</div>
    <button class="circle" type="button" data-action="remove-photo" data-i="${i}" aria-label="移除照片 ${i+1}">${icon('close')}</button></div>`).join('');
}
function stepTwo(d) {
  return `<div><div class="rowhead photo-head"><h2>添加现场照片</h2><span class="hint" id="photo-count">${d.photos.length} / 4 张</span></div>
    <p>仅在安全处拍摄。避开人脸、门牌和证件。</p></div>
    <div id="photos">${inspectPhotos(d)}</div>
    <div id="photo-undo" class="inline-status" hidden>已移除照片 ${btn('撤销移除','undo-photo',null,'link')}</div>
    <div class="drop" id="inspect-drop" ${d.photos.length>=4?'hidden':''}>
      <span class="scan-icon">${icon('camera', 30)}</span>
      <div><strong>拍照或从相册选择</strong><p>支持 JPG、PNG、WebP，每张不超过 20 MB</p></div>
      <label class="btn outline file">${icon('add',18)}添加照片<input type="file" id="inspect-file" multiple accept="image/jpeg,image/png,image/webp"></label>
    </div>
    <p class="hint" id="photo-status" role="status"></p>
    <div class="advice">${icon('info')}<p>${d.concern === '裂纹'
      ? '全景、砖墙和涂料表面仅作记录。多选时先保存照片。如有裸露混凝土近景，点“选择混凝土区域”运行本机 AI。'
      : '添加的照片用于现场记录和后续对照。' + esc(observationScope(d.concern))}</p></div>`;
}
function review(d) {
  const count = d.notes.filter(n => ['signal','unclear'].includes(n.outcome)).length;
  return `<section class="review" aria-label="核对检查信息">
    <div class="review-line"><div class="grow"><strong>${esc(d.spot)} · ${esc(d.concern)}</strong>
      <small>${human(d.observedAt)} 观察</small>${readableText(d.description,'查看完整描述')}</div>
      ${btn('修改现场','go-step',null,'link','data-step="1"')}</div>
    <div class="review-line"><div class="grow"><div class="review-images">${d.photos.map(thumbnail).join('')}</div>
      <small>${d.photos.length} 张照片 · ${count ? count + ' 张已用本机 AI 分析' : '仅作现场记录'}</small></div>
      ${btn('调整照片','go-step',null,'link','data-step="2"')}</div>
  </section>`;
}
function referencePanel(row, step) {
  if (!row) return '';
  return `<section class="reference">
    <div class="review-line"><div class="grow"><b>上次记录 · ${human(reportDay(row))}</b>
      <p>${esc(row.spot || row.house.name)} · ${esc(row.concern || '检查记录')}</p></div>
    ${btn('上次照片','previous-photos','picture','link')}</div>
    ${step !== 2 ? readableText(row.description,'查看上次描述') : ''}
    ${step !== 2 && row.followUp?.note ? readableText('跟进备注　' + row.followUp.note,'查看上次跟进备注') : ''}
  </section>`;
}
function stepThree(d, config, user, reference) {
  const [label, values] = concerns[d.concern];
  const canUse = user && config.configured;
  const analyzed = d.notes.some(p => ['signal','unclear'].includes(p.outcome));
  const scope = d.concern === '裂纹'
    ? (analyzed ? '所选混凝土区域已在本机分析。' : '未运行裂纹识别，本次将生成现场记录。')
    : (analyzed ? observationScope(d.concern) : '本次按现场记录保存，方便日后对照。');
  const answered = ['detail', ...questions.map(q => q.key)].filter(key => d.answers[key]).length;
  return `${review(d)}
    <div class="rowhead photo-head"><h2>补充问答</h2><span id="answer-count" class="hint" role="status">已答 ${answered} / ${questions.length+1} 题</span></div>
    ${radios('detail',label,values,d.answers.detail)}
    ${questions.map(q => radios(q.key, q.label, q.options, d.answers[q.key])).join('')}
    ${mayCompleteFollowUp(reference,d) ? `<label class="check follow-previous"><input name="completeFollowUp" type="checkbox"${d.completeDue === reference.followUp.due ? ' checked' : ''}>
      同时完成上次跟进（原计划 ${human(reference.followUp.due)}）</label>` : ''}
    ${dueField(d.due, true)}
    ${canUse ? `<details><summary>可选的外部模型观察</summary>
    <label class="check"><input name="consent" type="checkbox">同意本次将照片发送至 ${esc(config.provider)}，使用 ${esc(config.model)} 观察。不会发送房屋名称或描述。</label></details>` : ''}
    <div class="advice">${icon(user ? 'cloud' : 'lock')}<p>${user ? '保存报告时，照片和资料将同步到本机服务的个人账号。' : '资料只保存到当前浏览器。'}
    ${esc(scope)}</p></div>`;
}

export function inspection(h, d, spots, user, config, reference, conflict = false) {
  const step = d.step;
  const prior = conflict ? null : reference;
  const paused = d.answers.urgency === emergency[2];
  const next = step === 3 ? '生成并保存报告' : d.returnToReview ? '返回核对' : '下一步';
  return back('选择房屋','inspect') + head('发起检查', h.name + ' · 每次记录一处现象',
    `<div class="actions draft-actions"><span class="hint" id="draft-state" role="status">${user ? '刷新或退出账号后草稿会丢失' : d.token ? '已保存本机草稿' : '输入后自动保存草稿'}</span>
      ${btn(user ? '稍后继续' : '保存并退出','pause',null,'outline small')}</div>`) +
    `${conflict ? '<p class="advice draft-conflict">这栋房屋已有其他检查草稿，已恢复原内容。请先完成或放弃这份草稿，再发起复查。</p>' : ''}
    <form class="inspection surface" id="inspection">
      <ol class="steps">${['记录现场','添加照片','补充问答'].map((name,i) => `<li class="${step===i+1?'active':step>i+1?'passed':''}" ${step===i+1?'aria-current="step"':''}><span>${step>i+1 ? icon('check',16) : i+1}</span>${name}</li>`).join('')}</ol>
      <div class="stack">
      ${step===1 ? stepOne(d,spots,prior) : step===2 ? referencePanel(prior,2) + stepTwo(d) : stepThree(d,config,user,prior)}
      ${error}
      </div>
      <div class="form-bottom">${step>1 ? btn('上一步','prev',null,'outline') : btn('放弃草稿','discard',null,'danger-link')}
        <div id="proceed" ${paused?'hidden':''}>${submit(next, step===3 ? 'report' : null)}</div></div>
    </form>
    <div class="below-form" ${paused?'hidden':''}>${warningBox}</div>`;
}

export function cropForm(item, quick) {
  return dialogTitle(quick ? '本机快速观察' : '设置照片用途') + `<div class="stack crop">
  ${quick ? '' : radios('kind', '这是什么照片？',['全景或其他','裸露混凝土近景'], item.kind === 'concrete' ? '裸露混凝土近景' : '全景或其他')}
  <div class="preview"><canvas id="region" aria-label="点按图像移动观察区域"></canvas></div>
  <div id="crop-controls" class="stack" ${item.kind==='concrete'?'':'hidden'}>
    <div class="review-line"><p class="hint">仅适用裸露混凝土。点按照片或用方向键移动选区。</p>
      ${btn('重置选区','reset-crop',null,'link')}</div>
    <label class="range">放大选区<input id="scale" type="range" min="1" max="4" step=".05" value="1"><output id="scale-label">1×</output></label>
  </div>
  <p class="hint" id="crop-note" role="status"></p>
  <p id="result" role="status" hidden></p>
  ${error}
  <div class="actions" id="crop-buttons">${cancel}${btn(quick ? '运行本机 AI' : '仅保存照片','use-crop',quick?'scan':'check','primary')}</div>
  </div>`;
}
