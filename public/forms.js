import { actions, back, btn, danger, esc, head, icon, noteCaption, options, warningBox } from './ui.js';
import { concerns, emergency, localDay, questions, structures } from './domain.js';

export const submit = (label, glyph) => `<button class="btn primary" type="submit">${glyph ? icon(glyph, 18) : ''}${esc(label)}</button>`;
export const error = '<p class="error" role="alert"></p>';
export const dialogTitle = text => `<div class="rowhead"><h2 id="dialog-title">${esc(text)}</h2>
  <button aria-label="关闭" type="button" data-action="close" class="circle">${icon('close')}</button></div>`;
export const cancel = btn('取消', 'close', '', 'plain');
export function houseForm(h = {}, inspect = false) {
  return dialogTitle(h.id ? '编辑房屋档案' : '新建房屋档案') + `<form id="house-form" class="stack">
    <p>${h.id ? '已有报告将保留检查当时的房屋信息。' : '用昵称就可以建档，请勿填写详细门牌。'}</p>
    <label>房屋名称<input name="name" required maxlength="50" value="${esc(h.name)}" placeholder="如 老家两层小楼" autofocus></label>
    <label>所在地区（选填）<input name="region" maxlength="100" value="${esc(h.region)}" placeholder="填写到区县即可"></label>
    <div class="cols"><label>建成年份（选填）<input name="year" type="number" inputmode="numeric" min="1800" max="${new Date().getFullYear()}" value="${esc(h.year)}" placeholder="如 2008"></label>
      <label>地上层数<input name="floors" type="number" inputmode="numeric" min="1" max="100" required value="${esc(h.floors)}" placeholder="如 2"></label></div>
    <label>结构类型<select name="structure">${options(structures, h.structure || '不确定')}</select></label>
    ${error}${actions(cancel, submit(inspect ? '保存并开始检查' : '保存档案','check'))}</form>`;
}

export function followForm(f) {
  return dialogTitle('编辑跟进') + `<form id="follow-form" class="stack">
    <label>跟进日期（选填）<input name="due" type="date" value="${esc(f.due)}"></label>
    <p class="hint">仅在工作台显示提醒，不会自动发送通知。</p>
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
  return { houseId, step: 1, concern: previous?.concern || '裂纹', spot: previous?.spot || '',
    description: '', observedAt: localDay(), due: '', answers: {}, photos: [], notes: [] };
}
function stepOne(draft, spots) {
  return `${radios('urgency','现在有明显倾斜、突发变形、持续异响或落物吗？',emergency,draft.answers.urgency)}
    <div id="urgent" ${draft.answers.urgency===emergency[2]?'':'hidden'}>${danger()}</div>
    <div id="first-fields" class="stack" ${draft.answers.urgency===emergency[2]?'hidden':''}>
      ${radios('concern','这次主要记录什么？',Object.keys(concerns),draft.concern)}
      <div class="cols"><label>具体位置<input name="spot" required maxlength="50" list="spots" placeholder="如 一层客厅东墙" value="${esc(draft.spot)}"></label>
        <datalist id="spots">${options(spots)}</datalist>
        <label>观察日期<input name="observedAt" type="date" min="1900-01-01" max="${localDay()}" value="${esc(draft.observedAt)}" required></label></div>
      <label>现场描述<textarea name="description" rows="3" maxlength="1500" placeholder="写下你看见的现象和变化，无法确定的部分可以注明。" required>${esc(draft.description)}</textarea></label>
    </div>`;
}
export function inspectPhotos(d) {
  return d.photos.map((photo, i) => `<div class="photo-row"><img src="${photo}" alt="现场照片 ${i+1}">
    <div class="grow"><b>照片 ${i + 1} · ${d.notes[i].kind==='concrete'?'混凝土近景':'全景或其他'}</b>${noteCaption(d.notes[i])}
    ${btn(d.notes[i].kind==='concrete' ? '调整选区' : '选择混凝土区域','edit-photo','scan','link',`data-i="${i}"`)}</div>
    <button class="circle" type="button" data-action="remove-photo" data-i="${i}" aria-label="移除照片 ${i+1}">${icon('close')}</button></div>`).join('');
}
function stepTwo(d) {
  return `<div><h2>添加现场照片</h2>
    <p>最多 4 张。请在安全处拍摄，不要包含人脸、门牌或证件。</p></div>
    <div id="photos">${inspectPhotos(d)}</div>
    <div class="drop" id="inspect-drop" ${d.photos.length>=4?'hidden':''}>
      <span class="scan-icon">${icon('camera', 30)}</span>
      <div><strong>拍照或从相册选择</strong><p>支持 JPG、PNG、WebP，每张不超过 20 MB</p></div>
      <label class="btn outline file">${icon('add',18)}添加照片<input type="file" id="inspect-file" multiple accept="image/jpeg,image/png,image/webp"></label>
    </div>
    <div class="advice">${icon('info')}<p>全景、砖墙或涂料表面可直接归档。裸露混凝土近景请点“选择混凝土区域”，圈选后运行本机 AI。</p></div>`;
}
function stepThree(d, config, user) {
  const [label, values] = concerns[d.concern];
  const canUse = user && config.configured;
  return `${radios('detail',label,values,d.answers.detail)}
    ${questions.map(q => radios(q.key, q.label, q.options, d.answers[q.key])).join('')}
    <label>跟进日期（选填）<input type="date" min="${localDay()}" name="due" value="${esc(d.due)}"></label>
    <p class="hint">在工作台提醒你跟进，不会自动发送通知。</p>
    ${canUse ? `<details><summary>可选的外部模型观察</summary>
    <label class="check"><input name="consent" type="checkbox">同意本次将照片发送至 ${esc(config.provider)}，使用 ${esc(config.model)} 观察。不会发送房屋名称或描述。</label></details>` : ''}
    <div class="advice">${icon(user ? 'cloud' : 'lock')}<p>${user ? '保存报告时，照片和资料将同步到本机服务的个人账号。' : '资料只保存到当前浏览器。'}
    ${d.notes.some(p => ['signal','unclear'].includes(p.outcome)) ? '所选混凝土区域已在本机分析。' : '未运行裂纹识别，本次将生成现场记录。'}</p></div>`;
}

export function inspection(h, d, spots, user, config) {
  const step = d.step;
  const paused = d.answers.urgency === emergency[2];
  return back('选择房屋','inspect') + head('发起检查', h.name + ' · 每次记录一处现象',
    `<span class="hint" id="draft-state">${user ? '草稿仅在当前页面保留' : d.token ? '已保存本机草稿' : '输入后自动保存草稿'}</span>`) +
    `<form class="inspection surface" id="inspection">
      <ol class="steps">${['记录现场','添加照片','补充问答'].map((name,i) => `<li class="${step===i+1?'active':step>i+1?'passed':''}" ${step===i+1?'aria-current="step"':''}><span>${step>i+1 ? icon('check',16) : i+1}</span>${name}</li>`).join('')}</ol>
      <div class="stack">
      ${step===1 ? stepOne(d,spots) : step===2 ? stepTwo(d) : stepThree(d,config,user)}
      ${error}
      </div>
      <div class="form-bottom">${step>1 ? btn('上一步','prev',null,'outline') : btn('放弃草稿','discard',null,'danger-link')}
        <div id="proceed" ${paused?'hidden':''}>${submit(step===3 ? '生成并保存报告' : '下一步', step===3 ? 'report' : null)}</div></div>
    </form>
    <div class="below-form" ${paused?'hidden':''}>${warningBox}</div>`;
}

export function cropForm(item, quick) {
  return dialogTitle(quick ? '本机快速观察' : '设置照片用途') + `<div class="stack crop">
  ${quick ? '' : radios('kind', '这是什么照片？',['全景或其他','裸露混凝土近景'], item.kind === 'concrete' ? '裸露混凝土近景' : '全景或其他')}
  <div class="preview"><canvas id="region" aria-label="点按图像移动观察区域"></canvas></div>
  <div id="crop-controls" class="stack" ${item.kind==='concrete'?'':'hidden'}>
    <p class="hint">仅适用裸露混凝土。点按照片移动选区，或用方向键微调。框内是你选择的区域。</p>
    <label class="range">放大选区<input id="scale" type="range" min="1" max="4" step=".05" value="1"><output id="scale-label">1×</output></label>
  </div>
  <p id="result" role="status" hidden></p>
  ${error}
  <div class="actions" id="crop-buttons">${cancel}${btn(quick ? '运行本机 AI' : '保存照片','use-crop',quick?'scan':'check','primary')}</div>
  </div>`;
}
