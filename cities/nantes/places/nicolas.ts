import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { arched } from '../../../src/landmarks/famous';
import { solid } from '../../../src/landmarks/seattle';
import { box, dye, flood, group, made, ngon, prism, rect, type Parts, type P2, type P3 } from '../../../src/landmarks/kit';

/** Loose triangles of one colour. Four corners make two. */
function faces(list: P3[][], colour: number) {
  const pos: number[] = [];
  for (const f of list) for (const i of f.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) pos.push(...f[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return dye(g, colour);
}
/** The four corners of a strip from a to b, w metres wide. */
function strip(a: P2, b: P2, w: number): P2[] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (b[1] - a[1]) / l * w / 2, v = -(b[0] - a[0]) / l * w / 2;
  return [[a[0] + u, a[1] + v], [b[0] + u, b[1] + v], [b[0] - u, b[1] - v], [a[0] - u, a[1] - v]];
}
/** A steep roof along a line. hip: how far the ridge ends stand in, 0 for gables. */
function roof(a: P2, b: P2, w: number, y: number, top: number, hip: number, colour: number, over = 0.35) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], e = hip ? over : 0;
  const a1: P2 = [a[0] - d[0] * e, a[1] - d[1] * e], b1: P2 = [b[0] + d[0] * e, b[1] + d[1] * e];
  const [p, q, r, s] = strip(a1, b1, w + 2 * over).map(([x, z]): P3 => [x, y, z]);
  const m: P3 = [a[0] + d[0] * hip, top, a[1] + d[1] * hip], n: P3 = [b[0] - d[0] * hip, top, b[1] - d[1] * hip];
  return faces([[p, q, n, m], [r, s, m, n], [q, r, n], [s, p, m]], colour);
}
/** A cone or a spire over any outline. */
function spire(ring: P2[], y0: number, y1: number, colour: number) {
  const c: P2 = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length) as P2;
  return prism(ring, y0, y1, colour, ring.map(([x, z]) => [c[0] + (x - c[0]) * 0.02, c[1] + (z - c[1]) * 0.02] as P2));
}

const STONE = 0xe4dfd0, SHADE = 0xcbc4b2, SLATE = 0x55606a, GLASS = 0x29323b;
/** Lassus drew it in the 1840s. The spire over the west door is 85 metres high and closes the view from Place Royale. */
function basilica() {
  const p: Parts = [], slate: Parts = [], glass: Parts = [];
  p.push(prism(rect(11.4, 11.4, 0, -34), -2, 35, STONE), prism(rect(28, 6, 0, -32), -2, 12, STONE));
  for (const y of [11.6, 22, 34.4]) p.push(prism(rect(12.6, 12.6, 0, -34), y, y + 0.6, SHADE));
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    p.push(prism(rect(2.2, 2.2, a * 5.6, -34 + b * 5.6), -2, 31, STONE), spire(rect(2.4, 2.4, a * 5.6, -34 + b * 5.6), 31, 36, SHADE));
    // Open turrets stand at the corners of the belfry.
    p.push(prism(ngon(1.1, 8, 0, a * 4.3, -34 + b * 4.3), 35, 45, STONE), spire(ngon(1.4, 8, 0, a * 4.3, -34 + b * 4.3), 45, 52, SHADE));
  }
  // The bell openings, two to a side, and the octagon above them.
  for (let k = 0; k < 4; k++) for (const x of [-2.1, 2.1]) {
    const put = (g: ReturnType<typeof dye>) => g.rotateY(k * Math.PI / 2).translate(0, 0, -34);
    glass.push(put(dye(box(1.7, 9.4, 0.2, x, 28, -5.72), GLASS)));
    p.push(put(arched(3.2, 11.4, 0.5, 1.7, 9, -5.95, STONE).translate(x, 23, 0)));
    for (let i = 0; i < 5; i++) p.push(put(dye(box(1.7, 0.16, 0.4, x, 24.6 + i * 1.6, -5.8), SHADE)));
  }
  p.push(prism(ngon(4.3, 8, Math.PI / 8, 0, -34), 35, 50, STONE));
  for (let i = 0; i < 8; i++) glass.push(dye(box(1.5, 8.4, 0.2, 0, 42.4, -4.02).rotateY(i * Math.PI / 4).translate(0, 0, -34), GLASS));
  p.push(prism(ngon(4.7, 8, Math.PI / 8, 0, -34), 49.6, 50.4, SHADE), spire(ngon(4.4, 8, Math.PI / 8, 0, -34), 50.2, 84, STONE));
  for (let i = 0; i < 8; i++) p.push(spire(rect(1.2, 1, 0, -4.1), 50, 55.6, SHADE).rotateY(i * Math.PI / 4).translate(0, 0, -34));
  for (const y of [58, 66, 74]) { const r = 4.4 * (84 - y) / 33.8 + 0.12; p.push(prism(ngon(r, 8, Math.PI / 8, 0, -34), y, y + 0.5, SHADE)); }
  p.push(dye(box(0.2, 2.4, 0.2, 0, 84.6, -34), 0x5a5a55), dye(box(1.3, 0.2, 0.2, 0, 85, -34), 0x5a5a55));
  // The door under the tower, then nave, aisles, transept and choir.
  for (let i = 0; i < 4; i++) p.push(arched(7.6 - i * 0.8, 10 - i * 0.7, 0.6, 5.2 - i * 0.7, 5, -41 + i * 0.4, i % 2 ? SHADE : STONE));
  glass.push(dye(box(3, 7, 0.2, 0, 3.5, -39.75), 0x54382a));
  p.push(prism(rect(10.4, 48, 0, -4), -2, 27, STONE), prism(rect(28, 27, 0, -17), -2, 12.5, STONE), prism(rect(28.6, 11.4, 0, 1), -2, 25.4, STONE), prism(rect(18, 16, 0, 17), -2, 14, STONE), prism(ngon(5.2, 8, Math.PI / 8, 0, 18), -2, 27, STONE));
  slate.push(roof([0, -28], [0, 19], 10.8, 27, 34, 0, SLATE), roof([-14.3, 1], [14.3, 1], 11.6, 25.4, 34.4, 0, SLATE), spire(ngon(5.6, 8, Math.PI / 8, 0, 19), 27, 34, SLATE));
  for (const s of [-1, 1]) {
    p.push(prism([[s * 14.2, -4.8], [s * 14.2, 6.8], [s * 14.3, 1]], 25, 25.4, STONE));
    slate.push(roof([s * 10, -30], [s * 10, -4.6], 8.6, 12.5, 17, 0, SLATE));
    for (let i = 0; i < 5; i++) {
      const z = -27.4 + i * 5;
      glass.push(dye(box(0.2, 6.4, 2, s * 14.02, 7, z), GLASS), dye(box(0.2, 5.6, 2, s * 5.24, 22, z), GLASS));
      p.push(prism(rect(2, 0.9, s * 14.6, z + 2.5), -2, 13.6, STONE), spire(rect(1.2, 1, s * 14.4, z + 2.5), 13.6, 17.6, SHADE), dye(box(9.6, 0.6, 0.6, s * 9.6, 18.2, z + 2.5), SHADE));
    }
    glass.push(dye(box(0.2, 13, 5, s * 14.36, 15, 1), GLASS));
    for (let i = 0; i < 4; i++) p.push(dye(box(0.3, 13, 0.24, s * 14.44, 15, -0.9 + i * 1.27), STONE));
    // The aisles end in their own small doors beside the tower.
    p.push(spire(ngon(1.3, 8, 0, s * 14, -34.6), 19, 24.5, SHADE), prism(ngon(1.1, 8, 0, s * 14, -34.6), -2, 19, STONE), prism(ngon(1.3, 8, 0, s * 14, -34.6), 12, 12.5, SHADE), faces([[[s * 5.4, 12, -35], [s * 14, 12, -35], [s * 5.4, 17.4, -35]]].map((t) => t as P3[]), STONE));
    for (let i = 0; i < 3; i++) p.push(arched(4.6 - i * 0.6, 6.4 - i * 0.5, 0.5, 3.2 - i * 0.5, 3.4, -36.2 + i * 0.35, i % 2 ? SHADE : STONE).translate(s * 9.8, 0, 0));
    glass.push(dye(box(1.9, 4.6, 0.2, s * 9.8, 2.3, -35.1), 0x54382a), dye(box(1.6, 3, 0.2, s * 9.8, 9.2, -35.08), GLASS));
  }
  for (let i = 0; i < 7; i++) {
    const a = (i - 3) * 0.52 + Math.PI / 2, x = 13 * Math.cos(a), z = 22 + 13.4 * Math.sin(a), ring = ngon(3.9, 8, a, x, z);
    p.push(prism(ring, -2, 12, STONE)); slate.push(spire(ngon(4.2, 8, a, x, z), 12, 16.4, SLATE));
    glass.push(dye(box(0.2, 5.6, 1.5, 3.66, 6.4, 0).rotateY(-a).translate(x, 0, z), GLASS));
  }
  return group(made(p, 'stone'), made(slate, 'slate'), solid(glass, 0.3, 0.25));
}

export default [
  { name: 'Basilique Saint-Nicolas', lat: 47.21552, lon: -1.557752, look: 177.7, build: () => { const o = basilica(); o.children.forEach((c) => c.translateX(2.1)); return o; },
    move(o, _, night) { flood(o, night, 0xffe0b0, 0.38, 60); } },
] satisfies Landmark[];
