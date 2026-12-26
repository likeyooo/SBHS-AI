import test from 'node:test';
import assert from 'node:assert/strict';
import { changeSet, fresh, mayCompleteFollowUp, planRestore, readBackup, withoutPhotos } from '../public/archive.js';
import { describeTime } from '../public/compare.js';
import { emergency, houseDetails, houseRecord, localDay, makeLocalReport } from '../public/domain.js';
import { houseForm, inspection, newDraft } from '../public/forms.js';
import { settingsPage } from '../public/help.js';
import { dashboard, filterReports, housePage, matchingReports, reportPage } from '../public/pages.js';
import { date, homeRow, houseFacts, human } from '../public/ui.js';
import { fields, note, reportFor, sampleHouse } from './fixtures.mjs';

const bare = () => ({ ...sampleHouse(), region:'', year:null, floors:null, structure:'不确定' });
function on(dayOffset) {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  return localDay(date);
}
function pending(h, offset, description) {
  return { ...reportFor(h), description, followUp:{due:on(offset),done:false,note:''} };
}

test('a nickname is enough to start, restore and report without inventing floors', () => {
  const h = bare();
  assert.match(dashboard(fresh(),[],null),/data-action="start-check"/);
  assert.match(houseForm({},true),/data-inspect="true"/);
  assert.doesNotMatch(houseForm(),/name="floors"[^>]*required/);
  assert.deepEqual(houseRecord(h),h);
  assert.deepEqual(houseDetails(h),[]);
  assert.doesNotMatch(houseFacts(h),/null|0 层/);
  assert.match(housePage(h,[],false),/地上层数<\/dt><dd>未填写/);
  const report = reportFor(h);
  const data = {version:2,houses:[h],reports:[report]};
  const { next } = changeSet(fresh(),{type:'restore',data});
  assert.equal(next.reports[0].house.floors,null);
  assert.doesNotMatch(reportPage(report,[report]),/null 层|undefined 层/);
  for (const floors of [0,-1,1.5,'3',101,undefined]) assert.throws(()=>houseRecord({...h,floors}),/层数/);
});

test('one house opens directly from home and choosing a house never diverts a carried photo', () => {
  const h = bare(), state = {houses:[h],reports:[]};
  assert.match(dashboard(state,[],null),new RegExp('href="#inspect/' + h.id + '"'));
  assert.match(homeRow(h,[],false),new RegExp('href="#house/' + h.id + '"'));
  assert.doesNotMatch(homeRow(h,[],true,true),/href="#house\//);
  assert.match(homeRow(h,[],true,true),/继续草稿/);
  const second = sampleHouse();
  assert.match(dashboard({...state,houses:[h,second]},[h.id,second.id],null),/选择草稿/);
});

test('reinspection links the former record without copying its photos, answers, note or deadline', () => {
  const h = sampleHouse(), prior = pending(h,1,'右侧 <门窗>');
  prior.followUp.note = '<已安排>';
  const d = newDraft(h.id,prior);
  assert.equal(d.referenceId,prior.id);
  assert.equal(d.spot,prior.spot);
  assert.equal(d.concern,prior.concern);
  assert.deepEqual([d.description,d.due,d.photos,d.answers,d.notes],['','',[],{},[]]);
  const html = inspection(h,d,[],null,{},prior);
  assert.match(html,/上次照片/);
  assert.match(html,/右侧 &lt;门窗&gt;/);
  assert.match(html,/&lt;已安排&gt;/);
  assert.doesNotMatch(html,/data:image|<门窗>|<已安排>/);
  const conflict = inspection(h,d,[],null,{},prior,true);
  assert.match(conflict,/已恢复原内容/);
  assert.doesNotMatch(conflict,/上次照片/);
  d.answers.urgency = emergency[2];
  const blocked = inspection(h,d,[],null,{});
  assert.match(blocked,/id="first-fields"[^>]*hidden disabled/);
  assert.match(blocked,/id="proceed" hidden/);
});

test('final review exposes editable input, previews and the number of photos actually analyzed', () => {
  const h = bare(), d = {...fields(), step:3, notes:[note()]};
  const html = inspection(h,d,[],null,{});
  assert.match(html,/已答 5 \/ 5 题/);
  assert.match(html,/修改现场/);
  assert.match(html,/调整照片/);
  assert.match(html,/1 张已用本机 AI 分析/);
  assert.match(html,/放大查看照片 1/);
  assert.doesNotMatch(html,/name="consent"/);
  const context = [{...note(),kind:'context',outcome:'skip'}];
  const record = makeLocalReport(d,h,context);
  assert.equal(record.mode,'record');
  assert.match(record.summary,/未运行裂纹识别/);
  const review = inspection(h,{...d,notes:context},[],{id:'user'},{configured:true,provider:'可选服务',model:'示例'});
  assert.match(review,/仅作现场记录/);
  assert.match(review,/刷新或退出账号后草稿会丢失/);
  assert.match(review,/name="consent"/);
  assert.doesNotMatch(review,/name="consent"[^>]*checked/);
});

test('seepage records avoid irrelevant crack controls and label any carried analysis explicitly', () => {
  const h = bare(), d = {...fields(),step:2,concern:'渗水',notes:[{...note(),kind:'context',outcome:'skip'}]};
  d.answers.detail = '雨后出现';
  const photos = inspection(h,d,[],null,{});
  assert.doesNotMatch(photos,/选择混凝土区域|data-action="edit-photo"/);
  assert.match(photos,/无法判断渗水情况/);
  d.step = 3;
  assert.doesNotMatch(inspection(h,d,[],null,{}),/未运行裂纹识别/);
  assert.equal(makeLocalReport(d,h,d.notes).mode,'record');
  d.notes = [note()];
  assert.match(inspection(h,d,[],null,{}),/无法判断渗水情况/);
  const report = makeLocalReport(d,h,d.notes);
  assert.equal(report.mode,'local');
  assert.match(report.summary,/无法判断渗水情况/);
  assert.equal(report.notes[0].outcome,'signal');
});

test('follow-up order is independent of observation time, completion and reminder dates are reversible', () => {
  const h = sampleHouse(), first = pending(h,-1,'昨日到期'), second = pending(h,0,'今天到期'), third = pending(h,7,'稍后核对');
  const hidden = {...pending(h,-2,'已完成'),followUp:{done:true,due:on(-2),note:'已复核'}};
  first.observedAt = on(-10);
  const reports = [third,second,hidden,first,reportFor(h)];
  const find = status => matchingReports(reports,'',h.id,status);
  assert.deepEqual(find('待跟进'),[first,second,third]);
  assert.deepEqual(find('已到期'),[first]);
  assert.deepEqual(find('今天跟进'),[second]);
  assert.deepEqual(find('已跟进'),[hidden]);
  const html = reportPage(first,reports);
  assert.ok(html.indexOf('标记已跟进') < html.indexOf('<article'));
  assert.match(reportPage(hidden,reports),/撤销完成/);
  assert.doesNotMatch(reportPage(first,reports,true),/编辑跟进|标记已跟进/);
  assert.match(dashboard({houses:[h],reports},[],null),/#reports\/follow/);
  const state = {revision:2,houses:[h],reports:[withoutPhotos(hidden)]};
  const { next,put } = changeSet(state,{type:'follow',id:hidden.id,followUp:{...hidden.followUp,done:false}});
  assert.deepEqual(next.reports[0].followUp,{done:false,due:on(-2),note:'已复核'});
  assert.deepEqual(put,[]);
});

test('search matches notes, original and current nicknames while the snapshot remains unchanged', () => {
  const h = sampleHouse(), current = {...h,name:'新院 <南楼>'}, r = reportFor(h);
  r.followUp.note = '周二复核';
  const reports = [r,reportFor({...sampleHouse(),name:'别处'})];
  for (const query of ['周二','新院',h.name]) {
    assert.deepEqual(matchingReports(reports,query,'','',[current]),[r]);
  }
  const html = filterReports(reports,'新院','','',[current]);
  assert.match(html,/新院 &lt;南楼&gt;（检查时为/);
  assert.doesNotMatch(html,/<南楼>/);
  assert.equal(r.house.name,h.name);
  assert.equal(describeTime(r),human(r.observedAt) + ' 观察 · ' + date(r.createdAt) + ' 保存');
});

test('restore preview counts shared houses once and rejects conflicts before any write', () => {
  const a = bare(), b = sampleHouse(), report = reportFor(a);
  const state = {revision:1,houses:[houseRecord(a)],reports:[]};
  const data = {version:2,houses:[a,b],reports:[report]};
  const before = structuredClone(state);
  assert.deepEqual(planRestore(state,readBackup(data)),{add:[b],matched:1,photos:1});
  assert.deepEqual(state,before);
  const {next} = changeSet(state,{type:'restore',data});
  assert.equal(next.houses.length,2);
  assert.throws(()=>planRestore(next,readBackup(data)),/同编号报告/);
  const changed = {...data,houses:[{...a,name:'另一个名字'},b]};
  assert.throws(()=>planRestore(state,readBackup(changed)),/信息不一致/);
  assert.throws(()=>planRestore(state,{houses:[houseRecord(a)],reports:[]}),/没有新的报告/);
  assert.doesNotMatch(settingsPage(null,fresh(),{}),/导出完整备份/);
  assert.match(settingsPage(null,state,{}),/导出完整备份/);
});

test('closing a previous reminder is opt-in and only changes its status when the new report is saved', () => {
  const h = sampleHouse(), before = pending(h,2,'首次记录');
  before.observedAt = on(-1);
  before.followUp.note = '保留备注';
  const state = {revision:1,houses:[h],reports:[withoutPhotos(before)]};
  const d = { ...fields(), houseId:h.id, step:3, notes:[note()], referenceId:before.id, observedAt:on(0) };
  const html = inspection(h,d,[],null,{},before);
  assert.match(html,/name="completeFollowUp" type="checkbox">/);
  assert.doesNotMatch(inspection(h,d,[],null,{},before,true),/name="completeFollowUp"/);
  const report = makeLocalReport(d,h,d.notes);
  const action = {type:'new-report',report};
  assert.equal(changeSet(state,action).next.reports[1].followUp.done,false);
  const {next,put} = changeSet(state,{...action,completeFollowUp:before.id});
  assert.equal(next.revision,2);
  assert.deepEqual(next.reports[1].followUp,{ ...before.followUp,done:true });
  assert.equal(next.reports[0].followUp.done,false);
  assert.deepEqual(put,[[report.id,report.photos]]);
  assert.equal(state.reports[0].followUp.done,false);
});

test('review keeps an explicit choice for the same plan only and never preselects external consent', () => {
  const h = sampleHouse(), previous = pending(h,2,'已预约');
  const draft = {...fields(),houseId:h.id,step:3,referenceId:previous.id,notes:[note()],completeDue:previous.followUp.due};
  const review = (d,r) => inspection(h,d,[],{id:'user'},{configured:true,provider:'第三方',model:'示例'},r);
  const check = /name="completeFollowUp" type="checkbox" checked/;
  assert.match(review(draft,previous),check);
  assert.doesNotMatch(review({...draft,consent:true},previous),/name="consent"[^>]*checked/);
  assert.doesNotMatch(review({...draft,completeDue:''},previous),check);
  assert.doesNotMatch(review(draft,{...previous,followUp:{...previous.followUp,due:on(3)}}),check);
  assert.doesNotMatch(review({...draft,spot:'另一处'},previous),/name="completeFollowUp"/);
});

test('a mismatched or obsolete reinspection cannot close another reminder', () => {
  const h = sampleHouse(), prior = pending(h,7,'首次记录');
  const state = {revision:1,houses:[h],reports:[withoutPhotos(prior)]};
  const valid = reportFor(h);
  for (const change of [{spot:'别处'},{concern:'渗水'},{houseId:crypto.randomUUID()},{observedAt:'2020-01-01'}]) {
    assert.equal(mayCompleteFollowUp(prior,{...valid,...change}),false);
  }
  assert.equal(mayCompleteFollowUp({...prior, followUp:{done:true,due:on(7)}},valid),false);
  assert.equal(mayCompleteFollowUp({...prior, followUp:{done:false,due:''}},valid),false);
  assert.throws(()=>changeSet(state,{type:'new-report',report:{...valid,spot:'别处'},completeFollowUp:prior.id}),/上次跟进/);
  assert.throws(()=>changeSet(state,{type:'new-report',report:valid,completeFollowUp:crypto.randomUUID()}),/上次跟进/);
  assert.deepEqual(state.reports,[withoutPhotos(prior)]);
});
