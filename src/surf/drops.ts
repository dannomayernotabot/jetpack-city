import * as THREE from 'three';
import { clamp, hash } from '../shared/geo';
import { lace } from './lace';

// Water in the air as a fast camera sees it: no puffs but a skin full of holes, threads between the holes that bead, and drops where they have broken. It is drawn once
// into one picture of four by four. What is kept is no picture of white on nothing but for how long each place stays water while all of it is torn apart. So one cut makes
// an edge that is sharp from any distance, and a later cut leaves only threads, and then only drops.

/** What is in the rows of the picture, four of each: a splash that goes all ways, a sheet whose threads run upwards, loose drops, and a cloud of them that are too fine to be seen one by one. */
export const BURST = 0, SHEET = 1, LOOSE = 2, HAZE = 3, TILES = 4;

/** r: how long it stays, 0 to 1. g: how much water there is around, soft. b, a: the slopes of that, 0.5 for none. net: the picture of foam, see lace.ts, and how wide that is. */
export function dropsData(n: number, net: ArrayLike<number>, m: number): Uint8Array {
  const s = n / TILES, out = new Uint8Array(n * n * 4), field = new Float32Array(s * s), soft = new Float32Array(s * s), tmp = new Float32Array(s * s), k = s / 256;
  /** The foam at a place, read between its points; x, y in widths of its picture. */
  const foam = (x: number, y: number) => { x = (x - Math.floor(x)) * m; y = (y - Math.floor(y)) * m; const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = (j % m) * m, b = ((j + 1) % m) * m, c = i % m, d = (i + 1) % m; return ((net[(a + c) * 4] * (1 - f) + net[(a + d) * 4] * f) * (1 - g) + (net[(b + c) * 4] * (1 - f) + net[(b + d) * 4] * f) * g) / 255; };
  for (let tile = 0; tile < TILES * TILES; tile++) {
    const kind = tile >> 2, seed = 40 + tile; let c = 0; const rnd = () => hash(seed, c++, 31), spread = () => rnd() + rnd() - 1, ou = rnd() * 9, ov = rnd() * 9; field.fill(0);
    /** One ball of water, that melts into others. x, y from -1 to 1, r in points of a picture that is 256 wide, much: how long it stays. */
    const ball = (x: number, y: number, r: number, much: number) => {
      const d = Math.max(Math.hypot(x, y), Math.abs(x), Math.abs(y)); if (d > 0.97) return; much *= 1 - clamp((d - 0.8) / 0.17, 0, 1);
      const R = Math.max(r * k * 1.7, 1.05), a = (x * 0.5 + 0.5) * s - 0.5, b = (y * 0.5 + 0.5) * s - 0.5, q = 1 / (R * R), x0 = Math.max(Math.ceil(a - R), 2), x1 = Math.min(Math.floor(a + R), s - 3), y0 = Math.max(Math.ceil(b - R), 2), y1 = Math.min(Math.floor(b + R), s - 3);
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const v = 1 - ((i - a) * (i - a) + (j - b) * (j - b)) * q; if (v > 0) { const o = j * s + i; field[o] = Math.max(field[o], much * Math.min(v * 1.8, 1)) + 0.12 * much * v; } }
    };
    /** Few drops are large and most are tiny. */
    const size = (most: number) => { const r = 0.5 * (rnd() + 1e-3) ** -0.42; return r > most ? 0.5 + 0.8 * rnd() : r; };
    /** A short row of drops that were a thread a moment ago. */
    const row = (x: number, y: number, a: number, long: number, r: number, much: number) => { const bend = 2.5 * spread(); for (let t = 0; t < 1;) { const w = r * (0.35 + rnd()) * (1 - 0.6 * t); ball(x, y, w, much * (0.7 + 0.3 * rnd())); const step = w * (1.1 + 1.6 * rnd() * t) / 128 + 0.004; x += Math.cos(a) * step; y += Math.sin(a) * step; a += bend * step; t += step / long; } };
    if (kind < LOOSE) {
      // The skin: thick where it starts. lean, wide: how the picture of foam lies on it.
      for (let j = 2, o = 0; j < s - 2; j++) for (let i = 2; i < s - 2; i++) {
        o = j * s + i; const x = (i + 0.5) / s * 2 - 1, y = (j + 0.5) / s * 2 - 1; let much = 0, web = 0;
        if (kind === BURST) { const d = Math.hypot(x, y), a = Math.atan2(y, x), reach = 0.5 + 0.5 * (foam(ou + 0.5 * Math.cos(a) * 0.2, ov + 0.1 * Math.sin(a)) - 0.5) + 0.35 * (foam(ou + 3 + Math.cos(a) * 0.45, ov + Math.sin(a) * 0.45) - 0.5); much = 1 - d / reach; const w = 0.24 + 0.05 * d; web = 0.6 * foam(ou + x * w, ov + y * w) + 0.4 * foam(ov + x * 0.62, ou + y * 0.62); }
        else { const top = -0.1 + 0.9 * (foam(ou + x * 0.14, ov) - 0.5) + 0.9 * (foam(ov + x * 0.42, ou) - 0.5), up = y + 0.85, fan = x / (0.62 + 0.34 * up); much = Math.min(1 - up / (top + 0.95) - 0.9 * fan * fan, 2.2 * (1 - Math.abs(fan)) - 0.45, 3 * (1 - Math.abs(x)) - 0.45, up * 9); web = 0.62 * foam(ou + fan * 0.42, ov + y * 0.09) + 0.38 * foam(ov + fan * 0.85, ou + y * 0.3); }
        if (much > -0.45) field[o] = clamp(0.12 + 0.78 * much + 2 * (web - 0.62), 0, 1);
      }
      for (let i = 0; i < 90; i++) { if (kind === BURST) { const a = rnd() * 6.283, d = 0.28 + 0.34 * rnd(); row(Math.cos(a) * d, Math.sin(a) * d, a + 0.9 * spread(), 0.06 + 0.22 * rnd() * rnd(), 0.7 + 2 * rnd() * rnd(), 0.35 + 0.6 * rnd()); } else { const x = spread(), y = -0.35 + 0.9 * rnd(); row(x * (0.55 + 0.2 * y), y, 1.571 - 0.6 * x + 0.35 * spread(), 0.06 + 0.3 * rnd() * rnd(), 0.7 + 2 * rnd() * rnd(), 0.35 + 0.6 * rnd()); } }
      for (let i = 0; i < 1100; i++) { const a = rnd() * 6.283, d = 0.2 + 0.76 * rnd() ** 1.15, x = spread(), y = -0.75 + 1.65 * rnd() ** 0.85; if (kind === BURST) ball(Math.cos(a) * d, Math.sin(a) * d, size(2.8), 0.3 + 0.7 * rnd()); else ball(x * (0.62 + 0.3 * y), y, size(2.6), 0.3 + 0.7 * rnd()); }
    } else if (kind === LOOSE) {
      // They come in flocks, as they were torn from one thread.
      const at = Array.from({ length: 11 }, () => [0.62 * spread(), 0.62 * spread(), 0.1 + 0.3 * rnd()]);
      for (let i = 0; i < 1300; i++) { const [x, y, w] = at[Math.floor(rnd() * 11)], own = rnd() < 0.35, a = rnd() * 6.283, d = 0.9 * Math.sqrt(rnd()); ball(own ? Math.cos(a) * d : x + w * spread(), own ? Math.sin(a) * d : y + w * spread(), size(3.2), 0.35 + 0.65 * rnd()); }
      for (let i = 0; i < 26; i++) { const [x, y, w] = at[i % 11]; row(x + w * spread(), y + w * spread(), rnd() * 6.283, 0.05 + 0.16 * rnd(), 0.8 + 1.6 * rnd(), 0.4 + 0.5 * rnd()); }
    } else {
      // Swirls pulled apart by swirls, and in them the grain of drops that are almost too small to be seen.
      const M = 64, cells = Float32Array.from({ length: M * M }, rnd), noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b), p = (j & 63) * M, q = ((j + 1) & 63) * M, l = i & 63, r = (i + 1) & 63; return (cells[p + l] * (1 - f) + cells[p + r] * f) * (1 - g) + (cells[q + l] * (1 - f) + cells[q + r] * f) * g; };
      const many = (x: number, y: number, n: number) => { let sum = 0, a = 0.5; for (let k = 0; k < n; k++, a *= 0.55) { sum += a * (noise(x, y) - 0.5); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; } return sum; };
      for (let j = 2; j < s - 2; j++) for (let i = 2; i < s - 2; i++) {
        const x = (i + 0.5) / s * 2 - 1, y = (j + 0.5) / s * 2 - 1, m = 1 - Math.hypot(x, y) / 0.96; if (m <= 0) continue; const p = x * 1.5 + 20, q = y * 1.5 + 20, d = many(p * 1.4 + 2.2 * many(p, q, 3), q * 1.4 + 2.2 * many(q + 9, p + 5, 3), 5);
        const v = clamp(1.75 * m + 1.7 * d - 0.16, 0, 1) * Math.min(m * 2, 1); field[j * s + i] = v * (0.72 + 0.56 * cells[(j * 31 + i * 7 + ((i * j) >> 3)) & 4095]);
      }
    }
    // All there is, without its grain.
    for (let i = 0; i < soft.length; i++) soft[i] = Math.min(field[i], 1); for (let p = 0, r = Math.max(Math.round((kind === HAZE ? 10 : 9) * k), 1); p < 3; p++) { blur(soft, tmp, s, r); blur(tmp, soft, s, r); }
    const ox = (tile & 3) * s, oy = kind * s, steep = (kind === HAZE ? 10 : 9) * k, at = (x: number, y: number) => soft[clamp(y, 0, s - 1) * s + clamp(x, 0, s - 1)];
    for (let y = 0, i = 0; y < s; y++) for (let x = 0; x < s; x++, i++) {
      const o = ((oy + y) * n + ox + x) * 4, near = soft[i]; out[o] = clamp(field[i], 0, 1) * 255; out[o + 1] = Math.min(near, 1) * 255;
      out[o + 2] = clamp(0.5 + (at(x + 1, y) - at(x - 1, y)) * steep, 0, 1) * 255; out[o + 3] = clamp(0.5 + (at(x, y + 1) - at(x, y - 1)) * steep, 0, 1) * 255;
    }
  }
  return out;
}
/** The mean of 2 r + 1 neighbours in a row, turned over, so that two of these do both ways. */
function blur(from: Float32Array, to: Float32Array, s: number, r: number) {
  const k = 1 / (2 * r + 1); for (let j = 0; j < s; j++) { const o = j * s; let sum = 0; for (let i = 0; i < r; i++) sum += from[o + i]; for (let i = 0; i < s; i++) { if (i + r < s) sum += from[o + i + r]; if (i - r - 1 >= 0) sum -= from[o + i - r - 1]; to[i * s + j] = sum * k; } }
}

let picture: THREE.DataTexture | undefined;
/** n: how wide the picture is, wide: that of the foam it is made from. */
export function drops(n: number, wide: number): THREE.DataTexture {
  if (picture && picture.image.width >= n) return picture; picture?.dispose(); const net = lace(wide).image;
  const t = picture = new THREE.DataTexture(dropsData(n, net.data as Uint8Array, net.width) as Uint8Array<ArrayBuffer>, n, n, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
