import { ensure } from './domain.js';
import { maxBackup } from './archive.js';

export const partSize = 32*1024*1024;
export function partition(state, limit = partSize) {
  // Keep the same complete house snapshot in every part that references it.
  // Parts can be restored in any order. No content is silently overwritten.
  const { houses, reports, revision } = state;
  const encoder = new TextEncoder();
  const size = item => encoder.encode(JSON.stringify(item)).length;
  const parts = [];
  let part;
  function begin() {
    part = { revision, houses:[], reports:[], size:512 };
    parts.push(part);
  }
  begin();
  const byId = new Map(houses.map(h => [h.id,h]));
  const assigned = new Set();
  const needsCount = reports.some(r => !r.photoBytes);
  for (const r of reports) {
    const h = byId.get(r.houseId);
    ensure(h,'有一份报告找不到所属房屋');
    const bytes = size(r) + (r.photoBytes || r.photoCount * 2200000) + 160;
    let add = !part.houses.includes(h);
    if (part.reports.length && part.size + bytes + (add ? size(h)+1 : 0) > limit) {
      begin(); add = true;
    }
    if (add) {
      part.houses.push(h);
      part.size += size(h)+1;
      assigned.add(h.id);
    }
    part.reports.push(r);
    part.size += bytes;
  }
  for (const h of houses) {
    if (!assigned.has(h.id)) {
      if (part.size + size(h)+1 > limit) begin();
      part.houses.push(h);
      part.size += size(h)+1;
    }
  }
  return { parts, estimated:needsCount };
}
export async function makePart(part, load, currentRevision) {
  const output = {version:2,exportedAt:new Date().toISOString(),houses:part.houses,reports:[]};
  let bytes = 0;
  for (const r of part.reports) {
    const report = await load(r);
    bytes += report.photos.reduce((sum, photo) => sum + photo.length,0);
    ensure(bytes<=maxBackup,'照片过多，请分批导出');
    output.reports.push(report);
  }
  ensure(part.revision === await currentRevision(), '资料有变化，请刷新后重新备份');
  return output;
}
