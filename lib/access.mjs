import { randomBytes, createHash, timingSafeEqual, scrypt as derive } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(derive);
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireInput(ok, message, status = 400) {
  if (!ok) throw new Problem(status, message);
}
const encode = buffer => buffer.toString('base64url');
export const random = () => encode(randomBytes(32));
export const digest = value => createHash('sha256').update(value).digest('hex');
export const recoveryCode = () => randomBytes(18).toString('hex').match(/.{6}/g).join('-');
export function nameOf(value) {
  requireInput(typeof value === 'string' && /^[a-zA-Z0-9_]{3,32}$/.test(value),
    '用户名应为 3–32 位英文字母、数字或下划线');
  return value.toLowerCase();
}
export function checkSecret(value) {
  requireInput(typeof value === 'string' && value.length >= 12 && value.length <= 128 &&
    value.trim().length >= 8, '密码需为 12–128 个字符，且不能只用空格填充');
  return value;
}
const params = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
export async function hashSecret(password, salt = randomBytes(16)) {
  const key = await scrypt(checkSecret(password), salt, 32, params);
  return 's1:' + encode(salt) + ':' + encode(key);
}
const dummy = 's1:' + encode(randomBytes(16)) + ':' + random();
export async function matches(password, saved = dummy) {
  const [, salt] = saved.split(':');
  const computed = await hashSecret(password, Buffer.from(salt, 'base64url'));
  return timingSafeEqual(Buffer.from(computed), Buffer.from(saved));
}
export function takeCookie(req, name) {
  const entry = (req.headers.cookie || '').split(';').map(p => p.trim()).find(p => p.startsWith(name + '='));
  const value = entry?.slice(name.length + 1);
  return value && /^[\w-]{43}$/.test(value) ? digest(value) : null;
}
export const sessionAge = 7 * 24 * 3600;
export function cookie(name, token, secure) {
  return name + '=' + token + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' +
    (token ? sessionAge : 0) + (secure ? '; Secure' : '');
}

// Fixed windows are bounded in number and lifetime. Rate-limit before scrypt or parsing media.
export class Limiter {
  #items = new Map();
  #swept = 0;
  hit(key, limit, window, now = Date.now()) {
    if (now - this.#swept >= 30000) {
      for (const [k, item] of this.#items) if (item.until <= now) this.#items.delete(k);
      this.#swept = now;
    }
    let item = this.#items.get(key);
    if (!item || item.until <= now) {
      requireInput(this.#items.size < 10000, '服务忙，请稍后再试', 429);
      item = { count:0, until:now + window };
      this.#items.set(key, item);
    }
    requireInput(++item.count <= limit, '操作过于频繁，请稍后重试', 429);
  }
}
