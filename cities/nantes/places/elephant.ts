import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { bar, box, dye, group, lathe, lights, made, shine, type P3, type Parts } from '../../../src/landmarks/kit';

/** Loose triangles of one colour. Four corners make two. */
function faces(list: P3[][], colour: number) {
  const pos: number[] = [];
  for (const f of list) for (const i of f.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) pos.push(...f[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return dye(g, colour);
}

// Twelve metres of tulip wood over steel, as it stands on the forecourt of the Nefs.
const WOOD = 0xb39575, PALE = 0xc7ab88, OLD = 0x967a5e, STEEL = 0x34383a, TUSK = 0xe9dcc0, RED = 0xa13a2c, CLOTH = 0xd8cba6;
const ball = (rx: number, ry: number, rz: number, x: number, y: number, z: number, c: number, n = 18) => dye(new THREE.SphereGeometry(1, n, Math.round(n * 0.7)).scale(rx, ry, rz).translate(x, y, z), c);

function leg(x: number, z: number, step: number): Parts {
  // Thigh, knee, shin and foot are separate shells with the joints showing between them.
  const knee: P3 = [x, 3.7, z - 0.5 * step], ankle: P3 = [x, 1.35, z + 0.35 * step], p: Parts = [];
  p.push(dye(bar([x * 0.92, 7.2, z + 0.2], [knee[0], 4.3, knee[2]], 1.42, 1.02, 14), WOOD), ball(0.95, 0.8, 0.95, ...knee, OLD, 12), dye(bar([knee[0], 3.5, knee[2]], ankle, 0.98, 0.72, 14), PALE));
  p.push(lathe([[0.98, 0.05], [1.12, 0.3], [1.02, 0.85], [0.75, 1.25]], WOOD, 16).scale(1, 1, 1.2).translate(ankle[0], 0, ankle[2] - 0.2));
  for (const a of [-0.55, 0, 0.55]) p.push(ball(0.28, 0.24, 0.2, ankle[0] + Math.sin(a) * 1, 0.32, ankle[2] - 0.2 - Math.cos(a) * 1.28, TUSK, 8));
  return p;
}
function elephant() {
  const wood: Parts = [], steel: Parts = [], paint: Parts = [], cloth: Parts = [], lamp: Parts = [];
  // The barrel of the body: overlapping plates, each a little larger or smaller than the next.
  for (let i = 0; i < 9; i++) { const t = (i - 4) / 4.6, r = Math.sqrt(1 - t * t * 0.8); wood.push(dye(new THREE.CylinderGeometry(1, 1.02, 1.42, 26, 1, true).rotateX(Math.PI / 2).scale(2.55 * r, 2.75 * r, 1).translate(0, 7.3 - Math.abs(t) * 0.2, i * 1.2 - 3.6), [WOOD, PALE, OLD][i % 3])); }
  wood.push(ball(1.75, 1.9, 1.2, 0, 7.2, 6.3, WOOD), ball(2, 2.2, 1.4, 0, 7.6, -4, PALE));
  for (const s of [-1, 1]) wood.push(ball(0.75, 1.8, 1.7, s * 1.9, 6.7, -3.3, PALE, 14), ball(0.75, 1.9, 1.9, s * 1.75, 6.6, 5, WOOD, 14));
  wood.push(...leg(-1.75, -3.4, 1), ...leg(1.75, -3.4, -1), ...leg(-1.7, 5, -1), ...leg(1.7, 5, 1));
  steel.push(dye(bar([0, 7.6, 7.2], [0, 4.4, 8.4], 0.18, 0.08, 7), OLD));
  // Balconies with red roofs hang on both flanks. Riders stand on the deck under the awning.
  for (const s of [-1, 1]) {
    paint.push(dye(box(1.1, 0.35, 7.2, s * 2.95, 7.4, 0.7), 0xb87a45), dye(box(1.4, 0.2, 7.6, s * 3, 9.6, 0.7), RED));
    paint.push(faces([[[s * 2.3, 10.5, -3.1], [s * 2.3, 10.5, 4.5], [s * 3.8, 9.65, 4.5], [s * 3.8, 9.65, -3.1]]], RED));
    for (let i = 0; i < 7; i++) { const z = -2.8 + i * 1.17; paint.push(lathe([[0.11, 7.5], [0.16, 8.2], [0.08, 8.6], [0.13, 9.5]], i % 2 ? 0xc99455 : RED, 7).translate(s * 3.45, 0, z)); steel.push(dye(box(0.05, 0.08, 1.1, s * 3.5, 8.35, z + 0.5), STEEL)); lamp.push(ball(0.09, 0.12, 0.09, s * 3.72, 9.4, z, 0xffe3a6, 7)); }
    paint.push(lathe([[0.55, 6.5], [0.9, 7.2], [0.95, 7.45]], 0xb87a45, 14).translate(s * 2.8, 0, -2.6), lathe([[0.8, 9.6], [0.55, 10.4], [0.12, 11], [0.05, 11.5]], RED, 10).translate(s * 2.8, 0, -2.6), lathe([[0.8, 9.6], [0.55, 10.4], [0.12, 11], [0.05, 11.5]], RED, 10).translate(s * 2.8, 0, 4));
    for (let i = 0; i < 9; i++) steel.push(dye(bar([s * 2, 10.2, -2.8 + i * 0.95], [s * 2, 11.1, -2.8 + i * 0.95], 0.03, 0.03, 4), STEEL));
    steel.push(dye(box(0.06, 0.06, 7.8, s * 2, 11.1, 1), STEEL));
    for (const z of [-2.6, 1, 4.6]) steel.push(dye(bar([s * 1.9, 10.1, z], [s * 2, 12.3, z], 0.06, 0.06, 6), 0x6a5540));
    cloth.push(faces([[[s * 2.7, 12.05, -3.6], [s * 2.7, 12.05, 5.6], [0, 12.8, 5.2], [0, 12.8, -3.2]]], CLOTH));
  }
  paint.push(dye(box(4.2, 0.25, 8, 0, 10.1, 1), 0xa8733f));
  // The carrier that bears the weight: a steel arm, two wheels in front and the driver's cab.
  steel.push(dye(bar([0, 6, -2], [0, 3, -5.6], 0.45, 0.3, 8), STEEL), dye(box(1.5, 0.5, 5, 0, 1.6, -5), STEEL), dye(box(1.3, 0.14, 1.4, 0, 3.9, -6.6), STEEL));
  for (const s of [-1, 1]) { steel.push(dye(new THREE.CylinderGeometry(0.85, 0.85, 0.5, 20).rotateZ(Math.PI / 2).translate(s * 0.8, 0.85, -6.4), 0x222425), dye(new THREE.CylinderGeometry(0.4, 0.4, 0.56, 12).rotateZ(Math.PI / 2).translate(s * 0.8, 0.85, -6.4), 0x5f3a30)); for (const z of [-7.2, -6]) steel.push(dye(box(0.08, 2.1, 0.08, s * 0.6, 2.9, z), STEEL)); }
  // The head turns, the ears flap and the trunk curls. Each is a group with its joint at the origin.
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 8.6, -5);
  const skull: Parts = [ball(1.45, 1.6, 1.7, 0, 0, -1.3, WOOD, 22), ball(1.12, 0.85, 1.15, 0, 0.95, -1.2, PALE, 16), ball(0.92, 1.05, 1.05, 0, -0.75, -2.45, PALE, 16), ball(0.62, 0.42, 0.95, 0, -1.55, -1.7, OLD, 12)];
  const bits: Parts = [];
  for (const s of [-1, 1]) {
    skull.push(ball(0.3, 0.26, 0.35, s * 1.18, 0.25, -2.12, OLD, 10)); bits.push(ball(0.13, 0.14, 0.14, s * 1.4, 0.25, -2.26, 0x241a12, 9));
    const curve = [[0.62, -1.15, -2.8], [0.95, -1.95, -4], [1.05, -2.35, -5.4], [0.85, -2.15, -6.8], [0.6, -1.55, -7.9]];
    for (let i = 1; i < curve.length; i++) bits.push(dye(bar([s * curve[i - 1][0], curve[i - 1][1], curve[i - 1][2]], [s * curve[i][0], curve[i][1], curve[i][2]], 0.31 - i * 0.05, 0.26 - i * 0.05, 9), TUSK));
  }
  head.add(made(skull, 'wood'), solid(bits, 0.35, 0));
  for (const s of [-1, 1]) {
    const ear = new THREE.Group(); ear.name = s < 0 ? 'left' : 'right'; ear.position.set(s * 1.2, 0.55, -0.6);
    const edge = [[0, 1], [0.9, 1.35], [1.9, 1], [2.45, 0.1], [2.3, -1], [1.75, -2.1], [1.1, -2.7], [0.6, -2], [0.1, -1.1]];
    const fan = edge.slice(1).map(([a, b], i): P3[] => [[0, 0, 0], [s * edge[i][0], edge[i][1], 0.2 + 0.16 * (i % 2)], [s * a, b, 0.2 + 0.16 * ((i + 1) % 2)]]);
    ear.add(made([faces(fan.filter((_, i) => i % 2), WOOD), faces(fan.filter((_, i) => !(i % 2)), OLD)], 'wood')); head.add(ear);
  }
  let joint: THREE.Object3D = head;
  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group(), r = 0.62 - i * 0.045; g.name = 'trunk' + i; g.position.set(0, i ? -0.8 : -0.9, i ? 0 : -3.2);
    g.add(solid([dye(new THREE.CylinderGeometry(r, r * 0.9, 0.62, 12).translate(0, -0.32, 0), i % 2 ? WOOD : PALE), dye(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.3, 9).translate(0, -0.72, 0), STEEL)], 0.75, 0.05)); joint.add(g); joint = g;
  }
  return group(made(wood, 'wood'), solid(steel, 0.5, 0.5), solid(paint, 0.55, 0.05), made(cloth, 'stone'), lights(lamp, 0xffc766), head);
}
export default [
  { name: "Grand Éléphant · Machines de l'île", lat: 47.20645, lon: -1.56535, look: 285, build: elephant,
    move(o, time, night) {
      shine(o, night, 2.2);
      const head = o.getObjectByName('head'); if (!head) return;
      head.rotation.y = 0.12 * Math.sin(time * 0.31); head.rotation.x = 0.04 * Math.sin(time * 0.43);
      for (const [name, s] of [['left', -1], ['right', 1]] as const) { const e = head.getObjectByName(name); if (e) e.rotation.y = s * (-0.5 + 0.24 * Math.sin(time * 0.9)); }
      for (let i = 0; i < 9; i++) { const t = head.getObjectByName('trunk' + i); if (t) { t.rotation.x = (i < 1 ? 0.4 : i < 4 ? -0.05 : 0.16) + 0.05 * Math.sin(time * 0.7 - i * 0.5); t.rotation.z = 0.05 * Math.sin(time * 0.5 - i * 0.4); } }
    } },
] satisfies Landmark[];
