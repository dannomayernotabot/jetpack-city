import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { bar, box, dye, group, lights, made, shine, type Parts, type P3 } from '../../../src/landmarks/kit';

/** Loose triangles of one colour. Four corners make two. */
function faces(list: P3[][], colour: number) {
  const pos: number[] = [];
  for (const f of list) for (const i of f.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) pos.push(...f[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return dye(g, colour);
}

// The slipway halls of the old shipyard: rows of concrete posts under three long roofs of steel and clear sheet.
const POST = 0xaaa18f, STEEL = 0x5d676b, SHEET = 0xaeb9bb, HALLS: [number, number, number, number][] = [[-35, -14.6, -89, 85], [-14.6, 5, -89, 89], [5, 25.4, -72, 88]];
export const posts = () => [-35, -14.6, 5, 25.4].flatMap((x) => Array.from({ length: 15 }, (_, i): [number, number] => [x, -88 + i * 12.5]).filter(([, z]) => x < 20 || z > -72));
function halls() {
  const p: Parts = [], steel: Parts = [], sheet: Parts = [], paint: Parts = [], lamp: Parts = [], eave = 13.5, ridge = 18.5;
  for (const [x, z] of posts()) p.push(dye(box(0.9, eave + 1, 1.3, x, eave / 2 - 0.5, z), POST), dye(box(1.5, 0.9, 1.7, x, 0.1, z), POST), dye(box(1.5, 0.6, 1.9, x, 8.4, z), POST));
  for (const x of [-35, -14.6, 5, 25.4]) { const a = x > 20 ? -72 : -89; p.push(dye(box(0.7, 1.1, 88 - a, x, eave - 0.4, (88 + a) / 2), POST), dye(box(0.5, 0.7, 88 - a, x, 8.9, (88 + a) / 2), POST)); }
  for (const [a, b, z0, z1] of HALLS) {
    const m = (a + b) / 2, n = Math.round((z1 - z0) / 12.5);
    for (let i = 0; i <= n; i++) {
      const z = z0 + (z1 - z0) * i / n;
      steel.push(dye(bar([a, eave, z], [m, ridge, z], 0.14, 0.14, 4), STEEL), dye(bar([b, eave, z], [m, ridge, z], 0.14, 0.14, 4), STEEL), dye(bar([a, eave, z], [b, eave, z], 0.12, 0.12, 4), STEEL));
      for (let k = 1; k < 6; k++) { const x = a + (b - a) * k / 6, y = eave + (ridge - eave) * (1 - Math.abs(k - 3) / 3), u = a + (b - a) * (k - 0.5 + (k < 3 ? 0.5 : k > 3 ? -0.5 : 0)) / 6; steel.push(dye(bar([x, eave, z], [u, y, z], 0.07, 0.07, 3), STEEL)); if (k < 5) steel.push(dye(bar([x, eave, z], [a + (b - a) * (k + 1) / 6, eave + (ridge - eave) * (1 - Math.abs(k - 2) / 3), z], 0.06, 0.06, 3), STEEL)); }
    }
    // Sheets with open strips between them, so that light still falls on the ground.
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const e = s < 0 ? a : b, t = k / 5, u = (k + 0.62) / 5, y = (v: number) => eave + 0.2 + (ridge - eave) * v, x = (v: number) => e + (m - e) * v; sheet.push(faces([[[x(t), y(t), z0], [x(t), y(t), z1], [x(u), y(u), z1], [x(u), y(u), z0]]], SHEET)); steel.push(dye(bar([x(t), y(t) - 0.15, z0], [x(t), y(t) - 0.15, z1], 0.08, 0.08, 4), STEEL)); }
  }
  // The gallery and the workshop of the company stand inside, behind gables in yellow, blue and black.
  for (const [x, w, z, d, c, e] of [[14.8, 16, 12, 52, 0x3d5a78, 0xd9b233], [14.8, 16, 62, 34, 0x33373a, 0xa63d31], [-24.6, 15, 58, 44, 0x42464a, 0x3d5a78]]) {
    p.push(dye(box(w, 7.6, d, x, 3.8, z), 0x8d8980));
    for (const s of [-1, 1]) {
      const f = z + s * (d / 2 + 0.1);
      paint.push(faces([[[x - w / 2, 0, f], [x + w / 2, 0, f], [x + w / 2, 7.6, f], [x - w / 2, 7.6, f]], [[x - w / 2, 7.6, f], [x + w / 2, 7.6, f], [x, 11.8, f]]], c), faces([[[x - w / 2 + 1, 4.6, f + s * 0.1], [x, 4.6, f + s * 0.1], [x, 10.8, f + s * 0.1], [x - w / 2 + 1, 7.5, f + s * 0.1]]], e));
      lamp.push(dye(box(w * 0.5, 2.8, 0.1, x, 1.5, f + s * 0.12), 0x4b4a42));
    }
    paint.push(faces([[[x - w / 2, 7.6, z - d / 2], [x - w / 2, 7.6, z + d / 2], [x, 11.8, z + d / 2], [x, 11.8, z - d / 2]], [[x + w / 2, 7.6, z - d / 2], [x + w / 2, 7.6, z + d / 2], [x, 11.8, z + d / 2], [x, 11.8, z - d / 2]]], 0x74797a));
    for (let k = 0; k < d / 6; k++) for (const s of [-1, 1]) lamp.push(dye(box(0.1, 2.4, 3.6, x + s * (w / 2 + 0.06), 4, z - d / 2 + 3 + k * 6), 0x3b444a));
  }
  return group(made(p, 'concrete'), solid(steel, 0.6, 0.4), solid(sheet, 0.35, 0.2), made(paint, 'paint'), lights(lamp, 0xffcf86));
}
export default [
  { name: 'Nefs Dubigeon', lat: 47.2055, lon: -1.564137, look: 343, build: halls, move(o, _, night) { shine(o, night, 0.8); } },
] satisfies Landmark[];
