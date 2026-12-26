import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseModelReport, validateInspection } from '../analysis.mjs';
import { dimensions, checkPhoto, checkReport, readBackup, changeSet, fresh, previousOf, withoutPhotos } from '../public/archive.js';
import { makeLocalReport, concerns, emergency } from '../public/domain.js';
import { grayFrame, observe, square } from '../public/vision/analyze.js';
import { features, predict } from '../public/vision/features.js';
import { sampleHouse, fields, note, jpeg, png, reportFor } from './fixtures.mjs';
import { esc } from '../public/ui.js';
import { filterReports, reportPage } from '../public/pages.js';

const model = JSON.parse(readFileSync(new URL('../public/vision/concrete.json',import.meta.url)));
test('local classification, structured user evidence and report preserve their provenance', () => {
  const r = reportFor(sampleHouse());
  assert.equal(r.mode,'local');
  assert.match(r.summary,/疑似裂纹/);
  assert.equal(r.priority,'补充观察资料');
  assert.match(r.disclaimer,/不是房屋安全鉴定/);
  assert.deepEqual(checkReport(r),r);
  assert.ok(!Object.hasOwn(withoutPhotos(r),'photos'));
});
test('a positive response is never used to invent review priorities or safety ratings', () => {
  const f = fields();
  const h = sampleHouse();
  const none = { ...note(), outcome:'unclear' };
  const signal = makeLocalReport(f,h,[note()]);
  const result = makeLocalReport(f,h,[none]);
  assert.equal(signal.priority,result.priority);
  assert.match(result.summary,/漏检/);
  for (const [key,value] of [['change','有明显变化'],['location','梁柱或承重部位'],['event','地震或明显震动'],['urgency',emergency[1]]]) {
    const d = fields();
    d.answers[key] = value;
    const r = makeLocalReport(d,h,[none]);
    assert.equal(r.priority,'优先安排专业复核');
    assert.match(r.priorityBasis,/不代表房屋安全等级/);
  }
});
test('a declared emergency prevents report creation, and incomplete answers fail closed', () => {
  for (const patch of [{urgency:emergency[2]},{detail:'其他'},{change:'随意值'},{onset:''}]) {
    const d = fields();
    Object.assign(d.answers,patch);
    assert.throws(() => makeLocalReport(d,sampleHouse(),[note()]));
  }
});
test('all five inspection paths use their own question and practical next step', () => {
  for (const [key,[,choices,step]] of Object.entries(concerns)) {
    const d = fields();
    d.concern = key;
    d.answers.detail = choices[0];
    const record = makeLocalReport(d,sampleHouse(),[{...note(),kind:'context',outcome:'skip'}]);
    assert.equal(record.mode,'record');
    assert.ok(record.suggestions.includes(step));
    assert.match(record.summary,/照片仅作现场记录/);
    if (key === '裂纹') assert.match(record.summary,/未运行裂纹识别/);
    else assert.doesNotMatch([record.summary,...record.uncertainties].join(''),/裂纹|裂缝/);
    if (key === '变形') assert.equal(record.priority,'优先安排专业复核');
  }
});
test('poor light, featureless surfaces, min edge and non-concrete purpose suppress predictions', () => {
  for (const [level,quality] of [[1,'dark'],[255,'bright'],[130,'flat']]) {
    const pixels = new Uint8Array(128**2).fill(level);
    assert.deepEqual(observe(pixels,256,'concrete',model),{ quality, outcome:'quality' });
    assert.equal(observe(pixels,140,'concrete',model).quality,'small');
    assert.equal(observe(pixels,256,'context',model).outcome,'skip');
  }
});
test('browser-compatible classifier responds to a controlled dark line without a provider', () => {
  const frame = new Uint8ClampedArray(4*256*256);
  for (let y=0; y<256; y++) for (let x=0; x<256; x++) {
    const k = (y*256+x)*4;
    const v = Math.abs(x-60-Math.floor(y/3)-Math.round(Math.cos(y/12)*4))<=4 ? 51 : 170 + ((x*3+y*6)%9);
    frame.set([v,v,v,255],k);
  }
  const gray = grayFrame(frame);
  assert.equal(gray.length,16384);
  const vector = features(gray);
  assert.equal(vector.length,448);
  assert.ok(vector.every(Number.isFinite));
  assert.ok(predict(vector,model) >= model.threshold);
  assert.equal(observe(gray,256,'concrete',model).outcome,'signal');
  assert.equal(observe(gray,256,'concrete',null).outcome,'unavailable');
  assert.throws(() => features([1]));
  assert.throws(() => predict([],model));
});
test('photo selection is a square within bounds even at image edges', () => {
  for (const [w,h] of [[1200,900],[800,1400],[227,227]]) for (const v of [0,.45,1]) {
    const b = square(w,h,v,1-v,1.5);
    assert.ok(Math.abs(w*b.w-h*b.h) < 1e-10);
    assert.ok(b.x>=0 && b.y>=0 && b.x+b.w<=1 && b.y+b.h<=1);
  }
});
test('legacy demonstration and external reports can be imported with the original answers', () => {
  const h = sampleHouse();
  for (const mode of ['demo','live']) {
    const r = reportFor(h);
    for (const key of ['notes','model','concern','spot','observedAt','followUp']) delete r[key];
    delete r.answers.urgency;
    delete r.answers.detail;
    r.mode = mode;
    if (mode === 'demo') r.summary = '当前未使用视觉模型分析照片';
    const recovered = readBackup({version:1,houses:[h],reports:[r]}).reports[0];
    assert.equal(recovered.mode,mode);
    assert.equal(recovered.notes,null);
    if (mode==='demo') assert.match(reportPage(recovered,[]),/旧版演示 · 未识别/);
  }
});
test('restore rejects broken data before modifying existing state', () => {
  const h = sampleHouse(), r = reportFor(h), current = fresh();
  const data = {version:2,houses:[h],reports:[r]};
  for (const mutate of [
    d => d.houses.push(h), d => d.reports.push(r), d => d.reports[0].houseId=crypto.randomUUID(),
    d => d.reports[0].notes[0].box.h=3, d=>d.reports[0].notes[0].outcome='skip',
    d => d.reports[0].photos=['javascript:alert(1)'], d=>d.reports[0].photos=[],
    d=>d.reports[0].summary=12, d=>d.reports[0].createdAt='bad', d=>d.houses[0].floors=-1
  ]) {
    const copy = structuredClone(data);
    mutate(copy);
    assert.throws(() => changeSet(current,{type:'restore',data:copy}));
    assert.deepEqual(current,fresh());
  }
  const {next,put} = changeSet(current,{type:'restore',data});
  assert.deepEqual(put[0],[r.id,[jpeg]]);
  assert.throws(() => changeSet(next,{type:'restore',data}));
});
test('edits preserve historic snapshots, changing follow-up never moves images, deletion removes media', () => {
  const h = sampleHouse(), r = reportFor(h);
  let s = changeSet(fresh(),{type:'new-house',house:h}).next;
  s = changeSet(s,{type:'new-report',report:r}).next;
  s = changeSet(s,{type:'edit-house',house:{...h,name:'新的名字'}}).next;
  assert.equal(s.reports[0].house.name,h.name);
  assert.equal(s.houses[0].name,'新的名字');
  const updated = changeSet(s,{type:'follow',id:r.id,followUp:{note:'已记录',due:'2026-12-01',done:true}});
  assert.equal(updated.next.reports[0].followUp.done,true);
  assert.equal(updated.put.length,0);
  const removed = changeSet(updated.next,{type:'remove-house',id:h.id});
  assert.deepEqual(removed.remove,[r.id]);
  assert.equal(removed.next.reports.length,0);
});
test('comparison prefers the last matching place and excludes other houses', () => {
  const h = sampleHouse(), same = reportFor(h);
  const latest = {...reportFor(h),observedAt:'2026-12-04'};
  const other = {...reportFor(h),observedAt:'2026-12-03',spot:'南墙'};
  const unrelated = {...reportFor(sampleHouse()),observedAt:'2026-12-03'};
  assert.equal(previousOf(latest,[same,other,latest,unrelated]).id,same.id);
  assert.equal(previousOf(latest,[unrelated,latest]),undefined);
});
test('HTML from descriptions and external records is escaped in reports and search', () => {
  const h = sampleHouse(); h.name='<script>unsafe</script>';
  const r=reportFor(h);
  r.description='<img src=x>';
  for (const html of [reportPage(r,[r]),filterReports([r],'unsafe','','')]) {
    assert.ok(html.includes(esc(h.name))); assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x>'));
  }
});
test('check decoded dimensions before loading compressed and imported photos', () => {
  const raw = url => Buffer.from(url.split(',')[1],'base64');
  assert.deepEqual(dimensions(raw(png),'png'),{ width:800, height:600 });
  assert.deepEqual(dimensions(raw(jpeg),'jpeg'),{ width:227, height:227 });
  const huge=raw(png);
  huge.writeUInt32BE(50000,16);
  assert.throws(()=>checkPhoto('data:image/png;base64,'+huge.toString('base64')),/像素/);
  assert.throws(()=>dimensions(raw(jpeg).subarray(0,40),'jpeg'));
  const webp=Buffer.alloc(40);
  webp.write('RIFF'); webp.write('WEBPVP8X',8);
  webp.writeUIntLE(1023,24,3); webp.writeUIntLE(511,27,3);
  assert.deepEqual(dimensions(webp,'webp'),{width:1024,height:512});
  webp[20]=2;
  assert.throws(()=>dimensions(webp,'webp'),/静态/);
});
test('valid JPEG and PNG pass and fake photo strings fail', () => {
  assert.equal(checkPhoto(jpeg),jpeg); assert.equal(checkPhoto(png),png);
  for (const item of ['data:image/png;base64,aGVsbG8=',jpeg.replace('jpeg','png'),jpeg.slice(0,-8),'data:script',null]) {
    assert.throws(()=>checkPhoto(item));
  }
  for (const data of [{}, {mode:'live',consent:false,photos:[jpeg]},
    {mode:'live',consent:true,photos:Array(5).fill(jpeg)}]) assert.throws(()=>validateInspection(data));
});
test('only an exact, enumerated response is mapped to curated phrases', () => {
  assert.match(parseModelReport('{"labels":["line","stain"]}',2).observations[0],/线状/);
  for (const value of ['bad','{}','{"labels":["safe"]}','{"labels":["line", "other"]}',
    '{"labels":["other"],"summary":"可居住"}','{"labels":["__proto__"]}']) {
    assert.throws(()=>parseModelReport(value,1));
  }
});
