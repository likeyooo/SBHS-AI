import { backup, DatabaseSync } from 'node:sqlite';
import { link, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, settings } from '../lib/config.mjs';

// Publish an integrity-checked copy without replacing an existing file.
export async function snapshot(source, destination) {
  const target = path.resolve(destination);
  const relative = path.relative(path.join(root,'public'),target);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) throw new Error('Backups cannot be public');
  if (source === ':memory:') throw new Error('Choose a persistent database');
  const temporary = target + '.' + randomUUID() + '.partial';
  const db = new DatabaseSync(source, {readOnly:true});
  try {
    if (db.prepare('PRAGMA user_version').get().user_version !== 1) throw new Error('Wrong DB version');
    db.prepare('SELECT id FROM accounts LIMIT 1').get();
    await backup(db,temporary);
    const copy = new DatabaseSync(temporary);
    try {
      copy.exec('PRAGMA journal_mode=DELETE');
      if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
        copy.prepare('PRAGMA foreign_key_check').get()) throw new Error('Backup verification failed');
      // Never restore browser sessions.
      copy.exec('PRAGMA secure_delete=ON; DELETE FROM sessions;');
    } finally { copy.close(); }
    await link(temporary,target);
  } finally {
    db.close();
    await unlink(temporary).catch(() => {});
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (!process.argv[2]) throw new Error('Provide a new destination file outside public/.');
  process.umask(0o077);
  await snapshot(settings().file, process.argv[2]);
  console.log('Verified backup saved. Keep the file private.');
}
