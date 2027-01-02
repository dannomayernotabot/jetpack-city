import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { bar, box, dye, flood, group, lathe, lights, made, ngon, type P2, type Parts, plate, prism, rect, shine } from '../../../src/landmarks/kit';

// Outlines come from OpenStreetMap, shapes and colours from the photos listed in NOTES.md. Heights are read off those photos, so they are estimates.

const block = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => dye(box(w, h, d, x, y, z), c);
/** An opening with a pointed head, standing on the ground line and seen from the front. */
function pointed(w: number, h: number, colour: number, deep = 0.3) {
  const s = new THREE.Shape(), r = w / 2; s.moveTo(-r, 0); s.lineTo(-r, h * 0.55); s.quadraticCurveTo(-r * 0.9, h * 0.85, 0, h); s.quadraticCurveTo(r * 0.9, h * 0.85, r, h * 0.55); s.lineTo(r, 0); s.lineTo(-r, 0);
  return plate(s, deep, -deep / 2, colour, 5);
}
/** An opening with a round head. */
function arched(w: number, h: number, colour: number, deep = 0.3) {
  const s = new THREE.Shape(), r = w / 2; s.moveTo(-r, 0); s.lineTo(-r, h - r); s.absarc(0, h - r, r, Math.PI, 0, true); s.lineTo(r, 0); s.lineTo(-r, 0);
  return plate(s, deep, -deep / 2, colour, 7);
}

// The library of the University of Jos on the Naraguta campus, way/848569905: a concrete frame with bands of windows, and four round towers of red brick outside its long sides.
const DRUMS: P2[] = [[29.2, -22.9], [27.6, 45.6], [-27.3, 45.2], [-26.4, -21.8]];
function library() {
  const frame: Parts = [], glass: Parts = [], brick: Parts = [], W = 82, D = 47.4, cz = 13.3, H = 15.4, CREAM = 0xcdc19a;
  // The land falls away to the south, so everything reaches well below the floor.
  glass.push(block(W - 1.3, H - 0.6, D - 1.3, 0, H / 2 - 0.3, cz, 0x55655f)); frame.push(block(W + 0.4, 9, D + 0.4, 0, -4.6, cz, 0xb9ae8b));
  for (const y of [3.9, 7.5, 11.1, 14.7]) frame.push(block(W, 1.35, D, 0, y, cz, CREAM));
  frame.push(block(W - 2, 0.5, D - 2, 0, H + 0.2, cz, 0xb9ae8b));
  for (let i = 0; i <= 12; i++) for (const z of [cz - D / 2, cz + D / 2]) frame.push(block(0.62, H + 2, 0.62, -W / 2 + (i * W) / 12, H / 2 - 1, z, CREAM));
  for (let j = 1; j < 7; j++) for (const x of [-W / 2, W / 2]) frame.push(block(0.62, H + 2, 0.62, x, H / 2 - 1, cz - D / 2 + (j * D) / 7, CREAM));
  for (const [x, z] of DRUMS) {
    brick.push(prism(ngon(6.6, 28, 0, x, z), -9, 22, 0x7c4030)); frame.push(prism(ngon(6.75, 28, 0, x, z), 22, 22.5, 0x90866f));
    const front = z < 0, edge = front ? cz - D / 2 : cz + D / 2, near = front ? z + 6 : z - 6; frame.push(block(3.4, H + 9, Math.abs(edge - near) + 0.6, x, H / 2 - 4.5, (edge + near) / 2, CREAM));
    // Small square windows under the top, and slits below them.
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.3, at = (g: THREE.BufferGeometry) => g.rotateY(-a + Math.PI / 2).translate(x + Math.cos(a) * 6.6, 0, z + Math.sin(a) * 6.6); glass.push(at(block(1, 1, 0.16, 0, 19.2, 0, 0x2b3236))); frame.push(at(block(0.28, 3, 0.1, 0, 13.5, 0, 0xd8d2c0)), at(block(0.28, 3, 0.1, 0, 7.5, 0, 0xd8d2c0))); }
  }
  // The covered way to the door with its paving, and the mast on the roof.
  frame.push(block(6.6, 0.45, 41.5, -1.9, 3.85, -31.2, CREAM), block(5.2, 0.14, 42.5, -1.9, 0, -31.7, 0xa9a290)); for (let i = 0; i < 9; i++) for (const x of [-4.9, 1.1]) frame.push(block(0.4, 12.7, 0.4, x, -2.65, -51.3 + i * 5, CREAM));
  const steel = [dye(bar([6, H, cz], [6, H + 27, cz], 0.16, 0.05, 5), 0x8f9496)];
  return group(made(frame, 'concrete'), made(glass, 'glass'), made(brick, 'brick'), made(steel, 'steel'));
}

// Ali Kazaure Mosque, the central mosque, relation/11637822: a white square of 60 m with a green dome and white minarets, behind a low wall with a gate.
function mosque() {
  const white: Parts = [], green: Parts = [], dark: Parts = [], W = 60, H = 6.4, WHITE = 0xe9e6dc, GREEN = 0x2f7d5b;
  white.push(block(W, H, W, 0, H / 2, 0, WHITE), block(W + 0.5, 0.5, W + 0.5, 0, H + 0.25, 0, 0xdcd8cc), prism(ngon(10.6, 28), H, H + 3.4, WHITE));
  green.push(lathe(Array.from({ length: 10 }, (_, i): P2 => [Math.cos((i / 9) * Math.PI / 2) * 10.2 + 0.02, H + 3.4 + Math.sin((i / 9) * Math.PI / 2) * 9.6]), GREEN, 28), dye(bar([0, H + 12.8, 0], [0, H + 15, 0], 0.16, 0.02, 6), 0xc9a43a));
  // The front is a row of pointed openings with a dim hall behind them, lit a little at night. The other three sides are not on any photo and stay plain.
  for (let i = 0; i < 13; i++) dark.push(pointed(3, 3.9, 0x1b1d1c).translate(-26.4 + i * 4.4, 0.9, -W / 2));
  // A minaret at each corner: three are on the photo, the fourth is a guess.
  const tall: P2[] = [[1.35, -1], [1.35, 19], [2.2, 19.6], [2.2, 20.6], [1.1, 20.7], [1.1, 25.4], [1.8, 26], [1.8, 26.9], [0.85, 27], [0.85, 29.6], [1.05, 30.1], [0.7, 31.4], [0.02, 33.2]];
  for (const x of [-27.5, 27.5]) for (const z of [-27.5, 27.5]) white.push(lathe(tall, WHITE, 14).translate(x, 0, z));
  // The wall along the road, and the gate between two pillars with small green domes.
  for (const s of [-1, 1]) { white.push(block(27, 2.4, 0.35, s * 17.6, 0.4, -39, 0xe3dcc6), lathe([[0.8, -0.8], [0.8, 3.5], [0.98, 3.6], [0.98, 3.85], [0.5, 3.95]], 0xe3dcc6, 12).translate(s * 3.4, 0, -39)); green.push(lathe([[0.5, 3.95], [0.54, 4.3], [0.36, 4.65], [0.02, 5.05]], GREEN, 12).translate(s * 3.4, 0, -39)); }
  white.push(block(5.6, 0.6, 0.25, 0, 3.1, -39, 0xdfe6e2));
  return group(made(white, 'stone'), made(green, 'paint'), lights(dark, 0xffc98a));
}

// The gallery of the Jos Museum, way/273801658, with the two-storey wing north of it, way/273801654: rubble walls, cream bays, green sheet roofs, a stone wall and steps before the door.
function museum() {
  const stone: Parts = [], cream: Parts = [], roof: Parts = [], dark: Parts = [], red: Parts = [], L = 31, D = 12, H = 4.4, F = -D / 2, STONE = 0x97794f, PALE = 0xe4dbbd, ZINC = 0x3f8a73, PANE = 0x2b3236;
  stone.push(block(L, H + 1, D, 0, H / 2 - 0.5, 0, STONE)); roof.push(prism(rect(L + 1.4, D + 1.8), H, H + 0.14, 0x2f6b5a), prism(rect(L + 1.4, D + 1.8), H + 0.14, H + 2, ZINC, rect(L + 1.4, 0.3)));
  for (const s of [-1, 1]) { cream.push(block(8.6, 3.1, 0.12, s * 8.3, 1.85, F - 0.04, PALE)); for (let i = 0; i < 5; i++) dark.push(block(0.9, 2.3, 0.1, s * 8.3 + (i - 2) * 1.6, 1.9, F - 0.1, PANE)); red.push(block(1.5, 2.9, 0.14, s * 1.95, 1.45, F - 0.07, 0x6b2a2a)); }
  for (let i = 0; i < 14; i++) if (Math.abs(i - 6.5) > 1) dark.push(block(1.5, 0.45, 0.1, (i - 6.5) * 2.1, H - 0.45, F - 0.05, PANE));
  dark.push(block(2.2, 2.6, 0.1, 0, 1.3, F - 0.05, 0x1f2426)); cream.push(block(5.8, 0.22, 1, 0, 3.05, F - 0.45, PALE));
  // The terrace wall with its steps, and the round planter in the forecourt.
  for (const s of [-1, 1]) stone.push(block(15.5, 1.5, 0.6, s * 10.6, 0.2, F - 6, STONE)); for (let i = 0; i < 3; i++) stone.push(block(5.7, 0.14, 2.4 - i * 0.8, 0, 0.06 + i * 0.12, F - 6.2 + i * 0.4, 0xa58a62));
  stone.push(lathe([[4.3, -0.5], [4.3, 0.5], [3.8, 0.5], [3.8, 0.25], [0.02, 0.25]], STONE, 24).translate(-2, 0, F - 18));
  // The wing: an arcade below, windows with red curtains above. It stands a little back.
  const wx = 25.5, wz = 2.5, wf = wz - 6; cream.push(block(20, 7.9, 12, wx, 3.45, wz, PALE)); roof.push(prism(rect(21.4, 13.6, wx, wz), 7.4, 7.54, 0x2f6b5a), prism(rect(21.4, 13.6, wx, wz), 7.54, 9.2, ZINC, rect(21.4, 0.3, wx, wz)));
  for (let i = 0; i < 5; i++) { dark.push(arched(2.3, 2.9, 0x23282a).translate(wx + (i - 2) * 3.7, 0.05, wf)); red.push(block(1.5, 1.3, 0.1, wx + (i - 2) * 3.7, 5.3, wf - 0.02, 0x7a2d30)); }
  return group(made(stone, 'ashlar'), made(cream, 'stone'), made(roof, 'paint'), made(dark, 'glass'), made(red, 'paint'));
}

// Rayfield Resort on its mining lake: round shelters under thatch on painted posts, and a jetty with yellow rails. Where on the shore they stand is a guess.
const HUTS: [number, number, number][] = [[-8, 4, 0xd9b021], [1, 8, 0x2f63b0], [10, 3.5, 0xb8372c]];
/** The six posts of a shelter, from its middle. */
const POSTS = Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * Math.PI * 2) * 2.6, Math.sin((i / 6) * Math.PI * 2) * 2.6]);
function resort() {
  const thatch: Parts = [], paint: Parts = [], floor: Parts = [prism(rect(32, 15, 1, 4.5), -0.6, 0.07, 0xb3a58d)];
  for (const [x, z, c] of HUTS) {
    thatch.push(lathe([[0.05, 4.75], [1.4, 3.95], [3.3, 2.75], [3.5, 2.4], [3.2, 2.5], [0.05, 4.3]], 0xb09658, 14).translate(x, 0, z)); floor.push(prism(ngon(3.1, 14, 0, x, z), 0, 0.16, 0xc2b69f));
    for (const [a, b] of POSTS) { const px = x + a, pz = z + b; paint.push(dye(bar([px, 0, pz], [px, 2.8, pz], 0.07, 0.07, 6), c)); }
  }
  // The jetty runs out over the water on posts.
  floor.push(block(2.3, 0.14, 15, 0, 0.5, -10.5, 0x8c7c64));
  for (const s of [-1.1, 1.1]) {
    for (let i = 0; i <= 7; i++) paint.push(dye(bar([s, -3, -3.5 - i * 2], [s, 1.5, -3.5 - i * 2], 0.045, 0.045, 5), 0xd9b021));
    for (const y of [1.02, 1.48]) paint.push(dye(bar([s, y, -3.5], [s, y, -17.5], 0.035, 0.035, 5), 0xd9b021));
    for (let i = 0; i < 7; i++) paint.push(dye(bar([s, 0.58, -3.5 - i * 2], [s, 1.02, -5.5 - i * 2], 0.03, 0.03, 4), 0xb8372c));
  }
  return group(made(thatch, 'grass'), made(paint, 'paint'), made(floor, 'concrete'));
}

export default [
  { name: 'University of Jos Library', lat: 9.965689, lon: 8.882271, look: 179.2, clear: 15, body: [rect(82, 47.4, 0, 13.3), rect(6.6, 41.5, -1.9, -31.2), ...DRUMS.map(([x, z]) => ngon(6.6, 10, 0, x, z))], frontage: { width: 0, noParking: 0, free: [[0, 13, 62]], level: [0, -4.5, 38, 58] }, build: library },
  { name: 'Ali Kazaure Mosque', lat: 9.929575, lon: 8.888125, look: 184.8, clear: 31, spots: [[21, 21, 13], [-21, 21, 13], [21, -21, 13], [-21, -21, 13], [-20, -34.5, 7]], body: [rect(60, 60), rect(27, 0.5, -18, -39), rect(27, 0.5, 18, -39)], frontage: { width: 0, noParking: 0, free: [[0, -36, 30], [0, 0, 42]] },
    build: mosque, move: (o, _, night) => { flood(o, night, 0xfff1d6, 0.2, 14); shine(o, night, 0.04); } },
  { name: 'Jos Museum', lat: 9.913682, lon: 8.886575, look: 276, clear: 8, spots: [[25.5, 2.5, 9]], body: [rect(31, 12), rect(20, 12, 25.5, 2.5), rect(15.5, 0.6, -10.6, -12), rect(15.5, 0.6, 10.6, -12), ngon(4.3, 16, 0, -2, -24)], frontage: { width: 0, noParking: 0, free: [[0, -14, 20], [22, -12, 14]] }, build: museum },
  { name: 'Rayfield Resort', lat: 9.840833, lon: 8.913911, look: 135, body: HUTS.flatMap(([x, z]) => POSTS.map(([a, b]) => ngon(0.15, 6, 0, x + a, z + b))), frontage: { width: 0, noParking: 0, free: [[0, 4, 22]] }, build: resort },
] satisfies Landmark[];
