import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { bar, box, dye, flood, group, lathe, lights, made, ngon, type P2, type P3, type Parts, prism, rect, shine } from '../../../src/landmarks/kit';
import { Act, dress, type Dress } from '../../../src/scene/people';
import type { Doing } from '../../../src/scene/poses';

// Shapes and colours follow the photos listed in NOTES.md. Nearly all sizes are read off those photos, so they are estimates.

const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const block = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => dye(box(w, h, d, x, y, z), c);
const pick = <T>(all: T[], k: number) => all[Math.floor(k * all.length) % all.length];

const SHEET = new Map<number, [number, number, number]>(), LIT = new THREE.Color(), DUST = new THREE.Color(0xc4b9a2);
const rgb = (c: number) => { let v = SHEET.get(c); if (!v) { LIT.set(c); SHEET.set(c, (v = [LIT.r, LIT.g, LIT.b])); } return v; };
/** Sun and dust take the colour out of cloth and plastic. k: 0 for new, 1 for gone. */
const fade = (c: number, k: number) => LIT.set(c).lerp(DUST, Math.round(k * 5) / 5).getHex();
interface Form { pos: ArrayLike<number>; nor: ArrayLike<number> }
/** round: shaded as a ball, whatever its faces. */
const form = (g: THREE.BufferGeometry, round = false): Form => { const q = g.index ? g.toNonIndexed() : g; return { pos: q.attributes.position.array, nor: (round ? q.attributes.position : q.attributes.normal).array }; };
const CUBE = form(box(1, 1, 1)), BOWL = form(new THREE.CylinderGeometry(1, 0.62, 1, 8, 1, true)), DOME = form(new THREE.SphereGeometry(1, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2)), BALL = form(new THREE.IcosahedronGeometry(1, 0), true),
  BUCKET = form(new THREE.CylinderGeometry(1, 0.7, 1, 9)), POLE = form(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true)), WHEEL = form(new THREE.CylinderGeometry(1, 1, 1, 14).rotateZ(Math.PI / 2)), DRUM = form(new THREE.CylinderGeometry(1, 1, 1, 8));
/** Writes thousands of small shapes straight into one mesh. A geometry for each of them would take far too long. Sets of shapes may stand on the land each for itself, on a long site that slopes. */
class Pile {
  private pos: number[] = []; private nor: number[] = []; private ink: number[] = []; private c = 1; private s = 0; private x = 0; private z = 0; private marks: number[] = []; private was: number[] = [];
  private lc = 1; private ls = 0; private lx = 0; private lz = 0; private n = 0;
  /** From here on all is turned by `face` and stands around x, z, at the height the land has there. */
  at(x: number, z: number, face = 0) { this.c = Math.cos(face); this.s = Math.sin(face); this.x = x; this.z = z; this.marks.push(this.pos.length / 3, x, z); this.spin(); }
  /** From here on shapes lie around x, z of the set and are turned by `a` there. */
  spin(x = 0, z = 0, a = 0) { this.lc = Math.cos(a); this.ls = Math.sin(a); this.lx = x; this.lz = z; }
  /** colour: one, or several that the faces take by chance. lean: how far it leans to the side with every metre of height. fall: how far it drops with every metre back. */
  put(f: Form, colour: number | number[], w: number, h: number, d: number, x: number, y: number, z: number, lean = 0, fall = 0) {
    const { pos: p, nor: n } = f, { c, s, lc, ls } = this, C = c * lc - s * ls, S = s * lc + c * ls, many = typeof colour !== 'number'; let [r, g, b] = rgb(many ? colour[0] : colour);
    for (let i = 0; i < p.length; i += 3) {
      if (many && i % 9 === 0) [r, g, b] = rgb(colour[Math.floor(hash(this.n++, 3) * colour.length)]);
      const v0 = p[i + 2] * d + z, q = p[i + 1] * h + y - fall * v0, u0 = p[i] * w + x - lean * q, u = this.lx + u0 * lc - v0 * ls, v = this.lz + u0 * ls + v0 * lc, nx = n[i] / w, ny = n[i + 1] / h, nz = n[i + 2] / d, l = Math.hypot(nx, ny, nz) || 1;
      this.pos.push(this.x + u * c - v * s, q, this.z + u * s + v * c); this.nor.push((nx * C - nz * S) / l, ny / l, (nx * S + nz * C) / l); this.ink.push(r, g, b);
    }
  }
  block(w: number, h: number, d: number, x: number, y: number, z: number, c: number, fall = 0) { this.put(CUBE, c, w, h, d, x, y, z, 0, fall); }
  private done<T extends THREE.Mesh>(make: (g: THREE.BufferGeometry) => T) {
    const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', this.pos], ['normal', this.nor], ['color', this.ink]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
    const o = make(g); this.marks.push(this.pos.length / 3); this.pos = []; this.nor = []; this.ink = []; o.userData.pile = this; return o;
  }
  mesh(what: Parameters<typeof made>[1]) { return this.done((g) => made([g], what)); }
  /** Bulbs that burn at night. */
  lamp(colour: number) { return this.done((g) => lights([g], colour)); }
  /** up: how high the pavement lies above the land. */
  fit(m: THREE.Mesh, o: THREE.Object3D, land: (x: number, z: number) => number | null, up: number) {
    const c = Math.cos(o.rotation.y), s = Math.sin(o.rotation.y), a = this.marks, p = m.geometry.attributes.position; let moved = false;
    for (let i = 0; i + 3 < a.length; i += 3) {
      const x = a[i + 1], z = a[i + 2], y = land(o.position.x + x * c + z * s, o.position.z + z * c - x * s); if (y === null) continue;
      const by = y - o.position.y + up - (this.was[i] ?? 0); if (Math.abs(by) < 0.01) continue;
      this.was[i] = (this.was[i] ?? 0) + by; moved = true; for (let k = a[i]; k < a[i + 3]; k++) p.setY(k, p.getY(k) + by);
    }
    if (moved) { p.needsUpdate = true; m.geometry.computeBoundingSphere(); m.geometry.computeBoundingBox(); }
  }
}

// The tower on the west roundabout: three fins around a column that carries a bowl, tied by a ring, on a stepped base.
const CAST = 0xcfc5b2, WORN = 0xb5a994;
function tower() {
  const p: Parts = [], dark: Parts = [], green: Parts = [];
  p.push(prism(ngon(4.1, 28), -1.5, 0.28, WORN), prism(ngon(3.5, 28), 0.28, 0.62, 0xa99c86));
  // The kerb of the island is painted black and white, as in the older photo.
  for (let i = 0; i < 28; i++) { const a = ((i + 0.5) / 28) * Math.PI * 2; p.push(dye(box(0.93, 0.36, 0.3).rotateY(-a - Math.PI / 2).translate(Math.cos(a) * 4.12, 0.18, Math.sin(a) * 4.12), i % 2 ? 0x222120 : 0xdedacf)); }
  const fin = new THREE.Shape(); // Seen from the side: a flared foot, a straight blade, a top that falls towards the middle.
  fin.moveTo(0.95, 0.6); fin.lineTo(3.7, 0.6); fin.quadraticCurveTo(2.75, 1.5, 2.55, 3.4); fin.lineTo(2.55, 11.3); fin.lineTo(1.25, 10.2); fin.lineTo(1.25, 3.2); fin.quadraticCurveTo(1.2, 1.6, 0.95, 0.6);
  const blade = new THREE.ExtrudeGeometry(fin, { depth: 0.62, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 9 }).translate(0, 0, -0.31);
  for (const a of [0, Math.PI, Math.PI / 2]) p.push(dye(blade.clone().rotateY(a), CAST));
  p.push(prism(rect(0.95, 0.95), 0.5, 10.9, CAST));
  // The ring runs through the fins.
  p.push(lathe([[1.75, 7.35], [2.15, 7.35], [2.15, 7.95], [1.75, 7.95], [1.75, 7.35]], 0xc2b7a2, 40));
  p.push(lathe([[0.02, 10.4], [0.55, 10.4], [1.05, 10.9], [1.95, 11.9], [2.05, 12.05], [2.05, 12.95], [1.88, 12.95], [1.8, 12.4], [0.02, 12.3]], CAST, 40));
  // A plinth with a round medallion, towards the market, and broken edging around the foot.
  p.push(block(1.7, 1.5, 0.9, 0, 1.3, -3.35, CAST), block(1.9, 0.16, 1.1, 0, 2.1, -3.35, WORN));
  // The medallion is worn blank. Its face is not copied.
  for (const [r, d, c] of [[0.54, 0.07, 0x8f8672], [0.45, 0.11, 0x6d6857], [0.17, 0.15, 0x8a826e]]) dark.push(dye(new THREE.CylinderGeometry(r, r, d, 22).rotateX(Math.PI / 2).translate(0, 1.35, -3.8 - d / 2), c));
  for (let i = 0; i < 15; i++) { const a = i * 0.42 + 0.3, r = 3.9 + hash(i) * 0.5; if (Math.abs(Math.sin(a) + 1) > 0.15) p.push(dye(box(0.5 + hash(i, 2) * 0.6, 0.3 + hash(i, 1) * 0.35, 0.35).rotateY(-a + hash(i, 4)).translate(Math.cos(a) * r, 0.3, Math.sin(a) * r), hash(i, 3) < 0.4 ? 0x9d8f79 : WORN)); }
  // Weeds have taken root in the bowl.
  for (let i = 0; i < 46; i++) { const a = i * 2.4, r = 1.75 * Math.sqrt(hash(i)), h = 0.25 + 0.5 * hash(i, 1); green.push(dye(bar([Math.cos(a) * r, 12.3, Math.sin(a) * r], [Math.cos(a) * (r + 0.18), 12.75 + h, Math.sin(a) * (r + 0.18)], 0.035, 0.006, 3), pick([0x6c7a3a, 0x8a7f45, 0x55692f], hash(i, 5)))); }
  return group(made(p, 'concrete'), made(dark, 'copper'), made(green, 'copper'));
}

// Traders. x is east and z is south of the middle of a market. face: where the goods look, clockwise from north.
type Kind = 'table' | 'kiosk' | 'mat' | 'barrow';
interface Stall { x: number; z: number; face: number; k: number; kind: Kind; /** Only what grows is sold. */ farm: boolean }
interface Mix { kiosk: number; mat: number; barrow: number; farm?: boolean }
/** How much of a row each kind takes, and what nobody may stand in: half its width, how far it reaches to the front and to the back. */
const ROOM: Record<Kind, [along: number, half: number, front: number, back: number]> = { table: [2.5, 1.3, -0.6, 0.72], kiosk: [3.1, 1.5, -0.95, 1.65], mat: [2.6, 1.25, -0.75, 1.05], barrow: [1.4, 0.42, -0.85, 1.1] };
let SEED = 0;
/** A row of traders. No two stand alike: the gaps differ, some stand a little back, each is turned a little. */
function line(all: Stall[], from: P2, to: P2, face: number, gap: number, mix: Mix) {
  const far = Math.hypot(to[0] - from[0], to[1] - from[1]), dx = (to[0] - from[0]) / far, dz = (to[1] - from[1]) / far;
  for (let d = 0; d <= far;) {
    const k = SEED++, q = hash(k, 3), kind: Kind = q < mix.kiosk ? 'kiosk' : q < mix.kiosk + mix.mat ? 'mat' : q < mix.kiosk + mix.mat + mix.barrow ? 'barrow' : 'table', back = (hash(k, 1) - 0.5) * 0.7;
    d += ROOM[kind][0] / 2;
    if (hash(k, 9) > 0.07) all.push({ x: from[0] + dx * d + Math.sin(face) * back, z: from[1] + dz * d - Math.cos(face) * back, face: face + (hash(k, 2) - 0.5) * 0.34, k, kind, farm: !!mix.farm });
    d += ROOM[kind][0] / 2 + (gap - 2.5) * (0.25 + 1.75 * hash(k, 4) ** 2);
  }
}
// Terminus: both sides of the road between the roundabouts, the yard between the shops and the old market, and Bauchi Road below its west wall.
const TERMINUS: Stall[] = [];
line(TERMINUS, [-26, -15.6], [14, -9.6], Math.PI + 0.15, 3.3, { kiosk: 0, mat: 0.18, barrow: 0.12 });
line(TERMINUS, [-27, 9.4], [12, 14.6], 0.14, 3.3, { kiosk: 0, mat: 0.18, barrow: 0.12 });
line(TERMINUS, [186, 40.3], [248, 53.7], Math.PI + 0.21, 3.4, { kiosk: 0.12, mat: 0.14, barrow: 0.06 });
line(TERMINUS, [186, 47.1], [246, 60], 0.21, 3.4, { kiosk: 0.12, mat: 0.14, barrow: 0.06 });
line(TERMINUS, [186, 50], [246, 62.9], Math.PI + 0.21, 3.9, { kiosk: 0.55, mat: 0.08, barrow: 0 });
line(TERMINUS, [64, 47], [60, 108], -Math.PI / 2 - 0.05, 3.5, { kiosk: 0.3, mat: 0.15, barrow: 0.08 });
// Farin Gada: along both sides of Farin Gada Road around the market's dot on the map. How the rows really stand is not known.
const GADA: Stall[] = [];
line(GADA, [53.7, -23.9], [-43.8, 13.8], 2.77, 3.2, { kiosk: 0.34, mat: 0.3, barrow: 0.1, farm: true });
line(GADA, [40, -3.6], [-20, 19.6], 5.91, 3.2, { kiosk: 0.3, mat: 0.34, barrow: 0.1, farm: true });
line(GADA, [33.7, -20], [-41.3, 9], 2.77, 3.6, { kiosk: 0.6, mat: 0.25, barrow: 0, farm: true });

const SHADES: [number, number][] = [[0xc23a2c, 0xc23a2c], [0xd9a321, 0xf0ead8], [0x2f8f93, 0x2f8f93], [0xe9e2d2, 0x8fb4c9], [0xd8743a, 0xd8743a], [0xcf7f93, 0xefe3da], [0x2d5f9e, 0xeae6da], [0xb8302c, 0xf0ead8], [0xe8dfcb, 0xe8dfcb], [0x3c8a4c, 0xe6c23a], [0xd8743a, 0xe9c23a]];
const CLOTH = [0x9c2f4a, 0x2a4f8e, 0xd2a02e, 0x2c7a5a, 0x7a3b86, 0xd96a2c, 0xe4dccb, 0x3a3d45, 0xc03a34, 0x4d9bb0, 0x8a5a2a, 0x1f5a4a];
const RUST = [0x8b5a3e, 0x7a4a33, 0x9a6a48, 0x8f8d86, 0x9d9a92, 0x6f4a38, 0xa7a49c];
const TOMATO = [0xb3261a, 0xc4321e, 0xa5201a, 0xcf4a2a], PEPPER = [0xb8231a, 0xd0401c, 0x4f7a2a, 0xd9a31f], ONION = [0x8c3c5c, 0x9c4c68, 0x7a3050, 0xb98a94], POTATO = [0xb89a66, 0xa88a58, 0xc4a874], CARROT = [0xd9742a, 0xcc6622, 0xe0853a],
  CABBAGE = [0x9fb86a, 0x8aa85a, 0xb6ca80], GREENS = [0x3f6a2a, 0x4f7a33, 0x2f5a24], ORANGE = [0xd9952a, 0xc9a02a, 0x9aa83a], YAM = [0x6f5540, 0x7d6148, 0x5f4836], RAFFIA = [0xb89a5a, 0xa88a4e, 0xc4a868];
/** What Jos is known for comes down from the farms around it: tomatoes, peppers, onions, Irish potatoes, carrots, cabbage. The second number is the size of one of them. */
const CROPS: [number[], number][] = [[TOMATO, 0.042], [TOMATO, 0.042], [PEPPER, 0.032], [ONION, 0.045], [POTATO, 0.05], [CARROT, 0.034], [CABBAGE, 0.075], [GREENS, 0.05], [ORANGE, 0.045]];
const BASINS = [0xe6e3da, 0xe6e3da, 0x2f5f9f, 0x3f8a5a, 0xb8362c, 0xd9b02a, 0x6a4a8a, 0x9c9a94];
/** Every other panel of an umbrella with eight, one metre wide and as high as its number says. */
const PANELS = [0, 1].map((odd) => {
  const p: number[] = [];
  for (let i = odd; i < 8; i += 2) { const at = (j: number, q: number, y: number): P3 => [Math.cos((j / 8) * Math.PI * 2) * q, y, Math.sin((j / 8) * Math.PI * 2) * q], A = at(i, 0.55, -0.17), B = at(i + 1, 0.55, -0.17), C = at(i, 1, -0.52), D = at(i + 1, 1, -0.52), E = at(i, 1.01, -0.68), F = at(i + 1, 1.01, -0.68); p.push(0, 0, 0, ...B, ...A, ...A, ...B, ...D, ...A, ...D, ...C, ...C, ...D, ...F, ...C, ...F, ...E); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return form(g);
});
/** A basin or a basket heaped with one crop. r: its radius. deep: its height for each metre of that. */
function basin(p: Pile, k: number, x: number, y: number, z: number, r: number, [tones, size]: [number[], number], deep = 0.5, colour: number | number[] = fade(pick(BASINS, hash(k, 32)), 0.2)) {
  const h = r * (0.5 + 0.45 * hash(k, 31)), rim = r * (deep - 0.08);
  p.put(BOWL, colour, r, r * deep, r, x, y + (r * deep) / 2, z); p.put(DOME, tones, r * 0.9, h, r * 0.9, x, y + rim, z);
  for (let i = 0; i < 3; i++) { const a = hash(k, 33 + i) * 6.28, q = r * (0.15 + 0.5 * hash(k, 36 + i)), up = h * Math.sqrt(Math.max(0, 1 - (q / (r * 0.9)) ** 2)); p.put(BALL, pick(tones, hash(k, 39 + i)), size, size, size, x + Math.cos(a) * q, y + rim + up + size * 0.35, z + Math.sin(a) * q); }
}
/** Wrappers over a rail, each of two cloths. */
function hung(p: Pile, k: number, from: number, to: number, y: number, z: number) {
  const n = Math.max(2, Math.round((to - from) / 0.52));
  for (let i = 0; i < n; i++) { const old = 0.15 + 0.4 * hash(k, 86 + i), h = 0.75 + 0.5 * hash(k, i), x = from + ((i + 0.5) * (to - from)) / n; p.block(0.42, h * 0.62, 0.04, x, y - h * 0.31, z, fade(pick(CLOTH, hash(k, 80 + i)), old)); p.block(0.42, h * 0.38, 0.045, x, y - h * 0.81, z, fade(pick(CLOTH, hash(k, 92 + i)), old)); }
}
/** What lies on a table w wide, with its top at y. */
function goods(wood: Pile, p: Pile, { k, farm, kind }: Stall, w: number, y: number) {
  const sells = farm ? 0 : hash(k, 21), half = w / 2 - 0.2;
  if (sells < 0.42) { // Basins of what the farms send.
    const n = 4 + Math.floor(hash(k, 22) * 2.2), mine = [pick(CROPS, hash(k, 23)), pick(CROPS, hash(k, 24)), pick(CROPS, hash(k, 25))];
    for (let i = 0; i < n; i++) basin(p, k * 9 + i, -half + 0.05 + (i / (n - 1)) * (2 * half - 0.1) + (hash(k, 46 + i) - 0.5) * 0.08, y, (i % 2 ? 0.2 : -0.22) + (hash(k, 52 + i) - 0.5) * 0.1, 0.17 + hash(k, 40 + i) * 0.07, mine[Math.floor(hash(k, 58 + (i >> 1)) * 3)]);
  } else if (sells < 0.64) { // Folded wrappers in stacks, and more of them on a rail behind.
    for (let i = 0; i < 5; i++) {
      const n = 2 + Math.floor(hash(k, 30 + i) * 4); p.spin(-half + 0.17 + (i * (2 * half - 0.34)) / 4, (i % 2 ? 0.2 : -0.2) + (hash(k, 36 + i) - 0.5) * 0.1, (hash(k, 42 + i) - 0.5) * 0.7);
      for (let j = 0; j < n; j++) p.block(0.34 - 0.03 * hash(k, i * 7 + j), 0.04, 0.27, (hash(k, i * 5 + j + 60) - 0.5) * 0.04, y + 0.02 + j * 0.04, 0, fade(pick(CLOTH, hash(k, 90 + i * 6 + j)), 0.2 + 0.4 * hash(k, i)));
    }
    p.spin();
    if (kind === 'table') { for (const u of [-1, 1]) wood.block(0.05, 2.35, 0.05, u * (w / 2 + 0.05), 0.88, 0.66, 0x7d6247); wood.block(w + 0.3, 0.04, 0.04, 0, 2.02, 0.66, 0x7d6247); hung(p, k, -w / 2, w / 2, 2, 0.66); }
  } else if (sells < 0.76) { // Shoes in pairs.
    for (let i = 0; i < 7; i++) {
      const c = pick([0x1d1c1c, 0x5a3a24, 0xd8d4cc, 0x8c2a2a, 0x2c3f6a, 0x7a6a50], hash(k, 50 + i)), sole = hash(k, 57 + i) < 0.4 ? 0xd8d4cc : 0x2a2826, turn = (hash(k, 64 + i) - 0.5) * 0.6;
      for (const side of [-0.065, 0.065]) { p.spin(-half + 0.12 + ((i % 4) * (2 * half - 0.24)) / 3 + side, (i < 4 ? -0.2 : 0.2) + (hash(k, 70 + i) - 0.5) * 0.08, turn + side); p.block(0.09, 0.03, 0.27, 0, y + 0.015, 0, sole); p.block(0.085, 0.07, 0.24, 0, y + 0.06, 0.01, c, -0.3); }
    }
    p.spin();
  } else if (sells < 0.86) { // Yams laid in a heap, and Irish potatoes.
    for (let i = 0; i < 10; i++) { p.spin(-half * 0.45 + (hash(k, 30 + i) - 0.5) * 0.6, (hash(k, 40 + i) - 0.5) * 0.5, (hash(k, 50 + i) - 0.5) * 1.2); p.put(BALL, pick(YAM, hash(k, 60 + i)), 0.055, 0.05, 0.17 + 0.06 * hash(k, 70 + i), 0, y + 0.05 + (i > 5 ? 0.08 : 0), 0); }
    p.spin();
    for (let i = 0; i < 2; i++) basin(p, k * 9 + i, half * (0.35 + 0.5 * i), y, i ? 0.2 : -0.2, 0.2, CROPS[4]);
  } else { // Cartons, packets and bottles.
    for (let i = 0; i < 3; i++) p.block(0.32, 0.2 + 0.1 * hash(k, 30 + i), 0.26, -half + 0.2 + i * 0.36, y + 0.1 + 0.05 * hash(k, 30 + i), 0.24, pick([0xa9865a, 0x9a7a50, 0xb8925f], hash(k, 33 + i)));
    for (let i = 0; i < 10; i++) { const n = 1 + Math.floor(hash(k, 40 + i) * 3); p.block(0.14, 0.05 * n, 0.17, -half + 0.1 + (i % 5) * 0.2, y + 0.025 * n, i < 5 ? -0.32 : -0.1, fade(pick([0xd9b01f, 0xb8231a, 0x2f6fae, 0xe6e2d8, 0x3f8a4a, 0xd9742a], hash(k, 50 + i)), 0.2)); }
    for (let i = 0; i < 7; i++) p.put(POLE, pick([0x2f6a3a, 0x6a3d22, 0xd8d4c8, 0xc98a1f], hash(k, 60 + (i >> 1))), 0.03, 0.22, 0.03, half - 0.05 - (i % 4) * 0.09, y + 0.11, i < 4 ? 0.1 : 0.2);
  }
}
/** A big umbrella on a pole that leans as it likes. Says how high it is. */
function umbrella(wood: Pile, paint: Pile, k: number, x: number, z: number, low = 0) {
  const lean = (hash(k, 73) - 0.5) * 0.3, fall = (hash(k, 76) - 0.5) * 0.16, r = 1.3 + hash(k, 12) * 0.55, top = 2.3 + hash(k, 13) * 0.6 - low, c = pick(SHADES, hash(k, 11)), old = 0.1 + 0.5 * hash(k, 15);
  PANELS.forEach((f, i) => paint.put(f, fade(c[i], old), r, 1, r, x, top, z, lean, fall)); wood.put(POLE, 0x8a8782, 0.024, top + 0.3, 0.024, x, top / 2 - 0.16, z, lean, fall);
  return [x - lean * (top - 0.7), top - 0.7 - fall * z, z] as P3;
}
function stall(wood: Pile, paint: Pile, s: Stall): P3 | null {
  const { k, kind, farm } = s;
  if (kind === 'barrow') { // A wheelbarrow of fruit, its wheel to the buyer: two rails run from the grips down to the axle and hold the wheel between them, the tray rides on them, two legs stand under its back end.
    const crop = pick(CROPS, hash(k, 28)), tray = fade(pick([0x3f6f4a, 0x2f5f8f, 0x8a3a2c, 0x77756f], hash(k, 27)), 0.3), IRON = 0x4a4946;
    paint.block(0.44, 0.12, 0.66, 0, 0.53, 0, tray, -0.05); paint.block(0.6, 0.1, 0.88, 0, 0.64, 0, tray, -0.05);
    paint.put(WHEEL, 0x1f1e1d, 0.08, 0.2, 0.2, 0, 0.2, -0.62); paint.put(WHEEL, 0x8d8c86, 0.1, 0.075, 0.075, 0, 0.2, -0.62); paint.block(0.2, 0.03, 0.03, 0, 0.2, -0.62, IRON);
    for (const e of [-1, 1]) {
      paint.spin(e * 0.185, 0.19, -e * 0.141); paint.block(0.035, 0.035, 1.66, 0, 0.41, 0, IRON, -0.26); paint.block(0.05, 0.05, 0.17, 0, 0.41, 0.75, 0x242322, -0.26); paint.spin();
      paint.block(0.035, 0.5, 0.035, e * 0.23, 0.245, 0.5, IRON); paint.block(0.03, 0.24, 0.03, e * 0.105, 0.36, -0.38, IRON);
    }
    paint.block(0.5, 0.03, 0.035, 0, 0.015, 0.5, IRON); paint.block(0.5, 0.03, 0.03, 0, 0.47, 0.42, IRON);
    paint.put(DOME, crop[0], 0.27, 0.22, 0.4, 0, 0.69, 0); for (let i = 0; i < 4; i++) paint.put(BALL, pick(crop[0], hash(k, 39 + i)), crop[1], crop[1], crop[1], (hash(k, 33 + i) - 0.5) * 0.3, 0.84, (hash(k, 36 + i) - 0.5) * 0.46);
    return null;
  }
  if (kind === 'mat') { // Spread on the ground: basins, tall baskets where the farms sell, or a heap of second-hand clothes.
    paint.block(2.3, 0.025, 1.5, 0, 0.012, 0.1, fade(pick([0xb39a6a, 0x8a7a5a, 0x4a6a8a, 0xa85a3a, 0x7a8a5a], hash(k, 26)), 0.4));
    if (farm || hash(k, 21) < 0.7) {
      const mine = [pick(CROPS, hash(k, 23)), pick(CROPS, hash(k, 24))], tall = farm && hash(k, 29) < 0.6;
      for (let i = 0; i < 5; i++) { const r = (tall ? 0.27 : 0.23) + hash(k, 40 + i) * 0.08; basin(paint, k * 9 + i, -0.82 + i * 0.41 + (hash(k, 46 + i) - 0.5) * 0.1, 0.03, (i % 2 ? 0.45 : -0.2) + (hash(k, 52 + i) - 0.5) * 0.14, r, mine[i % 2], tall ? 1.25 : 0.5, tall ? RAFFIA : undefined); }
      if (farm) for (let i = 0; i < 2; i++) { const c = pick([0xb7a47c, 0xa8966e, 0xc2b08a], hash(k, 60 + i)), x = 1.38 + i * 0.08, z = -0.25 + i * 0.62; paint.put(DRUM, c, 0.25, 0.62, 0.22, x, 0.31, z, 0.06 * (i ? 1 : -1)); paint.put(DOME, c, 0.25, 0.14, 0.22, x - 0.04 * (i ? 1 : -1), 0.62, z); } // Sacks of potatoes.
    } else { const mix = CLOTH.map((c) => fade(c, 0.2)); paint.put(DOME, mix, 0.95, 0.42, 0.6, -0.1, 0.02, 0.1); paint.put(DOME, mix, 0.45, 0.3, 0.4, 0.7, 0.02, -0.15); }
    return hash(k, 17) < 0.8 ? umbrella(wood, paint, k, 0.25, 0.95, 0.2) : null;
  }
  const w = 1.8 + hash(k, 14) * 0.6, y = 0.72 + hash(k, 16) * 0.1, plank = pick([0x7d6247, 0x8d7355, 0x6a523c, 0x94805f], hash(k, 70));
  wood.block(w, 0.05, 1.02, 0, y - 0.025, 0, plank); wood.block(w - 0.1, 0.09, 0.05, 0, y - 0.11, -0.47, plank);
  for (const u of [-1, 1]) for (const v of [-0.44, 0.44]) wood.block(0.06, y + 0.3, 0.06, u * (w / 2 - 0.1), y / 2 - 0.15, v, plank);
  goods(wood, paint, s, w, y);
  if (kind === 'kiosk') { // A lean-to of old roofing sheets.
    for (const [u, v, h] of [[-1.35, -0.85, 2.55], [1.35, -0.85, 2.55], [-1.35, 1.5, 2.15], [1.35, 1.5, 2.15]]) wood.block(0.08, h + 0.4, 0.08, u, h / 2 - 0.2, v, plank);
    const zinc = pick(RUST, hash(k, 71));
    for (let i = 0; i < 4; i++) paint.block(0.82, 0.035, 3 + 0.3 * hash(k, i + 76), -1.23 + i * 0.82, 2.45 + (i % 2) * 0.03, 0.3, hash(k, 77 + i) < 0.35 ? pick(RUST, hash(k, 81 + i)) : zinc, 0.17);
    if (hash(k, 72) < 0.75) for (let i = 0; i < 3; i++) paint.block(0.9, 1.7 + 0.3 * hash(k, 84 + i), 0.04, -0.92 + i * 0.92, 0.95, 1.52, pick(RUST, hash(k, 87 + i)));
    if (!farm && hash(k, 21) >= 0.42 && hash(k, 21) < 0.64) hung(paint, k, -1.25, 1.25, 2.5, -0.82);
    return [0.3, 2.2, -0.6];
  }
  if (hash(k, 74) < 0.4) paint.put(BUCKET, fade(pick([0x2b5fa8, 0xb23a2c, 0x3b8a55, 0x1f1f1f], hash(k, 75)), 0.3), 0.2, 0.32, 0.2, w / 2 + 0.3, 0.16, 0.2); // A bucket beside the table.
  return hash(k, 17) < 0.88 ? umbrella(wood, paint, k, 0.1, 0.64) : null;
}
/** Every fourth trader has a bulb for the night. */
const lit = (all: Stall[]) => all.filter((s, i) => i % 4 === 0 && s.kind !== 'barrow');
function market(all: Stall[]) {
  const wood = new Pile(), paint = new Pile(), glow = new Pile(), bulbs = new Set(lit(all));
  for (const s of all) {
    for (const p of [wood, paint, glow]) p.at(s.x, s.z, s.face);
    const at = stall(wood, paint, s) ?? [0.4, 1.9, 0.7];
    if (bulbs.has(s)) { glow.put(BALL, 0xfff0c8, 0.05, 0.065, 0.05, at[0] + 0.12, at[1], at[2]); if (s.kind === 'mat' || s.kind === 'table') wood.block(0.02, 2.4, 0.02, at[0] + 0.12, at[1] - 1.15, at[2], 0x5a5347); }
  }
  return group(wood.mesh('wood'), paint.mesh('copper'), glow.lamp(0xffb45c));
}
const turned = ({ x, z, face }: Stall, ring: P2[]): P2[] => ring.map(([u, v]) => [x + u * Math.cos(face) - v * Math.sin(face), z + u * Math.sin(face) + v * Math.cos(face)]);
/** What a market tells the streets: where nobody rides, where no tree or parked car stands, and where its bulbs hang. */
const ground = (all: Stall[]) => ({
  body: all.map((s) => turned(s, s.kind === 'kiosk' ? rect(2.8, 2.4, 0, 0.35) : s.kind === 'mat' ? rect(2.3, 1.5, 0, 0.1) : s.kind === 'barrow' ? rect(0.7, 1.6, 0, 0.1) : rect(2.3, 1.05))),
  frontage: { width: 0, noParking: 0, free: all.map(({ x, z }): [number, number, number] => [x, z, 2.4]), lights: lit(all).map(({ x, z }) => [x, 2, z, 20, 6.5, 0, 0, 1, 0.7, 0.4]) },
});

type World = Parameters<NonNullable<Landmark['visit']>>[5];
const TRADES: Doing[] = ['sell', 'folded', 'talk', 'sell', 'clasp', 'standL', 'hip', 'sell'], BUYS: Doing[] = ['talk', 'standL', 'pockets', 'read', 'standR', 'hip'], WAITS: Doing[] = ['folded', 'hip', 'standL', 'pockets', 'clasp'];
/** Whether somebody at this point would stand in a table, a lean-to, a mat or a barrow. */
const taken = (all: Stall[], px: number, pz: number, but: Stall) => all.some((t) => {
  if (t === but) return false;
  const c = Math.cos(t.face), s = Math.sin(t.face), u = (px - t.x) * c + (pz - t.z) * s, v = (pz - t.z) * c - (px - t.x) * s, [, half, front, back] = ROOM[t.kind]; return Math.abs(u) < half + 0.3 && v > front - 0.3 && v < back + 0.3;
});
/** A trader behind most tables, and buyers before some. They are drawn with the people of the city, and each stands clear of every table. */
function traders(o: THREE.Object3D, world: World, stalls: Stall[]) {
  const mine: World['bystanders'][number] = { x: 0, z: 0, bodies: [] }, all: { x: number; z: number; yaw: number; act: Act; i: number; suit?: Dress }[] = [];
  for (const t of stalls) {
    const { x, z, face, k, kind } = t, s = Math.sin(face), c = Math.cos(face), [, half, front, back] = ROOM[kind];
    const put = (u: number, v: number, yaw: number, doing: Doing) => { const px = x + u * c - v * s, pz = z + u * s + v * c; if (!taken(stalls, px, pz, t) && !all.some((g) => Math.hypot(g.x - o.position.x - px, g.z - o.position.z - pz) < 0.8)) all.push({ x: o.position.x + px, z: o.position.z + pz, yaw, act: new Act(hash(k, all.length), doing), i: all.length }); };
    // Behind the goods and beside the pole of the umbrella.
    if (kind === 'barrow') { if (hash(k, 90) < 0.9) put((hash(k, 91) < 0.5 ? -1 : 1) * 0.1, back + 0.7, face, pick(WAITS, hash(k, 92))); }
    else if (hash(k, 90) < 0.9) put((hash(k, 91) < 0.5 ? -1 : 1) * (0.45 + 0.35 * hash(k, 96)) + 0.1, kind === 'kiosk' ? 1 : back + 0.32, face, pick(TRADES, hash(k, 92)));
    if (hash(k, 93) < 0.45) put((hash(k, 94) - 0.5) * 2 * (half - 0.45), front - 0.5, face + Math.PI, pick(BUYS, hash(k, 95)));
  }
  mine.show = (dt, { crowd, chill }, me) => {
    mine.bodies.length = 0; mine.x = me.x; mine.z = me.z; if (!o.visible || !crowd.cast.length) return;
    for (const g of all) {
      const far = Math.hypot(g.x - me.x, g.z - me.z); if (far > 62) continue;
      if (far < 5) mine.bodies.push(g.x, g.z, 0.21);
      const y = world.land(g.x, g.z) + world.rise(g.x, g.z); if (!crowd.sees(g.x, y, g.z, 0.6)) continue;
      const who = (g.i * 5 + 3) % crowd.cast.length; g.act.step(dt, 0);
      crowd.put(g.suit ??= dress((0.618 * g.i + 0.2) % 1, crowd.cast[who], who, chill), g.act, g.x, y, g.z, g.yaw, Math.max(4, far * 1.35), 0.22 * Math.sin(g.act.t * 6.28 + g.i));
    }
  };
  world.bystanders.push(mine);
  const leave = () => { o.removeEventListener('removed', leave); delete o.userData.traders; const i = world.bystanders.indexOf(mine); if (i >= 0) world.bystanders.splice(i, 1); };
  o.addEventListener('removed', leave); return true;
}

// The Main Market of 1975, a bare concrete frame since the fire of 2002: way/210768639, seen from its front.
const HALL: P2[] = [[-162.1, 39.6], [-161.4, -63.2], [82.9, -63], [82, -34], [161.9, -30.1], [162.1, 13.3], [80.9, 11], [80.8, 36.5], [-13, 34.9], [-12.6, 59.1], [-67.7, 63.2], [-69.4, 37.4]];
const inside = (x: number, z: number) => HALL.reduce((a, [px, pz], i) => { const [qx, qz] = HALL[(i + HALL.length - 1) % HALL.length]; return (pz > z) !== (qz > z) && x < ((qx - px) * (z - pz)) / (qz - pz) + px ? !a : a; }, false);
const AGED = [0xa89c84, 0xa2967e, 0xaea28a, 0x9c9079], SOOT = [0x6e675a, 0x665f53, 0x746c5f, 0x5c564c], WEED = [0x3f5226, 0x4a5f2a, 0x5a6a30, 0x6a703a, 0x34481f];
/** The eight-sided tower of pierced concrete that stands up out of the roof: columns, ring beams, a pierced core below and a pierced lantern on top. */
function lattice(p: Pile, x: number, z: number, y: number) {
  const R = 3.4, step = 3.7, side = 2 * R * Math.sin(Math.PI / 8), mid = R * Math.cos(Math.PI / 8), core = 2.2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, b = a + Math.PI / 8;
    p.spin(x + Math.cos(a) * R, z + Math.sin(a) * R, a); p.block(0.55, step * 7, 0.55, 0, y + step * 3.5, 0, 0xa79b83);
    for (let k = 1; k <= 7; k++) { p.spin(x + Math.cos(b) * mid, z + Math.sin(b) * mid, b + Math.PI / 2); p.block(side, 0.5, 0.42, 0, y + k * step, 0, 0x9f937c); }
    // The pierced panels are only darker here. Their holes are not cut.
    for (let k = 0; k < 4; k++) { p.spin(x + Math.cos(b) * core * Math.cos(Math.PI / 8), z + Math.sin(b) * core * Math.cos(Math.PI / 8), b + Math.PI / 2); p.block(2 * core * Math.sin(Math.PI / 8), step - 0.5, 0.14, 0, y + (k + 0.5) * step, 0, hash(i, k) < 0.5 ? 0x837a66 : 0x8d836e); }
    for (let k = 1; k <= 4; k++) { p.spin(x + Math.cos(a) * (R + core) / 2, z + Math.sin(a) * (R + core) / 2, a); p.block(R - core, 0.4, 0.3, 0, y + k * step, 0, 0x9f937c); }
    if (i % 2 === 0) { p.spin(x + Math.cos(b) * mid, z + Math.sin(b) * mid, b + Math.PI / 2); p.block(side - 0.5, step - 0.5, 0.14, 0, y + 6.5 * step, 0, 0x837a66); }
  }
  p.spin(); p.put(DRUM, 0x9f937c, R + 0.25, 0.45, R + 0.25, x, y + 7 * step + 0.2, z); p.put(DRUM, 0x8d836e, core, 0.3, core, x, y + 4 * step + 0.15, z);
}
function shell() {
  const p = new Pile(), weeds = new Pile(), zinc = new Pile(), tufts = new Pile(), B = 9, has = (i: number, j: number) => inside(i * B + B / 2, j * B + B / 2);
  // The fire has left whole parts black.
  const burnt = (i: number, j: number) => Math.sin(i * 0.37 + 2) * Math.cos(j * 0.6 + 1) + 0.25 * (hash(i, j + 20) - 0.5) > 0.2, tone = (i: number, j: number, n = 0) => pick(burnt(i, j) ? SOOT : AGED, hash(i + n * 13, j + n));
  // Whole parts of the roof have come down.
  const open = (i: number, j: number) => Math.sin(i * 0.55 + 1) * Math.cos(j * 0.8 + 0.4) + 0.5 * (hash(i, j) - 0.5) > 0.3;
  for (let i = -19; i < 19; i++) for (let j = -8; j < 8; j++) {
    const x = i * B, z = j * B; if (!has(i, j)) continue;
    p.block(B, 0.42, B, x + B / 2, 4.1, z + B / 2, tone(i, j));
    const roof = !open(i, j); if (roof) p.block(B, 0.34, B, x + B / 2, 8.35, z + B / 2, tone(i, j, 1));
    else {
      // What is left of the slab hangs from its neighbour, rubble lies below, and bushes have taken the deck.
      const lies = has(i, j - 1) && !open(i, j - 1) ? 1 : has(i, j + 1) && !open(i, j + 1) ? -1 : 0;
      if (lies && hash(i, j + 3) < 0.6) { p.spin(x + B * (0.25 + 0.5 * hash(i, j + 5)), z + B / 2 - lies * (B / 2 - 2.5)); p.block(B * (0.35 + 0.3 * hash(i, j + 4)), 0.3, 5.2, 0, 6.3, 0, tone(i, j, 2), lies * 0.76); }
      for (let k = 0; k < 1; k++) { p.spin(x + B * hash(i * 3 + k, j), z + B * hash(i, j * 3 + k), hash(i + k, j) * 3); p.block(0.6 + hash(k, i + j) * 1.3, 0.25 + 0.3 * hash(k, i), 0.5 + hash(k, j) * 0.8, 0, 4.42, 0, tone(i, j, 3 + k), 0.2); }
      p.spin();
      for (let k = 0; k < 2; k++) { const r = 0.6 + 1.1 * hash(i * 7 + k, j) ** 2; weeds.put(BALL, WEED, r, r * 0.65, r, x + B * hash(i * 5 + k, j + 1), 4.3 + r * 0.4, z + B * hash(i + 2, j * 5 + k)); }
      if (hash(i, j + 11) < 0.12) { const tx = x + B * 0.5, tz = z + B * 0.5; weeds.put(POLE, 0x5a4a38, 0.13, 3.4, 0.13, tx, 6, tz, 0.05); weeds.put(BALL, WEED, 2, 1.5, 2, tx - 0.4, 8.3, tz); weeds.put(BALL, WEED, 1.4, 1.1, 1.5, tx + 1, 7.4, tz + 0.6); }
    }
    if (roof && hash(i, j + 12) < 0.2) { const r = 0.4 + 0.5 * hash(i, j + 13); weeds.put(BALL, WEED, r, r * 0.6, r, x + B * hash(i, j + 15), 8.52 + r * 0.3, z + B * hash(i, j + 16)); }
    for (const [u, v] of [[0, 0], ...(has(i + 1, j) ? [] : [[1, 0]]), ...(has(i, j + 1) ? [] : [[0, 1]])]) {
      const whole = roof || hash(i, j + 7) < 0.5, top = whole ? 8.3 : 5.2 + hash(i, j + 8) * 2; p.block(0.55, top + 7, 0.55, x + u * B, (top - 7) / 2, z + v * B, tone(i, j, 5));
      if (!whole) for (let k = 0; k < 3; k++) p.block(0.035, 0.6 + 0.6 * hash(i + k, j + u), 0.035, x + u * B + (k - 1) * 0.17, top + 0.3, z + v * B + (hash(k, i) - 0.5) * 0.3, 0x3d2c24); // Bars stand out of a broken column.
    }
    // Along the edge: a deep beam, a low wall with gaps, and an eave that reaches out over it.
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!has(i + di, j + dj)) {
      const cx = x + B / 2 + (di * B) / 2, cz = z + B / 2 + (dj * B) / 2, wide = (w: number, h: number, d: number, y: number, out: number, c: number, along = 0) => (di ? p.block(d, h, w, cx + di * out, y, cz + along, c) : p.block(w, h, d, cx + along, y, cz + dj * out, c));
      wide(B, 1.05, 0.5, 3.75, 0.9, tone(i + di, j + dj)); wide(B, 0.3, 1.4, 4.2, 0.6, 0x978b75);
      for (let k = 0; k < 3; k++) if (hash(i * 5 + k, j * 3 + di) < 0.55) wide(2.3, 0.9 + 0.7 * hash(k + i, j + dj), 0.16, 4.75 + 0.3 * hash(k + i, j + dj), 0.7, tone(i + k, j + di, 6), (k - 1) * 3);
      if (roof) { wide(B, 0.75, 0.24, 8.35, 2, tone(i, j, 7)); wide(B, 0.2, 2.1, 8.5, 1, 0x9f937c); }
      // Smoke has run up the beam and the eave, and rain has run down them.
      for (let k = 0; k < 2; k++) if (hash(i * 7 + k, j * 5 + dj) < 0.8) { const w = 1.2 + 3 * hash(i + k, j * 9), h = 0.5 + 0.55 * hash(k, i * 3 + j), c = pick([0x3d3933, 0x4a453d, 0x57514a], hash(k, i + j)); wide(w, h, 0.03, 4.275 - h / 2, 1.16, c, (hash(i * 11 + k, j) - 0.5) * (B - w)); if (roof) wide(w * 0.7, 0.3 + 0.4 * hash(k, i), 0.03, 8.5, 2.13, c, (hash(i * 13 + k, j) - 0.5) * (B - w)); }
      // Sheets of rusting zinc keep people out below. Some lean, some are gone, and weeds stand along them.
      for (let k = 0; k < 4; k++) {
        const s = (k - 1.5) * 2.25, X = di ? cx + di * 1.7 : cx + s, Z = di ? cz + s : cz + dj * 1.7; zinc.at(X, Z); tufts.at(X, Z);
        for (const half of [-0.56, 0.56]) { const h = 1.8 + hash(i + k, j + half) * 1, c = pick(RUST, hash(i * 3 + k, j + half)); if (hash(i * 3 + k, j + 5 + half) > 0.08) zinc.put(CUBE, c, di ? 0.05 : 1.1, h + 1, di ? 1.1 : 0.05, di ? 0 : half, h / 2 - 0.5, di ? half : 0, di ? (hash(i + k, j * 3 + half) - 0.5) * 0.1 : 0); }
        if (hash(i * 3 + k, j + 9) < 0.6) for (let n = 0; n < 2; n++) { const r = 0.22 + 0.4 * hash(i + k, j + 2 + n); tufts.put(BALL, WEED, r * 1.3, r * 0.8, r, di * 0.5 + (hash(k + n, i) - 0.5) * 1.6, r * 0.3, dj * 0.5 + (hash(k + n, j) - 0.5) * 1.6); }
      }
    }
  }
  // Stairs come out above the roof, the tower stands among them, and an empty hoarding frame rusts on the roof. Where on the roof the last two stand is a guess.
  for (const [x, z] of [[-120, -30], [60, 20], [120, -8]]) { p.block(6.4, 7.6, 5, x, 7.8, z, 0xa39780); p.block(7, 0.3, 5.6, x, 11.75, z, 0x8c806a); }
  lattice(p, -20, -10, 4.3);
  for (const u of [-3.2, 3.2]) p.block(0.32, 12, 0.32, 70 + u, 14.4, 27, 0x4a3b33);
  for (let k = 0; k < 5; k++) { p.block(9.6, 0.13, 0.13, 70, 14.2 + k * 1.5, 26.8, 0x4a3b33); p.block(0.13, 6.2, 0.13, 65.4 + k * 2.3, 17.2, 26.8, 0x54433a); }
  return group(p.mesh('concrete'), weeds.mesh('grass'), zinc.mesh('copper'), tufts.mesh('grass'));
}

/** Sets the piles from the mesh with this number on down on the land. */
const fitted = (from: number, up: number) => (o: THREE.Object3D, land: (x: number, z: number) => number | null) => { for (const m of o.children.slice(from) as THREE.Mesh[]) (m.userData.pile as Pile).fit(m, o, land, up); };
const bulbs = (power: number, reach: number) => (o: THREE.Object3D, _: number, night: number) => { flood(o, night, 0xffc98a, power, reach); shine(o, night, 3); };
const trade = (all: Stall[]): NonNullable<Landmark['visit']> => (o, _t, _n, x, z, world) => { if (Math.hypot(x, z) < 420) o.userData.traders ??= traders(o, world, all); return false; };
export default [
  { name: 'Terminus Roundabout', lat: 9.921432, lon: 8.889658, look: 185, clear: 6, body: [ngon(4.1, 12)], frontage: { width: 0, noParking: 0, free: [[0, 0, 10]] },
    build: tower, move: (o, _, night) => flood(o, night, 0xffd9a0, 0.16, 9) },
  { name: 'Terminus Market', lat: 9.92136, lon: 8.89015, look: 0, ...ground(TERMINUS), build: () => market(TERMINUS), fit: fitted(0, 0.16), move: bulbs(0.07, 5), visit: trade(TERMINUS) },
  { name: 'Farin Gada Market', lat: 9.9588, lon: 8.86721, look: 0, ...ground(GADA), build: () => market(GADA), fit: fitted(0, 0.16), move: bulbs(0.07, 5), visit: trade(GADA) },
  { name: 'Old Main Market', lat: 9.920412, lon: 8.89229, look: 189.6, clear: 40, body: [HALL], build: shell, fit: fitted(2, 0) },
] satisfies Landmark[];
