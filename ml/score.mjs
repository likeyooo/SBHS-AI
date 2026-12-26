import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { predict } from '../public/vision/features.js';

const [, , dir, ...names] = process.argv;
const model = JSON.parse(await readFile(new URL('../public/vision/concrete.json', import.meta.url), 'utf8'));
for (const name of names) {
  const base = path.join(dir, name);
  const bytes = await readFile(base + '.features');
  const X = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const y = new Float64Array(X.length / model.features);
  for (let i = 0; i < y.length; i++) {
    y[i] = predict(X.subarray(i * model.features, (i + 1) * model.features), model);
  }
  console.log(name, y.length);
  await writeFile(base + '.scores', y);
}
