import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.mjs';
import { settings } from '../lib/config.mjs';
import { Limiter, sessionAge } from '../lib/access.mjs';
import { Archive } from '../lib/database.mjs';
import { snapshot } from '../scripts/backup.mjs';
import { jpeg, png, sampleHouse, reportFor } from './fixtures.mjs';

const pass = 'only-used-in-local-tests-123';
async function fixture() {
  return mkdtemp(path.join(tmpdir(),'sbhs-test-'));
}
async function start(t, env = {}) {
  const options = settings({ SBHS_DB:':memory:',...env });
  const server = createApp(options);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  options.port = server.address().port;
  const url = 'http://127.0.0.1:' + options.port;
  const close = async () => {
    if (!server.listening) return;
    const stopped = once(server,'close');
    server.close();
    server.closeAllConnections();
    await stopped;
  };
  t.after(close);
  function client() {
    const jar = { cookie:'', id:'' };
    async function request(target, data, status=200, headers={}) {
      const response = await fetch(url+'/api/'+target, {
        method:data ? 'POST' : 'GET',
        headers:{'X-SBHS':'1',Origin:url,'Content-Type':'application/json',Cookie:jar.cookie,
          'X-Workspace':jar.id,...headers},body:data ? JSON.stringify(data) : undefined
      });
      const body = await response.json();
      assert.equal(response.status,status,target + ': ' + (body.error || 'unexpected response'));
      const cookie = response.headers.get('set-cookie');
      if (cookie) {
        jar.cookie = cookie.split(';')[0];
        jar.id = body.user?.id || '';
        jar.header = cookie;
      }
      return body;
    }
    return { request,jar,signup:name=>request('signup',{name,password:pass}),
      change:(revision,action,status)=>request('change',{revision,action},status) };
  }
  return { client,url,close };
}

test('local app serves the complete JS graph and trained weights, no server source or environment',async t => {
  const {url} = await start(t);
  const home = await fetch(url);
  assert.equal(home.status,200);
  assert.match(await home.text(),/SBHS-AI/);
  const policy = home.headers.get('content-security-policy');
  assert.match(policy,/frame-ancestors 'none'/);
  assert.match(policy,/worker-src 'self'/);
  const urls = new Set(['/app.js','/vision/worker.js','/mark.svg','/style.css','/motion.css','/print.css','/courtyard.jpg',
    '/vision/example.jpg','/vision/concrete.json']);
  for (const target of urls) {
    const res = await fetch(url + target);
    assert.equal(res.status,200,target);
    if (target.endsWith('.js')) {
      assert.match(res.headers.get('content-type'),/javascript/);
      const input = await res.text();
      const checked = spawnSync(process.execPath,['--input-type=module','--check'],{ input,encoding:'utf8' });
      assert.equal(checked.status,0,target + ' ' + checked.stderr);
      for (const match of input.matchAll(/(?:from\s+|import\()['"](\..*?)['"]/g)) {
        urls.add(new URL(match[1],url+target).pathname);
      }
    }
  }
  assert.ok(urls.size >= 16);
  assert.ok(urls.has('/pdf.js'));
  for (const name of ['/.env','/server.mjs','/data/sbhs.sqlite','/docs/verification.md','/..%2f.env','/vision/../archive.js.bak']) {
    assert.equal((await fetch(url+name)).status,404);
  }
  assert.equal((await fetch(url+'/style.css',{method:'HEAD'})).status,200);
  assert.deepEqual(await (await fetch(url+'/healthz')).json(),{ok:true});
});

test('offline shell list is fingerprinted and excludes credentials, API calls, database and user media',async t=>{
  const {url}=await start(t);
  const code=await (await fetch(url+'/sw.js')).text();
  assert.match(code,/const version = '[a-f0-9]{20}'/);
  const urls=JSON.parse(code.match(/new Set\((\[.*\])\)/)[1]);
  for (const required of ['/','/manifest.webmanifest','/vision/concrete.json','/vision/worker.js','/pdf.js','/backups.js','/motion.js','/motion.css']) {
    assert.ok(urls.includes(required),required);
  }
  assert.ok(urls.every(p=>!p.startsWith('/api') && !p.startsWith('/data') && !p.startsWith('/.')));
  assert.ok(code.includes("request.method !== 'GET'"));
  for(const part of urls) assert.equal((await fetch(url+part,{method:'HEAD'})).status,200,part);
});

test('unconfigured local operation needs no provider, account features can be switched off',async t => {
  const {client} = await start(t);
  const a = client();
  const status = await a.request('status');
  assert.equal(status.configured,false);
  assert.equal(status.model,null);
  await a.request('inspect',{mode:'live',photos:[jpeg]},401);
  await a.signup('test_external');
  await a.request('inspect',{mode:'live',photos:[jpeg],consent:true},503);
  const offline = (await start(t,{ACCOUNTS:'off'})).client();
  assert.equal((await offline.request('status')).accounts,false);
  await offline.request('signup',{name:'test',password:pass},503);
});

test('reject wrong origin, missing request guard, non-JSON, oversized bodies and invalid signups',async t=>{
  const {client,url} = await start(t);
  const a = client(), input = {name:'guest_one',password:pass};
  await a.request('signup',input,403,{Origin:'https://untrusted.example'});
  await a.request('signup',input,403,{'X-SBHS':''});
  await a.request('signup',input,403,{Origin:''});
  await a.request('signup',input,415,{'Content-Type':'text/plain'});
  await a.request('signup',{...input,password:'a'.repeat(5000)},413);
  await a.request('signup',{...input,password:'short'},400);
  await a.request('signup',{...input,name:'bad user'},400);
  const res = await fetch(url+'/api/signup',{method:'POST',headers:{
    Origin:url,'Content-Type':'application/json','X-SBHS':'1'},body:'invalid json'});
  assert.equal(res.status,400);
  assert.equal((await fetch(url+'/api/workspace')).status,403);
});
test('per-account ownership, same report id isolation and optimistic application of changes',async t=>{
  const {client} = await start(t);
  const alice=client(), bob=client(), h=sampleHouse(), r=reportFor(h);
  const first = await alice.signup('ALICE');
  const second = await bob.signup('bob');
  assert.notEqual(first.user.id,second.user.id);
  assert.match(alice.jar.header,/HttpOnly; Path=\/; SameSite=Strict/);
  assert.ok(!JSON.stringify(first).includes(pass));
  await client().request('signup',{name:'alice',password:pass},409);
  await alice.change(0,{type:'new-house',house:h});
  const state = await alice.change(1,{type:'new-report',report:r});
  assert.equal(state.revision,2);
  assert.ok(!JSON.stringify(state).includes('base64'));
  assert.deepEqual((await alice.request('media/'+r.id)).photos,[jpeg]);
  await bob.request('media/'+r.id,null,404);
  await bob.request('workspace',null,403,{'X-Workspace':first.user.id});
  assert.equal((await bob.request('workspace')).reports.length,0);
  await bob.change(0,{type:'new-report',report:r},400);
  await bob.change(0,{type:'restore',data:{version:2,houses:[h],reports:[{...r,photos:[png]}]}});
  assert.deepEqual((await bob.request('media/'+r.id)).photos,[png]);
  await alice.change(1,{type:'remove-house',id:h.id},409);
  assert.equal((await alice.request('workspace')).reports.length,1);
  await alice.change(2,{type:'remove-house',id:h.id});
  await alice.request('media/'+r.id,null,404);
  assert.deepEqual((await bob.request('media/'+r.id)).photos,[png]);
});
test('account reinspection saves photos and completes only a matching reminder in one revision',async t=>{
  const {client} = await start(t);
  const a = client(), h = {...sampleHouse(),floors:null}, previous = reportFor(h), next = reportFor(h);
  previous.followUp = {done:false,due:'2027-02-10',note:'已预约现场复核'};
  await a.signup('follow_up');
  await a.change(0,{type:'new-house',house:h});
  await a.change(1,{type:'new-report',report:previous});
  const action = {type:'new-report',report:next,completeFollowUp:previous.id};
  await a.change(2,{...action,report:{...next,spot:'另一处'}},400);
  const unchanged = await a.request('workspace');
  assert.equal(unchanged.revision,2);
  assert.deepEqual(unchanged.reports[0].followUp,previous.followUp);
  await a.request('media/'+next.id,null,404);
  await a.change(2,action);
  const state = await a.request('workspace');
  assert.equal(state.revision,3);
  assert.equal(state.reports.length,2);
  assert.equal(state.houses[0].floors,null);
  assert.deepEqual(state.reports.find(r => r.id === previous.id).followUp,{...previous.followUp,done:true});
  assert.deepEqual(state.reports.find(r => r.id === next.id).followUp,next.followUp);
  assert.deepEqual((await a.request('media/'+next.id)).photos,[jpeg]);
});
test('password change, recovery, single use codes, revocation, logout and erasure',async t=>{
  const {client} = await start(t);
  const a = client(), second = client(), other=client();
  const name='recovery_user';
  const {recovery} = await a.signup(name);
  await second.request('login',{name,password:'inaccurate-password'},400);
  await second.request('login',{name,password:pass});
  const newer='another-long-secret-fixture';
  const auth = await a.request('password',{current:pass,password:newer});
  assert.notEqual(auth.recovery,recovery);
  await second.request('workspace',null,401);
  await other.request('recover',{name,recovery,password:pass},400);
  await other.request('recover',{name,recovery:auth.recovery,password:pass});
  await a.request('workspace',null,401);
  await second.request('recover',{name,recovery:auth.recovery,password:pass},400);
  const old = {...other.jar};
  await other.request('logout',{});
  await other.request('workspace',null,401,{Cookie:old.cookie,'X-Workspace':old.id});
  await a.request('login',{name,password:pass});
  await a.request('delete-account',{password:newer},400);
  await a.request('delete-account',{password:pass});
  await other.request('login',{name,password:pass},400);
});

test('persistent file survives restarting, backups do not overwrite copies or restore credentials as sessions',async t=>{
  const dir = await fixture();
  const file = path.join(dir,'live.sqlite'), copy = path.join(dir,'copy.sqlite');
  const server = await start(t,{SBHS_DB:file});
  const account = server.client(), name='backup_case';
  const {recovery} = await account.signup(name);
  const h=sampleHouse(), r=reportFor(h);
  await account.change(0,{type:'restore',data:{version:2,houses:[h],reports:[r]}});
  await snapshot(file,copy);
  await assert.rejects(snapshot(file,copy),{code:'EEXIST'});
  await assert.rejects(snapshot(file,'public/backup-test.sqlite'));
  const db = new DatabaseSync(copy,{readOnly:true});
  assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,0);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  const saved = db.prepare('SELECT password,recovery FROM accounts').get();
  assert.notEqual(saved.password,pass);
  assert.notEqual(saved.recovery,recovery);
  db.close();
  await server.close();
  for (const dbFile of [file,copy]) {
    const replica = await start(t,{SBHS_DB:dbFile});
    const restored = replica.client();
    await restored.request('login',{name,password:pass});
    assert.equal((await restored.request('workspace')).houses[0].id,h.id);
    assert.deepEqual((await restored.request('media/'+r.id)).photos,[jpeg]);
    await replica.close();
  }
  await rm(dir,{recursive:true,force:true,maxRetries:2,retryDelay:100});
});
test('account limits, expired sessions, quota and failed atomic write do not leave media behind',t=>{
  const db = new Archive(':memory:',{accounts:1,total:1e6,perUser:1000,aiTotal:1,aiUser:2});
  t.after(()=>db.close());
  const user = db.signup('user','hash','recovery');
  assert.throws(()=>db.signup('user2','hash','recovery'));
  const h=sampleHouse(),r=reportFor(h);
  db.change(user.user.id,0,{type:'new-house',house:h});
  assert.throws(()=>db.change(user.user.id,1,{type:'new-report',report:r}),/空间不足/);
  assert.equal(db.workspace(user.user.id).revision,1);
  assert.equal(db.db.prepare('SELECT count(*) n FROM media').get().n,0);
  db.reserveObservation(user.user.id);
  assert.throws(()=>db.reserveObservation(user.user.id),/调用次数/);
  db.db.prepare('UPDATE sessions SET expires=?').run(Date.now()-sessionAge*1000);
  assert.equal(db.identify(db.db.prepare('SELECT hash FROM sessions').get().hash),null);
});
test('provider receives curated photo request only with consent, no personal description, rejects unsafe free text and quotas persist',async t=>{
  let calls=0, captured;
  const provider = http.createServer(async (req,res) => {
    calls++;
    let body='';
    for await (const chunk of req) body+=chunk;
    captured={data:JSON.parse(body),auth:req.headers.authorization,path:req.url};
    const output = ['{"labels":["line"]}','{"summary":"safe"}','not JSON'][calls-1];
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({choices:[{message:{content:output}}]}));
  });
  provider.listen(0,'127.0.0.1'); await once(provider,'listening');
  t.after(()=>provider.close());
  const {client,url} = await start(t,{
    AI_API_KEY:'test-only-secret',AI_MODEL:'test-vision',AI_DAILY_USER:'3',
    AI_BASE_URL:'http://127.0.0.1:'+provider.address().port+'/v1'
  });
  const a=client();
  await a.signup('model_tester');
  const data={mode:'live',photos:[jpeg],description:'private-details',house:{name:'private-location'}};
  await a.request('inspect',data,400);
  await a.request('inspect',{...data,consent:true,photos:['invalid']},400);
  assert.equal(calls,0);
  data.consent=true;
  const report=await a.request('inspect',data);
  assert.equal(report.mode,'live'); assert.match(report.observations[0],/线状/);
  assert.equal(captured.path,'/v1/chat/completions');
  assert.equal(captured.auth,'Bearer test-only-secret');
  assert.equal(captured.data.messages[1].content[1].image_url.url,jpeg);
  assert.ok(!JSON.stringify(captured.data).includes('private-'));
  assert.ok(!(await (await fetch(url+'/api/status')).text()).includes('test-only-secret'));
  await a.request('inspect',data,502);
  await a.request('inspect',data,502);
  await a.request('inspect',data,429);
  assert.equal(calls,3);
});
test('rate windows recover and unsafe deployment defaults fail closed',()=>{
  const rate = new Limiter();
  rate.hit('a',1,1000,0);
  assert.throws(()=>rate.hit('a',1,1000,999),/频繁/);
  rate.hit('a',1,1000,1000);
  for (const env of [{NODE_ENV:'production'},{HOST:'0.0.0.0'},{PUBLIC_ORIGIN:'http://remote.example'},
    {SBHS_DB:'public/accounts.sqlite'}, {AI_BASE_URL:'http://remote.example',AI_MODEL:'x',AI_API_KEY:'x'}]) {
    assert.throws(()=>settings(env));
  }
  assert.equal(settings({PUBLIC_ORIGIN:'https://demo.example'}).signup,false);
});
test('trusted HTTPS origin works behind a local proxy, spoofed forwarded headers cannot grant origin access',async t=>{
  const {url} = await start(t,{PUBLIC_ORIGIN:'https://demo.example',SIGNUP:'on'});
  const httpPost = (host,origin) => new Promise((resolve,reject)=>{
    const req=http.request(url+'/api/signup',{method:'POST',headers:{
      Host:host,'X-SBHS':'1','X-Forwarded-Host':'demo.example',Origin:origin,
      'Content-Type':'application/json'
    }},res=>{res.resume();resolve(res);});
    req.on('error',reject);
    req.end(JSON.stringify({name:'proxy_check',password:pass}));
  });
  assert.equal((await httpPost('fake.example','https://demo.example')).statusCode,403);
  assert.equal((await httpPost('demo.example','http://demo.example')).statusCode,403);
  const response=await httpPost('demo.example','https://demo.example');
  assert.equal(response.statusCode,200);
  assert.match(response.headers['set-cookie'][0],/^__Host-sbhs=.*Secure$/);
  assert.ok(response.headers['strict-transport-security']);
});
