import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { bar, box, dye, flood, group, lathe, made, ngon, type Parts, prism } from '../../../src/landmarks/kit';

// Shapes and colours follow the photos listed in NOTES.md. All sizes are read off those photos, so they are estimates.

/** A raised island with the black and white kerb of Jos. */
function island(r: number, top: number, kerbs: number, p: Parts, paint: Parts) {
  p.push(prism(ngon(r - 0.05, 40), -1.5, 0.2, top));
  for (let i = 0; i < kerbs; i++) {
    const a = (i / kerbs) * Math.PI * 2, b = ((i + 1) / kerbs) * Math.PI * 2, at = (q: number, k: number): [number, number] => [Math.cos(q) * k, Math.sin(q) * k];
    paint.push(prism([at(a, r - 0.32), at(b, r - 0.32), at(b, r), at(a, r)], -0.6, 0.3, i % 2 ? 0x1c1c1c : 0xe9e6dc));
  }
}

// Old Airport Junction: six white fins that sweep out over a lawn, a drum between them, and a red crown on a dish above it all.
// The ring road, way/688809144, runs 18.6 m from the middle at its nearest and the game draws it 9 m to each side, so 9.6 m are left for the island. The monument is drawn smaller than the photos suggest, to stand inside that.
const WHITE = 0xf1eee6, CROWN = 0xb3202a, LAWN = 9.3, SMALL = 0.72, LOW = 0.82;
function crown() {
  const p: Parts = [], paint: Parts = [], red: Parts = [], grass: Parts = [];
  island(LAWN, 0x587a35, 32, grass, paint);
  const fin = new THREE.Shape(); // Seen from the side, from the middle outwards.
  fin.moveTo(2.5, 0); fin.lineTo(2.5, 8); fin.lineTo(3.3, 8.45); fin.lineTo(3.3, 6.5); fin.bezierCurveTo(3.7, 2.2, 5.6, 1, 10.9, 0.55); fin.lineTo(10.9, 0); fin.lineTo(2.5, 0);
  const blade = new THREE.ExtrudeGeometry(fin, { depth: 0.46, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.23);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.push(dye(blade.clone().rotateY(a), WHITE));
    // Slim columns stand under the drum, between the fins.
    const b = a + Math.PI / 6; p.push(dye(new THREE.CylinderGeometry(0.17, 0.2, 5.5, 10).translate(Math.cos(b) * 2.15, 2.75, Math.sin(b) * 2.15), WHITE));
  }
  p.push(lathe([[1.7, 5.35], [3.42, 5.35], [3.42, 6.3], [3.22, 6.3], [3.22, 5.65], [1.7, 5.65], [1.7, 5.35]], WHITE, 40));
  p.push(dye(new THREE.CylinderGeometry(0.27, 0.3, 3.3, 14).translate(0, 7.2, 0), WHITE), lathe([[0.27, 8.55], [0.5, 8.75], [1.35, 8.95], [1.42, 9.2], [0.02, 9.2]], WHITE, 32));
  // The crown: a band, eight points that lean out, a taller one in the middle, a ball on each.
  red.push(lathe([[0.02, 9.2], [0.86, 9.2], [0.95, 9.62], [0.02, 9.5]], CROWN, 24));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, tall = i % 2 ? 0.95 : 1.25, tooth = new THREE.ConeGeometry(0.34, tall, 4).rotateY(Math.PI / 4).scale(1, 1, 0.3).translate(0, tall / 2, 0).rotateX(-0.24).translate(0, 9.55, -0.86).rotateY(a);
    red.push(dye(tooth, CROWN), dye(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 9.58 + tall * Math.cos(0.24), -0.86 - tall * Math.sin(0.24)).rotateY(a), CROWN));
    // A low fence of dark bars keeps people off the lawn.
    for (let k = 0; k < 4; k++) { const q = a + (k / 4) * (Math.PI / 4), n = a + ((k + 1) / 4) * (Math.PI / 4), r = LAWN - 0.8; paint.push(dye(box(0.06, 1.25, 0.06, Math.cos(q) * r, 0.7, Math.sin(q) * r), 0x202221)); for (const y of [0.75, 1.2]) paint.push(dye(bar([Math.cos(q) * r, y, Math.sin(q) * r], [Math.cos(n) * r, y, Math.sin(n) * r], 0.018, 0.018, 4), 0x202221)); }
  }
  red.push(dye(new THREE.ConeGeometry(0.2, 1.75, 8).translate(0, 10.35, 0), CROWN), dye(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 11.25, 0), CROWN));
  for (const g of [...p, ...red]) g.scale(SMALL, LOW, SMALL);
  return group(made(p, 'stone'), made(paint, 'paint'), made(red, 'paint'), made(grass, 'grass'));
}

// Old Bukuru Park: a ball of concrete in the fork of a post, held by four slanting arms that cross behind it.
// Its ring road, way/205991385, runs 10.7 m from the middle and is drawn 5.6 m to each side.
const CAST = 0xcdc5b3, BALL = 5;
function ball() {
  const p: Parts = [], paint: Parts = [];
  island(BALL, 0xb9ab93, 18, p, paint);
  p.push(prism(ngon(4, 24), 0.2, 0.42, 0xa99c86), prism(ngon(0.36, 4, Math.PI / 4), 0.3, 5.3, CAST));
  p.push(dye(new THREE.SphereGeometry(1.12, 22, 14).scale(1, 1, 0.82).translate(0, 3.75, 0), 0xd8d2c4));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i / 4) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), arm = (r0: number, y0: number, r1: number, y1: number) => p.push(dye(bar([c * r0, y0, s * r0], [c * r1, y1, s * r1], 0.25, 0.21, 4), CAST));
    arm(3.5, 0.3, 0.9, 3.1); arm(0.95, 4.4, 1.85, 5.5);
  }
  for (const s of [-1, 1]) p.push(dye(box(0.26, 0.95, 0.3, s * 0.34, 5.65, 0), CAST));
  return group(made(p, 'concrete'), made(paint, 'paint'));
}

export default [
  { name: 'Old Airport Roundabout', lat: 9.876542, lon: 8.87358, look: 0, clear: 9, body: [ngon(LAWN, 20)], frontage: { width: 0, noParking: 0, free: [[0, 0, LAWN + 3]] },
    build: crown, move: (o, _, night) => flood(o, night, 0xfff1dc, 0.12, 9) },
  { name: 'Old Bukuru Park', lat: 9.924742, lon: 8.888183, look: 0, clear: 7, body: [ngon(BALL, 16)], frontage: { width: 0, noParking: 0, free: [[0, 0, BALL + 3]] },
    build: ball, move: (o, _, night) => flood(o, night, 0xffd9a0, 0.1, 5) },
] satisfies Landmark[];
