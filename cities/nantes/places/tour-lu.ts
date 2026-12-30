import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { bar, box, dye, flood, group, lathe, lights, made, shine, type P2, type Parts, type P3 } from '../../../src/landmarks/kit';

/** Loose triangles of one colour. Four corners make two. */
function faces(list: P3[][], colour: number) {
  const pos: number[] = [];
  for (const f of list) for (const i of f.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) pos.push(...f[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return dye(g, colour);
}

const IVORY = 0xe9e1cd, SHADE = 0xcdc3ab, BLUE = 0x4ba3c4, PINK = 0xd6a3b2, RED = 0x7c3a30, GOLD = 0xb99348, GLASS = 0x2f5260;
/** The last of the two towers of the biscuit works, from 1909, repainted in 1998. */
function tower() {
  const p: Parts = [], paint: Parts = [], glass: Parts = [], gold: Parts = [], lamp: Parts = [], ring = (n: number, f: (turn: number, i: number) => void) => { for (let i = 0; i < n; i++) f(i / n * Math.PI * 2, i); };
  const put = (g: THREE.BufferGeometry, turn: number) => g.rotateY(turn);
  p.push(lathe([[4.75, -5], [4.75, 1.1], [4.55, 1.3]], SHADE, 40));
  // Blue below, pink with rising rays above it.
  paint.push(lathe([[4.45, 1.2], [4.45, 7.4]], BLUE, 40), lathe([[4.45, 8], [4.45, 13.1]], PINK, 40));
  p.push(lathe([[4.45, 7.3], [4.75, 7.4], [4.8, 7.9], [4.45, 8.05]], IVORY, 40), lathe([[4.45, 13], [4.8, 13.2], [5.1, 13.9], [5.15, 14.4], [4.7, 14.5], [4.7, 15.8], [5, 16], [5.25, 16.6], [5.25, 17], [4.7, 17.1]], IVORY, 40));
  ring(4, (a) => {
    for (let k = -5; k <= 5; k++) { const t = k * 0.066, u = k * 0.115; p.push(dye(bar([4.5 * Math.sin(t), 8.2, -4.5 * Math.cos(t)], [4.5 * Math.sin(u), 12.9, -4.5 * Math.cos(u)], 0.05, 0.09, 4), 0xf2e7dc).rotateY(a + Math.PI / 4)); }
    // A window with a balcony between the painted fields.
    p.push(put(dye(box(3.1, 5.2, 0.5, 0, 4.7, -4.4), IVORY), a), put(dye(box(3.5, 0.35, 1.5, 0, 2, -4.9), SHADE), a));
    for (const x of [-0.95, 0, 0.95]) { glass.push(put(dye(box(0.74, 3.2, 0.1, x, 4.4, -4.68), GLASS), a)); paint.push(put(dye(box(0.1, 3.2, 0.2, x + 0.42, 4.4, -4.7), RED), a)); }
    for (let i = -5; i <= 5; i++) p.push(put(lathe([[0.09, 2.15], [0.13, 2.45], [0.07, 2.9]], IVORY, 6).translate(i * 0.3, 0, -5.5), a));
    p.push(put(dye(box(3.6, 0.16, 0.25, 0, 3, -5.5), IVORY), a), put(dye(new THREE.TorusGeometry(1.25, 0.28, 8, 20, Math.PI).translate(0, 7.6, -4.6), IVORY), a), put(dye(new THREE.SphereGeometry(0.7, 12, 9).scale(1.2, 1, 0.5).translate(0, 8.5, -4.6), IVORY), a));
  });
  ring(24, (a) => p.push(put(dye(box(0.42, 0.7, 0.4, 0, 15.2, -4.8), SHADE), a)));
  ring(16, (a) => p.push(put(lathe([[0.1, 17.1], [0.16, 17.5], [0.08, 18]], IVORY, 6).translate(0, 0, -4.75), a)));
  p.push(lathe([[4.85, 18], [4.85, 18.2], [4.4, 18.2]], IVORY, 40));
  // The egg-shaped dome with eight ribs and tall round-headed windows.
  const shell: P2[] = [[4.4, 17], [4.45, 18.4], [4.36, 19.8], [4.08, 21.2], [3.6, 22.6], [2.9, 24], [2.2, 25], [1.75, 25.6]];
  const radius = (y: number) => { let i = 1; while (i < shell.length - 1 && y > shell[i][1]) i++; const [r, a] = shell[i - 1], [s, b] = shell[i]; return r + (s - r) * (y - a) / (b - a); };
  p.push(lathe(shell, IVORY, 48));
  ring(8, (a) => {
    for (let i = 1; i < shell.length; i++) p.push(put(dye(bar([0, shell[i - 1][1], -shell[i - 1][0] - 0.05], [0, shell[i][1], -shell[i][0] - 0.05], 0.3, 0.27, 7), SHADE), a + Math.PI / 8));
    p.push(put(lathe([[0.2, 24.4], [0.34, 24.9], [0.12, 25.5]], IVORY, 7).translate(0, 0, -3.05), a + Math.PI / 8));
    const row = (y: number) => { const w = y < 21.4 ? 1.08 : 1.08 * Math.sqrt(Math.max(0, 1 - ((y - 21.4) / 1.9) ** 2)), r = radius(y) + 0.07; return [-w, w].map((x): [number, number, number] => [x, y, -Math.sqrt(Math.max(0, r * r - x * x))]); };
    for (let i = 0; i < 9; i++) { const [q, r] = row(18.6 + i * 0.52), [s, t] = row(18.6 + (i + 1) * 0.52); glass.push(put(faces([[q, r, t, s]], GLASS), a)); for (const [u, v] of [[q, s], [r, t]]) p.push(put(dye(bar(u, v, 0.12, 0.12, 5), IVORY), a)); }
    gold.push(put(dye(box(0.09, 1.7, 0.1, -0.36, 20.6, -radius(20.6) - 0.1), GOLD), a), put(dye(new THREE.TorusGeometry(0.42, 0.06, 6, 16).translate(0.12, 20.5, -radius(20.5) - 0.1), GOLD), a), put(dye(box(0.09, 1.7, 0.1, 0.6, 20.6, -radius(20.6) - 0.05), GOLD), a));
  });
  // Neck, balcony and lantern.
  p.push(lathe([[1.75, 25.4], [1.5, 26], [1.45, 26.8], [1.7, 27.3], [2.3, 27.7], [2.4, 28], [1.4, 28.05]], IVORY, 32));
  ring(12, (a) => p.push(put(dye(box(0.22, 1.3, 0.5, 0, 26.8, -1.65), SHADE), a)));
  gold.push(dye(new THREE.TorusGeometry(2.25, 0.05, 6, 32).rotateX(Math.PI / 2).translate(0, 28.8, 0), GOLD)); ring(16, (a) => gold.push(put(dye(box(0.05, 0.8, 0.05, 0, 28.4, -2.25), GOLD), a)));
  ring(6, (a) => { p.push(put(dye(box(0.5, 2.5, 0.5, 0, 29.2, -1.35), IVORY), a), put(dye(new THREE.TorusGeometry(0.52, 0.14, 6, 12, Math.PI).translate(0, 30, -1.3), IVORY), a + Math.PI / 6)); lamp.push(put(dye(box(0.8, 1.6, 0.06, 0, 29, -1.05), 0xcfe0e0), a + Math.PI / 6)); });
  p.push(lathe([[1.5, 30.4], [1.75, 30.6], [1.6, 30.9]], IVORY, 24)); paint.push(lathe([[1.6, 30.8], [1.5, 31.5], [1.1, 32.2], [0.7, 32.5]], BLUE, 24));
  // The red box with its four round eyes and horns, under the needle.
  paint.push(dye(box(1.5, 1.5, 1.5, 0, 33.3, 0), RED), lathe([[0.75, 32.4], [0.6, 32.6]], RED, 8));
  ring(4, (a) => { gold.push(put(dye(new THREE.TorusGeometry(0.45, 0.09, 8, 20).translate(0, 33.3, -0.78), GOLD), a), put(dye(bar([0.7, 34, -0.7], [1.25, 34.9, -1.25], 0.14, 0.03, 5), GOLD), a)); lamp.push(put(lathe([[0, 0], [0.4, 0]], 0xe7e2cf, 18).rotateX(Math.PI / 2).translate(0, 33.3, -0.8), a)); });
  paint.push(lathe([[1.05, 34], [0.6, 34.4], [0.25, 34.9]], RED, 4).rotateY(Math.PI / 4)); gold.push(dye(bar([0, 34.8, 0], [0, 38.4, 0], 0.07, 0.02, 6), 0x55585a));
  return group(made(p, 'stone'), made(paint, 'paint'), solid(glass, 0.15, 0.4), solid(gold, 0.4, 0.6), lights(lamp, 0xffdf9e));
}
export default [
  { name: 'Tour LU', lat: 47.215452, lon: -1.546205, look: 300, build: tower, move(o, _, night) { flood(o, night, 0xffe1ae, 0.7, 40); shine(o, night, 1.6); } },
] satisfies Landmark[];
