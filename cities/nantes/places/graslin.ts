import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { Facade, box, copies, dye, flood, group, join, lathe, made, prism, rect, type Parts, type P2, type P3 } from '../../../src/landmarks/kit';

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

const WHITE = 0xe6decb, SHADE = 0xcfc6b1, STEP = 0xb0a794, DARK = 0x262d33;
/** The theatre of 1788: eight Corinthian columns at the top of a flight of steps, and eight figures over them. */
function theatre() {
  const p: Parts = [], dark: Parts = [], metal: Parts = [], walls = new Facade();
  walls.ring(rect(31.6, 54, 0, 7.6), -1, 14.6, { style: 'plaster', colour: WHITE, bay: 4.4, floor: 5.2, seed: 0.4, skip: [0] });
  p.push(prism(rect(32.6, 55, 0, 7.6), 14.4, 15.4, SHADE), prism(rect(23, 50, 0, 8), 15.4, 18, WHITE));
  // The front: plain wings on both sides of a deep porch.
  for (const s of [-1, 1]) {
    p.push(prism(rect(6.4, 12, s * 12.9, -24.4), -1, 14.4, WHITE), dye(box(6, 0.3, 0.3, s * 12.9, 3.4, -30.5), SHADE));
    dark.push(dye(box(1.2, 2.6, 0.12, s * 14.6, 3.6, -30.45), 0x4a5560));
    for (let i = 0; i < 8; i++) p.push(dye(box(2.6 - (i % 3) * 0.3, 0.08, 0.05, s * 11.6, 6 + i * 0.42, -30.43), 0x9d9482));
    p.push(lathe([[0, -0.1], [0.8, -0.1], [0.8, 0.12], [0, 0.12]], SHADE, 20).rotateX(Math.PI / 2).translate(s * 12.9, 12.2, -30.4));
    metal.push(lathe([[0.32, 0], [0.18, 0.5], [0.1, 1], [0.08, 3.6], [0.24, 3.8]], 0x2c3335, 8).translate(s * 15.4, 0, -33.6), dye(box(0.55, 0.8, 0.55, s * 15.4, 4.3, -33.6), 0xf0e6c8));
  }
  p.push(prism(rect(19.4, 1, 0, -24), 1.9, 14.4, SHADE), prism(rect(20, 8.4, 0, -28), 13, 14.4, SHADE));
  for (let i = 0; i < 7; i++) { const x = (i - 3) * 2.76; dark.push(dye(box(2, 9.3, 0.2, x, 6.6, -24.6), DARK)); metal.push(dye(box(0.1, 9.3, 0.3, x, 6.6, -24.7), 0x6d6248), dye(box(2, 0.14, 0.3, x, 5, -24.7), 0x6d6248), dye(box(2, 0.14, 0.3, x, 8.4, -24.7), 0x6d6248)); }
  for (let i = 0; i < 11; i++) p.push(prism(rect(23 + (10 - i) * 0.1, 7.6 + (10 - i) * 0.42, 0, -28.4 - (10 - i) * 0.21), -1, 0.17 + i * 0.17, i % 2 ? STEP : 0xbab19e));
  // A column with its leaves, eleven metres with the base.
  const flutes = lathe([[0.72, 0], [0.72, 0.3], [0.6, 0.42], [0.55, 0.6], [0.55, 4], [0.47, 9.3], [0.52, 9.4]], WHITE, 18);
  const leaves: Parts = [lathe([[0.47, 9.4], [0.52, 10], [0.74, 10.5]], WHITE, 16), dye(box(1.5, 0.22, 1.5, 0, 10.62, 0), WHITE)];
  for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) leaves.push(dye(box(0.26, 0.5, 0.12, 0, 9.7 + k * 0.42, -0.56 - k * 0.1).rotateY((i + k / 2) * Math.PI / 4), SHADE));
  const column = join([flutes, ...leaves]);
  p.push(...copies(column, Array.from({ length: 8 }, (_, i) => ({ x: (i - 3.5) * 2.76, y: 2, z: -31.2 }))));
  p.push(prism(rect(21.4, 9, 0, -28.2), 12.7, 13.8, WHITE), prism(rect(21.6, 9.2, 0, -28.2), 13.8, 14.6, SHADE), prism(rect(33.6, 14, 0, -24.6), 14.6, 15.1, WHITE), prism(rect(22.8, 10.4, 0, -28.2), 14.6, 15.5, WHITE));
  for (let i = 0; i < 32; i++) p.push(dye(box(0.32, 0.3, 0.4, (i - 15.5) * 0.69, 14.45, -33), WHITE));
  p.push(prism(rect(21.8, 8, 0, -27.8), 15.5, 17.9, WHITE), prism(rect(22.6, 8.8, 0, -27.8), 17.9, 18.4, SHADE));
  // Eight muses, each a little different.
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * 2.76, t = 0.25 * ((i * 3) % 5 - 2);
    p.push(dye(box(0.9, 0.35, 0.9, x, 18.55, -31.4), SHADE), lathe([[0.36, 0], [0.38, 0.1], [0.27, 0.9], [0.3, 1.35], [0.1, 1.62], [0.14, 1.72], [0.15, 1.9], [0, 2.02]], WHITE, 10).translate(x, 18.7, -31.4), dye(box(0.14, 0.75, 0.16, 0.3, 1.1, -0.1).rotateZ(t).translate(x, 18.7, -31.4), WHITE));
  }
  const slate = [roof([0, -22], [0, 33], 22, 18, 22.4, 7, 0x5a646c), faces([[[-15.8, 15.4, -19], [-15.8, 15.4, 34], [-11.4, 17, 34], [-11.4, 17, -19]], [[15.8, 15.4, -19], [15.8, 15.4, 34], [11.4, 17, 34], [11.4, 17, -19]]], 0x5a646c)];
  return group(made(p, 'stone'), walls.mesh(), made(slate, 'slate'), solid(dark, 0.2, 0.3), solid(metal, 0.5, 0.4));
}
export default [
  { name: 'Théâtre Graslin', lat: 47.213646, lon: -1.562223, look: 181.3, build: theatre, move(o, _, night) { flood(o, night, 0xffd79c, 0.45, 24); } },
] satisfies Landmark[];
