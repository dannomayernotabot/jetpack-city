import * as THREE from 'three';
import { clamp, hash } from '../shared/geo';

// Foam is never just white. It lies on the water as lace: cells of clear water with threads of bubbles between them, and the thinner it gets the wider
// the holes. Where it is thick it looks like the top of a cloud. Both are drawn once into one picture that repeats without a seam.

/** Half a picture has more in it than this, and so on: thin out the lace by cutting at any height, and that much of the water stays white. */
const LEVELS = 1024;

/** Distances to the nearest and the second nearest of points strewn over a square of count by count cells, that repeats, and how large the nearest wants to be, from 0 to 1. bend, lean: how far each place is shifted, or the cells would have straight sides. */
function cells(n: number, count: number, seed: number, bend: Float32Array, lean: Float32Array, much: number, put: (i: number, near: number, next: number, size: number) => void) {
  // With two more cells on each side nobody has to ask where the picture ends.
  const w = count + 4, px = new Float32Array(w * w), py = new Float32Array(w * w), size = new Float32Array(w * w), step = count / n, k = much * count;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y + count - 2) % count * count + (x + count - 2) % count; px[y * w + x] = x - 2 + hash(i, seed, 1); py[y * w + x] = y - 2 + hash(i, seed, 2); size[y * w + x] = hash(i, seed, 3); }
  for (let j = 0, i = 0; j < n; j++) for (let q = 0; q < n; q++, i++) {
    let x = q * step + bend[i] * k, y = j * step + lean[i] * k; x -= Math.floor(x / count) * count; y -= Math.floor(y / count) * count; let a = 9, b = 9, c = 0;
    for (let o = (Math.floor(y) + 1) * w + Math.floor(x) + 1, r = 0; r < 3; r++, o += w) for (let p = o; p < o + 3; p++) { const dx = px[p] - x, dy = py[p] - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; c = p; } else if (d < b) b = d; }
    put(i, Math.sqrt(a), Math.sqrt(b), size[c]);
  }
}
/** Soft hills from -0.5 to 0.5 that repeat. */
function hills(n: number, count: number, seed: number) {
  const out = new Float32Array(n * n), w = count + 1, v = new Float32Array(w * w), step = count / n; for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) v[y * w + x] = hash(x % count, y % count, seed) - 0.5;
  for (let j = 0, i = 0; j < n; j++) {
    const y = j * step, b = Math.floor(y); let g = y - b; g *= g * (3 - 2 * g);
    for (let k = 0; k < n; k++, i++) { const x = k * step, a = Math.floor(x), o = b * w + a; let f = x - a; f *= f * (3 - 2 * f); out[i] = (v[o] * (1 - f) + v[o + 1] * f) * (1 - g) + (v[o + w] * (1 - f) + v[o + w + 1] * f) * g; }
  }
  return out;
}

/** Spreads what is in f evenly from 0 to 1, so that as much of the picture lies below a half as above. */
function even(f: Float32Array) {
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < f.length; i++) { lo = Math.min(lo, f[i]); hi = Math.max(hi, f[i]); }
  const many = new Uint32Array(LEVELS + 1), k = LEVELS / (hi - lo || 1); for (let i = 0; i < f.length; i++) many[1 + Math.min(Math.floor((f[i] - lo) * k), LEVELS - 1)]++;
  for (let i = 1; i <= LEVELS; i++) many[i] += many[i - 1];
  for (let i = 0; i < f.length; i++) { const l = (f[i] - lo) * k, g = Math.min(Math.floor(l), LEVELS - 1); f[i] = (many[g] + (many[g + 1] - many[g]) * (l - g)) / f.length; } return f;
}

/** r: the lace, evenly spread from 0 to 1, so that a cut at 1 - c leaves the share c white. g: how high thick foam stands. b, a: its slopes, 0.5 for none. */
export function laceData(n: number): Uint8Array {
  const all = n * n, f = () => new Float32Array(all), bend = hills(n, 9, 1), lean = hills(n, 9, 2), b2 = hills(n, 31, 3), l2 = hills(n, 31, 4), b3 = hills(n, 67, 5), l3 = hills(n, 67, 6), loose = hills(n, 5, 7), h2 = hills(n, 11, 8), h3 = hills(n, 23, 9), high = f(), wide = f(), mid = f(), small = f();
  for (let i = 0; i < all; i++) { bend[i] += b2[i] * 0.3 + b3[i] * 0.15; lean[i] += l2[i] * 0.3 + l3[i] * 0.15; loose[i] += h2[i] * 0.5 + h3[i] * 0.25; }
  // Holes of three sizes, each in the threads that the larger ones leave. A large hole has a thin rim and a small one a broad rim, and where three meet there is a knot.
  const thread = (near: number, next: number, size: number, knot: number) => (1 - Math.min((next - near) / (0.55 + 0.9 * size), 1)) * (1 - knot) + knot * Math.min(near * 1.3, 1);
  cells(n, 7, 11, bend, lean, 0.1, (i, a, b, c) => { wide[i] = thread(a, b, c, 0.35); });
  cells(n, 18, 12, bend, lean, 0.08, (i, a, b, c) => { mid[i] = thread(a, b, c, 0.35); });
  cells(n, 43, 13, bend, lean, 0.05, (i, a, b, c) => { small[i] = thread(a, b, c, 0.3); high[i] += 0.3 * Math.max(1 - a * a * 1.2, 0); });
  cells(n, 13, 14, b2, l2, 0.025, (i, a) => { high[i] += 0.5 * Math.max(1 - a * a * 1.2, 0); });
  cells(n, 83, 15, b2, l2, 0.01, (i, a) => { high[i] += 0.2 * Math.max(1 - a * a * 1.2, 0); });
  // It stays where there is a thread of every size, and in some places more of it than in others.
  even(wide); even(mid); even(small); even(loose); const lace = small; for (let i = 0; i < all; i++) lace[i] = Math.min(wide[i], mid[i] * 1.12, small[i] * 1.3 + 0.05, loose[i] * 1.5 + 0.12) + 1e-3 * wide[i]; even(lace);
  const out = new Uint8Array(all * 4), at = (x: number, y: number) => high[((y + n) % n) * n + (x + n) % n], k = n / 512 * 2.6;
  for (let j = 0, i = 0; j < n; j++) for (let x = 0; x < n; x++, i++) {
    out[i * 4] = lace[i] * 255; out[i * 4 + 1] = clamp(high[i], 0, 1) * 255; out[i * 4 + 2] = clamp(0.5 + (at(x + 1, j) - at(x - 1, j)) * k, 0, 1) * 255; out[i * 4 + 3] = clamp(0.5 + (at(x, j + 1) - at(x, j - 1)) * k, 0, 1) * 255;
  }
  return out;
}

let picture: THREE.DataTexture | undefined;
export function lace(n: number): THREE.DataTexture {
  if (picture && picture.image.width >= n) return picture; picture?.dispose();
  const t = picture = new THREE.DataTexture(laceData(n) as Uint8Array<ArrayBuffer>, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
