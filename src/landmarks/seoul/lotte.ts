// OpenStreetMap way 914963586 (ODbL); skyscrapercenter.com/building/lotte-world-tower/88.
// Proportions only: Wikimedia Commons, Kallerna, "Lotte World morning view 8" (CC BY-SA 4.0)
// and Republic of Korea, "2023 sunrise 05" (CC BY-SA 2.0).
import * as THREE from 'three';
import { mix, smooth } from '../../shared/geo';
import type { Landmark } from '../index';
import { box, dye, Facade, flood, group, grown, lights, made, type P2, type Parts, prism, rod, shine } from '../kit';

const height = [0, 100, 170, 250, 304, 384, 433, 463, 512, 555];
const width = [0.985, 1, 0.995, 0.955, 0.895, 0.745, 0.62, 0.545, 0.43, 0.345];
const slope = width.slice(1).map((w, i) => (w - width[i]) / (height[i + 1] - height[i]));
// Harmonic means keep the cubic monotone on either side of the widest floor.
const tangent = width.map((_, i) => {
  const a = slope[i - 1] ?? slope[0], b = slope[i] ?? slope.at(-1)!;
  return a * b > 0 ? 2 * a * b / (a + b) : 0;
});
function taper(y: number) {
  const i = height.findIndex((h, j) => j > 0 && h >= y) - 1, h = height[i + 1] - height[i], t = (y - height[i]) / h;
  return mix(width[i], width[i + 1], t * t * (3 - 2 * t)) + h * t * (1 - t) * mix(tangent[i], -tangent[i + 1], t);
}

// Equal distances round each half keep the fins evenly spaced as the corners soften.
const n = 20;
function sample(points: P2[]) {
  const d = [0];
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return Array.from({ length: n + 1 }, (_, j): P2 => {
    const u = j / n * d.at(-1)!, i = Math.max(1, d.findIndex(v => v >= u)), t = (u - d[i - 1]) / (d[i] - d[i - 1]);
    return [mix(points[i - 1][0], points[i][0], t), mix(points[i - 1][1], points[i][1], t)];
  });
}
const base = sample([[-41.9,-16.6],[-40.2,-19.4],[-36.2,-21.7],[-30.7,-25],[-25.1,-27.9],[-19.6,-30.6],[-13.9,-33.1],[-8,-35.4],[-2.2,-37.4],
  [3.8,-39.2],[9.9,-39.7],[15.8,-38.4],[21.1,-35.1],[24.9,-30.3],[28,-24.9],[30.8,-19.3],[33.2,-13.5],[35.5,-7.7],[37.6,-1.8],[39.4,4.2],[41,10.1],[42.3,15.5]]);
const upper = sample([[-18,-12.3],[-15.7,-13],[-12.9,-14.6],[-9.9,-16.2],[-6.8,-17.7],[-3.8,-19],[-0.8,-20.2],[2.5,-21.3],[5.7,-21.7],
  [8.9,-21],[11.6,-19.2],[13.5,-16.6],[14.9,-13.7],[16.3,-10.5],[17.4,-7.5],[18.5,-4.3],[19.6,-1.2],[20.6,2]]);
const turn = Math.atan2(17, 43), c = Math.cos(turn), s = Math.sin(turn);
function level(y: number) {
  const w = 43 * taper(y), t = smooth(0, 460, y), gap = mix(0.75, 4.5, smooth(0, 512, y)), depth = mix(1.6, 4, t);
  const face = base.map(([x, z], i): P2 => [w * mix(x / 42.3, upper[i][0] / 20.6, t), w * mix(z / 42.3, upper[i][1] / 20.6, t)]);
  // Keep both lips exactly parallel to the view through the crown.
  for (const p of [face[0], face[n]]) p[1] = (p[0] * s - gap) / c;
  const [x, z] = face[n], [u, v] = face[0];
  const notch: P2[] = [[x,z], [x-depth*c,z-depth*s], [-u-depth*c,-v-depth*s], [-u,-v]];
  const half = [...face, notch[1], notch[2]];
  return { y, face, notch, outline: [...half, ...grown(half, -1)] };
}
type Level = ReturnType<typeof level>;

// Lay strips in one buffer, sharing vertices up each fold of the metal.
class Strips {
  pos: number[] = []; index: number[] = [];
  row(y: number, p: P2[], first: boolean) {
    const start = this.pos.length / 3;
    for (const [x, z] of p) this.pos.push(x, y, z);
    if (!first) for (let i = start; i < start + p.length - 1; i++) {
      const j = i - p.length;
      this.index.push(j, i, i + 1, j, i + 1, j + 1);
    }
  }
  finish(colour: number) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)).setIndex(this.index);
    g.computeVertexNormals();
    return dye(g.toNonIndexed(), colour);
  }
}

function fins(levels: Level[], crown: boolean, lines: Parts) {
  const metal = new Strips(), lips = new Strips(), colour = crown ? 0xbac9d0 : 0xa8becb;
  // Broader, shallow folds keep the highlights from flickering across the lake.
  const count = crown ? n : 1.5 * n;
  for (const sign of [1, -1]) for (let i = 0; i <= count; i++) {
    const bay = i * n / count, j = Math.min(n - 1, Math.floor(bay)), t = bay - j, lip = !i || i === count;
    levels.forEach(({ y, face }, k) => {
      const [a, b] = face[j], [u, v] = face[j + 1], len = Math.hypot(u - a, v - b);
      const dx = (u - a) / len, dz = (v - b) / len, x = mix(a, u, t), z = mix(b, v, t);
      const at = (along: number, out: number): P2 => [sign * (x + along * dx + out * dz), sign * (z + along * dz - out * dx)];
      const r = lip ? 0.34 : crown ? len * 0.26 : len * 0.055;
      const d = lip ? 0.45 : crown ? 0.12 : 0.01 + r * 0.12;
      // Light the folded edge itself, so there is no second strip fighting it by day.
      (lip ? lips : metal).row(y, [at(-r, 0.01), at(0, d), at(r, 0.01)], !k);
    });
  }
  lines.push(lips.finish(colour));
  return metal.finish(colour);
}

function louvres() {
  const dark = new Strips();
  for (const [y, count] of [[100,3],[185,4],[210,2],[265,2],[320,4],[345,2],[430,4],[465,2]]) {
    for (let i = 0; i < count; i++) {
      const h = y + (i - (count - 1) / 2) * 3.3;
      const lo = level(h - 0.78), hi = level(h + 0.78);
      for (const j of [4, 14]) for (const sign of [-1, 1]) {
        dark.row(lo.y, grown(lo.face.slice(j, j + 3), sign * 1.003), true);
        dark.row(hi.y, grown(hi.face.slice(j, j + 3), sign * 1.003), false);
      }
    }
  }
  return dark.finish(0x25333c);
}

function crown(deck: Level, lines: Parts) {
  const levels = [deck, ...[518,524,530,536,542,548,554.5].map(level)];
  const rings = new Strips(), braces = new Strips(), diamonds = new Strips(), red: Parts = [];
  const frame: Parts = [fins(levels, true, lines)], inside: Parts = [prism(deck.outline, 511.7, 512, 0x596167)];
  // The walkway is the only thing crossing the slot above the roof plant.
  inside.push(dye(box(1.65, 0.36, 10, 0, 540, 0).rotateY(-turn), 0x636f78));
  for (const sign of [-1, 1]) {
    const beam = (u: number, w: number) => [u - w, u + w].map((x): P2 => [sign * (c*x + 4.6*s), sign * (s*x - 4.6*c)]);
    for (const u of [-12, -6, 0, 6, 12]) {
      braces.row(512, beam(u, 0.2), true);
      braces.row(554.5, beam(u, 0.2), false);
    }
    levels.forEach(({ y, face }, i) => {
      const edge = grown(face, sign * 1.005), cap = y === 554.5;
      rings.row(y - (cap ? 1.2 : 0.95), edge, true);
      rings.row(y, edge, false);
      if (!i) return;
      inside.push(prism(grown(face, sign), y - 0.54, y - 0.04, cap ? 0xacb6b8 : 0x8899a4));
      // Follow each bend between the rings rather than cutting through the shell.
      const lo = levels[i - 1];
      for (let j = 0; j < n; j += 5) for (let k = 0; k <= 5; k++) {
        const t = k / 5, p = j + ((i + j) % 2 ? k : 5 - k);
        const x = mix(lo.face[p][0], face[p][0], t), z = mix(lo.face[p][1], face[p][1], t);
        const a = face[Math.max(0, p - 1)], b = face[Math.min(n, p + 1)], w = 0.42 / Math.hypot(b[0] - a[0], b[1] - a[1]);
        const at = (d: number): P2 => [sign * (x * 1.01 + d * (b[0] - a[0])), sign * (z * 1.01 + d * (b[1] - a[1]))];
        diamonds.row(mix(lo.y, y, t), [at(-w), at(w)], !k);
      }
      for (const u of [-9, -3, 3, 9]) {
        const run = (i % 2 ? 3 : -3) * Math.sign(u);
        braces.row(levels[i - 1].y, beam(u - run, 0.14), true);
        braces.row(y, beam(u + run, 0.14), false);
      }
    });
    frame.push(dye(box(0.09, 0.1, 10, sign * 0.76, 541, 0).rotateY(-turn), 0xdadeda));
    for (let i = -4; i <= 4; i += 2) frame.push(dye(box(0.09, 1, 0.09, sign * 0.76, 540.5, i).rotateY(-turn), 0xbec8cc));
    frame.push(dye(rod(0.1, 0.06, 1.2, sign * 4, 554.5, -sign * 12), 0xe5e5df));
    red.push(dye(rod(0.37, 0.32, 0.65, sign * 4, 555.05, -sign * 12), 0x90241b));
    for (const x of [-6, 0, 6]) {
      inside.push(dye(box(4.2, 1.8, 2.6, x, 512.9, sign * 2.5).rotateY(-turn), 0x909a9e));
      inside.push(dye(rod(0.85, 0.85, 0.36, x, 513.8, sign * 2.5).rotateY(-turn), 0x45515b));
    }
  }
  frame.push(rings.finish(0xe3e5e3));
  inside.push(braces.finish(0x858f98));
  lines.push(diamonds.finish(0xa8b7c0));
  return [made(frame, 'paint'), made(inside, 'paint'), lights(red, 0xff1608)];
}

function entrances(face: P2[]) {
  const trim: Parts = [];
  for (const sign of [-1, 1]) for (const i of [5, 15]) {
    const [x, z] = face[i], [a, b] = face[i - 1], [u, v] = face[i + 1];
    const angle = Math.atan2(sign * (v - b), sign * (u - a));
    const rail = (w: number, h: number, d: number, along: number, y: number, out: number, colour: number) =>
      trim.push(dye(box(w, h, d, along, y, -out).rotateY(-angle).translate(sign * x, 0, sign * z), colour));
    rail(11, 0.28, 3.4, 0, 4.65, 1.2, 0xdadedf);
    rail(10.8, 0.1, 3, 0, 4.46, 1.25, 0x566475);
    rail(8.2, 0.18, 0.4, 0, 3.3, 0.13, 0xe4e4df);
    for (let j = -3; j <= 3; j++) {
      rail(j % 2 ? 0.16 : 0.06, 5.5, 0.36, j * 1.35, 1.75, 0.13, 0xbcc7cc);
      if (!(j % 2)) for (const side of [-1, 1]) rail(0.055, 0.94, 0.09, j * 1.35 + side * 0.17, 1.15, 0.23, 0xf0d4a1);
    }
  }
  return trim;
}

// Split at the original pane edges so a run of bays can share one room number.
function panes(lo: Level, hi: Level) {
  const bay = 2 * taper(lo.y);
  const counts = lo.face.slice(1).map(([x, z], j) => Math.max(1, Math.round(Math.hypot(x - lo.face[j][0], z - lo.face[j][1]) / bay)));
  return [lo, hi].map(({ face }) => face.flatMap(([x, z], j): P2[] => {
    if (!j) return [[x, z]];
    const [a, b] = face[j - 1], count = counts[j - 1];
    return Array.from({ length: count }, (_, k): P2 => [mix(a, x, (k + 1) / count), mix(b, z, (k + 1) / count)]);
  }));
}

function build() {
  const levels = [level(9)], walls = new Facade(), recess = new Strips();
  [4,3,6,5,10,7,5,7].forEach((count, i) => {
    const start = levels.at(-1)!.y;
    for (let j = 1; j <= count; j++) levels.push(level(mix(start, height[i + 1], j / count)));
  });
  const foot = level(0), deck = levels.at(-1)!;
  walls.ring(foot.outline, -3, 9, { style: 'glass', colour: 0xe4f1f2, floor: 12, bay: 2.1, above: true, top: levels[0].outline });
  const panels = levels.slice(1).map((hi, i) => panes(levels[i], hi));
  const rooms = foot.outline.map((_, i): P2 => [3 * i, 0]);
  for (const sign of [-1, 1]) {
    let floor = 2;
    levels.forEach(({ y, notch }, i) => {
      if (i) {
        const lo = levels[i - 1], [bottom, top] = panels[i - 1], bays = bottom.length - 1;
        // Warmer residential floors above the offices, with the same glass tint.
        walls.ring(grown(bottom, sign), lo.y, y, { style: 'glass', colour: 0xcadce5, bay: 3, floor: 4.1, above: true,
          top: grown(top, sign), skip: [bays], seed: lo.y < 170 ? 0.37 : 0.37 + 35 / 91 });
        const row = i - 1 + (sign > 0 ? panels.length : 0);
        for (let j = 0; j < bays; j++) rooms.push([7 * (3 * row + Math.floor(3 * j / bays)), floor]);
        floor += Math.round((y - lo.y) / 4.1);
      }
      recess.row(y, grown(notch, sign), !i);
    });
  }
  const glass = walls.mesh(), { grid, info } = glass.geometry.attributes;
  rooms.forEach(([room, floor], i) => {
    for (let j = i * 6; j < i * 6 + 6; j++) {
      grid.setXY(j, grid.getX(j) + room, grid.getY(j) + floor);
      info.setW(j, info.getW(j) + floor);
    }
  });
  const lines: Parts = [], cap = crown(deck, lines);
  const trim = made([fins(levels, false, lines), louvres(), ...entrances(foot.face), prism(grown(levels[0].outline, 1.009), 8.6, 9.1, 0xe9ebe7)], 'paint');
  // The slot has no rooms. Glass from the kit would light it like an office.
  return group(...cap, glass, trim, made([recess.finish(0x1b2935)], 'steel'), lights(lines, 0xdfeaff));
}

export const LOTTE: Landmark[] = [
  // The spot is a link to the mall that the map gives no height. From afar it would be guessed as tall as the tower.
  { name: 'Lotte World Tower', lat: 37.512541, lon: 127.102658, look: 0, high: true, roaming: true, clear: 42, spots: [[-50, 43, 8]], body: [level(0).outline], build,
    fit(o, land) { o.position.y = o.userData.ground = land(o.position.x, o.position.z) ?? o.userData.ground ?? 9; },
    move(o, _, night) {
      flood(o.children[0], night, 0xdfeaff, 0.075, 600);
      flood(o.children[1], night, 0xffefd8, 0.08, 600);
      shine(o, night, 8);
    } },
];
