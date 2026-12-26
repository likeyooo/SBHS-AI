import { readFileSync } from 'node:fs';
import { makeLocalReport } from '../public/domain.js';

const base64 = file => readFileSync(new URL(file,import.meta.url)).toString('base64');
export const jpeg = 'data:image/jpeg;base64,' + base64('../public/vision/example.jpg');
export const png = 'data:image/png;base64,' + base64('fixtures/synthetic-wall.png');
export const sampleHouse = () => ({
  id: crypto.randomUUID(), name:'示例小楼', createdAt: new Date().toISOString(),
  year: 2005, floors: 2, region:'测试地区', structure:'砖混结构'
});
export const note = () => ({ box:{ x:0, y:0, w:1, h:1 }, outcome:'signal', quality:'ok', kind:'concrete' });
export const fields = () => ({
  description:'窗户右上角有斜向痕迹，尚未持续观察。', observedAt:'2026-11-01', spot:'一层客厅东墙',
  concern:'裂纹', photos:[jpeg], answers: { urgency:'未发现这些情况', detail:'斜向或阶梯状',
    onset:'刚刚发现', change:'没有持续观察', event:'没有或不清楚', location:'墙面或门窗周边' }
});
export const reportFor = h => makeLocalReport(fields(),h,[note()]);
