import { grayFrame, minEdge, observe, square } from './vision/analyze.js';
import { ensure } from './domain.js';
import { dimensions } from './archive.js';

async function imageOf(url) {
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { throw new Error('无法读取图片，请重新选择 JPG、PNG 或 WebP 文件'); }
  ensure(img.naturalWidth && img.naturalHeight && img.naturalWidth * img.naturalHeight <= 50000000,
    '图片像素过多，请缩小到 5000 万像素内');
  return img;
}

export async function compress(file) {
  ensure(['image/jpeg', 'image/png', 'image/webp'].includes(file.type), '请选择 JPG、PNG 或 WebP 格式的照片');
  ensure(file.size > 0 && file.size <= 20 * 1024 * 1024, '单张照片应小于 20 MB，不能是空文件');
  const header = new Uint8Array(await file.slice(0,1024*1024).arrayBuffer());
  dimensions(header,file.type.slice(6));
  const url = URL.createObjectURL(file);
  try {
    const image = await imageOf(url);
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [.88, .79, .68, .55]) {
      const photo = canvas.toDataURL('image/jpeg', quality);
      if (photo.startsWith('data:image/jpeg;') && photo.length <= 1800000) return photo;
    }
    throw new Error('压缩后仍然过大，请换一张较小的照片');
  } finally {
    URL.revokeObjectURL(url);
  }
}

let worker;
let id = 0;
const pending = new Map();
function classify(gray, edge, kind) {
  if (kind === 'context' || edge < minEdge) return observe(gray, edge, kind);
  return new Promise(resolve => {
    const current = ++id;
    const fallback = () => resolve(observe(gray, edge, kind));
    try {
      if (!worker) {
        worker = new Worker(new URL('./vision/worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => pending.get(data.id)?.(data);
        worker.onerror = () => {
          worker?.terminate();
          worker = undefined;
          for (const complete of pending.values()) complete();
        };
      }
      const timeout = setTimeout(() => pending.get(current)?.(), 14000);
      pending.set(current, data => {
        clearTimeout(timeout);
        pending.delete(current);
        if (data) resolve({ quality: data.quality, outcome: data.outcome });
        else fallback();
      });
      worker.postMessage({ gray, edge, kind, id: current });
    } catch {
      if (pending.has(current)) pending.get(current)();
      else fallback();
    }
  });
}

export async function analyze(photo, kind = 'context', selection = null) {
  const image = await imageOf(photo);
  const width = image.naturalWidth, height = image.naturalHeight;
  const box = selection ?? square(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, box.x * width, box.y * height, box.w * width, box.h * height, 0, 0, 256, 256);
  const gray = grayFrame(ctx.getImageData(0, 0, 256, 256).data);
  return { kind, box, ...await classify(gray, Math.round(box.w * width), kind) };
}

// Draw only the region selected by the person taking the photo. This isn't a localization model.
export function drawBox(canvas, image, box) {
  const width = canvas.width = image.naturalWidth, height = canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const x = width * box.x, y = height * box.y, w = width * box.w, h = height * box.h;
  ctx.fillStyle = 'rgba(12,30,25,.48)';
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.rect(x, y, w, h);
  ctx.fill('evenodd');
  const line = Math.max(2, width / 200);
  ctx.strokeStyle = '#f6ffb8';
  ctx.lineWidth = line;
  ctx.strokeRect(x + line / 2, y + line / 2, w - line, h - line);
}
