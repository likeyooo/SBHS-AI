import { checkAnswers, choice, concerns, day, ensure, houseRecord, localDay, photoNotes, short, stamp, uuid } from './domain.js';
export const fresh = () => ({ revision: 0, houses: [], reports: [] });
export const photoLimit = 2200000;
export const maxBackup = 100 * 1024 * 1024;

// Read only the image header before handing user files to a full decoder.
// The byte and pixel caps also apply to images in restored archives.
export function dimensions(bytes, type, maxPixels = 50000000) {
  const bad = '图片头部不完整或格式不支持，请换一张照片';
  const u16 = i => bytes[i]*256 + bytes[i+1];
  const u24le = i => bytes[i] + 256*bytes[i+1] + 65536*bytes[i+2];
  const code = i => String.fromCharCode(...bytes.subarray(i,i+4));
  let width, height;
  ensure(bytes.length >= 30,bad);
  if (type === 'jpeg') {
    ensure(u16(0) === 0xffd8,bad);
    let i = 2;
    while (i+9 < bytes.length && bytes[i] === 255) {
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      const length = u16(i);
      ensure(length >= 2,bad);
      if (marker===0xda || marker===0xd9) break;
      if (marker>=0xc0 && marker<=0xcf && ![0xc4,0xc8,0xcc].includes(marker)) {
        ensure(length>=8 && i+length<=bytes.length,bad);
        height = u16(i+3); width = u16(i+5);
        break;
      }
      i+=length;
    }
  } else if (type==='png') {
    ensure(code(0)==='\x89PNG' && code(12)==='IHDR',bad);
    width = u16(16)*65536 + u16(18);
    height = u16(20)*65536 + u16(22);
  } else if (type==='webp') {
    ensure(code(0)==='RIFF' && code(8)==='WEBP',bad);
    const kind = code(12);
    if (kind==='VP8X') {
      ensure(!(bytes[20]&2),'请使用静态照片');
      width=u24le(24)+1; height=u24le(27)+1;
    } else if (kind==='VP8L' && bytes[20]===47) {
      width=1+(u24le(21)&16383);
      height=1+((u24le(22)>>6)&16383);
    } else if (kind==='VP8 ' && u24le(23)===0x2a019d) {
      width=(u24le(26)&16383); height=(bytes[28]+256*bytes[29])&16383;
    }
  }
  ensure(width>0 && height>0,bad);
  ensure(width<=16384 && height<=16384 && width*height<=maxPixels,'图片像素过大，请先缩小照片');
  return {width,height};
}

export function checkPhoto(data) {
  const info = '照片损坏或过大，请使用本应用导出的原始备份';
  ensure(typeof data === 'string' && data.length <= photoLimit, info);
  const match = /^data:image\/(jpeg|png|webp);base64,/.exec(data);
  ensure(match && /^[a-zA-Z0-9+/]+={0,2}$/.test(data.slice(match[0].length)), info);
  const payload = data.slice(match[0].length);
  ensure(payload.length >= 40 && payload.length % 4 === 0, info);
  const start = atob(payload.slice(0, 32));
  const end = atob(payload.slice(-20));
  const valid = {
    jpeg: start.startsWith('\xff\xd8\xff') && end.endsWith('\xff\xd9'),
    png: start.startsWith('\x89PNG\r\n\x1a\n') && start.slice(12, 16) === 'IHDR' && end.slice(-8, -4) === 'IEND',
    webp: start.startsWith('RIFF') && start.slice(8, 15) === 'WEBPVP8'
  };
  ensure(valid[match[1]], info);
  const prefix = atob(payload.slice(0, 349524));
  const bytes = new Uint8Array(prefix.length);
  for (let i=0; i<bytes.length; i++) bytes[i] = prefix.charCodeAt(i);
  dimensions(bytes,match[1],5000000);
  return data;
}
export function photoSet(photos) {
  ensure(Array.isArray(photos) && photos.length > 0 && photos.length <= 4, '请添加 1–4 张现场照片');
  return photos.map(checkPhoto);
}
export function followUp(input = {}) {
  ensure(input && ['undefined', 'boolean'].includes(typeof input.done), '跟进状态无效');
  return { due: input.due ? day(input.due) : '', note: short(input.note ?? '', 800), done: input.done ?? false };
}
function lines(value) {
  ensure(Array.isArray(value) && value.length && value.length <= 16, '报告内容不完整');
  return value.map(line => short(line, 3300, 1));
}

export function checkReport(report) {
  const mode = choice(report?.mode, ['demo', 'live', 'record', 'local']);
  const photos = photoSet(report.photos);
  const house = houseRecord(report.house);
  ensure(house.id === report.houseId, '报告与档案不匹配');
  const current = mode === 'record' || mode === 'local';
  const concern = current || report.concern ? choice(report.concern, Object.keys(concerns)) : null;
  const notes = current || report.notes ? photoNotes(report.notes, photos.length) : null;
  if (current) {
    ensure((mode === 'local') === notes.some(p => ['signal', 'unclear'].includes(p.outcome)), '观察记录与模型来源不一致');
    if (mode === 'local') ensure(report.model === 'concrete-1', '模型版本未知');
  }
  return {
    id: uuid(report.id), createdAt: stamp(report.createdAt), houseId: house.id, house,
    mode, concern, notes, photos, model: report.model ? short(report.model, 100) : null,
    description: short(report.description, 3000, 1), answers: checkAnswers(report.answers, concern),
    spot: short(report.spot ?? '', 50), observedAt: report.observedAt ? day(report.observedAt) : '',
    summary: short(report.summary, 2200, 1), priority: short(report.priority, 100, 1),
    priorityBasis: short(report.priorityBasis, 500, 1), disclaimer: short(report.disclaimer, 1000, 1),
    observations: lines(report.observations), uncertainties: lines(report.uncertainties),
    suggestions: lines(report.suggestions), followUp: followUp(report.followUp)
  };
}
export function readBackup(data) {
  ensure([1, 2].includes(data?.version) && Array.isArray(data.houses) && Array.isArray(data.reports),
    '请选择完整的工作空间备份文件');
  ensure(data.houses.length <= 500 && data.reports.length <= 2000, '备份中的档案或报告数量超出上限');
  const houses = data.houses.map(houseRecord), reports = data.reports.map(checkReport);
  const ids = new Set(houses.map(h => h.id));
  ensure(ids.size === houses.length && new Set(reports.map(r => r.id)).size === reports.length &&
    reports.every(r => ids.has(r.houseId)), '备份中有重复记录或缺失的房屋');
  return { houses, reports };
}

export function withoutPhotos({ photos, ...meta }) {
  return { ...meta, photoCount: photos.length, photoBytes: photos.reduce((n,p) => n + p.length,0) };
}
export function reportDay(report) {
  return report.observedAt || localDay(new Date(report.createdAt));
}
export function sorted(reports) {
  return [...reports].sort((a, b) => reportDay(b).localeCompare(reportDay(a)) || b.createdAt.localeCompare(a.createdAt));
}
// Closing a scheduled follow-up is optional. Only an explicit reinspection of the same issue qualifies.
export function mayCompleteFollowUp(previous, entry) {
  return !!(previous?.followUp?.due && !previous.followUp.done &&
    previous.houseId === entry.houseId && previous.concern === entry.concern &&
    previous.spot && previous.spot === entry.spot.trim() && reportDay(previous) <= entry.observedAt);
}
export function previousOf(report, reports) {
  const related = sorted(reports.filter(r => r.houseId === report.houseId));
  const earlier = related.slice(related.findIndex(r => r.id === report.id) + 1);
  return earlier.find(r => report.spot && r.spot === report.spot && r.concern === report.concern)
    ?? earlier.find(r => r.spot && r.spot === report.spot) ?? earlier[0];
}

// Use the same checks for the import preview and the atomic write. Both receive normalized data.
export function planRestore(state, incoming) {
  const existing = new Map(state.houses.map(h => [h.id, JSON.stringify(houseRecord(h))]));
  const reports = new Set(state.reports.map(r => r.id));
  const add = incoming.houses.filter(h => !existing.has(h.id));
  ensure(incoming.houses.length, '备份中没有房屋档案');
  ensure(!incoming.houses.some(h => existing.has(h.id) && existing.get(h.id) !== JSON.stringify(h)),
    '同编号房屋信息不一致，可能已编辑过档案。为防止覆盖，未导入任何内容。');
  ensure(!incoming.reports.some(r => reports.has(r.id)), '当前已有同编号报告，请检查是否重复选择了备份。未导入任何内容。');
  ensure(add.length || incoming.reports.length, '这些房屋已建档，没有新的报告可导入。');
  ensure(state.houses.length + add.length <= 500 && state.reports.length + incoming.reports.length <= 2000,
    '导入后将超出档案数量上限，请先备份和整理。');
  return { add, matched:incoming.houses.length - add.length, photos:incoming.reports.reduce((n,r) => n + r.photos.length,0) };
}

// One revision protects the entire metadata set. Only new photos are written.
// The same reducer runs in IndexedDB transactions and on the optional sync server.
export function changeSet(state, action) {
  const next = { revision: state.revision + 1, houses: [...state.houses], reports: [...state.reports] };
  const put = [], remove = [], clearDrafts = [];
  const houseExists = id => next.houses.some(h => h.id === id);
  const missing = '记录不存在，请刷新后重试';
  switch (action?.type) {
    case 'new-house': {
      const h = houseRecord(action.house);
      ensure(!houseExists(h.id), '档案已存在');
      next.houses.unshift(h);
      break;
    }
    case 'edit-house': {
      const h = houseRecord(action.house);
      ensure(houseExists(h.id), missing);
      next.houses = next.houses.map(item => item.id === h.id ? { ...h, createdAt: item.createdAt } : item);
      break;
    }
    case 'remove-house':
      ensure(houseExists(action.id), missing);
      next.houses = next.houses.filter(h => h.id !== action.id);
      remove.push(...next.reports.filter(r => r.houseId === action.id).map(r => r.id));
      next.reports = next.reports.filter(r => r.houseId !== action.id);
      clearDrafts.push(action.id);
      break;
    case 'new-report': {
      const report = checkReport(action.report);
      ensure(houseExists(report.houseId), missing);
      ensure(!next.reports.some(r => r.id === report.id), '报告已保存');
      report.house = next.houses.find(h => h.id === report.houseId);
      if (action.completeFollowUp != null) {
        const prior = next.reports.find(r => r.id === action.completeFollowUp);
        ensure(mayCompleteFollowUp(prior,report), '上次跟进已变更，请重新核对。也可取消勾选，单独保存本次报告。');
        next.reports = next.reports.map(r => r === prior ?
          { ...r, followUp:{ ...r.followUp, done:true } } : r);
      }
      next.reports.unshift(withoutPhotos(report));
      put.push([report.id, report.photos]);
      clearDrafts.push(report.houseId);
      break;
    }
    case 'follow': {
      ensure(next.reports.some(r => r.id === action.id), missing);
      const value = followUp(action.followUp);
      next.reports = next.reports.map(r => r.id === action.id ? { ...r, followUp: value } : r);
      break;
    }
    case 'remove-report':
      ensure(next.reports.some(r => r.id === action.id), missing);
      next.reports = next.reports.filter(r => r.id !== action.id);
      remove.push(action.id);
      break;
    case 'restore': {
      const incoming = readBackup(action.data);
      const { add } = planRestore(state, incoming);
      next.houses.push(...add);
      next.reports.push(...incoming.reports.map(withoutPhotos));
      for (const r of incoming.reports) put.push([r.id, r.photos]);
      break;
    }
    default: throw new Error('不支持的操作');
  }
  ensure(next.houses.length <= 500 && next.reports.length <= 2000, '已达到档案数量上限，请先备份和整理');
  return { next, put, remove, clearDrafts };
}
