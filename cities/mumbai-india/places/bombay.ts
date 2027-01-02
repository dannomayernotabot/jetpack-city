import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { bar, flood, group, lathe, lights, made as finish, ngon, prism as anyPrism, rect, rod, shine, type Made, type Parts, type P2 } from '../../../src/landmarks/kit';

// Bombay Gothic and its neighbours, measured from OpenStreetMap outlines and free photos. Many small stones go into
// one buffer: face() moves to a wall, so each front is written once, in metres along it, up, and out (negative z).
interface Tpl { p: ArrayLike<number>; n: ArrayLike<number> }
/** keep: leaves out the triangles that look into the wall. */
const tpl = (g: THREE.BufferGeometry, keep = (_x: number, _y: number, _z: number) => true): Tpl => {
  const o = g.index ? g.toNonIndexed() : g, P = o.attributes.position.array, N = o.attributes.normal.array, p: number[] = [], n: number[] = [];
  for (let i = 0; i < P.length; i += 9) if (keep(N[i], N[i + 1], N[i + 2])) for (let j = i; j < i + 9; j++) { p.push(P[j]); n.push(N[j]); }
  return { p, n };
};
/** An opening one metre wide and high, its foot at 0. k: where the arch begins. */
const opening = (round: boolean) => {
  const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(-0.5, 0.62);
  if (round) s.absellipse(0, 0.62, 0.5, 0.38, Math.PI, 0, true); else { s.quadraticCurveTo(-0.46, 0.88, 0, 1); s.quadraticCurveTo(0.46, 0.88, 0.5, 0.62); }
  s.lineTo(0.5, 0); return s;
};
const band = (round: boolean) => {
  const s = new THREE.Shape(); s.moveTo(-0.65, 0.54); s.lineTo(-0.65, 0.63);
  if (round) s.absellipse(0, 0.62, 0.65, 0.52, Math.PI, 0, true); else { s.quadraticCurveTo(-0.6, 1.02, 0, 1.18); s.quadraticCurveTo(0.6, 1.02, 0.65, 0.63); }
  s.lineTo(0.65, 0.54); s.lineTo(0.5, 0.54); s.lineTo(0.5, 0.62);
  if (round) s.absellipse(0, 0.62, 0.5, 0.38, 0, Math.PI, false); else { s.quadraticCurveTo(0.46, 0.88, 0, 1); s.quadraticCurveTo(-0.46, 0.88, -0.5, 0.62); }
  s.lineTo(-0.5, 0.54); return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -1);
};
const PANE = [false, true].map((r) => tpl(new THREE.ShapeGeometry(opening(r), 3).rotateY(Math.PI))), HOOD = [false, true].map((r) => tpl(band(r), (_x, y, z) => z < 0.5 && y > -0.9));
/** The same arches without their thickness, for the many windows of a big hotel. */
const THIN = [false, true].map((r) => tpl(band(r), (_x, _y, z) => z < -0.5));
const BLOCK = tpl(new THREE.BoxGeometry(1, 1, 1)), /** A ledge on a wall: front, top and bottom. */ SILL = tpl(new THREE.BoxGeometry(1, 1, 1), (x, _y, z) => z < 0.5 && Math.abs(x) < 0.5), /** Without its back. */ RELIEF = tpl(new THREE.BoxGeometry(1, 1, 1), (_x, _y, z) => z < 0.5), DISC = tpl(new THREE.CircleGeometry(1, 16).rotateY(Math.PI)), RING = tpl(new THREE.RingGeometry(1, 1.25, 16).rotateY(Math.PI));
/** A triangle over a wall, one metre wide, high and deep. */
const GABLE = tpl(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.5, 0], [0.5, 0], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 1, bevelEnabled: false }));

/** Only notes the colour. joined() paints it, so that no piece is copied twice. */
const dye = (g: THREE.BufferGeometry, colour: number) => { g.userData.tint = colour; return g; };
/** The kit's prism, but quicker for the outlines without a dent, which are nearly all of them here. */
function prism(ring: P2[], y0: number, y1: number, colour: number, top: P2[] = ring): THREE.BufferGeometry {
  const n = ring.length; let around = 0, left = 0, right = 0;
  for (const p of [ring, top]) for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], c = p[(i + 2) % n], bend = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (bend > 1e-9) left++; else if (bend < -1e-9) right++; if (p === ring) around += a[0] * b[1] - b[0] * a[1];
  }
  if (left && right) return anyPrism(ring, y0, y1, colour, top);
  const P = new Float32Array((n * 2 + (n - 2) * 2) * 9), N = new Float32Array(P.length), flip = around > 0; let i = 0;
  const put = (a: P2, ay: number, b: P2, by: number, c: P2, cy: number) => {
    if (flip) { const q = b, qy = by; b = c; by = cy; c = q; cy = qy; }
    const ux = b[0] - a[0], uy = by - ay, uz = b[1] - a[1], vx = c[0] - a[0], vy = cy - ay, vz = c[1] - a[1], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    P[i] = a[0]; P[i + 1] = ay; P[i + 2] = a[1]; P[i + 3] = b[0]; P[i + 4] = by; P[i + 5] = b[1]; P[i + 6] = c[0]; P[i + 7] = cy; P[i + 8] = c[1];
    for (let k = 0; k < 9; k += 3) { N[i + k] = x * s; N[i + k + 1] = y * s; N[i + k + 2] = z * s; } i += 9;
  };
  for (let k = 0; k < n; k++) { const j = (k + 1) % n; put(ring[k], y0, ring[j], y0, top[j], y1); put(ring[k], y0, top[j], y1, top[k], y1); }
  for (let k = 1; k + 1 < n; k++) { put(ring[0], y0, ring[k + 1], y0, ring[k], y0); put(top[0], y1, top[k], y1, top[k + 1], y1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return dye(g, colour);
}
/** One pass over all the small pieces, and then a block of finished ones. Much quicker than merging hundreds of them. */
function joined(parts: Parts, block: ArrayLike<number>[] = [], length = 0): THREE.BufferGeometry {
  const size = parts.reduce((n, g) => n + (g.index?.count ?? g.attributes.position.count) * 3, 0), whole = new THREE.BufferGeometry(), paint = new THREE.Color();
  ['position', 'normal', 'color'].forEach((k, j) => {
    const out = new Float32Array(size + length); let at = 0;
    for (const g of parts) {
      const from = g.attributes[k]?.array, index = g.index?.array, end = at + (index?.length ?? g.attributes.position.count) * 3;
      if (j === 2 && g.userData.tint !== undefined) { const { r, g: green, b } = paint.setHex(g.userData.tint); for (; at < end; at += 3) { out[at] = r; out[at + 1] = green; out[at + 2] = b; } }
      else if (index) for (let q = 0; q < index.length; q++) { const v = index[q] * 3; out[at++] = from[v]; out[at++] = from[v + 1]; out[at++] = from[v + 2]; }
      else { out.set(from, at); at = end; }
    }
    if (length) out.set((block[j] as Float32Array).subarray(0, length), at);
    whole.setAttribute(k, new THREE.BufferAttribute(out, 3));
  });
  return whole;
}
const made = (parts: Parts, what: Made) => finish([joined(parts)], what);
/** Big buffers wait here for the next model, as making them takes longer than filling them. */
const spare: Float32Array<ArrayBuffer>[][] = [];
class Work {
  private a: Float32Array<ArrayBuffer>[] = []; private i = 0; private done?: Parts;
  private x = 0; private z = 0; private cs = 1; private sn = 0; private rgb = new THREE.Color();
  readonly more: Parts = [];
  at(x: number, z: number, turn = 0) { this.x = x; this.z = z; this.cs = Math.cos(turn); this.sn = Math.sin(turn); }
  put({ p, n }: Tpl, colour: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const m = p.length, { cs, sn } = this; this.rgb.setHex(colour);
    if (!this.a.length) this.a = spare.pop() ?? [0, 1, 2].map(() => new Float32Array(1 << 17));
    while (this.i + m > this.a[0].length) this.a = this.a.map((o) => { const b = new Float32Array(o.length * 2); b.set(o); return b; });
    const [P, N, C] = this.a, { r, g, b } = this.rgb;
    for (let j = 0, i = this.i; j < m; j += 3, i += 3) {
      const u = x + p[j] * w, v = z + p[j + 2] * d, q = n[j] / w, s = n[j + 1] / h, e = n[j + 2] / d, l = Math.sqrt(q * q + s * s + e * e) || 1;
      P[i] = this.x + u * cs - v * sn; P[i + 1] = y + p[j + 1] * h; P[i + 2] = this.z + u * sn + v * cs;
      N[i] = (q * cs - e * sn) / l; N[i + 1] = s / l; N[i + 2] = (q * sn + e * cs) / l; C[i] = r; C[i + 1] = g; C[i + 2] = b;
    }
    this.i += m;
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number) { this.put(BLOCK, c, x, y + h / 2, z, w, h, d); }
  /** Call it once everything is in place. */
  parts() {
    if (this.done || (!this.i && !this.more.length)) return this.done ?? this.more;
    const whole = joined(this.more, this.a, this.i);
    if (this.a.length) { if (!spare.length) spare.push(this.a); this.a = []; }
    return this.done = [whole];
  }
}
const DARK = 0x2b2f33;
/** Domes that swell out above their foot. */
const BULB: P2[] = [[0.98, 0], [1.09, 0.14], [1.13, 0.32], [1.04, 0.54], [0.8, 0.76], [0.42, 0.93], [0.04, 1]];
interface Row { trim: number; round?: boolean; /** Glazing bars. */ bars?: boolean; /** Posts between the openings, as in a loggia. */ posts?: number; pane?: number; sill?: boolean; thin?: boolean; deep?: number }
/** A building in the making: stone, roofs, and windows, some of them lit at night. */
class Site {
  stone = new Work(); roof = new Work(); dark = new Work(); lit = new Work(); private n = 0;
  face(x: number, z: number, turn = 0) { for (const w of [this.stone, this.roof, this.dark, this.lit]) w.at(x, z, turn); return this; }
  /** Goes round an outline. Skip the edges that nobody sees. */
  round(ring: P2[], each: (length: number, edge: number) => void, only?: number[]) {
    const turn = ring.reduce((a, [x, z], i) => { const [u, v] = ring[(i + 1) % ring.length]; return a + x * v - u * z; }, 0) > 0 ? 1 : -1;
    ring.forEach(([x, z], i) => {
      if (only && !only.includes(i)) return;
      const [u, v] = ring[(i + 1) % ring.length], l = Math.hypot(u - x, v - z), nx = (v - z) * turn / l, nz = -(u - x) * turn / l;
      this.face((x + u) / 2, (z + v) / 2, Math.atan2(nx, -nz)); each(l, i);
    });
    return this.face(0, 0);
  }
  arch(x: number, y: number, w: number, h: number, o: Row) {
    const k = o.round ? 1 : 0, deep = o.deep ?? 0.3;
    (this.n++ % 5 < 2 ? this.lit : this.dark).put(PANE[k], o.pane ?? DARK, x, y, -0.05, w, h, 1);
    this.stone.put((o.thin ? THIN : HOOD)[k], o.trim, x, y, 0, w, h, deep);
    if (o.bars) { this.stone.put(RELIEF, o.trim, x, y + h * 0.46, -0.1, 0.13, h * 0.92, 0.12); this.stone.put(SILL, o.trim, x, y + h * 0.6, -0.1, w, 0.13, 0.12); }
    if (o.sill !== false) this.stone.put(SILL, o.trim, x, y - 0.12, -0.15, w * 1.3, 0.25, 0.35);
  }
  /** n openings along a wall of this length. */
  row(length: number, y: number, n: number, w: number, h: number, o: Row) {
    for (let i = 0; i < n; i++) this.arch(((i + 0.5) / n - 0.5) * length, y, w, h, o);
    if (o.posts) for (let i = 0; i <= n; i++) this.stone.put(RELIEF, o.posts, (i / n - 0.5) * length * 0.995, y + h * 0.33, -0.16, 0.34, h * 0.66, 0.34);
  }
  /** A ledge, and little brackets under it. */
  ledge(length: number, y: number, h: number, out: number, c: number, brackets = 0) {
    this.stone.box(c, 0, y, -out / 2, length + out * 2, h, out);
    for (let i = 0; i < brackets; i++) this.stone.put(RELIEF, c, ((i + 0.5) / brackets - 0.5) * length, y - 0.3, -out * 0.35, 0.3, 0.6, out * 0.7);
  }
  rail(length: number, y: number, c: number, h = 1.1) {
    this.stone.box(c, 0, y + h - 0.2, -0.2, length, 0.2, 0.3);
    const n = Math.max(2, Math.round(length / 1.1)); for (let i = 0; i <= n; i++) this.stone.box(c, (i / n - 0.5) * length, y, -0.2, 0.2, h - 0.2, 0.18);
  }
  rose(x: number, y: number, r: number, c: number, pane = DARK) { this.dark.put(DISC, pane, x, y, -0.07, r, r, 1); this.stone.put(RING, c, x, y, -0.14, r, r, 1); for (let i = 0; i < 4; i++) this.stone.box(c, x, y - 0.06, -0.12, i % 2 ? 0.14 : r * 2, i % 2 ? 0.12 : 0.12, 0.08); this.stone.box(c, x, y - r, -0.12, 0.14, r * 2, 0.08); }
  /** A slender pointed turret with a stone cap. */
  pin(x: number, z: number, r: number, y0: number, y1: number, tip: number, c: number, cap = c, n = 8) {
    const g = this.stone.more; g.push(prism(ngon(r, n, Math.PI / n, x, z), y0, y1, c), prism(ngon(r * 1.3, n, Math.PI / n, x, z), y1 - 0.3, y1 + 0.15, cap), prism(ngon(r * 1.1, n, Math.PI / n, x, z), y1 + 0.15, tip - 0.6, cap, ngon(0.06, n, Math.PI / n, x, z)));
    g.push(dye(rod(0.07, 0.03, 1.1, x, tip - 0.7, z, 5), cap), dye(new THREE.SphereGeometry(0.2, 6, 4).translate(x, tip - 0.35, z), cap));
  }
  /** line: radius and height from the foot of the dome, as shares of r and h. */
  dome(x: number, z: number, r: number, y: number, h: number, c: number, o: { n?: number; line?: P2[]; ribs?: number; finial?: number; into?: Work } = {}) {
    const line = o.line ?? [[1, 0], [1.05, 0.12], [1.02, 0.32], [0.88, 0.56], [0.62, 0.78], [0.3, 0.94], [0.04, 1]], n = o.n ?? 20, g = (o.into ?? this.stone).more;
    g.push(lathe(line.map(([a, b]): P2 => [a * r, y + b * h]), c, n, Math.PI / n).translate(x, 0, z));
    if (o.ribs) for (let i = 0; i < o.ribs; i++) { const a = Math.PI * 2 * i / o.ribs + Math.PI / o.ribs; for (let j = 0; j + 1 < line.length; j++) g.push(dye(bar([x + Math.cos(a) * line[j][0] * r, y + line[j][1] * h, z + Math.sin(a) * line[j][0] * r], [x + Math.cos(a) * line[j + 1][0] * r, y + line[j + 1][1] * h, z + Math.sin(a) * line[j + 1][0] * r], r * 0.035, r * 0.03, 4), 0xc9b88f)); }
    const f = o.finial ?? h * 0.4; g.push(dye(rod(r * 0.1, 0.03, f, x, y + h - 0.1, z, 6), c), dye(new THREE.SphereGeometry(Math.max(0.16, r * 0.1), 8, 5).translate(x, y + h + f * 0.35, z), c));
  }
  build(stone: Made = 'stone', roof: Made = 'tiles', glow = 0xffb45e) {
    const parts: THREE.Object3D[] = [finish(this.stone.parts(), stone)];
    if (this.roof.parts().length) parts.push(finish(this.roof.parts(), roof));
    if (this.dark.parts().length) parts.push(finish(this.dark.parts(), 'paint'));
    if (this.lit.parts().length) parts.push(lights(this.lit.parts(), glow));
    return group(...parts);
  }
}
const glow = (colour: number, power = 0.7, reach = 45, windows = 0.7): Landmark['move'] => (o, _t, night) => { flood(o, night, colour, power, reach); shine(o, night, windows); };

/** The railway terminus of 1888. Two wings reach out to the street, and the ribbed dome with the figure of Progress stands between them. */
function terminus() {
  const s = new Site(), wall = 0xa07c57, pale = 0xcbb893, grey = 0x8d8168, tile = 0xa85f48, lead = 0x6c6757, pane = 0x30343a, o: Row = { trim: pale, pane };
  const g = s.stone.more, r = s.roof.more;
  g.push(prism(rect(104.6, 40.4, 0, 17), -2, 22, wall), prism(rect(13.4, 13, 0, -6.4), -2, 24, wall), prism(rect(104.9, 40.7, 0, 17), -2, 1.2, grey));
  r.push(prism(rect(105, 41, 0, 17), 22.6, 28.2, tile, rect(92, 6, 0, 17)));
  // The front between the wings: an arcade, two loggias and a row of small arches under the eaves.
  for (const k of [-1, 1]) {
    s.face(k * 16.4, -3.4); const l = 19.4;
    s.row(l, 1.2, 5, 2.7, 5, { ...o, posts: grey, sill: false }); s.ledge(l, 7.1, 0.4, 0.5, pale, 14);
    s.row(l, 8.4, 10, 1.4, 3.6, { ...o, posts: pale, sill: false }); s.rail(l, 7.5, pale, 0.9); s.ledge(l, 13, 0.35, 0.45, pale);
    s.row(l, 14, 10, 1.4, 3.4, { ...o, posts: pale, sill: false }); s.rail(l, 13.3, pale, 0.9); s.ledge(l, 18.2, 0.3, 0.4, grey);
    s.row(l, 19, 14, 0.85, 2, { ...o, sill: false }); s.ledge(l, 22, 0.6, 0.8, pale, 18);
    for (const u of [-5.5, 0, 5.5]) { s.roof.put(GABLE, tile, u, 24.3, 1.2, 2.8, 2.2, 4); s.stone.put(GABLE, pale, u, 24.2, 0.9, 2.6, 2.2, 0.4); s.stone.box(wall, u, 22.6, 1.8, 2.3, 1.7, 1.6); s.dark.put(PANE[0], pane, u, 22.9, 0.9, 1, 1.7, 1); }
    // The round towers in the corners, each with a dome of its own.
    const x = k * 27.6, z = -5.2;
    g.push(prism(ngon(4.1, 12, 0, x, z), -2, 28.6, wall)); for (const y of [7.1, 13, 18.4, 22.4, 28]) g.push(prism(ngon(4.5, 12, 0, x, z), y, y + 0.5, pale));
    s.round(ngon(4.1, 12, 0, x, z), () => { for (const y of [8.4, 14, 23.8]) s.arch(0, y, 1.1, 3.2, { ...o, sill: false }); });
    s.dome(x, z, 4, 28.5, 4.8, lead, { n: 12, finial: 3.2 });
  }
  // The middle, with the clock in its gable.
  s.face(0, -12.9);
  s.row(13, 1, 3, 2.6, 5.2, { ...o, posts: grey, sill: false }); s.ledge(13.4, 7.1, 0.5, 0.6, pale, 10); s.row(12.4, 8.4, 3, 2.6, 4, { ...o, bars: true }); s.rail(13, 7.6, pale, 0.9);
  s.ledge(13.4, 13.2, 0.4, 0.5, pale); s.row(11.6, 14.4, 5, 1.5, 3.8, { ...o, bars: true }); s.ledge(13.4, 19, 0.5, 0.6, pale, 12);
  s.stone.put(GABLE, wall, 0, 23.6, 0, 13, 7.2, 5); for (const k of [-1, 1]) g.push(dye(bar([k * 6.7, 23.7, -13.2], [0, 31, -13.2], 0.35, 0.35, 4), pale));
  g.push(dye(rod(0.9, 0.7, 1.4, 0, 30.6, -13, 8), pale), dye(rod(0.5, 0.2, 2.2, 0, 32, -13, 6), grey));
  s.stone.put(DISC, 0xefe6cf, 0, 24.2, -0.32, 1.9, 1.9, 1); s.stone.put(RING, pale, 0, 24.2, -0.36, 1.9, 1.9, 1); s.dark.box(0x16181a, 0.0, 24.2, -0.42, 0.16, 1.5, 0.06); s.dark.box(0x16181a, 0.5, 24.1, -0.42, 1, 0.18, 0.06);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; s.dark.box(0x16181a, Math.sin(a) * 1.6, 24.2 + Math.cos(a) * 1.6 - 0.13, -0.4, 0.13, 0.26, 0.05); }
  for (const x of [-6.7, 6.7]) { s.face(0, 0).pin(x, -12.8, 1.25, 0, 29.4, 34, wall, pale); for (const y of [7, 13.2, 19, 25]) g.push(prism(ngon(1.55, 8, 0, x, -12.8), y, y + 0.4, pale)); s.round(ngon(1.25, 8, Math.PI / 8, x, -12.8), () => { s.arch(0, 26, 0.5, 2.6, { ...o, sill: false }); }); }
  // The octagon under the dome: tall windows, gablets, turrets at the corners and long stone gargoyles.
  const cz = -4.6, drum = ngon(6.6, 8, Math.PI / 8, 0, cz);
  g.push(prism(rect(13.4, 14, 0, cz), 22, 27, wall), prism(drum, 26, 39, wall), prism(ngon(7.1, 8, Math.PI / 8, 0, cz), 27, 27.6, pale), prism(ngon(7.2, 8, Math.PI / 8, 0, cz), 38.4, 39.2, pale));
  s.round(drum, (l) => { s.arch(0, 28.4, 2.5, 8.2, { ...o, bars: true, deep: 0.5 }); s.stone.put(GABLE, pale, 0, 37.4, -0.6, l * 0.72, 4, 0.7); s.rose(0, 38.6, 0.5, wall); });
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + i * Math.PI / 4, x = Math.cos(a) * 7, z = cz + Math.sin(a) * 7;
    s.face(0, 0).pin(x, z, 0.62, 25, 39.6, 43, pale, grey, 6); g.push(dye(bar([x, 38.4, z], [x + Math.cos(a) * 2.4, 38.7, z + Math.sin(a) * 2.4], 0.26, 0.14, 4), grey));
  }
  s.dome(0, cz, 6.2, 39, 6.2, 0x8f8160, { n: 8, ribs: 8, finial: 0.1, line: [[1, 0], [1, 0.16], [0.93, 0.42], [0.77, 0.66], [0.52, 0.86], [0.24, 0.98], [0.1, 1]] });
  g.push(prism(ngon(1.1, 8, 0, 0, cz), 44.8, 46.4, pale), dye(rod(0.62, 0.3, 2.9, 0, 46.4, cz, 8), pale), dye(new THREE.SphereGeometry(0.34, 8, 6).translate(0, 49.6, cz), pale), dye(bar([0.25, 48.8, cz], [0.95, 50.9, cz], 0.16, 0.1, 5), pale), dye(bar([-0.25, 48.8, cz], [-0.8, 47.7, cz], 0.15, 0.1, 5), pale));
  // The wings.
  for (const k of [-1, 1]) {
    const x0 = 26.2, x1 = 52.3, mid = k * (x0 + x1) / 2, ringOf = rect(26.1, 33.8, mid, -20.1);
    g.push(prism(ringOf, -2, 23.4, wall), prism(rect(26.4, 34, mid, -20.1), -2, 1.2, grey));
    r.push(prism(rect(17.6, 32, k * 43.4, -20), 23.8, 31, tile, rect(0.3, 32, k * 43.4, -20)), prism(rect(9.4, 24, k * 30.6, -16), 23.8, 27, tile, rect(1, 20, k * 30.6, -16)));
    s.round(ringOf, (l, i) => {
      if (i === 2) return;
      const front = i === 0, n = front ? 7 : 9;
      s.row(l, 1.2, front ? 5 : 7, 2.8, 5.2, { ...o, sill: false, posts: grey }); s.ledge(l, 7, 0.45, 0.6, pale, Math.round(l / 1.4));
      s.row(l, 8.5, n, 2, 4, { ...o, bars: true }); s.ledge(l, 13.8, 0.4, 0.5, pale); s.row(l, 15.2, n, 1.9, 3.9, { ...o, bars: true }); s.rail(l, 14.2, pale, 0.9); s.ledge(l, 20.4, 0.35, 0.45, grey);
      s.ledge(l, 23.2, 0.7, 0.9, pale, Math.round(l / 1.3)); s.rail(l, 23.9, pale, 0.9);
    });
    // The large gable over the street with its rose window and a figure on top.
    s.face(k * 43.4, -37); s.stone.put(GABLE, wall, 0, 23.4, -0.05, 17.4, 9.4, 1.4); s.rose(0, 26.6, 1.7, pale);
    for (const e of [-1, 1]) for (let i = 0; i < 8; i++) { const t = (i + 0.5) / 8; s.stone.box(pale, e * 8.8 * (1 - t), 23.6 + 9.3 * t, 0.4, 0.5, 0.8, 1); }
    s.stone.box(pale, 0, 32.4, 0.5, 1.6, 1.2, 1.4); s.stone.box(grey, 0, 33.6, 0.5, 1.7, 1.1, 0.8); s.stone.box(grey, 0.4, 34.6, 0.5, 0.7, 0.8, 0.7); s.row(9, 20.9, 4, 1, 1.8, { ...o, sill: false });
    // The square tower at the inner corner.
    const tx = k * 30.4, tz = -32.8, sq = rect(8.8, 8.8, tx, tz);
    g.push(prism(sq, 20, 27.4, wall), prism(rect(9.6, 9.6, tx, tz), 27.2, 27.9, pale), prism(ngon(3, 8, Math.PI / 8, tx, tz), 27.6, 30, wall), prism(ngon(3.3, 8, Math.PI / 8, tx, tz), 29.8, 36.4, 0xb09a6c, ngon(0.12, 8, Math.PI / 8, tx, tz)), dye(rod(0.12, 0.04, 3, tx, 36.2, tz, 5), grey));
    for (const y of [31.2, 32.7, 34.2]) { const q = 3.3 * (36.4 - y) / 6.6 + 0.1; g.push(prism(ngon(q, 8, Math.PI / 8, tx, tz), y, y + 0.25, grey)); }
    s.round(sq, (l) => { s.arch(0, 21.4, 2.8, 4.8, { ...o, bars: true, deep: 0.4 }); s.rail(l, 27.8, pale, 0.9); });
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.face(0, 0).pin(tx + a * 4.3, tz + b * 4.3, 0.75, 19, 29, 32.6, wall, grey);
    for (const x of [k * 34.9, k * 52.2]) { s.face(0, 0).pin(x, -36.9, 0.6, 0, 25, 28, pale, grey, 6); }
    // The small gable towards the court.
    s.face(k * 26.2, -20, -k * Math.PI / 2); s.stone.put(GABLE, wall, 0, 23.4, -0.05, 7.4, 5.6, 1.2); s.rose(0, 25.2, 0.8, pale); for (const u of [-3.6, 3.6]) s.stone.box(pale, u, 20.5, -0.2, 0.7, 5, 0.7);
  }
  // The garden wall and gate piers before the court.
  for (let i = -5; i <= 5; i++) if (i) { g.push(...[prism(rect(0.7, 0.7, i * 4.7, -36.6), -0.5, 2, pale), prism(rect(1, 1, i * 4.7, -36.6), 2, 2.5, grey)]); }
  // The driveway on one side stays open.
  s.face(0, 0); for (const k of [-1, 1]) for (let i = k > 0 ? 10 : 0; i < 42; i++) s.dark.box(0x1f2524, k * (5 + i * 0.46), 0, -36.6, 0.05, 1.7, 0.05);
  for (const k of [-1, 1]) s.dark.box(0x1f2524, k > 0 ? 16.8 : -14.6, 1.4, -36.6, k > 0 ? 14.6 : 19, 0.08, 0.08);
  return s.build();
}

/** The municipal corporation, 1893. Two fronts meet at the crossing under a tower 71.5 m high. */
function corporation() {
  const s = new Site(), wall = 0xa2825d, pale = 0xd6c8a6, grey = 0x8a7c62, dome = 0xa39a83, tile = 0x8d5a48, pane = 0x33363a, o: Row = { trim: pale, pane };
  const g = s.stone.more, r = s.roof.more;
  // From the map, in the model's frame. The court behind stays open.
  const east: P2[] = [[-6.4, -35.7], [-19.6, -38.7], [-47.3, 25.6], [-16.7, 39.6], [-11.4, 27.8], [-20.3, 23.8], [-5.8, -19.3]], west: P2[] = [[-5.8, -19.3], [6.7, -18], [16.2, 4.8], [-1.9, 14.8], [8.6, 39.6], [18.7, 35], [29.7, 29.8], [47.3, 21.7], [19.5, -38.4], [7.9, -33.4], [-6.4, -35.7]];
  for (const ringOf of [east, west]) {
    g.push(prism(ringOf, -2, 22.5, wall), prism(ringOf.map(([x, z]): P2 => [x * 1.004, z * 1.004]), -2, 1.3, grey));
    r.push(prism(ringOf, 22.9, 27, tile, ringOf.map(([x, z]): P2 => { const n = ringOf.length, cx = ringOf.reduce((a, p) => a + p[0], 0) / n, cz = ringOf.reduce((a, p) => a + p[1], 0) / n; return [x + (cx - x) * 0.26, z + (cz - z) * 0.26]; })));
    s.round(ringOf, (l) => {
      if (l < 9) return;
      const n = Math.round(l / 3.6);
      s.row(l, 1.4, n, 2.2, 4.6, { ...o, posts: grey, sill: false }); s.ledge(l, 6.9, 0.45, 0.6, pale, n * 2); s.row(l, 8.3, n, 1.8, 4, { ...o, bars: true }); s.ledge(l, 13.3, 0.4, 0.5, pale);
      s.row(l, 14.6, n, 1.8, 4, { ...o, bars: true, thin: true }); s.ledge(l, 19.3, 0.35, 0.4, grey); s.ledge(l, 22.3, 0.7, 0.9, pale, n * 2);
      for (let i = 0; i < n * 2; i++) s.arch(((i + 0.5) / n / 2 - 0.5) * l, 19.9, 0.8, 1.7, { ...o, sill: false, thin: true });
      for (let i = 1; i < n / 4; i++) { s.stone.put(GABLE, wall, (i / Math.ceil(n / 4) - 0.5) * l, 22.8, -0.3, 6, 4.6, 1.2); s.rose((i / Math.ceil(n / 4) - 0.5) * l, 24.2, 0.6, pale); }
    });
  }
  // The front: two corner towers with domes of their own, and the gable between them.
  g.push(prism(rect(26, 18, 0, -30), -2, 25, wall), prism(rect(20, 6, 0, -38), -2, 19, wall));
  s.face(0, -41.1); s.row(12, 0.6, 3, 3.1, 5.4, { ...o, posts: grey, sill: false, deep: 0.6 }); for (const u of [-8, 8]) s.arch(u, 1, 2.2, 5, { ...o, bars: true });
  s.ledge(20, 7, 0.5, 0.7, pale, 14); s.row(17, 8.6, 8, 1.35, 3.4, { ...o, posts: pale }); s.ledge(20, 13.2, 0.5, 0.8, pale, 14); s.rail(20, 13.6, pale, 1.2);
  s.stone.put(GABLE, wall, 0, 19, 0.2, 19, 10, 1.5); s.row(5, 16, 3, 1.4, 4.4, { ...o, posts: pale }); s.rose(0, 24.2, 1.25, pale, 0x8a8576);
  for (const k of [-1, 1]) g.push(dye(bar([k * 9.6, 19, -41.2], [0, 29.2, -41.2], 0.34, 0.34, 4), pale)); g.push(dye(rod(0.7, 0.55, 1.2, 0, 29, -41, 6), pale), dye(rod(0.5, 0.25, 2.3, 0, 30.2, -41, 6), grey), dye(bar([0.3, 32, -41], [0.8, 33.6, -41], 0.14, 0.08, 4), grey));
  for (const k of [-1, 1]) {
    const x = k * 16.4, z = -36, sq = rect(11, 11, x, z);
    g.push(prism(sq, -2, 30.4, wall), prism(rect(11.2, 11.2, x, z), -2, 1.4, grey), prism(rect(12, 12, x, z), 29.6, 30.4, pale));
    s.round(sq, (l) => { for (const [y, n, w, h] of [[1.4, 2, 2.2, 4.6], [8.3, 2, 2.1, 4], [14.6, 2, 2.1, 4], [21.2, 2, 2.1, 5]]) { s.row(l * 0.8, y, n, w, h, { ...o, bars: true }); s.ledge(l, y - 1, 0.35, 0.45, pale); } s.row(l * 0.9, 27.4, 7, 0.8, 1.6, { ...o, sill: false }); s.rail(l, 30.3, pale, 1); });
    g.push(prism(ngon(4.7, 8, Math.PI / 8, x, z), 30.4, 32.6, pale)); s.dome(x, z, 4.5, 32.4, 7.6, dome, { n: 16, finial: 4.2, line: BULB });
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.face(0, 0).pin(x + a * 5.3, z + b * 5.3, 0.8, 0, 31.8, 34.6, wall, dome);
  }
  // The great tower.
  const tz = -28.6, sq = rect(16.6, 16.6, 0, tz);
  g.push(prism(sq, 20, 51, wall), prism(rect(17.8, 17.8, 0, tz), 50.4, 51.3, pale));
  s.round(sq, (l) => {
    for (const [y, h] of [[31.6, 4], [36.4, 4], [41, 3.2], [45.4, 4]]) { s.row(l * 0.72, y, 3, 1, h, { ...o }); s.row(l * 0.72 , y, 3, 2.7, h * 1.15, { trim: pale, pane, sill: false, deep: 0.12 }); s.ledge(l, y - 0.9, 0.35, 0.35, pale); }
    s.ledge(l, 50.2, 0.9, 1, pale, 12); s.rail(l, 51.2, pale, 1.2);
  });
  const oct = ngon(6.9, 8, Math.PI / 8, 0, tz);
  g.push(prism(oct, 51, 60, wall), prism(ngon(7.6, 8, Math.PI / 8, 0, tz), 59, 60.2, pale)); s.round(oct, () => { s.arch(0, 52.2, 2.7, 6.2, { ...o, bars: true, deep: 0.5 }); });
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = a * 7.9, z = tz + b * 7.9; g.push(prism(ngon(1.7, 8, Math.PI / 8, x, z), 18, 55.6, wall)); for (const y of [30.5, 35.5, 40.1, 44.5, 50.4, 55.2]) g.push(prism(ngon(2, 8, Math.PI / 8, x, z), y, y + 0.4, pale)); s.dome(x, z, 1.75, 55.6, 2.6, dome, { n: 10, finial: 1.8 }); s.round(ngon(1.7, 8, Math.PI / 8, x, z), () => s.arch(0, 52, 0.6, 2.6, { ...o, sill: false })); }
  s.dome(0, tz, 6.5, 59.8, 10.8, dome, { n: 24, finial: 4, line: BULB }); s.face(0, tz); s.stone.box(0x3a3a38, 0, 73, 0, 1.6, 0.14, 0.14);
  return s.build();
}

/** The university: the clock tower over the Oval, the library behind it, and the hall with its rose window. */
function rajabai() {
  const s = new Site(), wall = 0xb0935f, pale = 0xd8caa2, grey = 0x8e8468, tile = 0x8f6150, o: Row = { trim: pale };
  const g = s.stone.more, r = s.roof.more, sq = rect(10.2, 10.2);
  g.push(prism(rect(12.6, 12.6), -2, 17, wall), prism(sq, 17, 68, wall, rect(9.4, 9.4)), prism(rect(13, 13), -2, 1.4, grey), prism(rect(13.4, 13.4), 16.4, 17.3, pale));
  s.round(rect(12.6, 12.6), (l) => { s.arch(0, 0.2, 5, 9.6, { ...o, sill: false, deep: 0.7 }); s.ledge(l, 11.2, 0.4, 0.4, pale); s.row(l * 0.8, 12, 3, 1.5, 3.4, o); s.rail(l, 17.3, pale, 1.3); });
  s.round(sq, (l, i) => {
    for (const [y, h, n] of [[20, 5, 2], [28, 5, 2], [36, 5, 2], [44.4, 11, 2]]) { s.row(l * 0.62, y, n, 1.9, h, { ...o, bars: true, deep: 0.4 }); s.ledge(l, y - 1.4, 0.4, 0.4, pale, 8); }
    s.ledge(l, 57.4, 0.6, 0.8, pale, 9);
    // A clock on every side.
    s.stone.put(RING, pale, 0, 62.2, -0.35, 2.5, 2.5, 1); s.lit.put(DISC, 0xf1ead6, 0, 62.2, -0.3, 2.5, 2.5, 1);
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; s.dark.box(0x15171a, Math.sin(a) * 2.05, 62.05 + Math.cos(a) * 2.05, -0.36, 0.16, 0.34, 0.05); }
    s.dark.box(0x15171a, 0, 62.2, -0.4, 0.2, 1.9, 0.05); s.dark.box(0x15171a, -0.6, 62.1, -0.4, 1.3, 0.22, 0.05);
    s.stone.put(GABLE, pale, 0, 65.4, -0.5, 7, 3.4, 0.6); s.ledge(l, 67.6, 0.8, 0.8, pale, 9); s.rail(l * 0.94, 68.2, pale, 1.1); void i;
  });
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = a * 4.8, z = b * 4.8; g.push(prism(ngon(1.35, 8, Math.PI / 8, x, z), 10, 69, wall)); s.pin(x, z, 1.1, 66, 70.4, 74, wall, pale); s.pin(a * 6.2, b * 6.2, 0.9, 0, 18.6, 22, wall, pale, 6);
    for (const y of [18.6, 26.6, 34.6, 43, 57.4, 67.4]) g.push(prism(ngon(1.65, 8, Math.PI / 8, x, z), y, y + 0.4, pale));
  }
  const oct = ngon(4, 8, Math.PI / 8); g.push(prism(oct, 68, 77, wall), prism(ngon(4.6, 8, Math.PI / 8), 76.6, 77.4, pale), prism(ngon(3.9, 8, Math.PI / 8), 77.4, 83.6, grey, ngon(0.1, 8, Math.PI / 8)), dye(rod(0.12, 0.04, 1.8, 0, 83.2, 0, 5), pale));
  s.round(oct, () => { s.arch(0, 69.6, 1.9, 6, { ...o, sill: false }); s.stone.put(GABLE, pale, 0, 76, -0.3, 2.8, 3, 0.6); }); s.face(0, 0);
  for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; s.pin(Math.cos(a) * 4.3, Math.sin(a) * 4.3, 0.36, 68, 77.2, 79.6, pale, pale, 5); }
  // The library: a cloister of wide arches, and a loggia above.
  const lib = rect(47.4, 22, 7.2, 17.6); g.push(prism(lib, -2, 14.6, wall), prism(rect(47.8, 22.4, 7.2, 17.6), -2, 1, grey)); r.push(prism(rect(48, 22.6, 7.2, 17.6), 15.6, 21, tile, rect(38, 0.6, 7.2, 17.6)));
  s.round(lib, (l) => { const n = Math.round(l / 5.4); s.row(l, 1, n, 4, 5.6, { ...o, sill: false, posts: pale, deep: 0.5 }); s.ledge(l, 7.3, 0.4, 0.5, pale, n * 3); s.row(l, 8.2, n * 3, 1.2, 4, { ...o, sill: false, posts: pale }); s.rail(l, 7.7, pale, 0.9); s.ledge(l, 13.2, 0.5, 0.6, pale, n * 3); s.rail(l, 14.6, pale, 1.1); });
  for (const x of [-16.6, 31]) { const q = ngon(2.5, 10, 0, x, 6.8); g.push(prism(q, -2, 17.4, wall)); for (const y of [1, 4.2, 7.4, 10.6, 13.8, 17]) g.push(prism(ngon(2.8, 10, 0, x, 6.8), y, y + 0.35, pale)); s.round(q, () => { for (const y of [4.8, 8, 11.2, 14.3]) s.arch(0, y, 0.95, 2.3, { ...o, sill: false }); }); s.face(0, 0); g.push(prism(ngon(2.9, 10, 0, x, 6.8), 17.3, 24, grey, ngon(0.1, 10, 0, x, 6.8)), dye(rod(0.09, 0.04, 1.4, x, 23.8, 6.8, 5), pale)); }
  // The convocation hall ends in an apse; the large round window looks north.
  const hx = -82, hz = 17.8, hall: P2[] = [[-63.7, 7.6], [-101, 7.6], [-105, 9.2], [-108.4, 13], [-109.5, 17.8], [-108.4, 22.6], [-105, 26.4], [-101, 28], [-63.7, 28]];
  g.push(prism(hall, -2, 17, wall), prism(hall.map(([x, z]): P2 => [x * 1.003, z + (z - hz) * 0.02]), -2, 1.2, grey)); r.push(prism(hall, 17.4, 27.6, tile, hall.map(([x]): P2 => [Math.max(x, -101), hz])));
  s.round(hall, (l) => { if (l > 30) { s.row(l, 2.4, 7, 2.6, 4.2, { ...o, bars: true }); s.row(l, 8.4, 7, 2.4, 6.6, { ...o, bars: true, deep: 0.4 }); for (let i = 0; i <= 7; i++) s.stone.box(wall, (i / 7 - 0.5) * l, -1, -0.8, 1, 15, 1.6); } else if (l < 6) s.arch(0, 6, 1.8, 8, { ...o, bars: true }); s.ledge(l, 16.6, 0.6, 0.6, pale, Math.round(l / 1.6)); if (l > 6) s.rail(l, 17.2, pale, 1.1); });
  s.face(-63.6, hz, Math.PI / 2); s.stone.put(GABLE, wall, 0, 17, -0.2, 20.6, 11, 1); s.rose(0, 15, 3.3, pale); s.arch(0, 0.3, 3.4, 7, { ...o, sill: false, deep: 0.6 }); s.row(17, 2, 2, 2, 5, o); s.face(0, 0);
  for (const z of [7.4, 28.2]) { s.pin(-64, z, 1.7, 0, 22, 29.5, wall, grey); s.pin(-101, z, 1, 0, 18, 22, wall, pale); } void hx;
  return s.build();
}

/** The High Court of 1878 in dark basalt, with a tall hipped roof over the middle and an octagon on each side of it. */
function court() {
  const s = new Site(), wall = 0x857a6d, pale = 0xc9bda4, tile = 0x99604c, grey = 0x6a6259, o: Row = { trim: pale };
  const g = s.stone.more, r = s.roof.more;
  const blocks: [number, number, number, number, number][] = [[-31, 5, 40, 34, 21], [-62, 3, 24, 40, 23], [31, 5, 36, 36, 21], [62, 3, 26, 40, 23]];
  for (const [x, z, w, d, h] of blocks) {
    const q = rect(w, d, x, z); g.push(prism(q, -8, h, wall), prism(rect(w + 0.4, d + 0.4, x, z), -8, 1.4, grey)); r.push(prism(rect(w + 1.4, d + 1.4, x, z), h + 0.2, h + 7.6, tile, rect(w * 0.55, 1.2, x, z)));
    s.round(q, (l) => { const n = Math.round(l / 4.4); s.row(l, 1.4, n, 2.6, 4.4, { ...o, sill: false, posts: pale }); s.ledge(l, 6.7, 0.35, 0.4, pale); s.row(l, 7.8, n, 2.2, 4, { ...o, posts: pale, sill: false }); s.ledge(l, 12.8, 0.35, 0.4, pale); s.row(l, 14, n, 2.2, 3.8, { ...o, posts: pale, sill: false }); s.ledge(l, 18.8, 0.3, 0.35, pale); s.ledge(l, h, 0.6, 0.9, pale, n * 2); }, x > 0 === (Math.abs(x) > 40) ? [0, 1, 2] : [0, 2, 3]);
    s.face(0, 0); for (const k of [-1, 1]) { s.face(x + k * w * 0.24, z - d / 2 - 0.4); s.stone.put(GABLE, wall, 0, h + 0.4, 0, 5.6, 5, 2.4); s.arch(0, h + 0.7, 1.4, 2.6, { ...o, sill: false }); }
  }
  s.face(0, 0);
  const mid = rect(29, 32, 0, -6.4); g.push(prism(mid, -8, 34, wall), prism(rect(30, 33, 0, -6.4), 33.2, 34, pale)); r.push(prism(rect(30.4, 33.4, 0, -6.4), 34.2, 53, tile, rect(6, 9, 0, -6.4)), prism(rect(5.6, 8.6, 0, -6.4), 53, 56.4, 0x6b5148, rect(2.4, 5, 0, -6.4)));
  s.round(mid, (l) => { for (const [y, h, n] of [[1.4, 5.2, 5], [8.4, 4.6, 6], [14.8, 4.4, 6], [21, 4.4, 6], [27.2, 4.2, 8]]) { s.row(l * 0.86, y, n, l / n * 0.52, h, { ...o, bars: true }); s.ledge(l, y + h + 0.9, 0.35, 0.45, pale); } s.ledge(l, 33, 0.7, 1.2, pale, 16); for (const u of [-7, 0, 7]) { s.stone.put(GABLE, pale, u, 34.2, 0.6, 4.4, 5, 2); s.arch(u, 34.5, 1.4, 2.6, { ...o, sill: false }); } }); s.face(0, 0);
  g.push(prism(rect(10, 10, 0, -27), -8, 12.6, wall), prism(rect(10.8, 10.8, 0, -27), 12, 12.8, pale)); s.round(rect(10, 10, 0, -27), (l) => { s.arch(0, 0.2, 4.6, 8, { ...o, sill: false, deep: 0.6 }); s.rail(l, 12.8, pale, 1.1); }, [0, 1, 3]); s.face(0, 0);
  for (const x of [-15.2, 15.2]) { const q = ngon(3, 8, Math.PI / 8, x, -22.4); g.push(prism(q, -8, 36.6, wall), prism(ngon(3.4, 8, Math.PI / 8, x, -22.4), 36.6, 48, grey, ngon(0.12, 8, Math.PI / 8, x, -22.4)), dye(rod(0.1, 0.04, 2.2, x, 47.6, -22.4, 5), pale)); for (const y of [7, 13.6, 20, 26.4, 32.4, 36.2]) g.push(prism(ngon(3.35, 8, Math.PI / 8, x, -22.4), y, y + 0.45, pale)); s.round(q, () => { for (const y of [9, 15.4, 22, 28, 33.6]) s.arch(0, y, 0.9, 2.8, { ...o, sill: false }); }); s.face(0, 0); }
  for (const x of [-73.6, 74.4]) s.pin(x, -16.4, 2.2, -8, 26, 35, wall, grey);
  return s.build('stone', 'tiles');
}

/** The museum: basalt and yellow stone under a pale dome after that of Golconda Fort, set in a ring of small pavilions. */
function museum() {
  const s = new Site(), wall = 0x7e7763, pale = 0xcfb98a, dome = 0xc6c0b1, o: Row = { trim: pale };
  const g = s.stone.more; g.push(prism(rect(78, 19.2, 0, 0.3), -2, 14.6, wall), prism(rect(26, 40, 1.2, 2.6), -2, 20.4, wall), prism(rect(78.4, 19.6, 0, 0.3), -2, 1, 0x5f5a50));
  const wings = rect(78, 19.2, 0, 0.3), mid = rect(26, 40, 1.2, 2.6);
  s.round(wings, (l) => { const n = Math.round(l / 5.2); s.row(l, 1.4, n, 1.8, 3.4, { ...o, round: true }); s.row(l, 7, n, 3.2, 5, { ...o, bars: true, posts: pale }); s.ledge(l, 5.8, 0.35, 0.5, pale); s.ledge(l, 13.6, 0.35, 1.7, pale, n * 4); s.rail(l, 14.6, pale, 1.4); });
  s.round(mid, (l) => { if (l < 30) { s.arch(0, 6.8, 9, 11, { ...o, bars: true, deep: 0.8 }); for (const u of [-9, 9]) { s.arch(u, 8, 2, 4.4, { ...o, bars: true }); s.arch(u, 14, 1.8, 3.4, { ...o, bars: true }); s.arch(u, 1.4, 1.8, 3.6, o); } } else s.row(l, 14.8, 7, 2, 3.4, o); s.ledge(l, 19, 0.4, 2, pale, 18); s.rail(l, 20.4, pale, 1.5); }); s.face(0, 0);
  // A porch wide enough for a carriage.
  g.push(prism(rect(10.4, 9, -0.4, -22), -1, 6.2, wall), prism(rect(12.6, 11, -0.4, -22), 6, 6.5, pale)); s.round(rect(10.4, 9, -0.4, -22), () => s.arch(0, 0.1, 5.4, 5.2, { ...o, sill: false, deep: 0.4 }), [0, 1, 3]); s.face(0, 0);
  const pavilion = (x: number, z: number, y: number, k = 1) => { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.push(dye(rod(0.16 * k, 0.16 * k, 2 * k, x + Math.cos(a) * 0.95 * k, y, z + Math.sin(a) * 0.95 * k, 5), pale)); } g.push(prism(ngon(1.7 * k, 8, 0, x, z), y + 2 * k, y + 2.25 * k, pale), prism(ngon(1.25 * k, 8, 0, x, z), y - 0.1, y + 0.2, pale)); s.dome(x, z, 1.15 * k, y + 2.2 * k, 1.6 * k, pale, { n: 10, finial: 0.9 * k, line: BULB }); };
  for (const x of [-12, 14.4]) for (const z of [-17.4, 22.6]) { g.push(prism(ngon(2.3, 8, Math.PI / 8, x, z), -2, 21.8, wall), prism(ngon(2.7, 8, Math.PI / 8, x, z), 21.4, 22, pale)); pavilion(x, z, 22, 1.35); }
  for (const x of [-38.4, -25.5, 26, 38.4]) for (const z of [-9, 9.6]) { g.push(prism(ngon(1.5, 8, Math.PI / 8, x, z), -2, 15.8, wall)); pavilion(x, z, 15.9); }
  // The drum with its windows, the lotus petals, and the dome.
  const cx = 1.2, cz = 1.4, drum = ngon(9.4, 16, 0, cx, cz); g.push(prism(rect(23, 23, cx, cz), 20, 23, wall), prism(drum, 22.6, 28.4, wall), prism(ngon(10.1, 16, 0, cx, cz), 27.8, 28.5, pale));
  s.round(drum, () => s.arch(0, 23.8, 1.5, 3, { ...o, sill: false })); s.face(0, 0);
  for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, x = cx + Math.cos(a) * 9.5, z = cz + Math.sin(a) * 9.5; g.push(prism(ngon(1.05, 4, a, x, z), 28.4, 30.4, pale, ngon(0.1, 4, a, cx + Math.cos(a) * 9.9, cz + Math.sin(a) * 9.9))); }
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; pavilion(cx + Math.cos(a) * 12.4, cz + Math.sin(a) * 12.4, 23, 0.95); }
  s.dome(cx, cz, 9.1, 28.4, 10.4, dome, { n: 32, finial: 3, line: [[1, 0], [1.05, 0.14], [1.04, 0.34], [0.93, 0.58], [0.69, 0.8], [0.35, 0.95], [0.03, 1]] });
  return s.build();
}

/** The goddess of spring on three tiers of pale stone, in a round basin. */
function flora() {
  const s = new Site(), c = 0xd9d0bc, shade = 0xb7ad98, g = s.stone.more, water: Parts = [], iron: Parts = [];
  const wide = ngon(8.3, 32), P = Math.PI;
  for (let i = 0; i < 32; i++) { const a = wide[i], b = wide[(i + 1) % 32]; g.push(dye(bar([a[0], 0.32, a[1]], [b[0], 0.32, b[1]], 0.38, 0.38, 6), 0xcac3b4)); if (i % 2 === 0) iron.push(dye(rod(0.05, 0.05, 1.3, a[0], 0.4, a[1], 5), 0x2a3431)); iron.push(dye(bar([a[0], 1.62, a[1]], [b[0], 1.62, b[1]], 0.035, 0.035, 4), 0x2a3431), dye(bar([a[0], 1.05, a[1]], [b[0], 1.05, b[1]], 0.025, 0.025, 4), 0x2a3431)); }
  water.push(dye(new THREE.CircleGeometry(8.1, 32).rotateX(-P / 2).translate(0, 0.32, 0), 0x5f8486));
  g.push(prism(ngon(3.4, 8, P / 8), -0.6, 0.7, shade), prism(ngon(3.1, 8, P / 8), 0.7, 1.2, c));
  // Four arches with a figure at each corner.
  const core = rect(3.6, 3.6); g.push(prism(core, 1.2, 4.4, c), prism(rect(4.7, 4.7), 4.2, 4.5, c), prism(rect(4.3, 4.3), 4.5, 4.9, shade));
  s.round(core, () => { s.arch(0, 1.25, 1.5, 2.6, { trim: c, round: true, sill: false, deep: 0.35, pane: 0x5a564e }); s.stone.put(DISC, c, 0, 4.55, -0.62, 0.42, 0.42, 1); }); s.face(0, 0);
  const figure = (x: number, y: number, z: number, h: number) => g.push(dye(new THREE.LatheGeometry(([[0.2, 0], [0.24, 0.12], [0.15, 0.45], [0.12, 0.56], [0.2, 0.74], [0.17, 0.82], [0.05, 0.86]] as P2[]).map(([a, b]) => new THREE.Vector2(a * h, b * h)), 9).translate(x, y, z), c), dye(new THREE.SphereGeometry(0.078 * h, 8, 6).translate(x, y + h * 0.92, z), c), dye(bar([x - 0.17 * h, y + 0.75 * h, z], [x - 0.24 * h, y + 0.5 * h, z - 0.08 * h], 0.045 * h, 0.035 * h, 5), c), dye(bar([x + 0.17 * h, y + 0.75 * h, z], [x + 0.2 * h, y + 0.52 * h, z + 0.12 * h], 0.045 * h, 0.035 * h, 5), c));
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.push(prism(rect(1.1, 1.1, a * 2.3, b * 2.3), 0.7, 1.7, c), dye(new THREE.SphereGeometry(0.6, 9, 4, 0, P * 2, 0, P / 2).scale(1.2, 0.5, 1.2).rotateX(P).translate(a * 2, 5.1, b * 2), c)); figure(a * 2.3, 1.7, b * 2.3, 2); }
  g.push(lathe([[2.3, 4.8], [2.7, 5], [3.3, 5.35], [3.4, 5.55], [2, 5.55], [1.75, 5.7], [1.6, 6.5], [1.8, 6.7], [2.2, 6.95], [2.25, 7.1], [1.1, 7.1], [0.8, 7.5], [0.95, 8.1], [1.25, 8.3], [1.25, 8.42], [0.6, 8.42], [0.5, 8.7], [0.05, 8.7]], c, 20)); figure(0, 8.7, 0, 2.7);
  for (let i = 0; i < 8; i++) { const a = i * P / 4; g.push(dye(new THREE.SphereGeometry(0.62, 8, 4).scale(1, 0.55, 1).translate(Math.cos(a) * 3, 5.45, Math.sin(a) * 3), i % 2 ? shade : c), dye(new THREE.SphereGeometry(0.42, 8, 5).scale(1, 1.2, 1).translate(Math.cos(a) * 1.6, 6.15, Math.sin(a) * 1.6), i % 2 ? c : shade)); }
  const o = s.build(); o.add(made(water, 'glass'), made(iron, 'paint')); return o;
}

/** Bombay's town hall of 1833: eight Doric columns over thirty steps. */
function townhall() {
  const s = new Site(), white = 0xe4dfd2, shade = 0xcbc5b6, step = 0xaaa294, g = s.stone.more, r = s.roof.more, o: Row = { trim: white, round: true, pane: 0x4c4a44 };
  const ringOf: P2[] = [[-43.1, -20.4], [-42.8, 15.2], [43.1, 14.5], [42.7, -20.4]]; g.push(prism(ringOf, -2, 16.4, white), prism(rect(86.8, 36.4, 0, -2.8), 4.4, 4.9, shade), prism(rect(87.4, 36.8, 0, -2.8), 15.2, 16.1, white)); r.push(prism(rect(84, 33, 0, -2.8), 16.4, 18.4, 0xa39a8a, rect(70, 10, 0, -2.8)));
  for (const x of [-28.5, 28.5]) g.push(prism(ngon(6, 16, 0, x, 14.6), -2, 15.6, white));
  s.round(ringOf, (l) => { const n = Math.round(l / 5); for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * l; if (l > 80 && Math.abs(u) < 14) continue; s.stone.put(RELIEF, white, u, 9.1, -0.12, 2.2, 5.2, 0.24); s.dark.box(0x6b7168, u, 6.7, -0.26, 1.5, 4.4, 0.06); s.stone.put(SILL, shade, u, 11.9, -0.5, 2.8, 0.25, 1); s.arch(u, 0.9, 1.6, 2.4, { ...o, sill: false }); } s.rail(l, 16.4, white, 1); }); s.face(0, 0);
  for (const k of [-1, 1]) { const x = k * 36.6; g.push(prism(rect(12.6, 3, x, -21.4), -2, 15.4, white), prism(rect(13.4, 4, x, -21.4), 15.3, 16.2, white)); for (const u of [-4.8, -1.6, 1.6, 4.8]) column(g, x + u, -23.4, 4.8, 9, 0.62, white); g.push(prism(rect(13.2, 2.6, x, -23.4), -1, 4.8, shade), prism(rect(13.2, 2.6, x, -23.4), 13.8, 15.4, white)); }
  // The portico and the flight of steps down to the street.
  g.push(prism(rect(32, 7, 0, -23), -2, 4.9, shade), prism(rect(31, 6.4, 0, -23), 14.4, 16.4, white), prism(rect(32, 7.2, 0, -23), 16.3, 16.8, white)); for (let i = 0; i < 8; i++) column(g, (i - 3.5) * 4, -25, 4.9, 9.5, 0.78, white);
  s.face(0, -26.5); s.stone.put(GABLE, white, 0, 16.8, 0.3, 32, 4.8, 9); for (const k of [-1, 1]) g.push(dye(bar([k * 16.1, 16.9, -26.6], [0, 21.8, -26.6], 0.3, 0.3, 4), white)); for (const [y, h, words] of [[19, 0.42, [[-5.4, 1.1], [-3.3, 2.5], [-0.4, 2.6], [2.7, 2.6], [6, 1.5]]], [18.3, 0.36, [[-3, 1.7], [-0.6, 2.4], [2.2, 2.3]]], [17.7, 0.32, [[-1, 1.3], [1, 1.3]]]] as const) for (const [x, w] of words) s.dark.box(0x3d3b36, x, y, 0.24, w, h, 0.06);
  s.face(0, -20.4); for (let i = 0; i < 7; i++) { const u = (i - 3) * 4; s.dark.box(0x6e675a, u, 5, -0.1, 1.9, 4, 0.08); s.stone.box(white, u, 5, -0.16, 0.12, 4, 0.06); s.stone.put(SILL, 0x8f8570, u, 9.5, -0.6, 2.8, 0.9, 1.2); } s.face(0, 0);
  for (let i = 0; i < 28; i++) s.stone.box(i % 2 ? step : 0x9d9587, 0, -1, -26.5 - i * 0.3, 31, 1 + 4.9 - (i + 1) * 0.17, 0.32);
  for (const k of [-1, 1]) { g.push(prism(rect(1.4, 4.4, k * 16.2, -28.2), -1, 5.6, white), prism(rect(1.4, 4.4, k * 16.2, -32.6), -1, 2.8, white)); for (const [y, z] of [[5.6, -28.2], [2.8, -32.6]]) { for (const h of [0.12, 0.92]) s.dark.box(0x23282a, k * 16.2, y + h, z, 0.07, 0.06, 4.4); for (let i = 0; i <= 14; i++) s.dark.box(0x23282a, k * 16.2, y, z - 2.1 + i * 0.3, 0.04, 0.95, 0.04); } }
  return s.build('stone', 'slate');
}
function column(g: Parts, x: number, z: number, y: number, h: number, r: number, c: number) { g.push(dye(new THREE.CylinderGeometry(r * 0.8, r, h, 14).translate(x, y + h / 2, z), c), dye(new THREE.CylinderGeometry(r * 1.35, r * 0.85, 0.5, 12).translate(x, y + h - 0.2, z), c), prism(rect(r * 2.8, r * 2.8, x, z), y + h, y + h + 0.3, c)); }

/** Crawford Market: a round corner of banded arches between two timber gables, and the clock tower behind it. */
function crawford() {
  const s = new Site(), wall = 0x9b7f54, pale = 0xd3c5a6, red = 0x9c5a44, tile = 0x8a5b47, wood = 0x9a6c4a, cream = 0xd9cfae, o: Row = { trim: pale, round: true };
  const g = s.stone.more, r = s.roof.more, banded = (x: number, y: number, w: number, h: number, n = 9) => { s.arch(x, y, w, h, { ...o, sill: false, deep: 0.35 }); for (let i = 0; i < n; i++) { const a = Math.PI * (i + 0.5) / n; if (i % 2 === 0) s.stone.put(RELIEF, red, x - Math.cos(a) * w * 0.585, y + h * 0.62 + Math.sin(a) * h * 0.46, -0.36, w * 0.17, w * 0.17, 0.08); } };
  const corner: P2[] = [[-46.4, -36], [-41.9, -39.3], [-39.3, -40.9], [-31.6, -44.3], [-24.9, -46], [-17.1, -46.2], [-12.1, -43.5], [-6, -40], [-14, -24], [-38, -22]];
  g.push(prism(corner, -2, 13.2, wall)); s.round(corner, (l, i) => { if (i > 6) return; const n = Math.max(1, Math.round(l / 5)); for (let k = 0; k < n; k++) { const u = ((k + 0.5) / n - 0.5) * l, w = Math.min(4.2, l / n * 0.72); banded(u, 0.2, w, 5.6); banded(u, 7, w * 0.66, 4); } s.stone.box(cream, 0, 11.7, -0.2, l, 1.7, 0.4); for (let k = 0; k < l / 0.7; k++) s.dark.box(0x4b4438, (k + 0.5) * 0.7 - l / 2, 11.9, -0.42, 0.42, 1.2, 0.05); s.stone.box(pale, 0, 6.2, -0.15, l, 0.3, 0.3); }); s.face(0, 0);
  r.push(prism(corner.map(([x, z]): P2 => [x + (x + 26) * 0.04, z + (z + 32) * 0.05]), 13.3, 18.6, tile, corner.map(([x, z]): P2 => [-26 + (x + 26) * 0.3, -31 + (z + 31) * 0.3])));
  // The gables: an overhanging bay of timber and glass on stone brackets.
  for (const [x, z, a] of [[-3, -40.6, 0.526], [-50.6, -36.2, -0.545]] as const) {
    const w = 12, c = Math.cos(a), n = Math.sin(a), f = (u: number, v: number): P2 => [x + u * c - v * n, z + u * n + v * c]; g.push(prism([f(-6, 0), f(6, 0), f(6, 14), f(-6, 14)], -2, 14.4, wall)); r.push(prism([f(-7.2, -2), f(7.2, -2), f(7.2, 15), f(-7.2, 15)], 14.2, 21.4, tile, [f(-0.1, -2), f(0.1, -2), f(0.1, 15), f(-0.1, 15)]));
    s.face(x, z, a); banded(-2.9, 0.2, 4.2, 5.6); banded(2.9, 0.2, 4.2, 5.6); s.stone.box(wood, 0, 6.6, -0.9, w, 0.5, 1.8); for (const u of [-5.4, 0, 5.4]) s.stone.box(pale, u, 5.4, -0.6, 0.6, 1.2, 1.2); for (const [y, h] of [[7.1, 3], [11, 2.6]]) { s.dark.box(0x4d4a40, 0, y, -1.3, w - 0.6, h, 0.1); for (let i = 0; i <= 12; i++) s.stone.box(cream, (i / 12 - 0.5) * (w - 0.6), y, -1.4, 0.14, h, 0.12); s.stone.box(wood, 0, y + h, -1.3, w, 0.6, 0.5); s.rail(w - 0.4, y - 0.1, wood, 1); }
    s.face(x - (-n) * 0 + n * 2.1, z - c * 2.1, a); s.stone.put(GABLE, cream, 0, 14.4, 0, 13, 6.4, 0.3); s.dark.box(0x4d4a40, 0, 14.8, -0.06, 6.4, 1.9, 0.05); for (let i = -4; i <= 4; i++) s.stone.box(wood, i * 1.35, 14.4, -0.12, 0.16, 6.2 * (1 - Math.abs(i) / 4.9), 0.12);
    for (const k of [-1, 1]) { const p = f(k * 7.1, -2.2), q = f(0, -2.2); g.push(dye(bar([p[0], 14.2, p[1]], [q[0], 21.5, q[1]], 0.2, 0.2, 4), wood)); } s.face(0, 0);
  }
  // Behind, the market halls with their pointed ends and round windows.
  const halls = (x0: number, z0: number, x1: number, z1: number, n: number, deep: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / l, dz = (z1 - z0) / l, a = Math.atan2(dz, dx), w = l / n;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) * w, cx = x0 + dx * t, cz = z0 + dz * t, e = (u: number, v: number): P2 => [cx + dx * u - dz * v, cz + dz * u + dx * v]; g.push(prism([e(-w / 2, 0), e(w / 2, 0), e(w / 2, deep), e(-w / 2, deep)], -2, 7.6, wall)); r.push(prism([e(-w / 2 - 0.1, 0.4), e(w / 2 + 0.1, 0.4), e(w / 2 + 0.1, deep), e(-w / 2 - 0.1, deep)], 7.6, 13, i % 2 ? 0x8f8270 : tile, [e(-0.1, 0.4), e(0.1, 0.4), e(0.1, deep), e(-0.1, deep)]));
      s.face(cx, cz, a); s.stone.put(GABLE, wall, 0, 7.6, -0.1, w, 5.8, 0.7); s.rose(0, 8.6, 1.25, pale, 0xcfc6ab); for (let k = 0; k < 12; k += 2) { const b = k * Math.PI / 6; s.stone.put(RELIEF, red, Math.sin(b) * 1.45, 8.6 + Math.cos(b) * 1.45, -0.2, 0.34, 0.34, 0.1); } banded(-w / 4, 0.4, w * 0.27, 4.6, 7); banded(w / 4, 0.4, w * 0.27, 4.6, 7); }
    s.face(0, 0);
  };
  halls(-87.2, -11, -56, -30, 4, 22); halls(2.5, -35, 87.2, 14.9, 11, 27);
  // The tower: an octagon that widens under the clocks, a skirt roof, a lantern and a cap.
  const x = -26, z = -30, eight = (q: number) => ngon(q, 8, Math.PI / 8, x, z); g.push(prism(eight(4.9), 6, 26.4, wall), prism(eight(5), 26.2, 27.4, wall, eight(5.7)), prism(eight(5.7), 27.4, 31.8, wall), prism(eight(3.2), 34.4, 37.6, wood)); r.push(prism(eight(6.6), 31.6, 34.8, 0x9b7364, eight(3.2)), prism(eight(4.2), 37.4, 42.2, 0x935545, eight(0.12)));
  s.round(eight(4.9), () => s.arch(0, 21.4, 1.2, 3.4, o)); s.round(eight(5.7), (l, i) => { if (i % 2) s.arch(0, 28.6, 0.9, 1.8, o); else { s.stone.put(DISC, 0xe9e2cf, 0, 29.6, -0.2, 1.5, 1.5, 1); s.stone.put(RING, red, 0, 29.6, -0.22, 1.5, 1.5, 1); s.dark.box(0x15171a, 0, 29.6, -0.3, 0.14, 1.1, 0.05); s.dark.box(0x15171a, 0.35, 29.55, -0.3, 0.7, 0.14, 0.05); } void l; }); s.round(eight(3.2), () => { s.dark.put(DISC, 0x2c2a26, 0, 36, -0.05, 0.95, 0.95, 1); s.stone.put(RING, wood, 0, 36, -0.1, 0.95, 0.95, 1); }); s.face(0, 0);
  g.push(dye(rod(0.09, 0.05, 2.6, x, 42, z, 5), 0x4a4a46), dye(new THREE.SphereGeometry(0.28, 8, 6).translate(x, 43.2, z), 0x4a4a46), dye(bar([x - 0.9, 44, z], [x + 0.9, 44, z], 0.05, 0.05, 4), 0x4a4a46));
  return s.build();
}

/** A wall with arched ways through it, both faces and the reveals. Each hole: middle, width, spring, crown, foot. */
function pierced(x0: number, x1: number, y0: number, y1: number, z: number, deep: number, colour: number, holes: number[][]) {
  const h = new THREE.Shape(); h.moveTo(x0, y0); for (const [x, w, spring, crown] of holes) { h.lineTo(x - w / 2, y0); h.lineTo(x - w / 2, spring); h.quadraticCurveTo(x - w * 0.42, spring + (crown - spring) * 0.72, x, crown); h.quadraticCurveTo(x + w * 0.42, spring + (crown - spring) * 0.72, x + w / 2, spring); h.lineTo(x + w / 2, y0); } h.lineTo(x1, y0); h.lineTo(x1, y1); h.lineTo(x0, y1); h.closePath();
  return dye(new THREE.ExtrudeGeometry(h, { depth: deep, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, z), colour);
}
/** The Gateway of 1924 in yellow basalt. One can ride through its arches. */
function gateway() {
  const s = new Site(), c = 0xa8905f, pale = 0xb8a373, shade = 0x94805a, g = s.stone.more;
  // Inside lies one hall across the whole width, under a low dome.
  for (const k of [-1, 1]) {
    g.push(pierced(-8.8, 8.8, -1, 17.6, k < 0 ? -9 : 6.6, 2.4, c, [[0, 9, 8.4, 13]]));
    g.push(pierced(8.6, 21.6, -1, 14, k < 0 ? -7 : 4.8, 2.2, c, [[14.9, 2.8, 3, 4.7]]), pierced(-21.6, -8.6, -1, 14, k < 0 ? -7 : 4.8, 2.2, c, [[-14.9, 2.8, 3, 4.7]]));
    g.push(pierced(-6.8, 6.8, -1, 14, k * 21.6 - (k > 0 ? 2 : 0), 2, c, [[0, 5, 7, 10.4]]).rotateY(Math.PI / 2));
    // Piers beside the great arch carry the four turrets.
    for (const e of [-1, 1]) {
      const x = e * 7.1, z = k * 8.8, q = (r: number) => ngon(r, 8, Math.PI / 8, x, z); g.push(prism(q(2.55), -1, 18.4, c), prism(q(3.1), -1, 1.6, c), prism(q(2.9), 1.6, 2.6, pale), prism(q(2.1), 18, 27, c)); for (const y of [13, 17.8, 22.6]) g.push(prism(q(2.4), y, y + 0.8, pale, q(3.15)), prism(q(3.2), y + 0.8, y + 1.1, c));
      s.round(q(2.1), () => { s.arch(0, 24, 0.6, 1.9, { trim: pale, sill: false }); }); s.face(0, 0);
      g.push(prism(q(2.6), 26.6, 27, pale)); [2.5, 2.35, 2.05, 1.55, 0.9].forEach((w, i) => g.push(prism(q(w), 27 + i * 0.62, 27.55 + i * 0.62, shade, q(w - 0.3)))); g.push(dye(new THREE.SphereGeometry(0.42, 8, 6).translate(x, 30.4, z), shade), dye(rod(0.16, 0.04, 1.2, x, 30.6, z, 6), shade));
    }
    s.face(0, k * 9, k < 0 ? 0 : Math.PI);
    // The balcony over the arch rests on brackets; the inscription is above it.
    for (let i = 0; i < 9; i++) s.stone.box(pale, (i - 4) * 1.15, 14.6, -0.7, 0.42, 2.8, 1.4); s.stone.box(pale, 0, 17.4, -0.6, 10, 0.6, 1.9); s.stone.box(c, 0, 18, 0.9, 13, 6.4, 1.4); s.stone.box(pale, 0, 24, 0.7, 13.4, 0.6, 1.8); s.stone.box(shade, 0, 19.6, 0.16, 9.4, 3, 0.1); for (let i = 0; i < 4; i++) s.dark.box(0x6b5d42, 0, 20 + i * 0.6, 0.09, 8 - (i % 2), 0.22, 0.03);
    s.stone.put(HOOD[0], pale, 0, -1, 0, 9.05, 14, 0.4);
    s.face(0, k * 7, k < 0 ? 0 : Math.PI);
    for (const e of [-1, 1]) {
      const x = e * 15.1; s.stone.box(pale, x, 13.7, -0.8, 14, 0.5, 2); for (let i = 0; i < 11; i++) s.stone.box(pale, x + (i - 5) * 1.2, 12.7, -0.55, 0.34, 1, 1.1); s.stone.box(c, x, 14.2, 0.8, 13.4, 5, 1.6); s.stone.box(pale, x, 19.1, 0.7, 13.8, 0.6, 2); s.stone.box(shade, x, 16.3, -0.05, 7, 1.2, 0.12);
      // The pierced screen in the blind arch above each small doorway.
      s.stone.put(HOOD[0], pale, x * 0.987, 1, 0, 5.2, 10, 0.3); for (let i = -3; i <= 3; i++) { s.dark.box(0x5a5040, x * 0.987 + i * 0.62, 7.2, -0.04, 0.36, 2.7 - Math.abs(i) * 0.5, 0.05); } for (const u of [-2.1, 2.1]) for (let j = 0; j < 9; j++) s.dark.box(0x5a5040, x * 0.987 + u, 0.8 + j * 0.7, -0.04, 0.34, 0.42, 0.05);
    }
    s.face(0, 0);
  }
  g.push(prism(rect(43.2, 11, 0, 0), 14, 14.6, shade), prism(rect(40.6, 11.4, 0, 0), 18.6, 19, shade), prism(rect(17, 15.8, 0, 0), 17.2, 17.9, shade), prism(rect(13, 16, 0, 0), 23.6, 24.1, shade)); for (const e of [-1, 1]) { g.push(prism(rect(0.8, 11.2, e * 21, 0), 14.2, 19.4, c), prism(rect(1.3, 15.4, e * 5.9, 0), 18, 24.2, c)); g.push(prism(rect(2, 8, e * 8.6, 0), 9.4, 17.4, shade)); }
  g.push(dye(new THREE.SphereGeometry(5.6, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).translate(0, 24, 0), shade), dye(rod(0.09, 0.05, 11, 0, 25.8, 0, 6), 0x9b9b95));
  g.push(prism(rect(44.6, 19), -1, 0.07, 0xa59a80));
  return s.build('ashlar');
}

/** The Taj of 1903: dark basalt dressed in white, onion domes on the corners, the great red dome over the stairs; and the tower of 1972 beside it. */
function taj() {
  const s = new Site(), wall = 0x77736e, white = 0xe6e0d2, red = 0x9d4a3e, tile = 0xa65b49, o: Row = { trim: white, round: true, pane: 0x3a4046 };
  const g = s.stone.more, r = s.roof.more, main: P2[] = [[77, -37.6], [-35.2, -36.8], [-35.2, 26.8], [-8.2, 26.8], [-8.5, -11.2], [49.8, -11.7], [50.2, 37.8], [77.3, 37.6]];
  g.push(prism(main, -2, 30, wall), prism(main.map(([x, z]): P2 => [21 + (x - 21) * 1.004, z * 1.01]), -2, 1.2, 0x5f5c58)); r.push(prism(rect(111, 24, 21, -24.2), 30.4, 33.4, tile, rect(100, 5, 21, -24.2)), prism(rect(25, 36, -21.8, 8), 30.4, 33.4, tile, rect(6, 26, -21.8, 8)), prism(rect(25, 47, 63.6, 13), 30.4, 33.4, tile, rect(6, 38, 63.6, 13)));
  s.round(main, (l, i) => {
    const seen = i === 0 || i === 1 || i === 7, n = Math.round(l / (seen ? 4.8 : 7.4));
    s.row(l, 0.6, n, 3, 4.6, { ...o, sill: false, deep: 0.4 }); s.stone.box(white, 0, 5.7, -0.25, l, 0.5, 0.5);
    for (const [y, h] of [[6.8, 3.6], [11.4, 3.3], [15.8, 3.3], [20.2, 3.2], [24.4, 3]]) { s.row(l, y, n, 1.7, h, { ...o, bars: seen && y < 16, sill: seen, thin: true }); s.stone.box(white, 0, y + h * 1.05, -0.12, l, 0.26, 0.24); }
    s.stone.box(white, 0, 28.2, -0.5, l + 0.6, 0.5, 1); for (let k = 0; k < n * 2 && (i < 3 || i > 5); k++) s.dark.box(0x3a4046, ((k + 0.5) / n / 2 - 0.5) * l, 28.9, -0.04, 1.1, 0.8, 0.05); if (i > 2 && i < 6) s.stone.box(white, 0, 30, -0.2, l, 1.2, 0.2); else s.rail(l, 30, white, 1.2); // The court has a plain parapet.
    // Stacks of balconies, each with a small red roof.
    if (seen) for (const u of i === 0 ? [-45, -38, -31, -24, 24, 31, 38, 45] : [-17, -9, 12, 20]) for (const y of [11.2, 15.6, 20]) { s.stone.box(white, u, y - 0.5, -1, 3.4, 0.4, 2); s.stone.box(white, u, y - 0.1, -1.9, 3.4, 1, 0.16); for (const e of [-1.6, 0, 1.6]) s.stone.box(white, u + e, y, -1.8, 0.2, 3.1, 0.2); s.dark.box(0x40464a, u, y + 0.9, -0.9, 3, 2.1, 0.1); s.roof.put(GABLE, tile, u, y + 3, -2.2, 4, 1, 2.2); }
  }); s.face(0, 0);
  // The middle of the sea front steps forward under a gable.
  g.push(prism(rect(19, 4, 21, -38.6), -2, 31, wall)); s.face(21, -40.6); for (const [y, h] of [[0.6, 4.8], [6.8, 3.8], [11.6, 3.6], [16.4, 3.4]]) { s.row(18, y, 5, 2.4, h, { ...o, deep: 0.4 }); s.stone.box(white, 0, y + h * 1.08, -0.2, 19, 0.35, 0.4); } s.arch(0, 21, 6, 8.4, { ...o, bars: true, deep: 0.6 }); for (const u of [-6.6, 6.6]) { s.arch(u, 21, 2, 6, o); s.stone.put(GABLE, white, u, 31, 0, 5.4, 3.4, 1); } s.stone.box(white, 0, 30.4, -0.3, 19.6, 0.6, 0.9); s.stone.put(GABLE, white, 0, 31, -0.2, 8, 5.4, 1.2); s.arch(0, 31.4, 1.8, 2.6, o); s.face(0, 0);
  for (const u of [-22, 64]) { s.face(u, -38.4); s.stone.put(GABLE, white, 0, 30.6, 0, 8, 4.4, 1); s.arch(0, 31, 1.6, 2.2, o); } s.face(0, 0);
  // Round towers on the corners.
  for (const [x, z, q, top] of [[-35, -36.6, 5.4, 36], [77, -37.4, 4.4, 33], [-35, 26.6, 3.8, 32.6], [77, 37.4, 3.8, 32.6]]) {
    const c16 = ngon(q, 14, 0, x, z); g.push(prism(c16, -2, top, wall)); for (const y of [5.8, 10.6, 15, 19.4, 23.6, 28, top - 0.6]) g.push(prism(ngon(q + 0.4, 14, 0, x, z), y, y + 0.5, white)); g.push(prism(ngon(q + 1.3, 14, 0, x, z), 14.2, 15.4, white));
    s.round(c16, () => { for (const y of [0.8, 6.8, 11.4, 16, 20.2, 24.4, top - 5.6]) s.arch(0, y, 1.35, 3.6, { ...o, sill: false, thin: true }); }); s.face(0, 0);
    s.dome(x, z, q * 0.93, top, q * 1.55, red, { n: 18, finial: 0.1, line: BULB, into: s.roof }); for (let i = 1; i < 6; i++) { const t = i / 7, w = q * 0.93 * (i < 2 ? 1.1 : i < 4 ? 1.13 - (i - 2) * 0.03 : 1.02 - (i - 4) * 0.14); g.push(dye(new THREE.TorusGeometry(w, 0.07, 3, 16).rotateX(Math.PI / 2).translate(x, top + t * q * 1.45, z), 0x7a3a33)); }
    g.push(prism(ngon(q * 0.5, 10, 0, x, z), top + q * 1.42, top + q * 1.55, white), dye(rod(q * 0.16, 0.05, q * 1.35, x, top + q * 1.5, z, 8), white), dye(new THREE.SphereGeometry(q * 0.14, 8, 6).translate(x, top + q * 2, z), white));
  }
  // The great dome on its octagon, with four small domes around it.
  const cx = 21, cz = -20, oct = ngon(9.6, 8, Math.PI / 8, cx, cz); g.push(prism(rect(24, 22, cx, cz), 29, 34, wall), prism(oct, 32, 43.4, wall), prism(ngon(10.3, 8, Math.PI / 8, cx, cz), 42.4, 43.6, white));
  s.round(oct, (l) => { s.row(l * 0.9, 35, 3, 1.5, 5.4, { ...o, deep: 0.4, posts: white }); s.stone.box(white, 0, 34.2, -0.3, l, 0.5, 0.6); s.rail(l, 43.4, white, 1.1); }); s.face(0, 0);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = cx + a * 8.6, z = cz + b * 8.6, q = ngon(2.2, 8, Math.PI / 8, x, z); g.push(prism(q, 29, 43.6, white)); s.round(q, () => s.arch(0, 37.6, 0.9, 4.2, { ...o, sill: false })); s.face(0, 0); s.dome(x, z, 2.2, 43.6, 3, red, { n: 12, finial: 0.1, into: s.roof, line: BULB }); g.push(dye(rod(0.2, 0.04, 2, x, 46.4, z, 6), white)); }
  s.dome(cx, cz, 8.7, 43.6, 11.6, red, { n: 32, finial: 0.1, into: s.roof, line: [[1, 0], [1.02, 0.14], [0.98, 0.34], [0.86, 0.56], [0.65, 0.77], [0.38, 0.93], [0.2, 1]] }); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.push(dye(bar([cx + Math.cos(a) * 8.9, 43.8, cz + Math.sin(a) * 8.9], [cx + Math.cos(a) * 7.6, 50, cz + Math.sin(a) * 7.6], 0.18, 0.16, 4), 0x7d3c33), dye(bar([cx + Math.cos(a) * 7.6, 50, cz + Math.sin(a) * 7.6], [cx + Math.cos(a) * 2, 55, cz + Math.sin(a) * 2], 0.16, 0.12, 4), 0x7d3c33)); }
  g.push(prism(ngon(2.3, 8, 0, cx, cz), 54.8, 55.6, white), prism(ngon(2.2, 8, 0, cx, cz), 59, 59.6, white)); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.push(dye(rod(0.2, 0.18, 3.5, cx + Math.cos(a) * 1.75, 55.6, cz + Math.sin(a) * 1.75, 5), white)); } s.dome(cx, cz, 1.8, 59.6, 2.6, red, { n: 14, finial: 0.1, into: s.roof, line: BULB }); g.push(dye(rod(0.2, 0.04, 2.6, cx, 62, cz, 6), white));
  // The tower: a grid of small pointed arches.
  const conc = 0xd6d2c6, T = rect(32.6, 27.6, -60.4, 13.2), low = rect(30, 33, -58, -17); g.push(prism(low, -2, 7, 0xb9ab90), prism(rect(31, 34, -58, -17), 7, 7.8, conc), prism(T, -2, 72, conc), prism(rect(36, 31, -60.4, 13.2), 66, 74, conc, rect(37, 32, -60.4, 13.2)));
  s.round(T, (l) => { const n = Math.round(l / 4.6); for (let f = 0; f < 19; f++) { const y = 9 + f * 3.3; s.stone.put(SILL, conc, 0, y - 0.3, -0.35, l, 0.35, 0.7); for (let i = 0; i < n; i++) (((i * 7 + f * 5) % 4) ? s.dark : s.lit).put(PANE[0], 0x31373c, ((i + 0.5) / n - 0.5) * l, y + 0.8, -0.05, l / n * 0.8, 2, 1); s.stone.put(SILL, conc, 0, y + 0.35, -0.6, l, 0.7, 0.2); } for (let i = 0; i <= n; i++) s.stone.put(RELIEF, conc, (i / n - 0.5) * l, 40, -0.35, 0.5, 64, 0.7); s.dark.box(0x2f3a42, 0, 70, -0.1, l * 0.96, 2, 0.1); }); s.round(rect(36.6, 31.6, -60.4, 13.2), (l) => { const n = Math.round(l / 2.6); s.row(l * 0.96, 67, n, 1.7, 4.4, { trim: 0xe6e0d2, pane: 0x2f5f9a, sill: false }); for (let i = 0; i <= n * 2; i++) s.stone.box(0xe6e0d2, (i / n / 2 - 0.5) * l, 73.8, -0.3, 0.3, 2.6, 0.3); s.stone.box(0xe6e0d2, 0, 75.4, -0.3, l, 0.25, 0.2); }); s.round(low, (l) => s.row(l, 0.8, Math.round(l / 5), 3.4, 4.8, { trim: conc, sill: false, pane: 0x3a3f42 }), [0, 1, 3]); s.face(0, 0);
  return s.build('stone', 'tiles', 0xffc37a);
}

/** Two pairs of cable-stayed spans carry the road over the bay: twin pylons of 126 m on the Bandra side, four of 55 m towards Worli. */
function sealink() {
  const conc = 0xc9c6bc, g: Parts = [], stays: Parts = [], D = 9.6; type P = [number, number, number];
  const leg = (a: P, b: P, r0: number, r1: number) => g.push(dye(bar(a, b, r0, r1, 6), conc));
  for (const z of [-12.3, 12.3]) {
    // Four legs lean together to one mast, and below the road they turn in again to the pile cap.
    for (const e of [-1, 1]) for (const k of [-1, 1]) { leg([e * 7, -4, z + k * 5], [e * 12, D - 0.5, z + k * 10.8], 1.9, 1.9); leg([e * 12, D - 1, z + k * 10.8], [e * 1.3, 86, z + k * 1.3], 1.9, 1.6); }
    g.push(prism(rect(5.4, 5.4, 0, z), 80, 126, conc, rect(3.4, 3.4, 0, z)), prism(rect(4, 4, 0, z), 126, 127.4, 0xa9a69c), prism(rect(22, 17, 0, z), -4, 0.6, 0xa8a59b), prism(rect(25, 2.4, 0, z - 10.6), D - 2.4, D - 0.5, conc), prism(rect(25, 2.4, 0, z + 10.6), D - 2.4, D - 0.5, conc));
    for (const k of [-1, 1]) for (const e of [-1, 1]) for (let i = 0; i < 22; i++) stays.push(dye(bar([e * 1.4, 88 + i * 1.65, z + k * 0.9], [e * (20 + i * 10.6), D, z + k * 9.4], 0.3, 0.3, 3), 0xe2e0d8));
    for (const x of [634, 784]) {
      for (const k of [-1, 1]) { leg([x, -4, z + k * 5], [x, D - 0.5, z + k * 10.6], 1.6, 1.6); leg([x, D - 1, z + k * 10.6], [x, 55, z + k * 6.4], 1.6, 1.2); for (const e of [-1, 1]) for (let i = 0; i < 9; i++) stays.push(dye(bar([x, 34 + i * 2.2, z + k * (8 - i * 0.16)], [x + e * (12 + i * 7.2), D, z + k * 9.4], 0.26, 0.26, 3), 0xe2e0d8)); }
      g.push(prism(rect(2.6, 15, x, z), 48.6, 51, conc), prism(rect(8, 15, x, z), -4, 0.6, 0xa8a59b));
    }
  }
  return group(made(g, 'concrete'), made(stays, 'paint'));
}

/** The tomb of Haji Ali on its islet: white walls, a gate under three pavilions, the dome and the minaret. */
function hajiali() {
  const s = new Site(), white = 0xe9e5da, warm = 0xd8cbb0, blue = 0x7f96a3, o: Row = { trim: warm, pane: 0x46525a };
  const g = s.stone.more, yard: P2[] = [[26.2, 40], [55.4, -24.5], [45.4, -28.9], [18, -44.3], [-1, -54.2], [-31.3, 27.1], [4.5, 39], [6.7, 33.8]];
  const out = (k: number) => yard.map(([x, z]): P2 => [12 + (x - 12) * k, -4 + (z + 4) * k]); g.push(prism(out(1.26), -2.5, 1.3, 0x6b6257, out(1.04)), prism(yard, 1, 3.2, warm));
  for (let i = 0; i < 150; i++) { const [a, b] = [yard[i % 8], yard[(i + 1) % 8]], t = (i * 0.618) % 1, k = 1.05 + ((i * 0.37) % 1) * 0.2, q = 0.6 + ((i * 0.73) % 1) * 1.3, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (Math.hypot(x - 34, z + 36) > 9) g.push(dye(new THREE.IcosahedronGeometry(q, 0).rotateY(i).rotateX(i * 2).translate(12 + (x - 12) * k, 1.2 - (k - 1.05) * 12, -4 + (z + 4) * k), [0x5c544b, 0x766c60, 0x4f4841][i % 3])); }
  const pavilion = (x: number, z: number, y: number, k: number) => { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.push(dye(rod(0.14 * k, 0.14 * k, 1.9 * k, x + Math.cos(a) * 0.85 * k, y, z + Math.sin(a) * 0.85 * k, 5), white)); } g.push(prism(ngon(1.5 * k, 8, 0, x, z), y + 1.9 * k, y + 2.1 * k, warm)); s.dome(x, z, 1.05 * k, y + 2.05 * k, 1.5 * k, warm, { n: 12, finial: 0.9 * k, line: BULB }); };
  // Low white rooms go round the court, with shutters and a pierced parapet.
  const wing = (x0: number, z0: number, x1: number, z1: number, deep: number, h: number) => {
    const l = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0), c = Math.cos(a), n = Math.sin(a), q = (u: number, v: number): P2 => [(x0 + x1) / 2 + u * c - v * n, (z0 + z1) / 2 + u * n + v * c], box: P2[] = [q(-l / 2, 0), q(l / 2, 0), q(l / 2, deep), q(-l / 2, deep)];
    g.push(prism(box, -2.5, h, white)); s.round(box, (w) => { s.ledge(w, 5, 0.25, 1.1, warm); s.stone.box(white, 0, h, -0.15, w, 1, 0.3); const m = Math.max(1, Math.round(w / 3.6)); for (let i = 0; i < m; i++) { const u = ((i + 0.5) / m - 0.5) * w; s.dark.put(RELIEF, 0x5d6d74, u, 6.6, -0.04, 1.7, 1.5, 0.08); s.stone.put(SILL, warm, u, 7.6, -0.35, 2.2, 0.16, 0.7); s.stone.put(RELIEF, warm, u, 3.4, -0.05, 1.5, 1.7, 0.1); s.dark.put(PANE[0], blue, u, 2.7, -0.12, 1.1, 1.6, 1); } for (let i = 0; i < w / 1.2; i++) s.dark.box(blue, (i + 0.5) * 1.2 - w / 2, h + 0.25, -0.33, 0.5, 0.5, 0.05); }); s.face(0, 0);
  };
  wing(27.6, -38.8, -1, -54.2, 9, 8.6); wing(55.4, -24.5, 41, -31.4, 9, 8.2); wing(-1, -54.2, -14, -19.6, 8, 8.2); wing(-19, -6, -31.3, 27.1, 9, 7.6); wing(26.2, 40, 41, 7.2, 8, 7.6); wing(41, 7.2, 55.4, -24.5, 8, 8);
  g.push(prism([[18, -40], [27, -35.4], [24, -29.5], [15, -34]], 8.4, 11.4, white));
  // The gate.
  const gx = 34.6, gz = -35, ga = Math.atan2(14.8, 27.4), c = Math.cos(ga), n = Math.sin(ga), at = (u: number, v: number): P2 => [gx + u * c - v * n, gz + u * n + v * c];
  s.face(gx, gz, ga); s.stone.box(warm, 0, 11.2, 0, 9, 3.4, 2.6); for (const k of [-1, 1]) s.stone.box(warm, k * 3.7, 1, 0, 1.8, 10.4, 2.6); s.stone.put(HOOD[1], white, 0, 1, -0.9, 5.2, 9.4, 0.7); s.stone.box(white, 0, 12, -1.4, 6.4, 1.4, 0.15); for (let i = 0; i < 9; i++) s.dark.box(0x4f6b52, (i - 4) * 0.6, 12.4, -1.5, 0.36, 0.55, 0.04); s.stone.box(warm, 0, 14.4, 0, 9.6, 0.5, 3);
  for (let i = 0; i < 9; i++) s.stone.box(warm, 0, 0, -1.6 - i * 0.42, 7, 2.9 - i * 0.3, 0.44); s.face(0, 0);
  for (const k of [-1, 1]) { const p = at(k * 5.2, 0); g.push(prism(ngon(1.15, 8, 0, ...p), 0, 14.6, warm)); for (const y of [4, 8, 12, 14.4]) g.push(prism(ngon(1.35, 8, 0, ...p), y, y + 0.35, white)); pavilion(p[0], p[1], 14.8, 0.85); } pavilion(gx, gz, 14.9, 1.35);
  // The tomb and the mosque.
  const tomb: P2[] = [[5.2, 8], [-7.1, 6.3], [-5, -8], [7.2, -6.3]]; g.push(prism(tomb, 1, 11.6, white)); s.round(tomb, (l) => { s.row(l, 3.4, 3, 2.2, 5, { ...o, deep: 0.3 }); s.ledge(l, 10, 0.4, 1, warm, 12); s.rail(l, 11.6, white, 1.1); }); s.face(0, 0);
  g.push(prism(ngon(5.2, 16, 0, 0, 0), 11.4, 14.2, white)); s.round(ngon(5.2, 16, 0, 0, 0), () => s.arch(0, 11.9, 0.9, 1.7, { ...o, sill: false })); s.face(0, 0); s.dome(0, 0, 5, 14.2, 6.6, 0xf0ece1, { n: 28, finial: 3, line: BULB }); for (const [x, z] of tomb) pavilion(x, z, 11.8, 0.8);
  const hall: P2[] = [[0.8, 13.2], [-9.9, 8.8], [-15.5, 22.3], [-4.8, 26.7]]; g.push(prism(hall, 1, 9.6, white)); s.round(hall, (l) => { s.row(l, 3, 3, 2, 4.6, o); s.rail(l, 9.6, white, 1); }); s.face(0, 0);
  // The minaret with its two galleries.
  const mx = -12, mz = -2, eight = (r: number) => ngon(r, 8, Math.PI / 8, mx, mz); g.push(prism(eight(2.2), 1, 12, white), prism(eight(1.65), 12, 20, white), prism(eight(1.4), 20, 26, white)); for (const [y, r] of [[11.4, 2.7], [19.2, 2.6], [25.6, 2.2]]) g.push(prism(eight(r * 0.7), y - 0.9, y, warm, eight(r)), prism(eight(r), y, y + 0.4, warm), prism(eight(r), y + 0.4, y + 1.3, white, eight(r * 0.99)));
  s.round(eight(1.4), () => s.arch(0, 21.6, 0.7, 2.6, { ...o, sill: false })); s.round(eight(1.65), () => s.arch(0, 14, 0.6, 2.4, { ...o, sill: false })); s.face(0, 0); s.dome(mx, mz, 1.5, 27, 2.2, warm, { n: 12, finial: 1.6, line: BULB }); g.push(dye(rod(0.05, 0.04, 2.4, mx, 30.4, mz, 5), 0x77756c)); s.dark.box(0x2f6b45, mx - 0.75, 31.9, mz, 1.5, 0.8, 0.05);
  return s.build('paint', 'paint', 0xffe0b0);
}

/** The temple of Ganesha: many eight-sided shafts, each storey under a sloping ledge, that climb to a gilded crown. */
function siddhivinayak() {
  const s = new Site(), cream = 0xdcc9a4, shade = 0xc2aa80, dark = 0x7e6d52, gold = 0xc9982f, g = s.stone.more, gild: Parts = [];
  g.push(prism(rect(18.6, 12.2, 0, 0), -1, 14.4, 0xcdb98f), prism(rect(24, 18, 0, 0), -1, 4.4, shade), prism(rect(25.4, 19.4, 0, 0), 4.2, 4.8, dark));
  const knob = (x: number, z: number, y: number, k: number) => gild.push(dye(new THREE.LatheGeometry(([[0.12, 0], [0.42, 0.25], [0.46, 0.5], [0.16, 0.82], [0.24, 0.95], [0.1, 1.1], [0.02, 1.7]] as P2[]).map(([a, b]) => new THREE.Vector2(a * k, b * k)), 8).translate(x, y, z), gold));
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
    const u = Math.abs(i - 3), v = Math.abs(j - 2); if (u === 3 && v === 2) continue;
    const x = (i - 3) * 3.15, z = (j - 2) * 3.1 - (i === 3 && j === 0 ? 0.9 : 0), far = Math.max(u / 3, v / 2), top = 14.6 + (3 - u) * 2.4 + (2 - v) * 1.6 + (far < 0.6 ? 1.5 : 0), r = 1.75, eight = (q: number) => ngon(q, 8, Math.PI / 8, x, z), floors = Math.floor((top - 4) / 3.1);
    g.push(prism(eight(r), 3, top, (i + j) % 2 ? cream : 0xe3d3b2));
    for (let f = 1; f <= floors; f++) { const y = 4 + f * 3.1; g.push(prism(eight(r + 0.55), y - 0.55, y, shade, eight(r + 0.05)), prism(eight(r + 0.58), y - 0.72, y - 0.55, dark)); }
    if (u === 3 || v === 2) s.round(eight(r), (l) => { for (let f = 0; f < floors; f++) if ((f + i) % 2 === 0) s.arch(0, 4.6 + f * 3.1, l * 0.5, 1.5, { trim: cream, sill: false, thin: true, pane: 0x3a332a }); }); s.face(0, 0);
    g.push(prism(eight(r * 1.12), top, top + 0.35, shade), prism(eight(r), top + 0.35, top + 1.3, cream, eight(r * 0.62)), prism(eight(r * 0.62), top + 1.3, top + 1.9, shade, eight(r * 0.2))); knob(x, z, top + 1.8, 0.8);
  }
  // The crown over the shrine.
  const q = (r: number) => ngon(r, 8, Math.PI / 8); g.push(prism(q(4), 22, 28, cream), prism(q(4.2), 27, 28.2, shade, q(5.9)), prism(q(6), 28.2, 29.1, dark, q(5.7)));
  for (let i = 0; i < 6; i++) { const r = 5.6 * (1 - i / 6.6), t = 5.6 * (1 - (i + 1) / 6.6); g.push(prism(q(r), 29.1 + i * 1.05, 29.1 + (i + 1) * 1.05, i % 2 ? 0xcdbb94 : 0xbfae8a, q(t + 0.15))); }
  s.round(q(4), () => s.arch(0, 23.4, 1.6, 2.8, { trim: shade, sill: false, pane: 0x3a332a })); s.face(0, 0); knob(0, 0, 35.2, 2.1);
  g.push(dye(rod(0.05, 0.05, 5, 1.1, 34, 0, 5), 0x8a8272)); s.dark.box(0xe06a1f, 1.9, 37.4, 0, 1.6, 1.1, 0.05);
  const o = s.build('stone', 'tiles', 0xffc97a); o.add(made(gild, 'gold')); return o;
}

/** The basilica on the hill at Bandra: dark stone picked out in white, and across the road the shrine between two curved stairs. */
function mountmary() {
  const s = new Site(), wall = 0x6f6558, white = 0xe8e2d3, tile = 0x95594a, blue = 0x4f6470, pink = 0xdcc3b4, buff = 0xc3a68f, o: Row = { trim: white, pane: blue }, g = s.stone.more, r = s.roof.more;
  const nave = rect(11, 30, -1, -15), cross = rect(30.6, 16, 0, 8), choir = rect(18, 15, 5, 22);
  g.push(prism(nave, -3, 9, wall), prism(cross, -3, 8.6, wall), prism(choir, -3, 8.6, wall)); r.push(prism(rect(12, 31, -1, -14.6), 9, 13.8, tile, rect(0.2, 31, -1, -14.6)), prism(rect(31.4, 17, 0, 8), 8.6, 14, tile, rect(24, 0.2, 0, 8)), prism(rect(19, 16, 5, 22), 8.6, 13.4, tile, rect(0.2, 10, 5, 20)));
  s.round(nave, (l) => { if (l > 20) { s.row(l, 1.6, 6, 1.7, 5, { ...o, bars: true }); s.ledge(l, 8.6, 0.4, 0.5, white, 20); } }); s.round(cross, (l) => { s.row(l, 1.6, Math.round(l / 4), 1.7, 5, { ...o, bars: true }); s.ledge(l, 8.2, 0.4, 0.5, white); }); s.round(choir, (l) => s.row(l, 1.6, 4, 1.6, 4.6, o)); s.face(0, 0);
  // The front, between the towers.
  g.push(prism(rect(7.6, 2, -1.1, -30), -3, 9.4, wall)); s.face(-1.1, -31.05); s.stone.put(GABLE, wall, 0, 9.4, 0, 7.8, 4.4, 2); for (const k of [-1, 1]) g.push(dye(bar([-1.1 + k * 4, 9.3, -31.1], [-1.1, 13.9, -31.1], 0.24, 0.24, 4), white)); s.rose(0, 10.9, 1.15, white, blue); s.ledge(7.6, 9.1, 0.35, 0.4, white, 9);
  s.arch(0, 0.2, 2.2, 4, { ...o, deep: 0.6, sill: false }); s.stone.put(GABLE, white, 0, 4.2, -0.4, 3.6, 2.6, 0.6); s.rose(0, 4.7, 0.4, wall, blue); for (const u of [-2.3, 2.3]) s.arch(u, 4.9, 1.1, 3, { ...o, bars: true }); s.arch(0, 6.3, 0.7, 1.8, o); g.push(dye(rod(0.09, 0.09, 1.7, -1.1, 13.8, -31, 5), white)); s.stone.box(white, 0, 14.7, 0, 0.9, 0.16, 0.16);
  for (const x of [-7.5, 5.3]) {
    const z = -28.6, sq = rect(5, 5, x, z); g.push(prism(sq, -3, 17, wall)); for (const e of [-1, 1]) for (const k of [-1, 1]) { g.push(prism(rect(0.9, 0.9, x + e * 2.4, z + k * 2.4), -3, 17.2, white)); s.pin(x + e * 2.4, z + k * 2.4, 0.5, 16.6, 19, 21, white, white, 6); }
    s.round(sq, (l) => { s.arch(0, 0.9, 2, 3.8, { ...o, bars: true, deep: 0.4 }); s.stone.box(white, 0, 5.2, -0.2, l, 0.35, 0.5); s.arch(0, 5.8, 2, 3.8, { ...o, bars: true, deep: 0.4 }); s.ledge(l, 10, 0.4, 0.5, white, 9); s.row(l * 0.62, 11.2, 3, 0.74, 4, { ...o, deep: 0.4 }); s.stone.put(HOOD[0], white, 0, 10.6, 0, 3.3, 5.2, 0.3); s.ledge(l, 16.2, 0.8, 0.5, white, 9); s.rail(l, 17, white, 1.1); }); s.face(0, 0);
    const q = (k: number) => ngon(k, 8, Math.PI / 8, x, z); g.push(prism(q(2.1), 17, 19.2, white), prism(q(2.05), 19.2, 26.4, white, q(0.14))); g.push(dye(rod(0.09, 0.09, 1.9, x, 26.2, z, 5), white)); s.face(x, z); s.stone.box(white, 0, 27.2, 0, 1, 0.16, 0.16); s.face(0, 0);
  }
  for (let i = 0; i < 9; i++) g.push(prism(rect(19 + i * 0.5, 0.42, -1, -31.8 - i * 0.42), -3, -i * 0.17, 0x9a9184));
  // The shrine. Two flights rise along a curve to the platform with the turret.
  const cx = -3.8, cz = -64.5, rim = 9.6, H = 4.6; for (const k of [-1, 1]) for (let i = 0; i < 9; i++) {
    const t0 = 0.3 + i * 0.255, t1 = t0 + 0.257, spot = (t: number, q: number): P2 => [cx + k * Math.sin(t) * q, cz - Math.cos(t) * q], h = H * (1 - i / 9.4), a = spot(t0, rim - 1.7), b = spot(t1, rim - 1.7), c = spot(t1, rim + 1.7), d = spot(t0, rim + 1.7);
    g.push(prism([a, b, c, d], -3, h, pink)); for (const [p, q] of [[a, b], [d, c]]) { g.push(dye(bar([p[0], h + 0.95, p[1]], [q[0], h + 0.95 - H / 9.4, q[1]], 0.13, 0.13, 4), pink)); for (const e of [0, 0.33, 0.66]) g.push(dye(rod(0.08, 0.08, 0.95, p[0] + (q[0] - p[0]) * e, h - 0.1, p[1] + (q[1] - p[1]) * e, 4), pink)); }
    s.face((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(cx - (a[0] + b[0]) / 2, -(cz - (a[1] + b[1]) / 2))); if (h > 1.6) s.arch(0, -0.4, 1.35, h - 0.5, { trim: buff, pane: 0x8d7468, sill: false }); s.face(0, 0); if (i % 2 === 0) s.pin(a[0], a[1], 0.26, -1, h + 1, h + 2.3, buff, pink, 4);
  }
  const mid = rect(6.6, 4.6, cx, cz - rim + 0.4); g.push(prism(mid, -3, H + 0.1, pink)); s.face(cx, cz - rim + 2.75, Math.PI); s.arch(0, -0.6, 3.4, 4.4, { trim: buff, pane: 0x6f5a50, sill: false, deep: 0.5 }); s.dark.put(PANE[0], 0x5a7f9b, 0, 0.6, -0.2, 0.9, 2.2, 1); s.rail(6.6, H, pink, 1); s.face(0, 0);
  g.push(prism(rect(2.1, 2.1, cx, cz - rim + 0.2), H, H + 3.4, pink), prism(rect(2.3, 2.3, cx, cz - rim + 0.2), H + 3.4, H + 6.6, buff, rect(0.1, 0.1, cx, cz - rim + 0.2))); s.face(cx, cz - rim + 1.3, Math.PI); s.arch(0, H + 0.6, 1.1, 2.5, { trim: buff, pane: blue, sill: false }); s.stone.put(GABLE, buff, 0, H + 3.2, -0.1, 2.3, 2.6, 0.5); s.face(0, 0);
  for (const e of [-1, 1]) for (const k of [-1, 1]) s.pin(cx + e * 1.15, cz - rim + 0.2 + k * 1.15, 0.26, H, H + 3.8, H + 5.4, pink, buff, 4); g.push(dye(rod(0.08, 0.08, 1.5, cx, H + 6.4, cz - rim + 0.2, 5), 0x6d6a66)); s.face(cx, cz - rim + 0.2); s.stone.box(0x6d6a66, 0, H + 7.2, 0, 0.8, 0.15, 0.15); s.face(0, 0);
  return s.build('stone', 'tiles', 0xffd9a0);
}

/** The open-air laundry: rows of concrete wash pens, and above them line after line of washing. */
function dhobighat() {
  const s = new Site(), P = Math.PI, conc = [0x9b978c, 0x8d897e, 0xa6a196], cloth = [0xf1efe8, 0xf1efe8, 0xe6e9ee, 0xf1efe8, 0xc9d8e6, 0x3e5f93, 0xb33a3a, 0xd98a9a, 0x3f8a72, 0xe0a23c, 0x2f3748, 0xe8dcc0, 0x7a4a86, 0xd4603a], tin = [0x2d6fb8, 0x2d6fb8, 0x3a83c9, 0x8d8a84, 0xc97f6a, 0x4f9a94, 0x3c3e42, 0xa9a49a];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  s.stone.more.push(prism(rect(92, 92), -0.8, 0.06, 0x7d7a72)); const water: Parts = [];
  // Pens stand back to back along narrow lanes.
  for (let j = 0; j < 9; j++) {
    const z = -40 + j * 10; if (j % 2 === 0) {
      for (let i = 0; i < 26; i++) { const x = -42 + i * 3.3; for (const k of [-1, 1]) { const y = z + k * 1.6; s.stone.box(pick(conc), x, 0, y + k * 1.4, 3.2, 0.85, 0.22); s.stone.box(pick(conc), x + 1.6, 0, y, 0.22, 0.85, 3); if (rnd() < 0.75) water.push(dye(new THREE.PlaneGeometry(3, 2.7).rotateX(-P / 2).translate(x, 0.42, y), pick([0x6f8d94, 0x87a0a3, 0x5d7a86]))); if (rnd() < 0.5) s.dark.box(pick([0x2d6fb8, 0x4a6da0, 0x8d8a84]), x + rnd() - 0.5, 0.1, y + rnd() - 0.5, 0.62, 0.95, 0.62); if (rnd() < 0.35) s.dark.box(pick(cloth), x + rnd() * 1.6 - 0.8, 0.85, y + k * 1.4, 0.9, 0.35, 0.5); } s.stone.box(pick(conc), x, 0, z, 3.3, 1, 0.3); }
    } else for (let x = -40; x < 42;) { // sheds under tin and blue sheets
      const w = 4 + rnd() * 3.5, d = 5 + rnd() * 2.6, h = 3 + rnd() * 1.4 + (rnd() < 0.45 ? 2.2 : 0), c = pick(tin); s.stone.box(pick([0x9fb4b0, 0xb98f78, 0x8f8a80, 0x6f9fa0, 0xc4b79c]), x + w / 2, 0, z, w * 0.94, h, d * 0.9); s.dark.box(0x2a2c2e, x + w / 2, 0.1, z - d * 0.455, w * 0.4, 2, 0.08); s.roof.box(c, x + w / 2, h + rnd() * 0.2, z, w * 1.1, 0.12, d * 1.1); if (rnd() < 0.5) s.roof.box(pick(tin), x + w / 2 + 1, h + 0.25, z + 0.8, w * 0.6, 0.1, d * 0.6); if (rnd() < 0.3) { s.dark.more.push(dye(rod(0.6, 0.6, 1.3, x + w / 2, h + 0.3, z - 1, 10), 0x26282a)); } x += w + 0.5 + rnd() * 2;
    }
  }
  // The lines, tied from pole to pole.
  for (let j = 0; j < 16; j++) {
    const z = -43 + j * 5.7 + (rnd() - 0.5), y = 3.7 + (j % 3) * 0.6, off = ((z + 40) % 20 + 20) % 20; if (off > 6.4 && off < 13.6) continue; for (let i = 0; i <= 8; i++) s.dark.box(0x5f5648, -44 + i * 11, 0, z, 0.13, y + 0.4, 0.13);
    for (const e of [-0.6, 0, 0.6]) { s.dark.box(0xb7b2a6, 0, y, z + e, 88, 0.035, 0.035); let x = -43.4; const kind = rnd(); while (x < 43) { const w = 0.55 + rnd() * 0.75, h = 0.8 + rnd() * 0.9; if (rnd() < 0.72) s.dark.box(kind < 0.35 ? pick(cloth.slice(0, 5)) : pick(cloth), x + w / 2, y - h, z + e + (rnd() - 0.5) * 0.12, w * 0.94, h, 0.05); x += w; } }
  }
  const o = s.build('concrete', 'paint'); o.add(made(water, 'glass')); return o;
}

export default [
  { name: 'Chhatrapati Shivaji Maharaj Terminus', lat: 18.939863, lon: 72.835403, look: 264, build: terminus, move: glow(0xffb070, 0.75) },
  { name: 'BMC Building', lat: 18.940664, lon: 72.834292, look: 150, build: corporation, move: glow(0xffc07a, 0.75, 60) },
  { name: 'Rajabai Clock Tower', lat: 18.929662, lon: 72.830036, look: 270, build: rajabai, move: glow(0xffc887, 0.7, 70) },
  { name: 'Bombay High Court', lat: 18.931116, lon: 72.830371, look: 279, build: court, move: glow(0xffc887, 0.45) },
  { name: 'Chhatrapati Shivaji Maharaj Vastu Sangrahalaya', lat: 18.926881, lon: 72.832657, look: 219, build: museum, move: glow(0xffd39a, 0.6) },
  { name: 'Flora Fountain', lat: 18.932491, lon: 72.831501, look: 219, build: flora, move: glow(0xffe0b0, 0.6, 12) },
  { name: 'Asiatic Society Town Hall', lat: 18.931828, lon: 72.836157, look: 279, build: townhall, move: glow(0xffe2b8, 0.5) },
  { name: 'Crawford Market', lat: 18.94745, lon: 72.834341, look: 290, build: crawford, move: glow(0xffc887, 0.4) },
  { name: 'Gateway of India', lat: 18.921963, lon: 72.834561, look: 321, build: gateway, move: glow(0xffb35c, 0.8, 40) },
  { name: 'Taj Mahal Palace', lat: 18.9219, lon: 72.833091, look: 114, build: taj, move: glow(0xffc680, 0.7, 55) },
  { name: 'Bandra–Worli Sea Link', lat: 19.0353, lon: 72.81694, look: 104, build: sealink, move: (o, _t, night) => flood(o, night, 0xffd9a8, 0.8, 130) },
  { name: 'Haji Ali Dargah', lat: 18.982814, lon: 72.808988, look: 160, build: hajiali, move: glow(0xfff0d0, 0.8, 32) },
  { name: 'Siddhivinayak Temple', lat: 19.016876, lon: 72.830402, look: 234, build: siddhivinayak, move: glow(0xffd48a, 0.9, 38) },
  { name: 'Mount Mary Basilica', lat: 19.046565, lon: 72.822642, look: 267, build: mountmary, move: glow(0xffe2b8, 0.7, 30) },
  { name: 'Mahalaxmi Dhobi Ghat', lat: 18.982688, lon: 72.825071, look: 215, build: dhobighat },
] satisfies Landmark[];
