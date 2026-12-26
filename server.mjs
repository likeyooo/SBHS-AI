import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Archive } from './lib/database.mjs';
import { settings, root } from './lib/config.mjs';
import { Problem, Limiter, requireInput, checkSecret, nameOf, takeCookie, cookie, digest,
  recoveryCode, hashSecret, matches } from './lib/access.mjs';
import { externalObservation, validateInspection } from './analysis.mjs';

const assets = new Set(['index.html','app.js','archive.js','backups.js','compare.js','crop.js','domain.js','forms.js','help.js',
  'pages.js','pdf.js','photo.js','storage.js','ui.js','mark.svg','style.css','motion.css','motion.js','print.css','courtyard.jpg','manifest.webmanifest',
  'vision/analyze.js','vision/features.js','vision/worker.js','vision/example.jpg','vision/concrete.json']);
const types = { '.webmanifest':'application/manifest+json','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.jpg':'image/jpeg','.json':'application/json' };
const minute = 60000;
const actions = ['signup','login','logout','recover','password','delete-account','inspect','change'];
const maxRequest = 70 * 1024 * 1024;
function send(res, status, data, headers = {}) {
  const bytes = Buffer.from(JSON.stringify(data));
  res.writeHead(status,{ 'Content-Type':'application/json; charset=utf-8','Content-Length':bytes.length,
    'Cache-Control':'no-store',...headers });
  res.end(bytes);
}
function headers(res, secure) {
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  if (secure) res.setHeader('Strict-Transport-Security','max-age=31536000');
}
async function body(req, limit) {
  requireInput(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || ''),
    '仅支持 JSON 请求',415);
  const declared = Number(req.headers['content-length'] ?? 0);
  requireInput(declared <= limit,'上传资料过大',413);
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn:false })) {
    size += chunk.length;
    requireInput(size <= limit,'上传资料过大',413);
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { throw new Problem(400,'无法读取请求内容'); }
  requireInput(data && typeof data === 'object' && !Array.isArray(data),'请求格式无效');
  return data;
}

function offlineBundle() {
  const fingerprint = createHash('sha256');
  const source = readFileSync(path.join(root,'public','sw.js'),'utf8');
  for (const name of assets) fingerprint.update(name).update(readFileSync(path.join(root,'public',name)));
  const id = fingerprint.update(source).digest('hex').slice(0,20);
  const paths = ['/',...Array.from(assets, file => '/' + file)];
  return Buffer.from(source.replace('__SBHS_BUILD__',id).replace('/*SBHS_FILES*/[]',JSON.stringify(paths)));
}

export function createApp(config = settings()) {
  const sw = offlineBundle();
  const archive = config.accounts ? new Archive(config.file, config.limits) : null;
  const limiter = new Limiter();
  const secure = !!config.origin;
  const cookieName = secure ? '__Host-sbhs' : 'sbhs_' + config.port;
  let deriving = 0, handling = 0, observing = 0;
  async function auth(route, data, user, hash) {
    let account;
    if (route === 'signup') {
      requireInput(config.signup,'注册暂未开放',403);
      const name = nameOf(data.name);
      const password = await hashSecret(data.password);
      const recovery = recoveryCode();
      return { ...archive.signup(name,password,digest(recovery),hash), recovery };
    }
    if (route === 'login' || route === 'recover') {
      const name = nameOf(data.name);
      limiter.hit('login:' + name,12,10*minute);
      account = archive.byName(name);
    } else account = archive.byName(user.name);
    if (route === 'recover') {
      requireInput(typeof data.recovery === 'string' && data.recovery.length <= 100 && account &&
        digest(data.recovery.trim().toLowerCase()) === account.recovery,'用户名或恢复码错误');
    } else {
      const password = route === 'password' ? data.current : data.password;
      const good = await matches(password,account?.password);
      requireInput(good && account, '用户名或密码错误',400);
      if (user && route !== 'login') requireInput(archive.identify(hash)?.id === user.id,'登录已过期',401);
      if (route === 'login') return archive.session(account, hash);
      if (route === 'delete-account') {
        archive.erase(account);
        return {user:null,token:''};
      }
    }
    const password = await hashSecret(checkSecret(data.password));
    if (route === 'password') requireInput(archive.identify(hash)?.id === user.id,'登录已过期',401);
    const recovery = recoveryCode();
    return { ...archive.rotate(account,password,digest(recovery)), recovery };
  }

  async function handler(req,res) {
    headers(res,secure);
    const local = ['127.0.0.1:' + config.port, 'localhost:' + config.port];
    const host = req.headers.host;
    const address = req.socket.remoteAddress;
    const route = req.url.split('?',1)[0];
    const readOnly = req.method === 'GET' || req.method === 'HEAD';
    if (route === '/healthz' && readOnly) {
      const healthy = !archive || archive.healthy();
      return send(res,healthy ? 200 : 503,{ok:healthy});
    }
    const origin = config.origin || 'http://' + host;
    requireInput(secure ? new URL(config.origin).host === host : local.includes(host),'访问地址无效',403);
    if (!route.startsWith('/api/')) {
      requireInput(readOnly,'不支持此操作',405);
      if (route === '/sw.js') {
        res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-cache','Content-Length':sw.length});
        return res.end(sw);
      }
      const name = route === '/' ? 'index.html' : route.slice(1);
      requireInput(assets.has(name),'页面不存在',404);
      const bytes = await readFile(path.join(root,'public',name));
      res.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-cache','Content-Length':bytes.length});
      res.end(bytes);
      return;
    }
    requireInput(!req.headers.origin || req.headers.origin === origin,'不接受跨站请求',403);
    requireInput(!req.headers['sec-fetch-site'] || ['same-origin','none'].includes(req.headers['sec-fetch-site']),
      '不接受跨站请求',403);
    const op = route.slice(5);
    const hash = takeCookie(req,cookieName);
    const user = archive?.identify(hash) ?? null;
    if (readOnly && op==='status') return send(res,200,{
      configured:!!config.provider,model:config.provider?.model ?? null,provider:config.provider?.name ?? null,
      accounts:config.accounts,signup:config.signup,user
    });
    requireInput(archive,'账号功能未开启',503);
    requireInput(req.headers['x-sbhs']==='1','请求来源无效',403);
    if (!['signup','login','recover'].includes(op)) {
      requireInput(user, '请先登录账号',401);
      requireInput(req.headers['x-workspace'] === user.id,'当前账号已切换，请刷新后重试',403);
    }
    if (readOnly) {
      if (op==='workspace') return send(res,200,archive.workspace(user.id));
      if (/^media\/[a-f0-9-]{36}$/i.test(op)) {
        limiter.hit('media:'+user.id,900,minute);
        return send(res,200,{photos:archive.media(user.id,op.slice(6))});
      }
      throw new Problem(404,'没有该接口');
    }
    requireInput(req.method === 'POST' && actions.includes(op),'不支持此操作',405);
    requireInput(req.headers.origin === origin,'不接受跨站请求',403);
    limiter.hit('posts:' + address,300,minute);
    if (op === 'change' || op === 'inspect') {
      limiter.hit('write:' + user.id,90,minute);
      requireInput(handling < 4,'服务忙，请稍后再试',503);
      handling++;
      try {
        const data = await body(req,op==='change'?maxRequest:9100000);
        requireInput(archive.identify(hash)?.id === user.id,'登录已过期',401);
        if (op === 'change') return send(res,200,archive.change(user.id,data.revision,data.action));
        requireInput(config.provider,'未配置外部服务，请使用本机观察',503);
        const photos = validateInspection(data);
        requireInput(observing < 2,'外部服务忙，请稍后再试',429);
        archive.reserveObservation(user.id);
        observing++;
        try {
          const report = await externalObservation(config.provider,photos);
          requireInput(archive.identify(hash)?.id === user.id,'登录已过期',401);
          return send(res,200,report);
        } finally { observing--; }
      } finally { handling--; }
    }
    const data = await body(req,4096);
    let result;
    if (op === 'logout') {
      archive.signOut(hash);
      result = {user:null,token:''};
    } else {
      limiter.hit('auth:' + address,40,10*minute);
      if (op === 'signup') limiter.hit('signup:' + address,8,60*minute);
      requireInput(deriving < 3,'请稍后再试',429);
      deriving++;
      try { result = await auth(op,data,user,hash); }
      finally { deriving--; }
    }
    const { token,...info } = result;
    return send(res,200,info,{'Set-Cookie':cookie(cookieName,token,secure)});
  }
  const server = http.createServer({ headersTimeout:12000,requestTimeout:60000,
    keepAliveTimeout:5000, maxHeaderSize:16384 }, (req,res) => {
    handler(req,res).catch(e => {
      if (!req.complete) {
        res.setHeader('Connection','close');
        req.resume();
      }
      if (res.headersSent || res.destroyed) return;
      if (!(e instanceof Problem)) console.error('Request error', e.code || e.name);
      send(res,e instanceof Problem ? e.status : 500,
        {error:e instanceof Problem ? e.message : '服务暂时不可用，请稍后重试'});
    });
  });
  server.maxConnections = 120;
  server.on('close', () => archive?.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = settings();
  const server = createApp(config);
  server.listen(config.port,config.host,() => console.log('SBHS-AI ' +
    (config.origin || 'http://' + config.host + ':' + config.port)));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,() => server.close());
}
