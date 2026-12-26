// Use the browser's production feature extractor directly, with no image decoder dependency.
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { open, stat } from 'node:fs/promises';
import path from 'node:path';
import { SIDE, features } from '../public/vision/features.js';

const batch = 64;
const size = SIDE ** 2;
const dims = features(new Uint8Array(size)).length;

if (isMainThread) {
  const [, , directory, ...sources] = process.argv;
  if (!directory || !sources.length) throw new Error('node ml/extract.mjs DIRECTORY SOURCE...');
  for (const source of sources) {
    const base = path.join(directory, source);
    const rows = (await stat(base + '.gray')).size / size;
    if (!Number.isInteger(rows)) throw new Error('Truncated .gray file');
    const fd = await open(base + '.features', 'w');
    await fd.close();
    console.log(source, rows, dims);
    const workers = Math.min(10, availableParallelism());
    await Promise.all(Array.from({ length: workers }, (_, worker) => new Promise((resolve, reject) => {
      new Worker(new URL(import.meta.url), { workerData: { worker, workers, rows, base } })
        .on('error', reject).on('exit', code => code ? reject(new Error(String(code))) : resolve());
    })));
    console.log(source, 'done');
  }
} else {
  const { worker, workers, rows, base } = workerData;
  const input = await open(base + '.gray', 'r');
  const output = await open(base + '.features', 'r+');
  const data = Buffer.alloc(batch * size);
  for (let start = worker * batch; start < rows; start += workers * batch) {
    const n = Math.min(batch, rows - start);
    const out = new Float32Array(n * dims);
    const { bytesRead } = await input.read(data, 0, n * size, start * size);
    if (bytesRead !== n * size) throw new Error('Incomplete input');
    for (let i = 0; i < n; i++) {
      out.set(features(data.subarray(i * size, (i + 1) * size)), i * dims);
    }
    const result = await output.write(out, 0, out.byteLength, start * dims * 4);
    if (result.bytesWritten !== out.byteLength) throw new Error('Incomplete output');
  }
  await input.close();
  await output.close();
}
