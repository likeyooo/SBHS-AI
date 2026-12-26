// Audit exact duplicate gray inputs across partitions and the browser's quality gate.
import { createHash } from 'node:crypto';
import { readFile, writeFile, open } from 'node:fs/promises';
import path from 'node:path';
import { assessQuality } from '../public/vision/analyze.js';

const dir = process.argv[2];
const model = JSON.parse(await readFile(new URL('../public/vision/concrete.json',import.meta.url),'utf8'));
const known = new Map();
const results = {};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const overlaps = {};
const size = 128*128;
for (const source of ['metu','sdnet','hu']) {
  const base = path.join(dir, source);
  const table = (await readFile(base+'.csv','utf8')).trim().split(/\r?\n/).slice(1);
  const data = await readFile(base+'.scores');
  const file = await open(base+'.gray','r');
  const chunk = Buffer.alloc(128*size);
  if (table.length*8 !== data.length) throw new Error('Missing scores');
  for (let first=0; first<table.length; first+=128) {
    const count = Math.min(128,table.length-first);
    const { bytesRead } = await file.read(chunk,0,count*size,first*size);
    if(bytesRead!==count*size) throw new Error('Truncated gray file');
    for(let i=0; i<count; i++) {
      const [,label,fold] = table[first+i].split(',');
      const gray = chunk.subarray(i*size,(i+1)*size);
      const fingerprint = digest(gray);
      const group = source+({'-1':'_external','0':'_test','1':'_validation'}[fold]||'_train');
      if (known.has(fingerprint)) {
        const key=known.get(fingerprint)+' -> '+group;
        overlaps[key]=(overlaps[key]||0)+1;
      }
      known.set(fingerprint,group);
      if (Number(fold)>0) continue;
      const row = results[group] ??= {positive:0, negative:0, positiveFlagged:0, negativeFlagged:0,
        rejectedPositive:0, rejectedNegative:0, dark:0, bright:0, flat:0};
      row[label==='1'?'positive':'negative']++;
      const quality = assessQuality(gray, source==='metu'?227:256);
      if (quality!=='ok') {
        row[quality]++;
        row[label==='1'?'rejectedPositive':'rejectedNegative']++;
      } else if (data.readDoubleLE(8*(first+i))>=model.threshold) {
        row[label==='1'?'positiveFlagged':'negativeFlagged']++;
      }
    }
  }
  await file.close();
}
const audit = {unique:known.size,duplicates:overlaps,results};
console.log(audit);
await writeFile(new URL('./audit.json',import.meta.url),JSON.stringify(audit,null,2)+'\n');
