import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { changeSet, fresh } from '../public/archive.js';
import { Problem, requireInput, random, digest, sessionAge } from './access.mjs';

export class Archive {
  constructor(file, limits) {
    if (file !== ':memory:') mkdirSync(dirname(file), {recursive:true,mode:0o700});
    this.db = new DatabaseSync(file);
    this.limits = limits;
    const version = this.db.prepare('PRAGMA user_version').get().user_version;
    if (version > 1) throw new Error('Unsupported database version');
    this.db.exec(`PRAGMA journal_mode=WAL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=3000;
      PRAGMA synchronous=FULL;
      PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, password TEXT NOT NULL, recovery TEXT NOT NULL,
        created INTEGER NOT NULL, state TEXT NOT NULL, used INTEGER NOT NULL CHECK(used>=0)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS media (
        owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        report TEXT NOT NULL, photos TEXT NOT NULL, size INTEGER NOT NULL,
        PRIMARY KEY(owner,report)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        hash TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        expires INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS session_owner ON sessions(owner);
      CREATE TABLE IF NOT EXISTS usage (
        day TEXT NOT NULL, scope TEXT NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY(day,scope)
      ) STRICT;
      PRAGMA user_version=1;`);
    this.db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  close() { this.db.close(); }
  healthy() { return this.db.prepare('SELECT count(*) AS n FROM accounts').get().n >= 0; }
  byName(name) { return this.db.prepare('SELECT id,name,password,recovery FROM accounts WHERE name=?').get(name); }
  identify(hash) {
    if (!hash) return null;
    const account = this.db.prepare(`SELECT a.id,a.name FROM accounts a JOIN sessions s
      ON s.owner=a.id WHERE s.hash=? AND s.expires>?`).get(hash,Date.now());
    return account || null;
  }
  signOut(hash) {
    if (hash) this.db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);
  }
  #newSession(id, previous) {
    this.signOut(previous);
    this.db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
    this.db.prepare(`DELETE FROM sessions WHERE owner=? AND hash NOT IN
      (SELECT hash FROM sessions WHERE owner=? ORDER BY expires DESC,rowid DESC LIMIT 4)`).run(id,id);
    const token = random();
    this.db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),id,Date.now()+sessionAge*1000);
    return token;
  }
  signup(name, password, recoveryHash, previous) {
    return this.transaction(() => {
      requireInput(!this.byName(name),'此用户名已被使用',409);
      requireInput(this.db.prepare('SELECT count(*) n FROM accounts').get().n < this.limits.accounts,
        '暂时无法创建更多账号', 503);
      const id = crypto.randomUUID();
      const state = JSON.stringify(fresh());
      this.db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?,?,?)')
        .run(id,name,password,recoveryHash,Date.now(),state,Buffer.byteLength(state));
      return { user:{id,name}, token:this.#newSession(id,previous) };
    });
  }
  assertCurrent(account) {
    const current = this.byName(account.name);
    requireInput(current && current.id === account.id && current.password === account.password,
      '账号状态已变更，请重新登录',401);
  }
  session(account, previous) {
    return this.transaction(() => {
      this.assertCurrent(account);
      return { user:{ id:account.id,name:account.name }, token:this.#newSession(account.id,previous) };
    });
  }
  rotate(account, password, recoveryHash) {
    return this.transaction(() => {
      this.assertCurrent(account);
      this.db.prepare('UPDATE accounts SET password=?,recovery=? WHERE id=?').run(password,recoveryHash,account.id);
      this.db.prepare('DELETE FROM sessions WHERE owner=?').run(account.id);
      return { user:{id:account.id,name:account.name}, token:this.#newSession(account.id) };
    });
  }
  erase(account) {
    this.transaction(() => {
      this.assertCurrent(account);
      this.db.prepare('DELETE FROM accounts WHERE id=?').run(account.id);
      this.db.prepare('DELETE FROM usage WHERE scope=?').run(account.id);
    });
  }
  workspace(id) {
    const row = this.db.prepare('SELECT state,used FROM accounts WHERE id=?').get(id);
    requireInput(row,'请重新登录',401);
    return { ...JSON.parse(row.state), used:row.used, limit:this.limits.perUser };
  }
  media(id, report) {
    const result = this.db.prepare('SELECT photos FROM media WHERE owner=? AND report=?').get(id,report);
    requireInput(result, '没有找到照片',404);
    return JSON.parse(result.photos);
  }
  change(id, revision, action) {
    return this.transaction(() => {
      const state = this.workspace(id);
      requireInput(state.revision === revision, '另一处已更新记录，请先刷新。此操作未覆盖现有资料。',409);
      let delta;
      try { delta = changeSet(state, action); }
      catch (e) { throw new Problem(400, e instanceof TypeError ? '资料格式不完整' : e.message); }
      const { next, put, remove } = delta;
      const meta = JSON.stringify(next);
      requireInput(Buffer.byteLength(meta) <= 4*1024*1024,'文字档案已达容量上限，请先备份整理',413);
      const del = this.db.prepare('DELETE FROM media WHERE owner=? AND report=?');
      const add = this.db.prepare('INSERT INTO media(owner,report,photos,size) VALUES(?,?,?,?)');
      for (const key of remove) del.run(id,key);
      for (const [key, photos] of put) {
        const value = JSON.stringify(photos);
        add.run(id,key,value,Buffer.byteLength(value));
      }
      const { total } = this.db.prepare('SELECT coalesce(sum(size),0) total FROM media WHERE owner=?').get(id);
      const used = total + Buffer.byteLength(meta);
      if (used > state.used) {
        requireInput(used <= this.limits.perUser,'账号空间不足，请先备份和整理照片',413);
        const others = this.db.prepare('SELECT coalesce(sum(used),0) n FROM accounts WHERE id<>?').get(id);
        requireInput(others.n + used <= this.limits.total, '服务存储空间不足，请联系维护者',507);
      }
      this.db.prepare('UPDATE accounts SET state=?,used=? WHERE id=?').run(meta,used,id);
      return { ...next, used, limit:this.limits.perUser };
    });
  }
  reserveObservation(id, now = new Date()) {
    const today = now.toISOString().slice(0,10);
    this.transaction(() => {
      this.db.prepare('DELETE FROM usage WHERE day<?').run(today);
      for (const [scope, limit] of [[id,this.limits.aiUser],['all',this.limits.aiTotal]]) {
        const count = this.db.prepare(`INSERT INTO usage VALUES(?,?,1) ON CONFLICT(day,scope)
          DO UPDATE SET calls=calls+1 RETURNING calls`).get(today,scope);
        requireInput(count.calls <= limit,'外部模型今日调用次数已用完，可取消勾选并使用本机记录。',429);
      }
    });
  }
}
