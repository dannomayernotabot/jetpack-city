import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { Shape } from 'three';
import { arched } from '../../../src/landmarks/famous';
import { solid } from '../../../src/landmarks/seattle';
import { bar, box, dye, flood, group, lathe, made, ngon, plate, prism, rect, type P2, type Parts, type P3 } from '../../../src/landmarks/kit';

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

const WHITE = 0xe9e4d6, SHADE = 0xd3ccba, SLATE = 0x55616b, GLASS = 0x2a323c, RED = 0x9c3b33;
/** A pointed window, w wide, from y0, its shoulders at y1. */
function lancet(w: number, y0: number, y1: number) {
  const s = new Shape(), h = w / 2;
  s.moveTo(-h, y0); s.lineTo(h, y0); s.lineTo(h, y1); s.quadraticCurveTo(h * 0.86, y1 + w * 0.62, 0, y1 + w * 0.95); s.quadraticCurveTo(-h * 0.86, y1 + w * 0.62, -h, y1); s.closePath();
  return s;
}
/** Glass with stone mullions, looking towards -z. */
function windowAt(stone: Parts, glass: Parts, x: number, z: number, w: number, y0: number, y1: number, turn: number, bars = 3) {
  const put = (g: ReturnType<typeof dye>) => g.rotateY(turn).translate(x, 0, z);
  glass.push(put(plate(lancet(w, y0, y1), 0.1, -0.08, GLASS, 6)));
  for (let i = 1; i <= bars; i++) stone.push(put(dye(box(0.17, y1 - y0 + w * 0.42, 0.22, -w / 2 + i * w / (bars + 1), (y0 + y1) / 2 + w * 0.2, -0.16), WHITE)));
  stone.push(put(dye(box(w, 0.2, 0.24, 0, y1, -0.16), WHITE)));
  for (const s of [-1, 1]) stone.push(put(dye(box(0.34, y1 - y0, 0.5, s * (w / 2 + 0.15), (y0 + y1) / 2, -0.1), WHITE)), put(dye(bar([s * (w / 2 + 0.15), y1, -0.1], [0, y1 + w, -0.1], 0.2, 0.2, 5), WHITE)));
}

function cathedral() {
  const p: Parts = [], slate: Parts = [], glass: Parts = [], doors: Parts = [];
  const pinnacle = (x: number, z: number, r: number, y0: number, y1: number, y2: number) => p.push(prism(ngon(r, 8, Math.PI / 8, x, z), y0, y1, WHITE), spire(ngon(r * 1.2, 8, Math.PI / 8, x, z), y1, y2, SHADE));
  // Two square towers without spires. Their buttresses run up into turrets.
  for (const s of [-1, 1]) {
    const x = s * 11.6;
    p.push(prism(rect(9.6, 11, x, -46.6), -1, 55, WHITE));
    for (const [y, w] of [[16.6, 0.8], [27.4, 0.7], [38.2, 0.7], [54.4, 1.1]]) p.push(prism(rect(9.6 + w, 11 + w, x, -46.6), y, y + 0.7, SHADE));
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const u = x + a * 4.7, v = -46.6 + b * 5.4;
      p.push(prism(rect(2.2, 2.2, u, v), -1, 28, WHITE), prism(rect(1.8, 1.8, u, v), 28, 50, WHITE));
      pinnacle(u, v, 0.95, 50, 58, 63);
      for (const y of [8, 18, 29, 40]) if (b < 0) p.push(spire(rect(1.5, 0.6, u, v - 1.2), y, y + 3.6, SHADE));
    }
    windowAt(p, glass, x, -52.2, 2.3, 43, 49, 0, 1); windowAt(p, glass, x, -52.2, 1.5, 21.5, 25, 0, 1); windowAt(p, glass, x + s * 4.9, -46.6, 2.3, 43, 49, -s * Math.PI / 2, 1);
    for (let i = 0; i < 9; i++) p.push(dye(box(0.2, 1.3, 0.2, x - 4 + i, 55.8, -52.2), SHADE), dye(box(0.2, 1.3, 0.2, x - 4 + i, 55.8, -41), SHADE));
    p.push(dye(box(9.6, 0.2, 0.3, x, 56.5, -52.2), SHADE));
  }
  // The middle of the front: a great window over the middle door, then an open gable.
  p.push(prism(rect(14, 9, 0, -45.4), -1, 38, WHITE));
  windowAt(p, glass, 0, -50.1, 7.6, 22, 30.5, 0, 5);
  for (let i = -3; i <= 3; i++) p.push(dye(bar([i * 0.95, 30.4, -50.3], [0, 36.6, -50.3], 0.09, 0.09, 4), WHITE));
  p.push(dye(box(14, 0.7, 1.4, 0, 38.2, -50), SHADE), faces([[[-7, 38.4, -50], [7, 38.4, -50], [0, 47.6, -50]], [[-7, 38.4, -49], [7, 38.4, -49], [0, 47.6, -49]]], WHITE));
  for (const s of [-1, 1]) p.push(dye(bar([s * 7, 38.4, -49.6], [0, 47.6, -49.6], 0.42, 0.42, 6), SHADE));
  for (let i = -8; i <= 8; i++) p.push(dye(box(0.2, 1.5, 0.3, i * 0.8, 20.2, -50.6), SHADE));
  p.push(dye(box(13.6, 0.25, 0.5, 0, 21, -50.6), SHADE), dye(box(13.6, 0.35, 0.8, 0, 19.3, -50.6), SHADE));
  // Three deep doorways. Each ring of stone stands a little farther in.
  for (const [x, w, spring, top] of [[0, 9.4, 7, 19], [-11.6, 5.4, 6.2, 14.2], [11.6, 5.4, 6.2, 14.2]]) {
    for (let i = 0; i < 5; i++) p.push(arched(w + 1.6 - i * 0.5, Math.min(top - 2, spring + w / 2 + 0.7 - i * 0.2), 0.62, w - i * w * 0.1, spring, -53.7 + i * 0.5, i % 2 ? SHADE : WHITE).translate(x, 0, 0));
    for (const s of [-1, 1]) p.push(dye(bar([x + s * (w / 2 + 0.7), spring + w * 0.34, -53.9], [x, top + 1.6, -53.9], 0.26, 0.2, 5), WHITE), prism(rect(0.9, 0.9, x + s * (w / 2 + 1.05), -53.9), 0, spring + 1.6, WHITE), spire(rect(1, 1, x + s * (w / 2 + 1.05), -53.9), spring + 1.6, spring + 5.4, SHADE));
    const inner = w * 0.58;
    p.push(dye(box(inner, w / 2 + spring - 4.6, 0.3, x, 4.6 + (w / 2 + spring - 4.6) / 2 - 0.4, -51.4), SHADE), dye(box(0.4, 4.8, 0.5, x, 2.4, -51.9), WHITE));
    for (const s of [-1, 1]) doors.push(dye(box(inner / 2 - 0.3, 4.5, 0.2, x + s * inner / 4, 2.3, -51.7), RED));
  }
  p.push(prism(rect(33, 5, 0, -53.4), -1, 0.16, SHADE), prism(rect(36, 8, 0, -53.6), -1, 0, SHADE));
  // The nave and its transept, 37 metres to the vault.
  p.push(prism(rect(15.4, 72, 0, -5), -1, 38, WHITE), prism(rect(42, 14, 0, 2), -1, 38, WHITE), prism(rect(42, 33, 0, -23), -1, 21, WHITE), prism(rect(42, 21, 0, 19), -1, 21, WHITE));
  slate.push(roof([0, -41], [0, 32], 15.8, 38, 49, 0, SLATE), roof([-21, 2], [21, 2], 14.4, 38, 49, 0, SLATE));
  for (const s of [-1, 1]) {
    p.push(faces([[[s * 21, 38, -5], [s * 21, 38, 9], [s * 21, 49, 2]]], WHITE));
    windowAt(p, glass, s * 21.1, 2, 7, 12, 27, -s * Math.PI / 2, 5);
    slate.push(faces([[[s * 21.4, 21, -39.6], [s * 21.4, 21, 30], [s * 7.6, 27, 30], [s * 7.6, 27, -39.6]]], SLATE));
    for (const a of [-5.6, 9.6]) { p.push(prism(rect(2.6, 2.2, s * 21.8, a), -1, 36, WHITE)); pinnacle(s * 21.8, a, 0.9, 36, 41, 46); }
    for (const z of [-34, -26.6, -19.2, -11.8, 14.6, 21.6]) {
      windowAt(p, glass, s * 21.1, z, 4, 6, 14, -s * Math.PI / 2, 3); windowAt(p, glass, s * 7.8, z, 4, 27.6, 32.6, -s * Math.PI / 2, 3);
    }
    for (const z of [-37.8, -30.3, -22.9, -15.5, 18.1, 25.4]) {
      p.push(prism(rect(3.4, 1.3, s * 22.4, z), -1, 24, WHITE)); pinnacle(s * 22, z, 0.6, 24, 28, 32);
      p.push(dye(bar([s * 21.6, 25.4, z], [s * 7.7, 34, z], 0.55, 0.45, 5), SHADE));
    }
  }
  // The round choir with its ring of chapels.
  const half = (r: number, n: number, z: number): P2[] => Array.from({ length: n + 1 }, (_, i) => [r * Math.cos(i / n * Math.PI), z + r * Math.sin(i / n * Math.PI)]);
  p.push(prism(half(7.7, 8, 31), -1, 38, WHITE), prism(half(17, 10, 29), -1, 19, WHITE));
  slate.push(faces(half(8.1, 8, 31).slice(1).map((b, i) => { const a = half(8.1, 8, 31)[i]; return [[a[0], 38, a[1]], [b[0], 38, b[1]], [0, 49, 31.6]]; }), SLATE));
  slate.push(...half(17.4, 10, 29).slice(1).map((b, i) => { const a = half(17.4, 10, 29)[i], c = half(7.6, 10, 31); return faces([[[a[0], 19, a[1]], [b[0], 19, b[1]], [c[i + 1][0], 26, c[i + 1][1]], [c[i][0], 26, c[i][1]]]], SLATE); }));
  for (let i = 0; i < 5; i++) {
    const a = (i + 0.5) / 5 * Math.PI, x = 17.4 * Math.cos(a), z = 29 + 18 * Math.sin(a), ring = ngon(6.1, 8, a, x, z);
    p.push(prism(ring, -1, 18, WHITE)); slate.push(spire(ngon(6.4, 8, a, x, z), 18, 25, SLATE));
    for (const b of [-0.785, 0, 0.785]) windowAt(p, glass, x + 5.75 * Math.cos(a + b), z + 5.75 * Math.sin(a + b), 2.3, 5, 12, -(a + b) - Math.PI / 2, 1);
    const c = i / 4 * Math.PI * 0.8 + 0.1 * Math.PI;
    windowAt(p, glass, 7.75 * Math.cos(c), 31 + 7.75 * Math.sin(c), 2.6, 27.4, 33, -c - Math.PI / 2, 1);
  }
  slate.push(lathe([[0.5, 48], [0.35, 52], [0, 58]], 0x6f7f7a, 8).translate(0, 0, 2));
  return group(made(p, 'stone'), made(slate, 'slate'), solid(glass, 0.25, 0.3), made(doors, 'wood'));
}

export default [
  { name: 'Cathédrale Saint-Pierre-et-Saint-Paul', lat: 47.218371, lon: -1.550176, look: 255.8, build: cathedral,
    move(o, _, night) { flood(o, night, 0xffd9a6, 0.42, 46); } },
] satisfies Landmark[];
