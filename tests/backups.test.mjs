import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeSet, fresh, withoutPhotos } from '../public/archive.js';
import { makePart, partition } from '../public/backups.js';
import { sampleHouse, reportFor, jpeg } from './fixtures.mjs';
import { assemble } from '../public/pdf.js';

test('split backups recover in reverse order with empty houses and shared house IDs', async ()=>{
  const h=sampleHouse(), empty=sampleHouse(), items=[reportFor(h), reportFor(h), reportFor(h)];
  const state={revision:1,houses:[h,empty],reports:items.map(withoutPhotos)};
  const {parts}=partition(state,13000);
  assert.equal(parts.length,3);
  let restored=fresh();
  for(const part of parts.reverse()){
    const data=await makePart(part,async r=>({...r,photos:[jpeg]}),()=>1);
    const change=changeSet(restored,{type:'restore',data});
    restored=change.next;
    assert.equal(change.put.length,1);
  }
  assert.equal(restored.reports.length,3);
  assert.equal(restored.houses.length,2);
  const current=await makePart(parts[0],async r=>({...r,photos:[jpeg]}),()=>1);
  assert.throws(()=>changeSet(restored,{type:'restore',data:current}),/同编号/);
  const altered={...current,houses:[{...h,name:'另一个档案'}],reports:[reportFor(h)]};
  assert.throws(()=>changeSet(restored,{type:'restore',data:altered}),/不一致/);
  assert.equal(restored.reports.length,3);
});
test('export detects concurrent changes to a workspace',async()=>{
  const h=sampleHouse();
  const part=partition({houses:[h],reports:[],revision:3}).parts[0];
  await assert.rejects(makePart(part,null,()=>4),/资料有变化/);
});
test('PDF streams include an ActualText replacement, valid byte offsets and independent pages',async()=>{
  const pages=[1,2].map(i=>({image:Buffer.from(jpeg.split(',')[1],'base64'),lines:[['测试'+i,1,18,12,36]]}));
  const pdf=assemble(pages);
  const data=Buffer.from(await pdf.arrayBuffer()).toString('latin1');
  assert.equal(pdf.type,'application/pdf');
  assert.match(data,/\/Count 2/);
  assert.match(data,/\/ActualText <FEFF6d4b8bd50031>/);
  const offset=Number(data.match(/startxref\n(\d+)/)[1]);
  assert.equal(data.slice(offset,offset+4),'xref');
  const entries=data.slice(offset).split('\n').slice(3,12);
  entries.forEach((entry,i)=>assert.ok(data.slice(Number(entry.slice(0,10))).startsWith((i+1)+' 0 obj')));
});
