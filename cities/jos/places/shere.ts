import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { bar, dye, group, made, ngon, type P2, type Parts } from '../../../src/landmarks/kit';

// Shapes and colours follow the photos listed in NOTES.md. Nearly all sizes are read off those photos, so they are estimates.

const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const pick = <T>(all: T[], k: number) => all[Math.floor(k * all.length) % all.length];

// Granite lies stacked as it weathered and split: the block with split sides that is on most pictures, slabs like a stack of plates, and broken rock all around.
interface Ball { at: Float32Array; face: Uint16Array }
const BALLS = new Map<number, Ball>();
/** A round net whose points are shared by the faces around them. */
function ball(fine: number): Ball {
  let b = BALLS.get(fine); if (b) return b;
  const p = new THREE.IcosahedronGeometry(1, fine).attributes.position.array, seen = new Map<number, number>(), at: number[] = [], face = new Uint16Array(p.length / 3), q = (v: number) => Math.round((v + 1) * 5000);
  for (let i = 0; i < face.length; i++) { const k = (q(p[i * 3]) * 10007 + q(p[i * 3 + 1])) * 10007 + q(p[i * 3 + 2]); let n = seen.get(k); if (n === undefined) { seen.set(k, (n = at.length / 3)); at.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); } face[i] = n; }
  BALLS.set(fine, (b = { at: new Float32Array(at), face })); return b;
}
const DARK = new THREE.Color(0x25272b), PALE = new THREE.Color(0x6c6e70), VARNISH = new THREE.Color(0x5a4336);
/** A block of granite: a rounded box that joints have split along flat faces, most of them upright. Every face is flat, so that it reads as broken rock and not as clay. */
function boulder(w: number, h: number, d: number, seed: number, fine: number): THREE.BufferGeometry {
  const { at, face } = ball(fine), n = at.length / 3, pos = new Float32Array(at.length), streaks = 0.35 + 0.65 * hash(Math.round(seed * 9));
  const wave = (x: number, y: number, z: number, f: number) => Math.sin(x * f + seed * 3.1) * Math.sin(y * f * 1.1 + seed * 5.7) + Math.sin(z * f * 0.9 + seed * 1.7 + x * f * 0.4);
  const cuts = Array.from({ length: 13 }, (_, i) => [...new THREE.Vector3(hash(seed, i) - 0.5, (hash(seed, i + 9) - 0.5) * (i < 6 ? 0.22 : 1.3), hash(seed, i + 19) - 0.5).normalize().toArray(), 0.66 + 0.3 * hash(seed, i + 29)]);
  for (let i = 0; i < n * 3; i += 3) {
    const x = at[i], y = at[i + 1], z = at[i + 2]; let r = (Math.abs(x) ** 4 + Math.abs(y) ** 4 + Math.abs(z) ** 4) ** (-1 / 4) * (1 + 0.05 * wave(x, y, z, 2.1) + 0.03 * wave(z, x, y, 6.3));
    for (const [a, b, c, far] of cuts) { const t = x * a + y * b + z * c; if (t > 0.2 && far / t < r) r = far / t; }
    pos[i] = x * r * w; pos[i + 1] = y * r * h; pos[i + 2] = z * r * d;
  }
  const out = new Float32Array(face.length * 3), nor = new Float32Array(face.length * 3), ink = new Float32Array(face.length * 3);
  for (let i = 0; i < face.length; i += 3) {
    const a = face[i] * 3, b = face[i + 1] * 3, c = face[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const mx = (at[a] + at[b] + at[c]) / 3, my = (at[a + 1] + at[b + 1] + at[c + 1]) / 3, mz = (at[a + 2] + at[b + 2] + at[c + 2]) / 3;
    // Dark varnish on the flanks, paler where rain runs and on top where dust and lichen lie, rust-brown stains on some upright faces. No two faces are quite alike.
    const k = Math.max(0, Math.min(1, 0.6 * (0.5 + 0.5 * Math.sin(Math.atan2(mz, mx) * 7 + seed * 4 + wave(mx, my, mz, 3))) * streaks + 0.1 * wave(mz, mx, my, 5) + 0.3 * Math.max(0, y) + 0.05 * (hash(i, seed) - 0.5))), stain = Math.abs(y) < 0.55 && wave(mx, mz, my, 2.3) > 1 ? 0.4 : 0;
    for (let v = 0; v < 3; v++) { const from = [a, b, c][v], to = (i + v) * 3; out[to] = pos[from]; out[to + 1] = pos[from + 1]; out[to + 2] = pos[from + 2]; nor[to] = x; nor[to + 1] = y; nor[to + 2] = z; for (let e = 0; e < 3; e++) { const key = 'rgb'[e] as 'r', base = DARK[key] + (PALE[key] - DARK[key]) * k; ink[to + e] = base + (VARNISH[key] - base) * stain; } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(ink, 3));
  return g;
}
/** A shrub with a torn outline. */
function ragged(r: number, seed: number, fine: number) {
  const g = new THREE.IcosahedronGeometry(r, fine), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 0.6 + 0.65 * hash(Math.round(p.getX(i) * 90) + seed, Math.round(p.getY(i) * 90) + Math.round(p.getZ(i) * 90) * 3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k); }
  g.computeVertexNormals(); return g;
}
/** A candelabra euphorbia, as it stands among the rocks: a short trunk and arms that bend up. */
function euphorbia(x: number, z: number, k: number, seed: number): Parts {
  const p: Parts = [bar([x, -0.4, z], [x, 1.5 * k, z], 0.24 * k, 0.2 * k, 6)];
  for (let i = 0; i < 9; i++) { const a = i * 2.4 + seed, out = (0.5 + 0.9 * hash(i, seed)) * k, y = (1.1 + 0.5 * hash(i, seed + 1)) * k, top = y + (1.6 + 1.6 * hash(i, seed + 2)) * k, ex = x + Math.cos(a) * out, ez = z + Math.sin(a) * out; p.push(bar([x, y - 0.3 * k, z], [ex, y + 0.35 * k, ez], 0.12 * k, 0.11 * k, 5), bar([ex, y + 0.3 * k, ez], [ex + Math.cos(a) * 0.12 * k, top, ez + Math.sin(a) * 0.12 * k], 0.11 * k, 0.085 * k, 5)); }
  return p.map((g) => dye(g.toNonIndexed(), pick([0x3d5a40, 0x466347, 0x35503a], hash(seed, x))));
}
/** x, z, y of the middle, half sizes, turn, tilt. The view is from -z. */
const ROCKS: number[][] = [
  [-4, 4, 6, 7, 8.5, 6, 0.2, 0.05], [5.5, 3, 7, 4.2, 10, 5.5, -0.1, -0.04], [11.5, 5, 5.5, 3.6, 8.8, 5.5, -0.35, -0.1], [-5, 3.5, 15.4, 5.6, 2.9, 4.6, 0.4, 0.1], [1.6, 5, 17.4, 4.6, 2.6, 4, 0.9, -0.08], [-4.5, 5, 19.2, 3.4, 1.9, 3, 1.4, 0.12],
  [-19, 9, 4, 8.5, 7.5, 7, 0.5, 0.12], [-30, 3, 1.5, 7.5, 4.2, 6, 0.1, -0.1], [22, 8, 2.6, 7.5, 5, 7, 0.7, 0.1], [33, 4, 1, 6, 3.6, 5.5, 0.2, 0.05], [-12, -7, 0.6, 6.4, 3, 5, 0.3, 0.1], [2, -8, 0.3, 7.5, 2.6, 4.6, -0.2, -0.06], [16, -6, 0.6, 5.4, 2.8, 4.6, 0.5, 0.12], [-3, 17, 5, 11, 7, 8, 0.4, 0], [13, 18, 4, 9, 6.5, 8, 1, 0.1], [-22, -3, 0.4, 4.4, 2.5, 3.8, 1.1, 0.14],
  // Slabs lie on one another like a stack of plates, to the right of the split block, and blocks lean on its foot.
  [20, -1, 1, 4.6, 1.1, 3.6, 0.3, 0.03], [20.4, -0.6, 3, 4.2, 1, 3.3, 0.7, -0.04], [19.7, -1.2, 4.9, 3.8, 0.95, 3.1, 0.1, 0.05], [20.2, -0.8, 6.6, 3.1, 0.85, 2.7, 1.2, -0.03],
  [-11.5, -1, 2.2, 3.2, 3.6, 2.8, 0.6, 0.16], [9.5, -3.5, 2, 2.9, 3.2, 2.6, -0.4, -0.14], [-26, 11, 5.5, 5, 3.2, 4.4, 0.9, 0.08], [28, 13, 3.6, 5.5, 4.4, 5, -0.6, -0.08], [-37, 12, 0.8, 5, 2.6, 4.2, 0.4, 0.1], [40, 13, 0.6, 4.6, 2.4, 4, 1.3, -0.1],
];
function hills() {
  // Small stones, tufts and shrubs come in a few shapes, turned and scaled.
  const stones = Array.from({ length: 6 }, (_, i) => boulder(1.25, 0.8, 1, i * 2.3 + 0.7, 1)), shrubs = Array.from({ length: 4 }, (_, i) => ragged(1, i, 1)), tufts = Array.from({ length: 4 }, (_, i) => ragged(1, i + 7, 0));
  const p: Parts = [], bush: Parts = [], add = (x: number, z: number, y: number, w: number, h: number, d: number, turn: number, tilt: number, fine: number, seed: number) => p.push(boulder(w, h, d, seed, fine).rotateZ(tilt).rotateY(turn).translate(x, y, z));
  ROCKS.forEach(([x, z, y, w, h, d, turn, tilt], i) => add(x, z, y, w, h, d, turn, tilt, i < 9 ? 6 : 4, i * 1.37 + 0.4));
  for (let i = 0; i < 90; i++) { // Broken rock has rolled down all around, the smallest the farthest.
    const a = hash(i, 1) * Math.PI * 2, r = 0.6 + 1.1 * hash(i, 2) ** 1.5, x = Math.cos(a) * 34 * r, z = 4 + Math.sin(a) * 21 * r, k = (0.4 + 2.1 * hash(i, 3) ** 2) / (0.6 + r * 0.5); if (z < -17 && Math.abs(x) < 5) continue; p.push(stones[i % 6].clone().scale(k, k * (0.7 + 0.6 * hash(i, 4)), k).rotateZ((hash(i, 5) - 0.5) * 0.6).rotateY(a * 3).translate(x, k * 0.15, z)); }
  for (let i = 0; i < 26; i++) { const a = hash(i, 11) * Math.PI * 2, r = 0.7 + 0.7 * hash(i, 12), x = Math.cos(a) * 34 * r, z = 3 + Math.sin(a) * 21 * r, k = 0.5 + 0.8 * hash(i, 13), c = pick([0x5f7a35, 0x6f7a3a, 0x4d6a2e, 0x7a8040], hash(i, 14)); for (let j = 0; j < 2; j++) bush.push(dye(shrubs[(i + j) % 4].clone().scale(k * (0.95 - j * 0.15), k * (0.95 - j * 0.15), k * (0.95 - j * 0.15)).rotateY(i).translate(x + (hash(i, 20 + j) - 0.5) * k * 1.7, k * 0.35 + j * k * 0.22, z + (hash(i, 30 + j) - 0.5) * k * 1.7), c)); }
  // Clumps of dry grass stand between the rocks and out over the bare ground. They are kept dull, so that none reads as a painted patch.
  for (let i = 0; i < 90; i++) { const a = hash(i, 41) * Math.PI * 2, r = 0.25 + 1.5 * Math.sqrt(hash(i, 42)), x = Math.cos(a) * 36 * r, z = 3 + Math.sin(a) * 26 * r, k = 0.35 + 0.6 * hash(i, 43); if (z < -17 && Math.abs(x) < 4) continue; bush.push(dye(tufts[i % 4].clone().scale(k * 1.3, k * 0.5, k * 1.3).rotateY(i).translate(x, k * 0.08, z), pick([0x857142, 0x93804a, 0x796a3c, 0x8a7a44, 0x6f6a3a], hash(i, 44)))); }
  [[-15, -11, 1.3], [27, -3, 1.1], [-33, -4, 0.9], [8, -12, 0.8], [-8, 13, 1.2]].forEach(([x, z, k], i) => bush.push(...euphorbia(x, z, k, i * 1.9 + 0.3)));
  // 'grass' is the one stuff that never shines: polished granite would glint at night.
  return group(made(p, 'grass'), made(bush, 'grass'));
}

export default [
  { name: 'Shere Hills', lat: 9.9229, lon: 8.9376, look: 265, clear: 45, body: ROCKS.slice(0, 16).filter((r) => r[2] < 12).map(([x, z, , w, , d]) => ngon(1, 10).map(([a, b]): P2 => [x + a * w * 0.95, z + b * d * 0.95])),
    frontage: { width: 0, noParking: 0, free: [[0, 0, 62], [0, -45, 45], [0, -90, 25]] }, build: hills, near: 3000 },
] satisfies Landmark[];
