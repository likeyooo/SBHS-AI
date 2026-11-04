import test from 'node:test';
import assert from 'node:assert/strict';
import { validateInspection, makeReport, parseModelReport } from '../analysis.mjs';

const input = () => ({ house: { id: crypto.randomUUID(), name: '测试房屋', region: '测试地区', year: 2005, floors: 2, structure: '砖混结构' }, description: '窗户右上角有斜向裂纹，尚未持续观察。', photos: ['data:image/png;base64,aGVsbG8='], answers: { onset: '刚刚发现', change: '没有持续观察', event: '没有或不清楚', location: '墙面或门窗周边' } });

test('demo reports explicitly disclose that images were not analyzed', () => {
  const r = makeReport(validateInspection(input()));
  assert.equal(r.mode, 'demo');
  assert.match(r.summary, /未使用视觉模型/);
  assert.match(r.observations.join(''), /不识别照片内容/);
  assert.match(r.disclaimer, /不是房屋安全鉴定/);
  assert.equal(r.priority, '补充观察资料');
});
test('review priority follows declared changes, not invented visual findings', () => {
  const data = input(); data.answers.change = '有明显变化';
  const r = makeReport(data);
  assert.equal(r.priority, '优先安排专业复核');
  assert.match(r.priorityBasis, /不代表房屋安全等级/);
});
test('live report keeps validated model observations and origin', () => {
  const ai = parseModelReport(JSON.stringify({ summary: '可见一条线状痕迹', observations: ['痕迹位于画面右侧'], uncertainties: ['无法确认是否为结构裂缝'], suggestions: ['补充全景照片'] }));
  const r = makeReport(input(), ai);
  assert.equal(r.mode, 'live'); assert.equal(r.summary, ai.summary);
});
test('validation rejects missing questions, unsupported photos and short descriptions', () => {
  for (const mutate of [x => x.answers.change = '随意值', x => x.photos = [], x => x.photos = ['javascript:alert(1)'], x => x.description = '短', x => x.photos = Array(5).fill(x.photos[0])]) {
    const data = input(); mutate(data); assert.throws(() => validateInspection(data));
  }
});
test('malformed model output cannot silently become a report', () => {
  for (const value of ['hello', '{}', '{"summary":"结果","observations":"不是数组"}', '{"summary":"结果","observations":[42],"uncertainties":[],"suggestions":[]}']) assert.throws(() => parseModelReport(value));
});
