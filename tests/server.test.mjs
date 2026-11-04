import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { once } from 'node:events';

const valid = () => ({ mode: 'demo', house: { id: crypto.randomUUID(), name: '接口测试房屋' }, description: '测试照片归档与完整报告生成的接口流程', photos: ['data:image/png;base64,aGVsbG8='], answers: { onset: '刚刚发现', change: '暂未发现变化', event: '没有或不清楚', location: '不确定' } });
async function start(env = {}) {
  const probe = http.createServer(); probe.listen(0, '127.0.0.1'); await once(probe, 'listening');
  const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
  const child = spawn(process.execPath, ['server.mjs'], { cwd: new URL('..', import.meta.url), env: { ...process.env, AI_API_KEY: '', AI_BASE_URL: '', AI_MODEL: '', PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  await Promise.race([once(child.stdout, 'data'), once(child, 'exit').then(() => { throw new Error('server exited'); }), new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('server startup timed out')), 8000); timer.unref(); })]);
  return { child, url: `http://127.0.0.1:${port}` };
}
const post = (url, data, headers = {}) => fetch(url + '/api/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });

test('HTTP demo flow, errors and key isolation', async t => {
  const { child, url } = await start(); t.after(() => child.kill());
  const html = await fetch(url); assert.equal(html.status, 200); assert.match(await html.text(), /SBHS-AI/);
  assert.match(html.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.deepEqual(await (await fetch(url + '/api/status')).json(), { configured: false, model: null });
  const res = await post(url, valid()); assert.equal(res.status, 200); assert.equal((await res.json()).mode, 'demo');
  const bad = valid(); bad.photos = []; assert.equal((await post(url, bad)).status, 400);
  const live = valid(); live.mode = 'live'; assert.equal((await post(url, live)).status, 503);
  assert.equal((await post(url, valid(), { Origin: 'https://untrusted.example' })).status, 403);
  assert.equal((await fetch(url + '/.env')).status, 404);
});

test('vision provider receives photos only after consent; errors never become demo results', async t => {
  let calls = 0, captured, broken = false;
  const provider = http.createServer(async (req, res) => {
    calls++; let body = ''; for await (const chunk of req) body += chunk;
    captured = { data: JSON.parse(body), authorization: req.headers.authorization, path: req.url };
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: broken ? 'broken' : JSON.stringify({ summary: '测试模型结果', observations: ['可见痕迹'], uncertainties: ['性质不明'], suggestions: ['补充照片'] }) } }] }));
  });
  provider.listen(0, '127.0.0.1'); await once(provider, 'listening'); t.after(() => provider.close());
  const { child, url } = await start({ AI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, AI_API_KEY: 'test-only-secret', AI_MODEL: 'mock-vision' }); t.after(() => child.kill());
  const data = valid(); data.mode = 'live';
  assert.equal((await post(url, data)).status, 400); assert.equal(calls, 0);
  data.consent = true;
  const response = await post(url, data); assert.equal(response.status, 200); const report = await response.json(); assert.equal(report.mode, 'live'); assert.equal(report.summary, '测试模型结果');
  assert.equal(captured.path, '/v1/chat/completions'); assert.equal(captured.authorization, 'Bearer test-only-secret');
  assert.equal(captured.data.messages[1].content[1].image_url.url, data.photos[0]);
  const status = await (await fetch(url + '/api/status')).text(); assert.ok(!status.includes('test-only-secret'));
  broken = true; assert.equal((await post(url, data)).status, 502);
  const demo = valid(); const previous = calls; assert.equal((await post(url, demo)).status, 200); assert.equal(calls, previous);
});
