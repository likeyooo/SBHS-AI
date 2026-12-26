import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../',import.meta.url));
function numeric(value, fallback, max) {
  const number = Number(value ?? fallback);
  if (!Number.isInteger(number) || number < 1 || number > max) throw new Error('Invalid numeric setting');
  return number;
}
function secureUrl(value) {
  const url = new URL(value);
  if (url.username || url.password || url.hash || url.search ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname)))) {
    throw new Error('A secure URL is required');
  }
  return url;
}
export function settings(env = process.env) {
  const port = numeric(env.PORT,3210,65535);
  const origin = env.PUBLIC_ORIGIN ? secureUrl(env.PUBLIC_ORIGIN) : null;
  if (origin && (origin.protocol !== 'https:' || origin.pathname !== '/')) throw new Error('PUBLIC_ORIGIN must be an HTTPS origin');
  const host = env.HOST || '127.0.0.1';
  if (!['127.0.0.1','0.0.0.0'].includes(host) || (!origin && host !== '127.0.0.1'))
    throw new Error('Non-loopback listening requires PUBLIC_ORIGIN');
  if (env.NODE_ENV === 'production' && !origin) throw new Error('Production requires PUBLIC_ORIGIN');
  const file = env.SBHS_DB === ':memory:' ? env.SBHS_DB : path.resolve(root,env.SBHS_DB || 'data/sbhs.sqlite');
  const pub = path.relative(path.join(root,'public'),file);
  if (!pub.startsWith('..') && !path.isAbsolute(pub)) throw new Error('Invalid database location');
  const accounts = env.ACCOUNTS !== 'off';
  const configured = !!(accounts && env.AI_BASE_URL && env.AI_MODEL && env.AI_API_KEY);
  const provider = configured ? secureUrl(env.AI_BASE_URL) : null;
  const mb = 1024 ** 2;
  return {
    host, port, origin:origin?.origin, file, accounts,
    signup:accounts && (env.SIGNUP === 'on' || (!origin && env.SIGNUP !== 'off')),
    provider:configured ? { url:provider.href.replace(/\/+$/,''),name:provider.host,key:env.AI_API_KEY,model:env.AI_MODEL } : null,
    limits:{ accounts:numeric(env.MAX_ACCOUNTS,200,50000), perUser:numeric(env.USER_MB,64,96)*mb,
      total:numeric(env.ARCHIVE_MB,2048,1048576)*mb, aiUser:numeric(env.AI_DAILY_USER,5,1000), aiTotal:numeric(env.AI_DAILY_TOTAL,50,50000) }
  };
}
