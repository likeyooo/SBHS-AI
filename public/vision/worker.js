import { observe } from './analyze.js';
let weights;
self.onmessage = async ({ data: { id, gray, edge, kind } }) => {
  try {
    if (kind === 'concrete' && !weights) {
      const response = await fetch(new URL('concrete.json', import.meta.url));
      if (!response.ok) throw new Error();
      weights = await response.json();
    }
    self.postMessage({ id, ...observe(gray, edge, kind, weights) });
  } catch {
    weights = null;
    self.postMessage({ id, ...observe(gray, edge, kind, null) });
  }
};
