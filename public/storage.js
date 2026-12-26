import { changeSet, fresh, readBackup, withoutPhotos, maxBackup } from './archive.js';
import { ensure } from './domain.js';

let database;
const conflict = '另一个页面已经更新了记录。请刷新后再操作，原记录没有被覆盖。';
const storageError = '无法保存，请检查浏览器存储权限和可用空间。原记录未被改动。';
function open() {
  if (database) return database;
  database = new Promise((resolve, reject) => {
    const req = indexedDB.open('home-observatory', 2);
    let failure;
    req.onblocked = () => {
      document.dispatchEvent(new Event('storage-blocked'));
    };
    req.onupgradeneeded = event => {
      const db = req.result;
      const workspace = event.oldVersion ? req.transaction.objectStore('workspace') : db.createObjectStore('workspace');
      const media = db.createObjectStore('media');
      db.createObjectStore('drafts');
      if (!event.oldVersion) return;
      // If the migration fails, abort the entire IndexedDB upgrade. Version 1 stays intact.
      const previous = workspace.get('data');
      previous.onsuccess = () => {
        if (!previous.result) return;
        try {
          const { houses, reports } = readBackup({ ...previous.result, version: 1 });
          for (const r of reports) media.put(r.photos, r.id);
          workspace.put({ revision: 1, houses, reports: reports.map(withoutPhotos) }, 'data');
        } catch {
          failure = new Error('旧版档案未能升级，已保留原数据。请先用旧版备份后再试。');
          req.transaction.abort();
        }
      };
    };
    req.onerror = () => reject(failure ?? new Error('本机存储不可用，请检查浏览器权限或退出隐私模式。'));
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); database = null; };
      resolve(req.result);
    };
  });
  return database;
}

async function transaction(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result, error;
    const store = name => tx.objectStore(name);
    function onRead(request, fn) {
      request.onsuccess = () => {
        try { fn(request.result); } catch (e) { error = e; tx.abort(); }
      };
    }
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(error ?? new Error(storageError));
    try { work(store, onRead, value => { result = value; }); }
    catch (e) { error = e; tx.abort(); }
  });
}
const read = (store, key) => transaction([store], 'readonly', (get, onRead, done) =>
  onRead(get(store).get(key), done));

export const localState = async () => (await read('workspace', 'data')) ?? fresh();
export const localMedia = async id => {
  const photos = await read('media', id);
  ensure(photos?.length, '未找到该报告的照片，请刷新后重试');
  return photos;
};
export function localChange(revision, action) {
  return transaction(['workspace', 'media', 'drafts'], 'readwrite', (get, onRead, done) => {
    onRead(get('workspace').get('data'), value => {
      const current = value ?? fresh();
      ensure(current.revision === revision, conflict);
      if (action.type === 'new-report') {
        onRead(get('drafts').get(action.report.houseId), saved =>
          ensure((saved?.token ?? null) === (action.draftToken ?? null), conflict));
      }
      const { next, put, remove, clearDrafts } = changeSet(current, action);
      for (const [id, photos] of put) get('media').put(photos, id);
      for (const id of remove) get('media').delete(id);
      for (const id of clearDrafts) get('drafts').delete(id);
      get('workspace').put(next, 'data');
      done(next);
    });
  });
}

export const draftOf = house => read('drafts', house);
export function saveDraft(draft) {
  return transaction(['workspace', 'drafts'], 'readwrite', (get, onRead, done) => {
    onRead(get('workspace').get('data'), state => {
      ensure(state?.houses.some(h => h.id === draft.houseId), conflict);
      onRead(get('drafts').get(draft.houseId), current => {
        ensure((current?.token ?? null) === (draft.token ?? null), conflict);
        const token = crypto.randomUUID();
        get('drafts').put({ ...draft, token }, draft.houseId);
        done(token);
      });
    });
  });
}
export const clearDraft = (house, token) => transaction(['drafts'], 'readwrite', (get,onRead) => {
  onRead(get('drafts').get(house), saved => {
    ensure((saved?.token ?? null) === (token ?? null), conflict);
    get('drafts').delete(house);
  });
});
export const listDrafts = () => transaction(['drafts'], 'readonly', (get, onRead, done) =>
  onRead(get('drafts').getAllKeys(), done));

export function download(data, filename) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  ensure(blob.size <= maxBackup, '备份超过 100 MB，请分批导出单份报告');
  saveBlob(blob,filename);
}
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function api(path, data, owner) {
  const headers = { 'X-SBHS': '1' };
  if (owner) headers['X-Workspace'] = owner;
  if (data) headers['Content-Type'] = 'application/json';
  let response, result;
  try {
    response = await fetch('/api/' + path, { method: data ? 'POST' : 'GET', headers,
      body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(path==='status' ? 4500 : 65000),
      credentials: 'same-origin', cache: 'no-store' });
    result = await response.json();
  } catch { throw new Error('暂时无法连接本机服务，请检查连接后重试。'); }
  if (!response.ok) {
    if (owner && [401, 403].includes(response.status)) document.dispatchEvent(new Event('account-changed'));
    throw new Error(result.error || '操作未成功，请稍后再试');
  }
  return result;
}
