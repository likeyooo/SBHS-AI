// All feature extraction runs here in both the training pipeline and browser worker.
// A pixel on a dark line is darker than BOTH opposing neighbours. An edge alone
// (for example a cast shadow) generally has a weak response.
export const SIDE = 128;

function profile(histogram, n, out) {
  let count = 0, total = 0, q = 0;
  const quantiles = [0.001, 0.005, 0.02, 0.1, 0.25];
  for (let k = 255; k >= 0; k--) {
    count += histogram[k];
    total += k * histogram[k];
    while (q < quantiles.length && count >= n * quantiles[q]) {
      out.push(k, total / count);
      q++;
    }
  }
  out.push(total / n);
}

function connected(ridge, side, cutoff, out) {
  // The unpopulated border is a sentinel. Grow components in 8 directions.
  const visiting = new Uint8Array(ridge.length);
  const stack = new Int32Array(ridge.length);
  const neighbors = [-1, 1, side, -side, side - 1, side + 1, 1 - side, -1 - side];
  let longest = 0, largest = 0, sum = 0, groups = 0, total = 0, strongest = 0;
  for (let i = 0; i < ridge.length; i++) {
    if (visiting[i] || ridge[i] < cutoff) continue;
    let lowX = side, highX = 0, lowY = side, highY = 0, size = 0, strength = 0;
    let pointer = 1;
    visiting[i] = 1;
    stack[0] = i;
    while (pointer) {
      const j = stack[--pointer], x = j % side, y = Math.floor(j / side);
      size++;
      strength += ridge[j];
      lowX = Math.min(lowX, x);
      highX = Math.max(highX, x);
      lowY = Math.min(lowY, y);
      highY = Math.max(highY, y);
      for (let k = 0; k < 8; k++) {
        const at = j + neighbors[k];
        if (!visiting[at] && ridge[at] >= cutoff) {
          visiting[at] = 1;
          stack[pointer++] = at;
        }
      }
    }
    total += size;
    if (size < 3) continue;
    groups++;
    const span = Math.hypot(highX - lowX, highY - lowY);
    longest = Math.max(longest, span);
    largest = Math.max(largest, size);
    strongest = Math.max(strongest, strength / size * span);
    sum += span * span;
  }
  out.push(total, groups, largest, longest, longest / Math.sqrt(1 + largest),
    largest / (1 + total), sum, strongest);
}

function measure(pixels, side, distance, out) {
  const dark = new Uint8Array(pixels.length);
  const rh = new Uint32Array(256), gh = new Uint32Array(256), light = new Uint32Array(256);
  const skip = distance * side;
  let horizontal = 0, vertical = 0, n = 0, opposite = 0, ridge = 0;
  for (let y = distance; y < side - distance; y++) {
    for (let x = distance; x < side - distance; x++) {
      const i = y * side + x, p = pixels[i];
      const a = pixels[i - distance], b = pixels[i + distance];
      const c = pixels[i - skip], d = pixels[i + skip];
      const e = pixels[i - skip - distance], f = pixels[i + skip + distance];
      const g = pixels[i - skip + distance], h = pixels[i + skip - distance];
      const response = Math.max(0, Math.max(Math.min(a,b), Math.min(c,d), Math.min(e,f), Math.min(g,h)) - p);
      const inverse = Math.max(0, p - Math.min(Math.max(a,b), Math.max(c,d), Math.max(e,f), Math.max(g,h)));
      rh[response]++;
      light[inverse]++;
      ridge += response;
      opposite += inverse;
      dark[i] = response;
      const dx = Math.abs(a - p), dy = Math.abs(c - p);
      gh[Math.max(dx, dy)]++;
      horizontal += dx;
      vertical += dy;
      n++;
    }
  }
  const noise = (horizontal + vertical) / (2 * n);
  out.push(noise, Math.abs(horizontal - vertical) / (horizontal + vertical + 1), ridge / (opposite + 1));
  profile(gh, n, out);
  const offset = out.length;
  profile(rh, n, out);
  profile(light, n, out);
  for (let i = 0; i < 11; i += 2) {
    out.push(out[offset + i] / (noise + 1), out[offset + i] / (out[offset + i + 11] + 1));
  }
  connected(dark, side, Math.max(5, noise * 1.45), out);
  connected(dark, side, Math.max(15, noise * 2.5), out);
}

function reduce(pixels, side) {
  const smaller = new Uint8Array(pixels.length / 4);
  let j = 0;
  for (let y = 0; y < side; y += 2) {
    for (let i = y * side; i < y * side + side; i += 2) {
      smaller[j++] = (pixels[i] + pixels[i + 1] + pixels[i + side] + pixels[i + side + 1] + 2) >> 2;
    }
  }
  return smaller;
}

export function features(gray) {
  if (gray.length !== SIDE * SIDE) throw new RangeError('Expected a 128 x 128 crop');
  const out = [];
  let pixels = gray;
  for (let side = SIDE; side >= 16; side /= 2) {
    measure(pixels, side, 1, out);
    if (side >= 32) measure(pixels, side, 3, out);
    pixels = reduce(pixels, side);
  }
  return Float32Array.from(out);
}

export function predict(input, model) {
  if (input.length !== model.features) throw new RangeError('Incompatible feature vector');
  let score = model.bias;
  for (const tree of model.trees) {
    let node = tree[0];
    while (node.length > 1) {
      node = tree[input[node[0]] <= node[1] ? node[2] : node[3]];
    }
    score += node[0];
  }
  return 1 / (1 + Math.exp(-score));
}
