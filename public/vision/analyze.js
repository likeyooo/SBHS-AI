import { features, predict, SIDE } from './features.js';

export function grayFrame(rgba) {
  if (rgba.length !== 4 * (SIDE * 2) ** 2) throw new Error('图片大小不符合要求');
  const gray = new Uint8Array(SIDE ** 2);
  const stride = SIDE * 2 * 4;
  const lum = i => (299 * rgba[i] + 587 * rgba[i + 1] + 114 * rgba[i + 2] + 500) / 1000;
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const i = 2 * y * stride + 8 * x;
      gray[y * SIDE + x] = (Math.floor(lum(i)) + Math.floor(lum(i + 4)) +
        Math.floor(lum(i + stride)) + Math.floor(lum(i + stride + 4)) + 2) >> 2;
    }
  }
  return gray;
}

export const minEdge = 160;
export function assessQuality(gray, edge) {
  if (edge < minEdge) return 'small';
  let under = 0, over = 0, gradient = 0, extremes = 0;
  for (let i = SIDE; i < gray.length; i++) {
    if (gray[i] <= 20) under++;
    if (gray[i] >= 245) over++;
    if (i % SIDE === 0) continue;
    const local = Math.max(Math.abs(gray[i] - gray[i-1]), Math.abs(gray[i] - gray[i-SIDE]));
    gradient += local;
    if (local >= 8) extremes++;
  }
  if (under / gray.length > .4) return 'dark';
  if (over / gray.length > .4) return 'bright';
  if (gradient / gray.length < 1.1 && extremes < gray.length * .004) return 'flat';
  return 'ok';
}

export function observe(gray, edge, kind, model) {
  const quality = assessQuality(gray, edge);
  let outcome;
  if (kind !== 'concrete') outcome = 'skip';
  else if (quality !== 'ok') outcome = 'quality';
  else if (!model || model.version !== 'concrete-1') outcome = 'unavailable';
  else outcome = predict(features(gray), model) >= model.threshold ? 'signal' : 'unclear';
  return { quality, outcome };
}

export function square(width, height, x = 0.5, y = 0.5, scale = 1) {
  const size = Math.min(width, height) / Math.max(1, scale);
  const w = size / width, h = size / height;
  return { x: Math.min(1 - w, Math.max(0, x - w / 2)),
    y: Math.min(1 - h, Math.max(0, y - h / 2)), w, h };
}
