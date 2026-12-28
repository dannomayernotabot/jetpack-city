import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { Facade, bar, box, dye, flood, group, join, lathe, made, ngon, prism, type P2, type P3, type Parts } from '../../../src/landmarks/kit';

const GRANITE = 0xb9b1a4, LIGHT = 0xcfc8ba, BRONZE = 0x34453e, MARBLE = 0xf0ece2;
const at = (g: THREE.BufferGeometry, turn: number, r: number, y = 0) => g.translate(0, y, -r).rotateY(turn);

/** Nantes in white marble, standing, one arm raised, with a crown. */
function lady(): Parts {
  const c = MARBLE;
  return [
    lathe([[0.62, 0], [0.7, 0.1], [0.56, 0.7], [0.5, 1.4], [0.42, 1.85], [0.47, 2.2], [0.42, 2.55], [0.16, 2.72], [0.13, 2.86], [0, 2.9]], c, 14),
    dye(new THREE.SphereGeometry(0.21, 12, 9).scale(0.9, 1.15, 1).translate(0, 3.04, 0), c), lathe([[0.2, 3.18], [0.24, 3.4], [0.17, 3.36]], c, 8),
    dye(bar([0.36, 2.5, 0], [0.66, 2.95, -0.1], 0.12, 0.1, 7), c), dye(bar([0.66, 2.95, -0.1], [0.6, 3.6, -0.16], 0.1, 0.06, 7), c),
    dye(bar([-0.36, 2.5, 0], [-0.55, 1.95, -0.2], 0.13, 0.1, 7), c), dye(bar([-0.55, 1.95, -0.2], [-0.1, 1.85, -0.45], 0.1, 0.07, 7), c),
    ...[-0.34, -0.1, 0.16, 0.38].map((x) => dye(bar([x * 1.4, 0.05, -0.52], [x, 1.9, -0.38], 0.09, 0.05, 5), c)),
  ];
}
/** A river as a figure leaning on an urn, along x. */
function river(flip: number): Parts {
  const b = BRONZE, x = (v: number) => v * flip;
  return [
    dye(new THREE.SphereGeometry(1, 12, 9).scale(0.46, 0.66, 0.4).rotateZ(-0.5 * flip).translate(x(-0.55), 0.95, 0), b), dye(new THREE.SphereGeometry(0.25, 10, 8).translate(x(-0.72), 1.78, -0.05), b),
    dye(bar([x(-0.3), 0.5, -0.1], [x(0.7), 0.72, -0.25], 0.3, 0.22, 8), b), dye(bar([x(0.7), 0.72, -0.25], [x(1.5), 0.2, -0.2], 0.2, 0.11, 8), b), dye(bar([x(-0.2), 0.36, 0.12], [x(1.55), 0.16, 0.1], 0.25, 0.11, 8), b),
    dye(bar([x(-0.3), 1.35, -0.2], [x(0.25), 1.15, -0.45], 0.13, 0.09, 7), b), dye(bar([x(0.25), 1.15, -0.45], [x(0.35), 1.65, -0.5], 0.09, 0.06, 7), b),
    dye(bar([x(-0.85), 1.35, 0], [x(-1.15), 0.75, -0.1], 0.13, 0.1, 7), b), lathe([[0.2, -0.45], [0.34, -0.1], [0.3, 0.25], [0.18, 0.4], [0.24, 0.5]], b, 10).rotateZ(1.9 * flip).translate(x(-1.2), 0.4, -0.2),
  ];
}
function loire(): Parts {
  const b = BRONZE;
  return [
    lathe([[0.95, 0], [0.88, 0.5], [0.72, 1], [0.5, 1.35], [0.46, 1.9], [0.44, 2.25], [0.15, 2.45], [0, 2.5]], b, 14), dye(new THREE.SphereGeometry(0.27, 12, 9).scale(0.9, 1.15, 1).translate(0, 2.72, -0.05), b),
    dye(box(1.15, 0.5, 0.95, 0, 0.95, -0.45), b), ...[-1, 1].flatMap((s) => [dye(bar([s * 0.3, 1, -0.75], [s * 0.36, 0.05, -1.05], 0.3, 0.26, 8), b), dye(bar([s * 0.42, 2.15, 0], [s * 0.85, 1.4, -0.25], 0.16, 0.12, 8), b), lathe([[0.17, -0.4], [0.31, -0.1], [0.27, 0.2], [0.2, 0.42]], b, 10).rotateX(-1.5).translate(s * 1, 1.25, -0.45)]),
  ];
}
/** Arcs of falling water, one mesh. */
function water(arcs: [P3, P3, number][]) {
  const parts: Parts = [];
  for (const [a, b, rise] of arcs) for (let i = 0; i < 7; i++) {
    const p = (t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + rise * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    parts.push(dye(bar(p(i / 7), p((i + 1) / 7), 0.028 + i * 0.006, 0.034 + i * 0.006, 5), 0xe8f3f5));
  }
  const m = new THREE.Mesh(join(parts), new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.62, roughness: 0.15, depthWrite: false }));
  return m;
}
function fountain() {
  const p: Parts = [
    // Two steps, the big round basin, then a smaller one and the granite base in the middle.
    prism(ngon(11, 8, Math.PI / 8), -0.6, 0.18, LIGHT), prism(ngon(10, 8, Math.PI / 8), -0.6, 0.36, GRANITE),
    lathe([[8.5, 0.3], [8.5, 1.05], [8.7, 1.15], [8.7, 1.4], [8, 1.4], [8, 0.8]], GRANITE, 48),
    lathe([[5.2, 0.8], [5.2, 2.05], [5.4, 2.15], [5.4, 2.35], [4.9, 2.35], [4.9, 1.9]], LIGHT, 40),
    prism(ngon(2.3, 8, Math.PI / 8), 0.6, 4.6, GRANITE), prism(ngon(2.55, 8, Math.PI / 8), 4.5, 4.8, LIGHT),
  ];
  const bronze: Parts = [lathe([[0.7, 4.7], [0.5, 5.3], [0.55, 5.8], [1.5, 6.15], [2.35, 6.6], [2.45, 6.85], [2.2, 6.8], [1.2, 6.45], [0.5, 6.4], [0.5, 6.9], [0.75, 7.3], [0.7, 7.7], [0.9, 7.85], [0, 7.9]], BRONZE, 32)];
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    p.push(at(dye(box(3.6, 1.5, 1.9), LIGHT), a, 4, 2.4));
    bronze.push(...(i ? river(i % 2 ? 1 : -1) : loire()).map((g) => at(g, a, 4, 3.15)));
    // Children blowing shells sit between the rivers.
    const b = a + Math.PI / 5;
    p.push(at(dye(box(1, 1.8, 1), LIGHT), b, 2.7, 4)); bronze.push(at(dye(new THREE.SphereGeometry(1, 10, 8).scale(0.32, 0.5, 0.32), BRONZE), b, 2.7, 5.4), at(dye(new THREE.SphereGeometry(0.2, 9, 7), BRONZE), b, 2.75, 6), at(dye(bar([0.1, 0, 0], [0.45, 0.35, -0.5], 0.1, 0.16, 7), BRONZE), b, 2.75, 5.8));
  }
  const pool = new THREE.Mesh(join([new THREE.RingGeometry(5, 8.1, 40), new THREE.RingGeometry(2, 5, 32).translate(0, 0, 0.9)].map((g) => { g.deleteAttribute('uv'); return g.rotateX(-Math.PI / 2).translate(0, 1.22, 0); })), new THREE.MeshStandardMaterial({ color: 0x5f7f80, roughness: 0.12, metalness: 0.25 }));
  const arcs: [P3, P3, number][] = [];
  for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10, c = Math.cos(a), s = Math.sin(a); arcs.push([[2.4 * c, 6.8, 2.4 * s], [3.1 * c, 2.2, 3.1 * s], 0.5]); if (i % 2) arcs.push([[7.9 * c, 1.4, 7.9 * s], [5.6 * c, 2.3, 5.6 * s], 1.7]); }
  return group(made(p, 'stone'), solid(bronze, 0.42, 0.55), made(lady().map((g) => g.scale(1.05, 1.05, 1.05).translate(0, 7.85, 0)), 'stone'), pool, water(arcs));
}
/** The house on the east side. The map joins it to a low shop, which would leave its whole front without windows. */
export const HOUSE: P2[] = [[-1.3, -14.7], [-12, -9.2], [-5.4, 4.1], [-0.4, 14.6], [12.7, 7.8], [6.7, -1.6]];
function house() {
  const walls = new Facade(), c: P2 = [0, 1].map((k) => HOUSE.reduce((s, p) => s + p[k], 0) / HOUSE.length) as P2, to = (t: number) => HOUSE.map(([x, z]): P2 => [c[0] + (x - c[0]) * t, c[1] + (z - c[1]) * t]);
  walls.ring(HOUSE, 0, 16.4, { style: 'plaster', colour: 0xded6c4, bay: 2.9, floor: 3.3, shop: true, seed: 0.37 });
  const trim: Parts = [prism(to(1.03), 16.2, 16.8, 0xefe9db), prism(to(1.012), 4, 4.3, 0xefe9db)], slate: Parts = [prism(to(1), 16.8, 20, 0x515c66, to(0.87)), prism(to(0.87), 20, 21, 0x515c66, to(0.5))];
  for (let i = 0; i < HOUSE.length; i++) {
    const a = HOUSE[i], b = HOUSE[(i + 1) % HOUSE.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(l / 3.4); if (l < 6) continue;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = c[0] + (a[0] + (b[0] - a[0]) * t - c[0]) * 0.95, z = c[1] + (a[1] + (b[1] - a[1]) * t - c[1]) * 0.95, turn = -Math.atan2(b[1] - a[1], b[0] - a[0]); trim.push(dye(box(1.3, 2.1, 1.5).rotateY(turn).translate(x, 17.9, z), 0xe6dfcd)); slate.push(dye(box(0.85, 1.5, 1.6).rotateY(turn).translate(x, 17.8, z), 0x28323a)); }
  }
  for (const t of [0.3, -0.35]) trim.push(dye(box(0.9, 3.4, 2, c[0] + t * 12, 21.5, c[1] - t * 9), 0xb0765a));
  return group(walls.mesh(), made(trim, 'stone'), made(slate, 'slate'));
}
export default [
  { name: 'Place Royale, east side', lat: 47.214563, lon: -1.557869, look: 0, build: house },
  { name: 'Place Royale', lat: 47.214487, lon: -1.558346, look: 178, body: [ngon(10, 16)], build: fountain,
    move(o, _, night) { flood(o, night, 0x7f9cff, 0.55, 9); } },
] satisfies Landmark[];
