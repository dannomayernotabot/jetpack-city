import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { bar, box, dye, flood, group, made, ngon, type P3, type Parts, prism } from '../../../src/landmarks/kit';

// Shapes and colours follow the photos listed in NOTES.md. Nearly all sizes are read off those photos, so they are estimates.

const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const block = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => dye(box(w, h, d, x, y, z), c);
const pick = <T>(all: T[], k: number) => all[Math.floor(k * all.length) % all.length];

// The trainer on its striped post: an Aero L-29. Length 10.81 m, span 10.29 m. The nose looks to the front.
const SKY = 0x86b9c6, RED = 0xa52a2a, BLUE = 0x2f8fcf, WHITE = 0xe9e9e4;
/** A body from hoops: z, half width, half height, and how high its middle lies. */
function hull(hoops: [z: number, w: number, h: number, y: number][], colour: number, n = 20) {
  const pos: number[] = [], at = ([z, w, h, y]: [number, number, number, number], i: number): P3 => { const a = (i / n) * Math.PI * 2; return [Math.sin(a) * w, y + Math.cos(a) * h, z]; };
  for (let k = 1; k < hoops.length; k++) for (let i = 0; i < n; i++) { const a = at(hoops[k - 1], i), b = at(hoops[k - 1], i + 1), c = at(hoops[k], i), d = at(hoops[k], i + 1); pos.push(...a, ...c, ...b, ...b, ...c, ...d); }
  let g: THREE.BufferGeometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // Round, not faceted: the normals come from the shape itself.
  g.computeVertexNormals(); const q = g.attributes.normal, v = new THREE.Vector3(), sums = new Map<string, THREE.Vector3>(), key = (i: number) => [0, 1, 2].map((k) => Math.round(pos[i * 3 + k] * 500)).join();
  for (let i = 0; i < q.count; i++) { const s = sums.get(key(i)) ?? new THREE.Vector3(); s.add(v.fromBufferAttribute(q, i)); sums.set(key(i), s); }
  for (let i = 0; i < q.count; i++) { v.copy(sums.get(key(i))!).normalize(); q.setXYZ(i, v.x, v.y, v.z); }
  return dye(g, colour);
}
/** A thin wing from its outline (x, z), lens shaped, `thick` at the root. rise: how far the tip lies higher. */
function wing(root: [number, number], tip: [number, number], x0: number, x1: number, y: number, thick: number, rise: number, colour: number) {
  const pos: number[] = [], N = 8, at = (t: number, k: number): P3 => { const [a, b] = [root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t], u = k <= N ? k / N : (2 * N - k) / N, h = Math.sqrt(u) * (1 - u) * 1.3 * thick * (1 - 0.5 * t) * (k <= N ? 1 : -0.7); return [x0 + (x1 - x0) * t, y + rise * t + h, a + (b - a) * u]; };
  for (let k = 0; k < 2 * N; k++) { const a = at(0, k), b = at(0, k + 1), c = at(1, k), d = at(1, k + 1); pos.push(...a, ...b, ...c, ...c, ...b, ...d); }
  for (let k = 1; k < N; k++) { const a = at(1, k), b = at(1, k + 1), c = at(1, 2 * N - k), d = at(1, 2 * N - k - 1); pos.push(...a, ...b, ...c, ...c, ...b, ...d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return dye(g, colour);
}
function jet() {
  const p: Parts = [], glass: Parts = [], f: Parts = [], hedge: Parts = [];
  p.push(hull([[-5.35, 0.01, 0.01, 0], [-5.25, 0.13, 0.13, 0], [-5.0, 0.25, 0.25, 0]], RED), hull([[-5.0, 0.25, 0.25, 0], [-4.4, 0.4, 0.42, 0.02], [-3.4, 0.52, 0.6, 0.06], [-2.2, 0.6, 0.72, 0.1], [-0.6, 0.66, 0.78, 0.12], [1, 0.64, 0.74, 0.12], [2.6, 0.52, 0.6, 0.12], [4, 0.36, 0.42, 0.14], [4.9, 0.27, 0.3, 0.16]], SKY, 24), hull([[4.9, 0.27, 0.3, 0.16], [4.85, 0.2, 0.22, 0.16], [4.2, 0.02, 0.02, 0.16]], 0x2a2a2a));
  // Spine behind the canopy.
  p.push(hull([[-0.5, 0.36, 0.5, 0.75], [1.2, 0.26, 0.36, 0.7], [3.2, 0.12, 0.18, 0.55], [4.2, 0.02, 0.04, 0.45]], SKY, 14));
  glass.push(hull([[-3.5, 0.02, 0.02, 0.62], [-3.0, 0.3, 0.32, 0.66], [-2.2, 0.38, 0.5, 0.74], [-1.2, 0.39, 0.54, 0.76], [-0.45, 0.36, 0.5, 0.75]], 0x39505a, 16));
  for (const z of [-2.35, -1.35]) p.push(hull([[z - 0.03, 0.4, 0.525, 0.75], [z + 0.03, 0.4, 0.525, 0.75]], SKY, 16));
  for (const s of [-1, 1]) {
    p.push(hull([[-1.45, 0.14, 0.3, -0.02], [-0.9, 0.22, 0.38, 0], [0.6, 0.2, 0.32, 0.02], [1.6, 0.02, 0.05, 0.04]], SKY, 12).translate(s * 0.68, 0, 0)); f.push(dye(new THREE.CircleGeometry(1, 14).scale(0.12, 0.27, 1).rotateY(Math.PI).translate(s * 0.68, -0.02, -1.47), 0x161616));
    p.push(wing([-1.15, 1.35], [-0.35, 0.72], s * 0.5, s * 4.75, -0.12, 0.2, 0.2, SKY), wing([-0.35, 0.72], [-0.15, 0.62], s * 4.75, s * 5.14, 0.08, 0.1, 0.03, RED));
    p.push(wing([3.55, 4.8], [4.05, 4.8], 0, s * 1.75, 2.3, 0.11, 0, SKY));
    // Wheels are down.
    p.push(dye(bar([s * 1.75, -0.02, 0.35], [s * 1.75, -1.05, 0.42], 0.085, 0.07, 8), 0xb9bcba), dye(bar([s * 1.35, -0.06, 0.4], [s * 1.72, -0.7, 0.42], 0.04, 0.04, 6), 0xb9bcba), dye(box(0.05, 0.55, 0.5, s * 1.9, -0.4, 0.4), SKY)); f.push(dye(new THREE.CylinderGeometry(0.29, 0.29, 0.2, 16).rotateZ(Math.PI / 2).translate(s * 1.62, -1.05, 0.42), 0x1b1b1b), dye(new THREE.CylinderGeometry(0.12, 0.12, 0.22, 10).rotateZ(Math.PI / 2).translate(s * 1.62, -1.05, 0.42), 0x9a9c99));
    // The roundel of green, white and green, on the wings and by the tail.
    for (const [r, c, up] of [[0.42, 0x1d7a46, 0.006], [0.28, WHITE, 0.012], [0.14, 0x1d7a46, 0.018]]) {
      for (const e of [-1, 1]) f.push(dye(new THREE.CircleGeometry(r, 20).rotateX(-e * Math.PI / 2).rotateZ(Math.atan(0.2 / 4.25) * s).translate(s * 3.3, 0.02 + e * (0.075 + up), 0.1), c));
      f.push(dye(new THREE.CircleGeometry(r * 0.74, 18).rotateY(s * Math.PI / 2).translate(s * (0.065 + up), 1.42, 3.82), c));
    }
  }
  p.push(dye(bar([0, -0.3, -3.6], [0, -1.08, -3.75], 0.075, 0.06, 8), 0xb9bcba), dye(bar([0, -0.45, -3.2], [0, -0.85, -3.7], 0.035, 0.035, 6), 0xb9bcba)); f.push(dye(new THREE.CylinderGeometry(0.22, 0.22, 0.15, 14).rotateZ(Math.PI / 2).translate(0, -1.08, -3.75), 0x1b1b1b));
  // The fin, with the rudder in red.
  const up = (g: THREE.BufferGeometry) => g.rotateZ(Math.PI / 2); p.push(up(wing([2.75, 4.35], [3.6, 4.5], 0.3, 2.33, 0, 0.12, 0, SKY)), up(wing([4.35, 5], [4.5, 5.05], 0.3, 2.28, 0, 0.06, 0, RED)));
  const plane = [made(p, 'paint'), made(glass, 'glass'), made(f, 'paint')]; for (const m of plane) m.geometry.rotateZ(-0.16).rotateX(0.13).translate(0, 7.1, 0);
  // Pleated panels in blue and white fan out below the wing.
  const post: Parts = [prism(ngon(1.2, 12), 6.2, 6.42, 0xdcdad2)], FOLDS = 20, fold = (i: number): [number, number] => { const a = (i / FOLDS) * Math.PI * 2, r = i % 2 ? 1.62 : 1.34; return [Math.cos(a) * r, Math.sin(a) * r * 0.82]; };
  for (let i = 0; i < FOLDS; i++) post.push(prism([[0, 0], fold(i), fold(i + 1)], -1, 6.2, i % 2 ? WHITE : BLUE));
  // Hedge and fence around the island.
  const R = FENCE, wall: Parts = [], n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, m = (a + b) / 2, len = 2 * R * Math.sin(Math.PI / n), turn = (g: THREE.BufferGeometry, q = m, r = R * Math.cos(Math.PI / n)) => g.rotateY(-q - Math.PI / 2).translate(Math.cos(q) * r, 0, Math.sin(q) * r);
    wall.push(turn(block(0.42, 2.4, 0.42, 0, 0.3, 0, BLUE), a, R), turn(block(0.54, 0.1, 0.54, 0, 1.54, 0, 0x7cc0de), a, R), turn(block(len, 1.35, 0.24, 0, -0.25, 0, 0x7cc0de)));
    for (const y of [0.62, 1.22]) wall.push(turn(block(len, 0.04, 0.04, 0, y, 0, WHITE)));
    for (let k = 1; k < 11; k++) wall.push(turn(block(0.03, 0.95, 0.03, (k / 11 - 0.5) * len, 0.88, 0, WHITE)));
    for (const e of [-0.22, 0.22]) wall.push(turn(dye(box(0.22, 0.22, 0.05).rotateZ(Math.PI / 4).translate(e * len, 0.92, 0), BLUE)));
    hedge.push(turn(dye(box(len * 1.12, 1.5, 1.5, 0, 0.6, 0), 0x3f6128), m, R - 1.25)); for (let k = 0; k < 3; k++) hedge.push(turn(dye(new THREE.IcosahedronGeometry(1, 2).scale(0.78, 0.5 + 0.1 * hash(i, k), 0.86).rotateY(hash(k, i) * 3).translate((k / 3 - 0.33) * len, 1.25 + 0.1 * hash(k, i + 5), 0), pick([0x47692c, 0x4e7230, 0x41632a], hash(i * 7, k))), m, R - 1.25));
  }
  // Plain dark numbers on both sides, as painted on the real one.
  const c = document.createElement('canvas'), ink = c.getContext('2d')!; c.width = 512; c.height = 96; ink.font = 'bold 76px Arial, sans-serif'; ink.fillStyle = '#20262b'; ink.textBaseline = 'middle'; ink.fillText('NAF', 8, 52); ink.fillText('420', 330, 52);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const words = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, roughness: 0.6, side: THREE.DoubleSide })); words.userData.ownMap = true;
  const sides = [-1, 1].map((s) => new THREE.PlaneGeometry(2.5, 0.47).rotateY(s * Math.PI / 2 + s * 0.085).translate(s * 0.585, 0.22, 2.25)); for (const side of sides) side.rotateZ(-0.16).rotateX(0.13).translate(0, 7.1, 0);
  const one = sides[0].clone(); one.setIndex([...sides[0].index!.array, ...[...sides[1].index!.array].map((i) => i + 4)]); for (const k of ['position', 'normal', 'uv'] as const) one.setAttribute(k, new THREE.BufferAttribute(new Float32Array([...sides[0].attributes[k].array, ...sides[1].attributes[k].array]), k === 'uv' ? 2 : 3)); words.geometry = one;
  return group(...plane, made([...post, ...wall], 'paint'), made(hedge, 'grass'), words);
}
const FENCE = 9.6;

export default [
  { name: 'Air Force Roundabout', lat: 9.8709446, lon: 8.8866562, look: 262, clear: 8, body: [ngon(FENCE + 0.2, 20)], frontage: { width: 0, noParking: 0, free: [[0, 0, 12]] },
    build: jet, move: (o, _, night) => flood(o, night, 0xe8f0ff, 0.05, 7) },
] satisfies Landmark[];
