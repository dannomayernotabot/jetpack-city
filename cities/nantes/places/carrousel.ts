import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { bar, box, dye, group, lathe, lights, made, prism, ngon, shine, type P3, type Parts } from '../../../src/landmarks/kit';

/** Loose triangles of one colour. Four corners make two. */
function faces(list: P3[][], colour: number) {
  const pos: number[] = [];
  for (const f of list) for (const i of f.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) pos.push(...f[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return dye(g, colour);
}

// 25 metres high and 22 across. Three merry-go-rounds sit on top of each other: the sea floor, the deep and the waves.
const RED = 0xa6372b, DARK = 0x3b3431, TIMBER = 0xb0a68f, GOLD = 0xc49a3f, TEAL = 0x2f7f80, TAU = Math.PI * 2;
const spin = (g: THREE.BufferGeometry, a: number) => g.rotateY(a);
function fish(c: number, d: number): Parts {
  return [dye(new THREE.SphereGeometry(1, 12, 8).scale(0.45, 0.6, 1.3), c), faces([[[0, 0, 1.1], [0, 0.8, 1.9], [0, -0.8, 1.9]], [[0, 0.5, -0.4], [0, 1.1, 0.4], [0, 0.45, 0.7]]], d), ...[-1, 1].map((s) => dye(new THREE.SphereGeometry(0.13, 7, 5).translate(s * 0.36, 0.18, -0.85), 0xf4ecd0))];
}
function carousel() {
  const p: Parts = [], dark: Parts = [], paint: Parts = [], gold: Parts = [], lamp: Parts = [], beasts: Parts = [];
  // Ground level: ticket fronts in black iron and glass around the pit.
  dark.push(lathe([[11.4, -1], [11.4, 3], [11.9, 3.1], [11.9, 3.4], [9.6, 3.6]], DARK, 48));
  for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; lamp.push(spin(dye(box(1.5, 1.7, 0.12, 0, 1.7, -11.45), 0x8c7a56), a)); dark.push(spin(dye(box(0.22, 3, 0.4, 0, 1.5, -11.5), 0x221f1e), a + TAU / 64)); }
  // The grey lattice that carries the upper deck.
  const n = 20, R = 9.6;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, b = (i + 1) / n * TAU, at = (t: number, y: number, r = R): P3 => [r * Math.sin(t), y, -r * Math.cos(t)];
    for (const [y0, y1] of [[3.4, 6.2], [6.2, 9]]) p.push(dye(bar(at(a, y0), at(b, y1), 0.17, 0.17, 4), TIMBER), dye(bar(at(b, y0), at(a, y1), 0.17, 0.17, 4), TIMBER));
    p.push(dye(bar(at(a, 3), at(a, 9.2), 0.26, 0.26, 6), TIMBER)); for (const y of [6.2, 9]) p.push(dye(bar(at(a, y), at(b, y), 0.24, 0.24, 5), TIMBER));
    dark.push(dye(bar(at(a, 9.4, 11.2), at(a, 10.6, 11.2), 0.05, 0.05, 4), DARK), dye(bar(at(a, 10.6, 11.2), at(b, 10.6, 11.2), 0.06, 0.06, 4), DARK), dye(bar(at(a, 10, 11.2), at(b, 10, 11.2), 0.03, 0.03, 4), DARK));
    // Red posts and gathered curtains hold up the crown.
    if (i % 2 === 0) paint.push(lathe([[0.2, 9.4], [0.32, 9.9], [0.2, 10.3], [0.16, 14.6], [0.34, 15.4]], RED, 8).translate(...at(a, 0, 9)));
    if (i % 4 === 0) paint.push(lathe([[0.2, 9.6], [0.55, 10], [0.4, 12.6], [0.75, 15.2]], 0xb84a35, 9).translate(...at(a + TAU / 40, 0, 9)));
  }
  p.push(prism(ngon(11.3, 40), 9, 9.4, 0x8d8069)); dark.push(lathe([[1.5, 0], [1.5, 9], [1.2, 9.4], [1.2, 15.6]], 0x5d7484, 16));
  // The crown: sixteen painted shields in gold frames, leaning out over the edge.
  paint.push(lathe([[9.2, 15.2], [11.2, 15.9], [12.6, 16.6]], 0x5b2c22, 48), lathe([[12.2, 18.2], [11, 18.6], [6, 20], [2.4, 21.2]], RED, 48));
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU, back: Parts = [], edge: Parts = [], s = 2.35;
    back.push(faces([[[-s, 16.3, -12], [s, 16.3, -12], [s, 18.3, -12.75], [-s, 18.3, -12.75]], [[-s, 18.3, -12.75], [s, 18.3, -12.75], [0, 19.3, -13]]], i % 2 ? TEAL : 0x3f6f95));
    for (const [q, r] of [[[-s, 16.3, -12.1], [s, 16.3, -12.1]], [[-s, 18.3, -12.85], [0, 19.35, -13.1]], [[s, 18.3, -12.85], [0, 19.35, -13.1]], [[s, 16.3, -12.1], [s, 18.3, -12.85]]] as [P3, P3][]) edge.push(dye(bar(q, r, 0.17, 0.17, 5), GOLD));
    // A leaping fish on each shield, and a figurehead with a lamp on a curl of iron between them.
    edge.push(dye(new THREE.SphereGeometry(1, 10, 6).scale(0.95, 0.4, 0.14).rotateZ(i % 2 ? 0.3 : -0.3).translate(0.15, 17.3, -12.6), i % 3 ? 0xd98a3d : 0xd9d3b8), faces([[[0.9, 17.45, -12.62], [1.6, 18, -12.8], [1.6, 17, -12.5]]], i % 3 ? 0xd98a3d : 0xd9d3b8));
    const c = a + TAU / 32;
    edge.push(...[lathe([[0.1, 15.6], [0.4, 16.3], [0.35, 17.2], [0.2, 18.2], [0.32, 18.7], [0, 19.1]], 0x8b6a35, 8).translate(0, 0, -12.95), dye(bar([0, 18.7, -12.9], [0, 20.1, -14], 0.06, 0.05, 5), DARK), dye(bar([0, 20.1, -14], [0, 19.4, -15], 0.05, 0.04, 5), DARK)].map((g) => spin(g, TAU / 32)));
    paint.push(...back.map((g) => spin(g, a))); gold.push(...edge.map((g) => spin(g, a))); lamp.push(spin(dye(new THREE.SphereGeometry(0.22, 8, 6).translate(0, 19.3, -15), 0xfff0c8), c));
  }
  // Lantern with a gallery, and the fish that shows the wind.
  dark.push(lathe([[2.3, 21], [2.1, 21.4], [2.5, 23.6], [2.9, 23.9], [2.9, 24.1], [0.6, 24.5], [0.1, 25.4]], 0x6a342b, 16)); gold.push(dye(bar([0, 24.4, 0], [0, 27, 0], 0.07, 0.04, 5), DARK), ...fish(GOLD, GOLD).map((g) => g.scale(0.5, 0.5, 0.6).translate(0, 26.6, 0)));
  for (let i = 0; i < 12; i++) lamp.push(spin(dye(box(0.7, 1.4, 0.1, 0, 22.5, -2.36), 0xe7cf9b), i / 12 * TAU));
  for (const a of [0.9, 3.6]) paint.push(spin(dye(box(3, 3.4, 2.6, 0, 11.2, -12.4), 0xa42c3a), a), spin(dye(box(3.4, 0.3, 3, 0, 13, -12.4), DARK), a));
  // The animals go round on both open levels.
  const colours = [0xd9793a, 0x4a8f8c, 0xc9b27a, 0x9c4038, 0x5a78a0, 0x7f9a4f];
  for (const [r, y, m] of [[7, 11.4, 9], [4.4, 11.9, 6], [6.4, 5.4, 9]]) for (let i = 0; i < m; i++) {
    const a = i / m * TAU, up = y + 0.5 * Math.sin(i * 2.4); beasts.push(...fish(colours[i % 6], colours[(i + 2) % 6]).map((g) => spin(g.rotateY(Math.PI / 2).translate(0, up, -r), a)), spin(dye(bar([0, y - 2, -r], [0, y + 3.4, -r], 0.06, 0.06, 5), GOLD), a));
  }
  const wheel = solid(beasts, 0.45, 0.2); wheel.name = 'wheel';
  return group(made(p, 'wood'), solid(dark, 0.5, 0.35), made(paint, 'paint'), solid(gold, 0.4, 0.45), lights(lamp, 0xffc15e), wheel);
}
export default [
  { name: 'Carrousel des Mondes Marins', lat: 47.205903, lon: -1.567784, look: 349.5, build: carousel,
    move(o, time, night) { shine(o, night, 2.6); const w = o.getObjectByName('wheel'); if (w) w.rotation.y = time * 0.16; } },
] satisfies Landmark[];
