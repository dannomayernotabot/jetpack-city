import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { box, dye, group, join, made } from '../../../src/landmarks/kit';

// Eighteen rings, four metres across, along the kerb of the quay. By night they glow red, green and blue.
export const RINGS = 18, STEP = 27, COLOURS = [0xff2b20, 0x25ff5e, 0x2f49ff];
function rings() {
  const o = new THREE.Group();
  // The quay runs along x. Every ring stands across it and frames the next one.
  const steel: THREE.BufferGeometry[] = [], feet: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[][] = [[], [], []];
  for (let i = 0; i < RINGS; i++) {
    const x = (i - (RINGS - 1) / 2) * STEP, hoop = (r: number, t: number, dx: number) => new THREE.TorusGeometry(r, t, 8, 56).rotateY(Math.PI / 2).translate(x + dx, 2.45, 0);
    steel.push(dye(new THREE.CylinderGeometry(2.05, 2.05, 0.5, 56, 1, true).rotateZ(Math.PI / 2).translate(x, 2.45, 0), 0x8f979b), dye(new THREE.CylinderGeometry(1.9, 1.9, 0.5, 56, 1, true).rotateZ(Math.PI / 2).translate(x, 2.45, 0), 0xc4cacc), ...[-0.25, 0.25].map((d) => dye(new THREE.RingGeometry(1.9, 2.05, 56).rotateY(Math.PI / 2).translate(x + d, 2.45, 0), 0xb5bcbf)));
    for (const d of [-0.12, 0.12]) steel.push(dye(new THREE.CylinderGeometry(2.06, 2.06, 0.1, 56, 1, true).rotateZ(Math.PI / 2).translate(x + d, 2.45, 0), 0xe4e3da));
    feet.push(dye(box(0.9, 0.5, 1.5, x, 0.2, 0), 0x6d7174));
    glow[i % 3].push(dye(hoop(1.89, 0.035, -0.12), 0xf4f4f4), dye(hoop(1.89, 0.035, 0.12), 0xf4f4f4));
  }
  o.add(made(steel, 'steel'), made(feet, 'concrete'));
  glow.forEach((g, i) => { const m = new THREE.Mesh(join(g), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: COLOURS[i], emissiveIntensity: 0 })); m.userData.ring = true; o.add(m); });
  return group(o);
}
export default [
  { name: 'Les Anneaux de Buren', lat: 47.20276, lon: -1.57249, look: 294.8, build: rings,
    move(o, _, night) { o.traverse((m) => { if (m.userData.ring) ((m as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = night * 6; }); } },
] satisfies Landmark[];
