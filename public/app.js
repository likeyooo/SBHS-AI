import { $, $$, actions, add, btn, empty, esc, head, homeRow, icon, link, source, titleOf } from './ui.js';
import { emergency, ensure, localDay, makeLocalReport, outcomeLabels } from './domain.js';
import { maxBackup, readBackup } from './archive.js';
import { makePart, partition } from './backups.js';
import { api, clearDraft, download, draftOf, listDrafts, localChange, localMedia, localState, saveBlob, saveDraft } from './storage.js';
import { analyze, compress, drawBox } from './photo.js';
import { openCrop } from './crop.js';
import { installMotion } from './motion.js';
import { dashboard, comparison, filterReports, housePage, media, noHouses, reportLibrary, reportPage } from './pages.js';
import { authForm, guidePage, settingsPage } from './help.js';
import { cancel, dialogTitle, error, followForm, houseForm, inspection, inspectPhotos, newDraft, sampleDraft } from './forms.js';

const content = $('#content'), dialog = $('#dialog');
const motion = installMotion(content, $('.mast'));
const nav = [
  ['dashboard','工作台','dash'], ['houses','房屋档案','home'], ['inspect','发起检查','camera'], ['reports','检查报告','report']
];
$('#navigation').innerHTML = nav.map(([key,name,glyph]) =>
  `<a href="#${key}" data-nav="${key}">${icon(glyph,19)}${name}</a>`).join('');
let state, user = null, config = {}, drafts = [], current, house, draft, cropCarry;
let sessionDrafts = new Map();
let routeId = 0, timer, busy = false, writing = Promise.resolve(), editing = false;
let active = location.hash, compare, draftTimer, queued = false, saving = 0;
let backupParts = [];
const during = () => busy || queued || saving > 0;
const modal = (html, cls = '') => {
  if (dialog.open) dialog.close();
  dialog.className = cls;
  dialog.innerHTML = html;
  dialog.showModal();
  dialog.scrollTop = 0;
  return dialog;
};
function close() {
  dialog.close();
  dialog.innerHTML = '';
}
function toast(message) {
  const box = $('#toast');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => box.hidden = true, 4500);
}
function showError(e) {
  $('#toast').hidden = true;
  const message = e.message || '操作未成功，请稍后再试';
  const alert = $('.error', dialog.open ? dialog : content);
  if (alert) {
    alert.textContent = message;
    if (draft && /刷新|未保存|存储权限|存储空间/.test(message)) {
      const holder = document.createElement('div');
      holder.innerHTML = btn('重新读取已保存的草稿','read-latest','history','link');
      alert.append(holder);
    }
    alert.scrollIntoView({ block:'nearest' });
  } else toast(message);
}
function ask(title, description, label, proceed, danger = false) {
  const box = modal(`${dialogTitle(title)}<p>${esc(description)}</p>${error}
    ${actions(cancel, btn(label, 'accept', null, danger ? 'destructive' : 'primary'))}`);
  $('[data-action="accept"]', box).onclick = () => run(async () => { await proceed(); close(); });
}
async function run(callback) {
  if (busy) return;
  busy = true;
  const button = document.activeElement?.closest('button');
  if (button) button.disabled = true;
  const region = dialog.open ? dialog : content;
  region.setAttribute('aria-busy', 'true');
  const alert = $('.error', region);
  if (alert) alert.textContent = '';
  try { await callback(); }
  catch (e) { showError(e); }
  finally {
    if (button) button.disabled = false;
    region.removeAttribute('aria-busy');
    busy = false;
    if (location.hash !== active) await route();
  }
}
function go(target) {
  if (location.hash === '#' + target) return route();
  location.hash = target;
}
function missing() {
  return empty('没有找到这份记录', '可能已被删除，或属于另一个工作空间。', link('回到工作台','dashboard','home','outline'));
}
async function refresh() {
  const owner = user;
  const next = owner ? await api('workspace', null, owner.id) : await localState();
  if (owner !== user) return;
  state = next;
  drafts = user ? Array.from(sessionDrafts.keys()) : await listDrafts();
}
async function commit(action) {
  const owner = user;
  const next = owner ? await api('change', { revision: state.revision, action }, owner.id) :
    await localChange(state.revision, action);
  ensure(owner === user, '工作空间已切换，请重新打开');
  state = next;
  if (action.type === 'new-report') sessionDrafts.delete(action.report.houseId);
  if (action.type === 'remove-house') sessionDrafts.delete(action.id);
  drafts = user ? Array.from(sessionDrafts.keys()) : await listDrafts();
}
const photosFor = async id => user ? (await api('media/' + id, null, user.id)).photos : localMedia(id);
const loadReport = async row => ({ ...row, photos: await photosFor(row.id) });

function persistDraft(d) {
  const owner = user;
  writing = writing.catch(() => {}).then(async () => {
    if (owner !== user) return;
    if (owner) sessionDrafts.set(d.houseId, d);
    else {
      d.token = await saveDraft(d);
      if ($('#draft-state') && d === draft) $('#draft-state').textContent = '已保存本机草稿';
    }
    if (!drafts.includes(d.houseId)) drafts.push(d.houseId);
  });
  return writing;
}
function schedule() {
  clearTimeout(draftTimer);
  queued = true;
  if ($('#draft-state')) $('#draft-state').textContent = user ? '草稿仅在当前页面保留' : '正在保存…';
  draftTimer = setTimeout(() => flush().catch(showError), 260);
}
async function flush() {
  clearTimeout(draftTimer);
  if (queued && draft) {
    queued = false;
    saving++;
    try { await persistDraft(draft); }
    catch (e) {
      queued = true;
      if ($('#draft-state')) $('#draft-state').textContent = '草稿未保存';
      throw e;
    } finally { saving--; }
  } else {
    await writing.catch(() => {});
    ensure(!queued, '草稿保存失败。可先复制现场描述，刷新后读取最新草稿。');
  }
}
function pullDraft() {
  const form = $('#inspection');
  if (!form || !draft) return;
  const values = Object.fromEntries(new FormData(form));
  if (values.concern && values.concern !== draft.concern) delete draft.answers.detail;
  for (const key of ['spot','description','observedAt','concern','due']) {
    if (key in values) draft[key] = values[key];
  }
  for (const key of ['urgency','detail','onset','change','event','location']) {
    if (key in values) draft.answers[key] = values[key];
  }
}
function renderStep() {
  const spots = [...new Set(state.reports.filter(r => r.houseId === house.id && r.spot).map(r => r.spot))];
  content.innerHTML = inspection(house, draft, spots, user, config);
  focusPage();
}
function focusPage() {
  content.focus({preventScroll:true});
  window.scrollTo(0,0);
  motion.mount();
}
function redrawPhotos() {
  $('#photos').innerHTML = inspectPhotos(draft);
  $('#inspect-drop').hidden = draft.photos.length >= 4;
}

async function photoDialog(url, old = null, index = -1, quick = false, sample = false) {
  const own = draft;
  await openCrop({ url, old, quick, sample, modal,
    complete: async (photo, note) => {
      if (quick) {
        cropCarry = { photo, note };
        close();
        go('inspect');
      } else {
        ensure(own && draft === own, '检查已切换');
        if (index < 0) index = own.photos.length;
        own.photos[index] = photo;
        own.notes[index] = note;
        redrawPhotos();
        schedule();
        await flush();
        close();
      }
    }
  });
}
async function example() {
  const row = sampleDraft();
  const h = { name: '示例小楼', id: crypto.randomUUID(), createdAt:new Date().toISOString(), year: 2008,
    structure:'钢筋混凝土结构', region:'示例地区', floors:2 };
  return makeLocalReport(row, h, [await analyze(row.photos[0], 'concrete')]);
}
function chooser() {
  const carried = cropCarry ? `<div class="item carried"><img src="${cropCarry.photo}" alt="待添加照片"><div class="grow">
    <b>本次快速观察</b><small>选择一栋房屋，照片将加入草稿。</small></div>${btn('移除', 'forget-quick','','plain')}</div>` : '';
  return head('选择房屋', '每栋房屋单独保存检查记录。', state.houses.length ? add() : '') + carried +
    (state.houses.length ? '<div class="rows">' + state.houses.map(h =>
      homeRow(h, state.reports, drafts.includes(h.id))).join('') + '</div>' : noHouses());
}
function filter() {
  // Typing in search should update the list immediately, without replaying its entrance.
  const results = $('#results');
  motion.clear(results);
  results.innerHTML = filterReports(state.reports,$('#search').value,$('#filter-house').value,$('#filter-state').value);
}
function navState(page) {
  const path = ({ house:'houses',report:'reports',compare:'reports',example:'reports' })[page] || page;
  $('.account').innerHTML = icon(user?'profile':'lock',17) + `<span>${user ? esc(user.name) : '本机数据'}</span>`;
  for (const a of $$('[data-nav]')) {
    if (a.dataset.nav === path) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  document.title = ((nav.find(n => n[0]===path)?.[1]) ?? (path === 'guide' ? '使用说明' : '数据与账号')) + ' · SBHS-AI';
}

async function route() {
  if (location.hash === '#content') {
    history.replaceState(null, '', active || location.pathname);
    content.focus();
    return;
  }
  const seq = ++routeId;
  const nextHash = location.hash;
  // Both the bare URL and #dashboard show the same page. Preserve its revealed cards and open tips.
  if (nextHash !== active && (nextHash || '#dashboard') === (active || '#dashboard') && $('.hero', content)) {
    active = nextHash;
    window.scrollTo(0,0);
    content.focus({preventScroll:true});
    return;
  }
  try {
    if (draft) await flush();
    if (seq !== routeId) return;
    active = nextHash;
    const [page, id, other] = (active.slice(1) || 'dashboard').split('/');
    close();
    current = null; compare = null; draft = null; house = null;
    if (page !== 'inspect') cropCarry = null;
    content.innerHTML = '<p class="loading" role="status">正在读取…</p>';
    navState(page);
    let html;
    const h = state.houses.find(h => h.id === id);
    if (page === 'dashboard') html = dashboard(state, drafts, user);
    else if (page === 'houses') html = head('房屋档案','每栋房屋的基本信息与历次检查。',state.houses.length?add():'') +
      (state.houses.length ? '<div class="rows">' + state.houses.map(h => homeRow(h,state.reports,drafts.includes(h.id))).join('') + '</div>' : noHouses());
    else if (page === 'house' && h) {
      house = h;
      html = housePage(h, state.reports, drafts.includes(id));
    } else if (page === 'inspect' && !id) html = chooser();
    else if (page === 'inspect' && h) {
      const saved = user ? sessionDrafts.get(h.id) : await draftOf(h.id);
      const ref = other && state.reports.find(r => r.id === other && r.houseId === h.id);
      const d = saved || newDraft(h.id, ref);
      if (ref && seq === routeId) toast(saved ? '这栋房屋有未完成的检查，已为你恢复草稿。' : '已带入上次的位置和现象，请补充本次记录。');
      if (seq !== routeId) return;
      draft = d;
      house = h;
      if (cropCarry) {
        if (draft.photos.length < 4 && !draft.photos.includes(cropCarry.photo)) {
          draft.photos.push(cropCarry.photo); draft.notes.push(cropCarry.note); draft.step = 1;
          schedule();
          toast('照片已加入检查，请补充现场信息');
        } else toast('草稿照片已满或已添加过这张照片');
        cropCarry = null;
      }
      renderStep();
      return;
    } else if (page === 'reports') html = reportLibrary(state);
    else if (page === 'example' || page === 'report') {
      const row = state.reports.find(r => r.id === id);
      if (row || page === 'example') {
        const report = page === 'example' ? await example() : await loadReport(row);
        if (seq !== routeId) return;
        current = report;
        html = reportPage(current, state.reports, page === 'example');
      }
    } else if (page === 'compare') {
      const a = state.reports.find(r => r.id === id), b = state.reports.find(r => r.id === other);
      if (a && b && id !== other && a.houseId === b.houseId) {
        const rows = await Promise.all([loadReport(a),loadReport(b)]);
        if (seq !== routeId) return;
        compare = { a:rows[0], b:rows[1] };
        html = comparison(compare.a, compare.b, state.reports);
      }
    } else if (page === 'guide') html = guidePage();
    else if (page === 'settings') html = settingsPage(user,state,config);
    if (seq !== routeId) return;
    content.innerHTML = html || missing();
    if ($('#results')) filter();
    connection();
    focusPage();
  } catch (e) {
    if (seq !== routeId) return;
    if (queued && draft) {
      history.replaceState(null,'',active);
      showError(e);
    } else content.innerHTML = empty('暂时无法打开',e.message,btn('重新读取','refresh','history'));
  }
}

async function handleInspection(form) {
  pullDraft();
  ensure(draft.answers.urgency !== emergency[2], '请立即撤离，暂停检查');
  if (draft.step === 1) {
    ensure(draft.spot.trim() && draft.description.trim(), '请填写具体位置和现场描述');
  }
  if (draft.step === 2) ensure(draft.photos.length > 0, '至少添加一张照片');
  if (draft.step !== 3) {
    draft.step++;
    schedule(); await flush();
    renderStep();
    return;
  }
  await flush();
  const button = $('button[type=submit]', form);
  const label = button.innerHTML;
  try {
    button.textContent = '正在保存…';
    const report = makeLocalReport(draft, house, draft.notes);
    if (form.elements.consent?.checked) {
      const external = await api('inspect', { mode:'live', consent:true, photos: draft.photos }, user.id);
      report.mode = 'live';
      report.model = config.model;
      report.observations = external.observations;
      report.summary = external.summary;
    }
    await commit({ type:'new-report', report, draftToken:draft.token ?? null });
    draft = null;
    go('report/' + report.id);
    toast('报告已保存');
  } finally { button.innerHTML = label; }
}
async function houseSubmit(values) {
  const h = { ...values, name: values.name.trim(), region: values.region.trim(),
    year: values.year ? Number(values.year) : null, floors: Number(values.floors),
    id: editing ? house.id : crypto.randomUUID(), createdAt: editing ? house.createdAt : new Date().toISOString() };
  ensure(h.name, '请填写房屋名称');
  ensure(!state.houses.some(item => item.id !== h.id && item.name === h.name), '已存在同名档案，请换个名称');
  await commit({ type:editing ? 'edit-house' : 'new-house', house:h });
  close();
  const inspect = location.hash === '#inspect';
  go((inspect ? 'inspect/' : 'house/') + h.id);
  toast(editing ? '档案已更新' : '已建立房屋档案');
}
function clearPrivate() {
  clearTimeout(draftTimer);
  queued = false;
  sessionDrafts.clear();
  backupParts = [];
  user = current = compare = draft = cropCarry = house = state = null;
  drafts = [];
  routeId++;
  close();
  content.replaceChildren();
}
async function switchUser(value) {
  clearPrivate();
  user = value;
  await refresh();
  history.replaceState(null,'','#settings');
  await route();
}
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sbhs-session') : null;
function newSession() { channel?.postMessage('changed'); }
async function authenticate(type, values) {
  ensure(!Object.hasOwn(values,'repeat') || values.repeat === values.password,'两次密码不一致');
  delete values.repeat;
  const data = await api(type,values,user?.id);
  newSession();
  await switchUser(data.user ?? null);
  if (data.recovery) {
    modal(`${dialogTitle('请单独保存恢复码')}<p>忘记密码时需要使用，关闭后无法再次查看。请勿与他人分享。</p>
      <code class="recovery">${esc(data.recovery)}</code>${actions(btn('我已保存','close','check','primary'))}`);
  } else toast(data.user ? '已登录' : '账号已删除');
}
document.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  run(async () => {
    if (form.id === 'house-form') await houseSubmit(values);
    if (form.id === 'inspection') await handleInspection(form);
    if (form.id === 'follow-form') {
      await commit({ type:'follow',id:current.id,followUp:{...values,done:!!values.done} });
      await route();
      $('#follow')?.scrollIntoView({block:'center'});
      toast('已更新跟进记录');
    }
    if (form.id === 'auth') await authenticate(form.dataset.type, values);
  });
});

function showPhoto(button) {
  const r = current || [compare.a, compare.b].find(item => item.id === button.dataset.id);
  const i = Number(button.dataset.i), note = r.notes?.[i];
  modal(`${dialogTitle('照片 ' + (i+1))}
    <div class="enlarged"><img id="big-image" src="${r.photos[i]}" alt="${esc(titleOf(r))}">
    <canvas id="big-region" hidden></canvas></div>
    ${note?.kind === 'concrete' ? `<p>${esc(outcomeLabels[note.outcome])}</p>
      <label class="check"><input type="checkbox" id="toggle-region">显示当时选择的区域</label>` : ''}
    ${location.hash==='#example'?source:''}`, 'large-dialog');
  const input = $('#toggle-region');
  if (input) input.onchange = () => {
    const image = $('#big-image'), canvas = $('#big-region');
    drawBox(canvas, image, note.box);
    image.hidden = input.checked;
    canvas.hidden = !input.checked;
  };
}
async function backupPart(index) {
  const owner = user;
  const output = await makePart(backupParts[index],loadReport,async () =>
    (owner ? await api('workspace',null,owner.id) : await localState()).revision);
  ensure(user === owner, '账号已切换');
  const suffix = backupParts.length>1 ? '-' + (index+1) + 'of' + backupParts.length : '';
  download(output,'SBHS-备份-' + localDay() + suffix + '.json');
}
async function backup() {
  const { parts } = partition(state);
  backupParts = parts;
  if (parts.length === 1) return backupPart(0);
  modal(dialogTitle('分批导出备份') + `<p>照片较多。请分别下载全部 ${parts.length} 个文件，恢复时可按任意顺序逐个导入。</p>
    <div class="stack backup-list">${parts.map((part,i) =>
      btn('下载第 ' + (i+1) + ' 份 · ' + part.reports.length + ' 个报告', 'backup-part','export','outline',`data-i="${i}"`)).join('')}</div>${error}`);
}
async function importFile(file) {
  ensure(file.size <= maxBackup, '备份文件不能超过 100 MB');
  let raw;
  try { raw = JSON.parse(await file.text()); }
  catch { throw new Error('无法读取，请使用 JSON 格式的完整备份'); }
  const data = readBackup(raw);
  ensure(data.houses.length > 0, '备份中没有房屋档案');
  ask('确认导入', '将添加 ' + data.houses.length + ' 栋房屋和 ' + data.reports.length + ' 份报告到' +
    (user ? '账号中，并上传照片到本机服务。' : '本机工作空间。') + '请只导入你信任的文件。', '导入', async () => {
      await commit({type:'restore',data:{...data,version:2}});
      go('houses');
      toast('备份已导入');
    });
}

async function actionOf(button) {
  const action = button.dataset.action;
  const index = Number(button.dataset.i);
  switch (action) {
    case 'close': close(); break;
    case 'reconnect': {
      const updated = await api('status');
      if (updated.user?.id !== user?.id) {
        toast('账号状态已有变化，请保存当前内容后刷新页面');
        break;
      }
      config = updated;
      connection();
      if (location.hash==='#settings') await route();
      toast('已连接到服务');
      break;
    }
    case 'refresh': await refresh(); await route(); break;
    case 'add-house':
    case 'edit-house':
      editing = action === 'edit-house';
      modal(houseForm(editing ? house : {}, location.hash === '#inspect')); break;
    case 'remove-house':
      ask('删除这栋房屋？','将一并删除“' + house.name + '”的所有报告、照片和草稿，无法撤销。','确认删除', async () => {
        await commit({type:'remove-house',id:house.id}); go('houses'); toast('房屋档案已删除');
      }, true); break;
    case 'read-latest':
      ask('重新读取草稿？','当前页面未保存的输入会丢失。其他页面已保存的内容不会被改动。','重新读取',async () => {
        clearTimeout(draftTimer);
        queued = false;
        await writing.catch(() => {});
        draft = null;
        await refresh();
        await route();
      });
      break;
    case 'discard':
      ask('放弃本次检查？','将清除当前草稿和其中的照片，已保存的报告不受影响。','放弃草稿', async () => {
        clearTimeout(draftTimer); queued = false; await writing.catch(() => {});
        if (!user) await clearDraft(house.id,draft?.token);
        else sessionDrafts.delete(house.id);
        draft = null;
        drafts = user ? Array.from(sessionDrafts.keys()) : await listDrafts();
        go('dashboard');
      },true); break;
    case 'prev':
      pullDraft(); draft.step--; schedule(); await flush(); renderStep(); break;
    case 'remove-photo':
      draft.photos.splice(index,1); draft.notes.splice(index,1);
      redrawPhotos(); schedule(); await flush(); break;
    case 'edit-photo':
      await photoDialog(draft.photos[index],draft.notes[index],index); break;
    case 'quick-example':
      await photoDialog('/vision/example.jpg',null,-1,true,true); break;
    case 'forget-quick':
      cropCarry = null; await route(); break;
    case 'example': close(); go('example'); break;
    case 'zoom': showPhoto(button); break;
    case 'pdf': {
      const previous = button.innerHTML;
      button.textContent = '正在排版…';
      const report = current, sample = location.hash === '#example';
      try {
        const { renderPDF } = await import('./pdf.js');
        const blob = await renderPDF(report, sample);
        ensure(report === current,'工作空间已切换');
        saveBlob(blob,'SBHS-' + (sample ? '示例' : '观察') + '报告-' + report.id.slice(0,8) + '.pdf');
      } finally { button.innerHTML = previous; }
      break;
    }
    case 'print': window.print(); break;
    case 'export-report':
      download({version:2,exportedAt:new Date().toISOString(),houses:[current.house],reports:[current]},
        'SBHS-报告-' + current.id.slice(0,8) + '.json'); break;
    case 'remove-report':
      ask('删除报告？','这份检查报告、照片和跟进记录将被永久删除。','确认删除', async () => {
        await commit({type:'remove-report',id:current.id}); go('reports'); toast('报告已删除');
      },true); break;
    case 'follow': modal(followForm(current.followUp)); break;
    case 'reset-filter':
      $('#search').value = $('#filter-house').value = $('#filter-state').value = ''; filter(); break;
    case 'slider': {
      const { inspectPair } = await import('./compare.js');
      inspectPair(compare, modal, dialogTitle);
      break;
    }
    case 'compare-pic': {
      const side = button.dataset.side;
      $('.compare-images[data-side="' + side + '"]').innerHTML = media(compare[side],index);
      for (const b of $$('button',button.parentElement)) b.setAttribute('aria-pressed',b===button);
      break;
    }
    case 'export-all': await backup(); break;
    case 'backup-part':
      await backupPart(index);
      button.textContent = '第 ' + (index+1) + ' 份已发起下载 · 重新下载';
      break;
    case 'login': case 'signup': case 'password': case 'recover': case 'delete-account':
      modal(authForm(action)); break;
    case 'logout':
      await api('logout',{},user.id);
      newSession(); await switchUser(null); toast('已退出账号'); break;
  }
}
// Card whitespace shares the visible primary action. Keep native actions and text selection intact.
content.addEventListener('click', event => {
  if (busy || event.defaultPrevented || event.target.closest('a,button,label,input,details,select,textarea') ||
      !window.getSelection()?.isCollapsed) return;
  const row = event.target.closest('.home-row');
  const card = event.target.closest('.card-slot');
  if (row) $('.rowlink', row).click();
  else if (card) $('#quick-file, .rowhead a', card)?.click();
});
document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button || ['use-crop','quick-start','accept'].includes(button.dataset.action)) return;
  event.preventDefault();
  run(() => actionOf(button));
});
document.addEventListener('input', event => {
  if (event.target.closest('#inspection') && event.target.type !== 'file') {
    pullDraft();
    if (draft.step===1) {
      const paused = draft.answers.urgency === emergency[2];
      $('#urgent').hidden = !paused;
      $('.below-form').hidden = paused;
      $('#first-fields').hidden = $('#proceed').hidden = paused;
      for (const field of $$('input,textarea',$('#first-fields'))) field.disabled = paused;
    }
    schedule();
  } else if (event.target.id==='search') filter();
});

async function choose(files, quick) {
  if (!files.length) return;
  if (quick) {
    ensure(files.length === 1,'快速观察一次只处理一张照片');
    return photoDialog(await compress(files[0]),null,-1,true);
  }
  ensure(draft.photos.length + files.length <= 4,'一次检查最多 4 张照片，请减少选择数量');
  const errors = [];
  for (const file of files) {
    try {
      const photo = await compress(file);
      ensure(!draft.photos.includes(photo), '已跳过重复照片');
      const note = await analyze(photo);
      draft.photos.push(photo);
      draft.notes.push(note);
      redrawPhotos(); schedule();
    } catch (e) { errors.push(e.message); }
  }
  await flush();
  if (errors.length) throw new Error(errors.join(' '));
  if (files.length === 1 && draft.concern === '裂纹') {
    const i = draft.photos.length - 1;
    await photoDialog(draft.photos[i], draft.notes[i], i);
  }
}
document.addEventListener('change', event => {
  const input = event.target;
  if (input.type === 'file') {
    const files = [...input.files];
    input.value = '';
    if (files.length) run(() => input.id==='import' ? importFile(files[0]) : choose(files,input.id==='quick-file'));
  }
  if (input.id==='filter-house' || input.id==='filter-state') filter();
  if (input.dataset.compare) {
    go('compare/' + $('[data-compare=a]').value + '/' + $('[data-compare=b]').value);
  }
});
for (const name of ['dragover','dragleave','drop']) document.addEventListener(name, event => {
  const drop = event.target.closest('.drop');
  if (!drop && !event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  if (!drop || drop.hidden || dialog.open) return;
  drop.classList.toggle('dragging',name === 'dragover');
  if (name === 'drop') {
    const files = [...event.dataTransfer.files];
    run(() => choose(files,drop.id === 'quick-drop'));
  }
});
dialog.addEventListener('cancel', event => {
  if (busy || $('button:disabled',dialog)) event.preventDefault();
  else close();
});
window.addEventListener('hashchange', () => { if (!busy) route(); });
window.addEventListener('beforeunload', event => {
  if (during() || (user && sessionDrafts.size)) { event.preventDefault(); event.returnValue = ''; }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && queued) flush().catch(showError);
  if (!document.hidden && user) api('workspace',null,user.id).catch(() => {});
});
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
document.addEventListener('storage-blocked', () => {
  content.innerHTML = empty('请先关闭旧版页面','关闭其他打开此网站的旧版标签页后，系统会继续升级本机档案。');
});
function accountChanged() {
  if (!user) return;
  clearPrivate();
  location.reload();
}
document.addEventListener('account-changed', accountChanged);
if (channel) channel.onmessage = accountChanged;

let offlineReady = false;
function connection() {
  const offline = !navigator.onLine || config.unreachable;
  const notice = $('#offline');
  notice.hidden = !offline;
  if (offline) {
    notice.innerHTML = `<p>${user ? '连接中断，账号资料暂时无法同步，请保留此页。' :
      '当前使用本机档案，账号服务暂不可用。'}${offlineReady ? ' 本机 AI 可离线使用。' : ''}</p>${btn('检查连接','reconnect','history','link')}`;
  }
  const status = $('#cache-status');
  if (status) status.textContent = offlineReady ? '网页和模型已缓存，可以断网使用本机档案。' :
    '首次使用请保持连接。浏览器允许离线缓存时，网页和模型将保存在此设备。';
}
async function registerOffline() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const ready = navigator.serviceWorker.ready.then(() => { offlineReady=true; connection(); });
    await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
    await ready;
  } catch { connection(); }
}
window.addEventListener('online',connection);
window.addEventListener('offline',connection);
async function boot() {
  try {
    try { config = await api('status'); }
    catch { config = {unreachable:true}; }
    connection();
    registerOffline();
    user = config.user || null;
    await refresh();
    await route();
  } catch (e) {
    content.innerHTML = empty('档案暂时无法打开',e.message,btn('重试','refresh','history'));
  }
}
boot();
