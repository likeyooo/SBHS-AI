const $ = (s, el = document) => el.querySelector(s);
const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const date = value => new Date(value).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
const questionList = [
  ['onset', '什么时候发现这处异常？', ['刚刚发现', '一个月以内', '已存在较长时间', '不清楚']],
  ['change', '异常有没有扩大或出现新变化？', ['有明显变化', '暂未发现变化', '没有持续观察']],
  ['event', '近期是否经历过特殊情况？', ['暴雨或积水', '地震或明显震动', '加层或附近施工', '没有或不清楚']],
  ['location', '异常主要位于哪里？', ['梁柱或承重部位', '墙面或门窗周边', '屋面或楼板', '不确定']]
];
let state = { houses: [], reports: [] }, config = { configured: false }, photos = [], busy = false;
const app = $('#app');
const database = new Promise((resolve, reject) => {
  const req = indexedDB.open('home-observatory', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('workspace');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(new Error('当前浏览器无法使用本地存储，请更换浏览器或退出隐私模式。'));
});
async function load() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const req = db.transaction('workspace').objectStore('workspace').get('data');
    req.onsuccess = () => resolve(req.result || { houses: [], reports: [] });
    req.onerror = () => reject(req.error);
  });
}
async function persist(next) {
  const db = await database;
  await new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', 'readwrite');
    tx.objectStore('workspace').put(next, 'data');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(new Error('保存失败，浏览器空间可能不足。请备份现有资料并释放空间。'));
    tx.onabort = () => reject(new Error('保存中断，请重试。'));
  });
  state = next;
  $('#nav-count').textContent = state.houses.length;
}
let toastTimer;
function toast(message) { $('#toast').textContent = message; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').hidden = true, 4500); }
function download(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function heading(title, description, action = '') { return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`; }
function addButton() { return '<button class="button primary" data-action="add-house">＋ 新建房屋档案</button>'; }
function emptyHouse() { return `<div class="panel empty"><div class="empty-icon">⌂</div><h3>从第一份房屋档案开始</h3><p>记录房屋基础信息，串联每次检查与观察。<br>只需一分钟，就能建立专属档案。</p>${addButton()}</div>`; }
function modePill(report) { return `<span class="pill ${report.mode === 'demo' ? 'demo' : ''}">${report.mode === 'demo' ? '流程演示 · 未分析图片' : 'AI 辅助观察'}</span>`; }
function reportRow(r) { return `<div class="report-row"><div>${modePill(r)}<h3>${escape(r.house.name)} · 检查记录</h3><p>${date(r.createdAt)} · ${escape(r.priority)}</p></div><a href="#report/${r.id}" class="button small">查看报告 ↗</a></div>`; }
function dashboard() {
  const liveCount = state.reports.filter(r => r.mode === 'live').length;
  app.innerHTML = heading('每一次观察，都为安心多一步', '建立房屋档案，记录可见异常，让后续处理有据可循。', '<a href="#inspect" class="button primary">＋ 发起一次检查</a>') + `
    <section class="hero"><div class="hero-copy"><span class="eyebrow">A LITTLE OBSERVATION. A BETTER HOME.</span><h2>读懂房屋发出的信号<br><em>从一张照片开始。</em></h2><p>结合房屋档案与现场照片，梳理值得关注的现象，<br>留下清晰的记录，找到下一步方向。</p><a class="hero-link" href="#inspect">开始房屋观察 <span>↗</span></a></div><div class="hero-art"><img class="house-art" src="/house.svg" alt="绿色屋顶的自建房与观察记录标志"><span class="art-caption">BUILT AROUND YOUR HOME</span></div></section>
    <section class="stats" aria-label="工作空间统计"><div class="stat"><div><span class="stat-label">已建档房屋</span><strong class="stat-number">${state.houses.length}<small>栋</small></strong></div><span class="stat-icon">⌂</span></div><div class="stat"><div><span class="stat-label">累计检查记录</span><strong class="stat-number">${state.reports.length}<small>份</small></strong></div><span class="stat-icon">▤</span></div><div class="stat"><div><span class="stat-label">真实 AI 观察</span><strong class="stat-number">${liveCount}<small>次</small></strong></div><span class="stat-icon">◎</span></div></section>
    <div class="dashboard-grid"><section><div class="section-heading"><h2>最近检查</h2><a href="#reports">查看全部 ↗</a></div>${state.reports.length ? `<div class="panel">${state.reports.slice(0, 3).map(reportRow).join('')}</div>` : '<div class="panel empty"><div class="empty-icon">▤</div><h3>房屋的观察故事，从这里开始</h3><p>检查完成后，照片与报告会一起保存在这里。<br>尚无 AI 配置？也可以体验完整演示流程。</p><a href="#inspect" class="button small">创建第一份检查记录 ↗</a></div>'}</section>
    <section><div class="section-heading"><h2>三个步骤，留下清晰记录</h2></div><div class="panel"><ol class="steps"><li><b>01</b><div><strong>为房屋建立档案</strong><p>记录房龄、结构与所在地区</p></div></li><li><b>02</b><div><strong>上传照片，补充现场信息</strong><p>记录异常位置、时间和变化情况</p></div></li><li><b>03</b><div><strong>保存报告，了解后续步骤</strong><p>整理观察依据，必要时寻求专业复核</p></div></li></ol></div></section></div>
    <div class="notice"><span>ⓘ</span><p>这里提供照片辅助观察与信息整理，无法仅凭照片判断房屋结构安全。检查记录不构成专业鉴定结论；演示模式不进行图像识别。</p></div>`;
}
function houseCard(h) {
  const count = state.reports.filter(r => r.houseId === h.id).length;
  return `<article class="house-card"><div class="house-card-top"><span class="property-icon">⌂</span><span class="pill">${count} 份记录</span></div><h3>${escape(h.name)}</h3><p>${escape(h.region)}</p><dl class="house-meta"><div><dt>建成年份</dt><dd>${h.year}</dd></div><div><dt>地上层数</dt><dd>${h.floors} 层</dd></div><div><dt>结构类型</dt><dd>${escape(h.structure)}</dd></div></dl><div class="card-actions"><a class="text-button" href="#house/${h.id}">查看档案 ↗</a><a class="button small" href="#inspect/${h.id}">发起检查</a></div></article>`;
}
function houses() { app.innerHTML = heading('房屋档案', '每一栋房屋，都值得拥有一份持续更新的记录。', addButton()) + (state.houses.length ? `<div class="cards">${state.houses.map(houseCard).join('')}</div>` : emptyHouse()); }
function houseDetail(id) {
  const house = state.houses.find(h => h.id === id);
  if (!house) return missing();
  const reports = state.reports.filter(r => r.houseId === id);
  app.innerHTML = heading(escape(house.name), escape(house.region), `<a href="#inspect/${id}" class="button primary">＋ 发起检查</a>`) + `<section class="house-detail-head"><span class="eyebrow">PROPERTY PROFILE</span><p class="muted">建档于 ${date(house.createdAt)}</p><dl class="house-meta"><div><dt>建成年份</dt><dd>${house.year}</dd></div><div><dt>地上层数</dt><dd>${house.floors} 层</dd></div><div><dt>结构类型</dt><dd>${escape(house.structure)}</dd></div></dl></section><div class="section-heading"><h2>历次检查记录</h2><a href="#houses">返回全部档案 ↗</a></div>${reports.length ? `<div class="panel">${reports.map(reportRow).join('')}</div>` : '<div class="panel empty"><h3>尚未进行检查</h3><p>首次检查将为这栋房屋留下观察基线。</p></div>'}<div class="delete-zone"><button class="text-button" data-action="delete-house" data-id="${id}">删除此档案与全部关联记录</button></div>`;
}
function inspect(id) {
  photos = [];
  app.innerHTML = heading('发起房屋检查', '一份完整的观察记录，从房屋信息和现场照片开始。') + (state.houses.length ? `<div class="check-layout"><form id="inspection-form" class="panel form-panel">
    <fieldset class="form-section"><legend><span class="step-index">01</span>选择房屋</legend><select name="houseId" aria-label="选择本次检查的房屋" required>${state.houses.map(h => `<option value="${h.id}" ${h.id === id ? 'selected' : ''}>${escape(h.name)} · ${escape(h.region)}</option>`).join('')}</select><button type="button" class="text-button" data-action="add-house">＋ 建立另一栋房屋的档案</button></fieldset>
    <fieldset class="form-section"><legend><span class="step-index">02</span>上传现场照片</legend><p class="muted">建议同时上传异常近景和所在部位的全景，避免只拍局部。</p><label class="upload-zone"><span class="upload-icon">↥</span><strong>点击选择照片</strong><small>JPG / PNG / WebP · 最多 4 张 · 单张不超过 10 MB</small><input id="photo-input" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden></label><div id="photo-list" class="photo-list"></div><p id="photo-status" class="subtle" role="status">上传前会在本机压缩照片。请避免包含人脸、门牌和其他个人信息。</p><label>描述你观察到的情况<textarea name="description" required minlength="8" maxlength="3000" placeholder="例如：二楼窗户右上方有一条斜向裂纹，发现约两周，暂不清楚是否扩大。"></textarea></label></fieldset>
    <fieldset class="form-section"><legend><span class="step-index">03</span>补充观察信息</legend><p class="muted">这些信息将随照片保存在报告中，帮助理解观察背景。</p>${questionList.map(([key, title, options]) => `<div class="question"><p>${title}</p><div class="options">${options.map(o => `<label class="option"><input type="radio" name="${key}" value="${o}" required><span>${o}</span></label>`).join('')}</div></div>`).join('')}</fieldset>
    <fieldset class="form-section"><legend><span class="step-index">04</span>生成方式</legend><label>本次检查模式<select name="mode" id="mode-select"><option value="demo">演示模式 · 不调用 AI，不分析照片</option><option value="live" ${config.configured ? '' : 'disabled'}>真实 AI 观察${config.configured ? ' · ' + escape(config.model) : ' · 尚未配置服务'}</option></select></label><p id="mode-info" class="mode-info">演示模式根据填写信息生成示例记录，照片仅存档，不生成图像识别结果。</p><label id="consent-label" class="consent" hidden><input type="checkbox" name="consent"><span>同意将本次房屋信息、照片和描述发送给服务器配置的 AI 服务进行辅助观察。请确认你有权使用这些资料。</span></label></fieldset>
    <p id="inspection-error" class="error" role="alert"></p><div class="form-actions"><button type="submit" class="button primary" id="generate-button">生成并保存检查报告 ↗</button><span id="generation-status" class="progress-label" role="status"></span></div>
    </form><aside class="side-guide"><span class="eyebrow">BEFORE YOU START</span><h3>拍清楚，也说清楚</h3><ul><li>在安全、光线充足的位置拍摄。</li><li>近景记录细节，全景交代位置。</li><li>记录发现时间，以及近期变化。</li><li>不同日期的记录有助于后续对照。</li></ul><hr><h3>观察有边界</h3><p>照片不能揭示所有结构问题。这里不会给出“房屋安全”或“可以入住”的结论，也不提供施工加固方案。</p><hr><p>${config.configured ? '真实 AI 模式可用；只有选择并同意后才发送资料。' : '尚未配置 AI 服务。你可以先用演示模式体验建档、上传、问答和报告流程。'}</p></aside></div>` : emptyHouse());
  const form = $('#inspection-form');
  if (!form) return;
  $('#photo-input').addEventListener('change', addPhotos);
  $('#mode-select').addEventListener('change', () => {
    const live = $('#mode-select').value === 'live';
    $('#mode-info').textContent = live ? '本次照片与资料将发送给所配置的外部 AI 服务。模型可能出错，报告会保留不确定性。' : '演示模式根据填写信息生成示例记录，照片仅存档，不生成图像识别结果。';
    $('#consent-label').hidden = !live;
    form.elements.consent.required = live;
  });
  form.addEventListener('submit', generate);
}
async function compress(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 照片');
  if (file.size > 10 * 1024 * 1024) throw new Error('单张原始照片不能超过 10 MB');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('照片无法读取，请换一张图片'); });
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  return canvas.toDataURL('image/jpeg', .82);
}
async function addPhotos(event) {
  const input = event.target;
  const files = [...input.files];
  if (photos.length + files.length > 4) { toast('最多上传 4 张照片，请减少选择数量'); input.value = ''; return; }
  input.disabled = true; $('#generate-button').disabled = true; $('#photo-status').textContent = '正在本机处理照片…';
  try { const added = await Promise.all(files.map(compress)); photos.push(...added); renderPhotos(); }
  catch (e) { toast(e.message); }
  finally { input.disabled = false; input.value = ''; $('#generate-button').disabled = false; $('#photo-status').textContent = `已选择 ${photos.length} 张照片。照片保存在当前浏览器，真实 AI 模式仅在确认后发送。`; }
}
function renderPhotos() { $('#photo-list').innerHTML = photos.map((p, i) => `<div class="photo-item"><img src="${p}" alt="本次检查照片 ${i + 1}"><button type="button" data-action="remove-photo" data-index="${i}" aria-label="移除第 ${i + 1} 张照片">×</button></div>`).join(''); }
async function generate(event) {
  event.preventDefault(); if (busy) return;
  const form = event.target, data = new FormData(form);
  const error = $('#inspection-error'); error.textContent = '';
  if (!photos.length) { error.textContent = '请至少上传一张现场照片。'; return; }
  const input = { house: state.houses.find(h => h.id === data.get('houseId')), photos: [...photos], description: data.get('description').trim(), answers: Object.fromEntries(questionList.map(([key]) => [key, data.get(key)])), mode: data.get('mode'), consent: data.get('consent') === 'on' };
  busy = true; form.inert = true; $('#generation-status').textContent = input.mode === 'live' ? 'AI 正在观察照片，通常需要十几秒…' : '正在整理并保存记录…';
  try {
    const response = await fetch('/api/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(75000) });
    const report = await response.json(); if (!response.ok) throw new Error(report.error || '生成失败');
    report.photos = input.photos;
    await persist({ ...state, reports: [report, ...state.reports] });
    busy = false; location.hash = '#report/' + report.id; toast('检查报告已保存到本地工作空间');
  } catch (e) { error.textContent = e.name === 'TimeoutError' ? '请求超时，未保存报告。请稍后重试。' : e.message || '连接失败，请检查本地服务是否运行。'; }
  finally { busy = false; if (form.isConnected) { form.inert = false; $('#generation-status').textContent = ''; } }
}
function reports() {
  app.innerHTML = heading('检查报告', '保留每次观察的依据，也记录我们还不知道的事情。', '<a href="#inspect" class="button primary">＋ 发起检查</a>') + (state.reports.length ? `<div class="panel">${state.reports.map(reportRow).join('')}</div>` : '<div class="panel empty"><div class="empty-icon">▤</div><h3>还没有检查报告</h3><p>完成一次检查后，就可以在这里查看和导出记录。</p><a href="#inspect" class="button">开始第一次检查 ↗</a></div>');
}
function reportDetail(id) {
  const r = state.reports.find(r => r.id === id); if (!r) return missing();
  app.innerHTML = `<div class="report-title"><a class="text-button" href="#house/${r.houseId}">← 返回房屋档案</a><span class="eyebrow">OBSERVATION REPORT</span>${heading('一份有据可循的房屋观察', '照片、现场信息与后续步骤，归档在一起。', modePill(r))}</div><div class="report-layout"><article class="report-paper"><h2>${escape(r.house.name)}</h2><div class="report-meta">${escape(r.house.region)} · ${r.house.year} 年建成 · ${r.house.floors} 层 · ${escape(r.house.structure)}<br>记录时间：${date(r.createdAt)}<br>报告编号：${r.id.slice(0, 8).toUpperCase()} · ${r.mode === 'demo' ? '演示记录，未分析图片' : 'AI 辅助观察，需人工复核'}</div><div class="priority-box"><strong>${escape(r.priority)}</strong><p>${escape(r.priorityBasis)}</p></div><section class="report-block"><h3>01 / 记录摘要</h3><p>${escape(r.summary)}</p></section><section class="report-block"><h3>02 / 现场描述与补充信息</h3><p>${escape(r.description)}</p><ul>${questionList.map(([key, title]) => `<li>${title} ${escape(r.answers[key])}</li>`).join('')}</ul></section>${[['03 / ' + (r.mode === 'demo' ? '已归档信息' : '照片辅助观察'), r.observations], ['04 / 尚不能确认', r.uncertainties], ['05 / 后续步骤建议', r.suggestions]].map(([title, lines]) => `<section class="report-block"><h3>${title}</h3><ul>${lines.map(x => `<li>${escape(x)}</li>`).join('')}</ul></section>`).join('')}<section class="report-block"><h3>06 / 本次照片</h3><div class="report-photos">${r.photos.map((p, i) => `<img src="${p}" alt="归档照片 ${i + 1}">`).join('')}</div></section><div class="report-disclaimer">${escape(r.disclaimer)}</div></article><aside class="report-side"><div class="panel"><span class="eyebrow">KEEP A RECORD</span><h3>保存与分享</h3><button class="button primary" data-action="print">打印 / 另存为 PDF ↗</button><button class="button" data-action="export-report" data-id="${r.id}">导出报告数据 ↓</button><p>分享前请检查照片和档案中是否包含个人信息。导出的数据包含本次照片。</p></div><div class="panel"><h3>持续观察，留下变化</h3><p>后续可为同一栋房屋新增检查，记录不同日期的情况。系统保留历次记录，暂不自动判断变化幅度。</p><a class="text-button" href="#inspect/${r.houseId}">为这栋房屋再次检查 ↗</a></div><button class="text-button" data-action="delete-report" data-id="${r.id}">删除这份报告</button></aside></div>`;
}
function missing() { app.innerHTML = '<div class="panel empty"><h2>没有找到这份记录</h2><p>记录可能已被删除，或属于另一个浏览器。</p><a href="#dashboard" class="button">返回工作台</a></div>'; }
function route() {
  const [page = 'dashboard', id] = location.hash.slice(1).split('/');
  const current = ['house', 'houses'].includes(page) ? 'houses' : page === 'report' ? 'reports' : page;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === current));
  $('#breadcrumb').textContent = ({ dashboard: '工作台', houses: '房屋档案', inspect: '发起检查', reports: '检查报告' })[current] || '工作台';
  if (page === 'houses') houses(); else if (page === 'house') houseDetail(id); else if (page === 'inspect') inspect(id); else if (page === 'reports') reports(); else if (page === 'report') reportDetail(id); else dashboard();
  window.scrollTo(0, 0);
}
document.addEventListener('click', async event => {
  const target = event.target.closest('[data-action]'); if (!target) return;
  const { action, id, index } = target.dataset;
  try {
    if (action === 'add-house') { $('#house-error').textContent = ''; $('#house-form').reset(); $('#house-form').elements.year.max = new Date().getFullYear(); $('#house-dialog').showModal(); }
    if (action === 'remove-photo') { photos.splice(Number(index), 1); renderPhotos(); $('#photo-status').textContent = `已选择 ${photos.length} 张照片。`; }
    if (action === 'print') window.print();
    if (action === 'export-report') download(state.reports.find(r => r.id === id), `house-report-${id.slice(0, 8)}.json`);
    if (action === 'delete-report' && confirm('确定删除这份检查报告及其照片？此操作无法撤销。')) { await persist({ ...state, reports: state.reports.filter(r => r.id !== id) }); location.hash = '#reports'; toast('报告已删除'); }
    if (action === 'delete-house' && confirm('确定删除这栋房屋，以及它的全部检查报告和照片？建议先备份。此操作无法撤销。')) { await persist({ houses: state.houses.filter(h => h.id !== id), reports: state.reports.filter(r => r.houseId !== id) }); location.hash = '#houses'; toast('房屋档案及关联报告已删除'); }
  } catch (e) { toast(e.message); }
});
$('#close-dialog').addEventListener('click', () => $('#house-dialog').close());
$('#house-form').addEventListener('submit', async event => {
  event.preventDefault(); const data = Object.fromEntries(new FormData(event.target));
  if (!data.name.trim() || !data.region.trim()) { $('#house-error').textContent = '请填写房屋名称和所在地区'; return; }
  const house = { id: crypto.randomUUID(), name: data.name.trim(), region: data.region.trim(), year: Number(data.year), floors: Number(data.floors), structure: data.structure, createdAt: new Date().toISOString() };
  const button = event.target.querySelector('[type=submit]'); button.disabled = true;
  try { await persist({ ...state, houses: [house, ...state.houses] }); $('#house-dialog').close(); if (location.hash.startsWith('#inspect')) inspect(house.id); else { location.hash = '#houses'; houses(); } toast('房屋档案已建立'); }
  catch (e) { $('#house-error').textContent = e.message; } finally { button.disabled = false; }
});
$('#export-all').addEventListener('click', () => download({ version: 1, exportedAt: new Date().toISOString(), ...state }, 'home-observatory-backup.json'));
function validateBackup(data) {
  if (data.version !== 1 || !Array.isArray(data.houses) || !Array.isArray(data.reports) || data.houses.length > 1000 || data.reports.length > 1000) throw new Error('备份格式不正确');
  const ids = new Set();
  for (const h of data.houses) {
    if (!/^[a-f0-9-]{36}$/i.test(h.id) || ids.has(h.id) || !h.name || typeof h.name !== 'string' || h.name.length > 50 || typeof h.region !== 'string' || h.region.length > 100 || !Number.isInteger(h.year) || h.year < 1800 || h.year > 2100 || !Number.isInteger(h.floors) || h.floors < 1 || h.floors > 100 || typeof h.structure !== 'string' || h.structure.length > 50 || !Number.isFinite(Date.parse(h.createdAt))) throw new Error('备份中的房屋资料不完整');
    ids.add(h.id);
  }
  const reportIds = new Set();
  for (const r of data.reports) {
    if (!/^[a-f0-9-]{36}$/i.test(r.id) || reportIds.has(r.id) || !ids.has(r.houseId) || r.house?.id !== r.houseId || !['demo', 'live'].includes(r.mode) || !Number.isFinite(Date.parse(r.createdAt)) || !Array.isArray(r.photos) || !r.photos.length || r.photos.length > 4 || r.photos.some(p => typeof p !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p) || p.length > 2200000)) throw new Error('备份中的报告或照片格式不正确');
    for (const key of ['summary', 'description', 'priority', 'priorityBasis', 'disclaimer']) if (typeof r[key] !== 'string' || r[key].length > 5000) throw new Error('备份中的报告内容不完整');
    for (const key of ['observations', 'uncertainties', 'suggestions']) if (!Array.isArray(r[key]) || r[key].some(x => typeof x !== 'string' || x.length > 5000)) throw new Error('备份中的报告条目不完整');
    if (!r.answers || questionList.some(([key, , opts]) => !opts.includes(r.answers[key]))) throw new Error('备份中的补充问答不完整');
    if (typeof r.house.name !== 'string' || typeof r.house.region !== 'string' || typeof r.house.structure !== 'string' || !Number.isInteger(r.house.year) || !Number.isInteger(r.house.floors)) throw new Error('备份中的报告房屋快照不完整');
    reportIds.add(r.id);
  }
  return { houses: data.houses, reports: data.reports };
}
$('#import-all').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  try { if (file.size > 150 * 1024 * 1024) throw new Error('备份文件超过 150 MB'); const next = validateBackup(JSON.parse(await file.text())); if (confirm(`恢复 ${next.houses.length} 栋房屋和 ${next.reports.length} 份报告？将替换当前工作空间，建议先备份。`)) { await persist(next); route(); toast('备份已恢复'); } }
  catch (e) { toast(e instanceof SyntaxError ? '这不是有效的 JSON 备份文件' : e.message); }
  finally { event.target.value = ''; }
});
window.addEventListener('hashchange', () => { if (busy) { toast('检查正在生成，请等待完成后再切换页面'); return; } route(); });
window.addEventListener('beforeunload', event => { if (busy) { event.preventDefault(); event.returnValue = ''; } });
try { state = await load(); $('#nav-count').textContent = state.houses.length; try { config = await (await fetch('/api/status')).json(); } catch { toast('服务状态暂不可用，请确认本地服务正在运行'); } route(); }
catch (e) { app.innerHTML = `<div class="panel empty"><h2>工作空间暂时无法打开</h2><p>${escape(e.message)}</p></div>`; }
