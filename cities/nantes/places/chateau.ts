import * as THREE from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { Facade, bar, box, dye, flood, group, lathe, made, prism, rod, type P2, type Parts, ngon, type P3 } from '../../../src/landmarks/kit';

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
/** A dormer in pale stone with a pointed gable. It looks towards `turn`, 0 for -z. */
function dormer(x: number, y: number, z: number, turn: number, w: number, h: number, stone: number, slate: number, glass: number): Parts {
  const t = w / 2 + 0.2, peak = h + w * 1.15;
  return [
    dye(box(w, h, 2.6, 0, h / 2, 1.3), stone),
    faces([[[-t, h, -0.12], [t, h, -0.12], [0, peak, -0.12]]], stone), faces([[[-t, h, -0.12], [0, peak, -0.12], [0, peak, 3.4], [-t, h, 3.4]], [[t, h, -0.12], [0, peak, -0.12], [0, peak, 3.4], [t, h, 3.4]]], slate),
    dye(box(w * 0.56, h * 0.66, 0.12, 0, h * 0.48, -0.04), glass), dye(box(0.1, h * 0.66, 0.16, 0, h * 0.48, -0.06), stone), dye(box(w * 0.56, 0.1, 0.16, 0, h * 0.52, -0.06), stone),
    dye(box(0.16, 1, 0.16, 0, peak + 0.3, 0), stone),
  ].map((g) => g.rotateY(-turn).translate(x, y, z));
}
/** Little stone brackets around a round tower. */
const corbels = (x: number, z: number, r: number, y: number, n: number, colour: number): Parts => Array.from({ length: n }, (_, i) =>
  dye(box(0.34, 0.95, 0.75, 0, y, r + 0.25).rotateY((i / n) * Math.PI * 2).translate(x, 0, z), colour));
const disc = (x: number, z: number, r: number, n = 32): P2[] => ngon(r, n, 0, x, z);
/** A cone or a spire over any outline. */
function spire(ring: P2[], y0: number, y1: number, colour: number) {
  const c: P2 = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length) as P2;
  return prism(ring, y0, y1, colour, ring.map(([x, z]) => [c[0] + (x - c[0]) * 0.02, c[1] + (z - c[1]) * 0.02] as P2));
}

// Outside the walls are schist and granite over the moat. Inside they are white tuffeau under slate.
const ROCK = 0x9b8c74, DARK = 0x83755f, WHITE = 0xe9e3d4, SLATE = 0x46515d, GLASS = 0x27313a, FOOT = -9;

function castle() {
  const rock: Parts = [], pale: Parts = [], slate: Parts = [], dark: Parts = [], iron: Parts = [], walls = new Facade();
  const wall = (p: P2[], y: number, y0 = FOOT) => rock.push(prism(p, y0, y, ROCK));
  /** A parapet with gaps along a line. */
  const parapet = (a: P2, b: P2, y: number, colour: number, high = 1.5) => {
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.6)), into = colour === WHITE ? pale : rock;
    into.push(prism(strip(a, b, 0.7), y - 0.2, y + high * 0.55, colour));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.2) / n, s = (i + 0.8) / n, at = (k: number): P2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      into.push(prism(strip(at(t), at(s), 0.7), y + high * 0.5, y + high, colour));
    }
  };
  /** Stone brackets under an overhanging parapet, on the right hand going from a to b. */
  const brackets = (a: P2, b: P2, y: number) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 1.15), turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
    for (let i = 0; i <= n; i++) rock.push(dye(box(1.1, 1.1, 0.36).rotateY(turn).translate(a[0] + (b[0] - a[0]) * i / n, y, a[1] + (b[1] - a[1]) * i / n), DARK));
  };
  /** A round tower with a battered foot. */
  const tower = (x: number, z: number, r: number, y: number, crown: 'white' | 'open', cone = 0) => {
    rock.push(lathe([[r + 0.9, FOOT], [r + 0.2, FOOT + 4], [r, FOOT + 5.5], [r, y]], ROCK, 36).translate(x, 0, z), ...corbels(x, z, r, y - 0.5, 34, DARK));
    const c = crown === 'white' ? WHITE : ROCK;
    (crown === 'white' ? pale : rock).push(lathe([[r, y], [r + 0.75, y], [r + 0.75, y + (cone ? 2.6 : 1.3)], [r + 0.15, y + (cone ? 2.6 : 1.3)], [r + 0.15, y]], c, 36).translate(x, 0, z));
    if (cone) {
      slate.push(spire(disc(x, z, r + 1), y + 2.6, y + 2.6 + cone, SLATE));
      for (let i = 0; i < 14; i++) dark.push(dye(box(0.6, 0.75, 0.2, 0, y + 1.6, r + 0.72).rotateY(i / 14 * Math.PI * 2).translate(x, 0, z), GLASS));
    } else {
      for (let i = 0; i < 20; i++) rock.push(dye(box((r + 0.75) * 0.21, 0.95, 0.6, 0, y + 1.7, r + 0.45).rotateY(i / 20 * Math.PI * 2).translate(x, 0, z), c));
      rock.push(prism(disc(x, z, r), y - 0.3, y, DARK));
    }
    // A few barred windows and gun slits, never in one line.
    for (let i = 0; i < 9; i++) dark.push(dye(box(i % 3 ? 0.55 : 1.2, i % 3 ? 0.55 : 1.9, 0.3, 0, FOOT + 6 + ((i * 7) % 5) * (y - FOOT - 8) / 5, r + 0.02).rotateY(i * 0.77 + x).translate(x, 0, z), GLASS));
  };

  // The west front from the south: the Port tower, the Grand Logis, the Jacobins tower, then the gate between its two towers.
  wall([[30, -62], [37, -66], [47, -62], [51, -55], [39, -50], [31, -58]], 8.5);
  rock.push(lathe([[8, FOOT], [7.3, FOOT + 4], [7.1, 3.4], [7.9, 4.6], [7.9, 9.6], [7.2, 9.6], [7.2, 8.4]], ROCK, 36).translate(44.3, 0, -68.9), ...corbels(44.3, -68.9, 7.1, 3.7, 34, DARK), prism(disc(44.3, -68.9, 7.3), 8, 8.4, DARK));
  dark.push(...[2.2, 3.4, 4.6, 5.6].map((a, i) => dye(box(i % 2 ? 0.7 : 1.6, i % 2 ? 0.7 : 2.1, 0.3, 0, i % 2 ? 7.4 : 0.8, i % 2 ? 7.9 : 7.12).rotateY(a).translate(44.3, 0, -68.9), GLASS)));
  wall([[51, -55], [39, -50], [59, -12], [72, -8], [62, -29]], 11);
  const west: P2[] = [[51.6, -55.4], [62.7, -29.3], [70.4, -13]];
  for (let i = 0; i < 2; i++) { brackets(west[i], west[i + 1], 10.6); parapet(west[i], west[i + 1], 11.1, WHITE, 2.3); }
  const la: P2 = [44.4, -51.4], lb: P2 = [63.7, -10.8], logis = strip(la, lb, 11);
  walls.ring(logis, 0, 17, { style: 'plaster', colour: WHITE, bay: 4.4, floor: 4.25, seed: 0.21 });
  slate.push(roof(la, lb, 11, 17, 28.6, 0, SLATE));
  const along = (a: P2, b: P2, t: number, off: number): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t + (b[1] - a[1]) / l * off, a[1] + (b[1] - a[1]) * t - (b[0] - a[0]) / l * off]; };
  const turnOut = (a: P2, b: P2) => Math.atan2(b[0] - a[0], b[1] - a[1]);
  // Stepped gables at both ends, and tall Gothic dormers on both sides.
  for (const t of [0, 1]) for (let i = 0; i < 9; i++) pale.push(prism(strip(along(la, lb, t, -(5.9 - i * 0.62)), along(la, lb, t, 5.9 - i * 0.62), 0.8), 16.6 + i * 1.3, 18.2 + i * 1.3, WHITE));
  for (let i = 0; i < 5; i++) {
    const t = 0.1 + i * 0.2, p = along(la, lb, t, 5.6), q = along(la, lb, t, -5.6), a = turnOut(la, lb);
    pale.push(...dormer(p[0], 16, p[1], Math.PI / 2 - a, 2.5, 4.6, WHITE, SLATE, GLASS), ...dormer(q[0], 16, q[1], -Math.PI / 2 - a, 2.9, 5.4, WHITE, SLATE, GLASS));
  }
  for (const t of [0.02, 0.36, 0.7, 0.98]) { const [x, z] = along(la, lb, t, 0); rock.push(dye(box(1.3, 6, 2.6, x, 29, z), 0xb0765a), dye(box(1.6, 0.4, 2.9, x, 32, z), WHITE)); }
  for (const [t, y] of [[0.1, 5], [0.3, 7], [0.32, 1], [0.55, 6], [0.62, -1], [0.8, 6], [0.86, 0.5]]) { const p = along(west[0], west[2], t, t > 0.2 && t < 0.8 ? -0.6 : -0.2); dark.push(dye(box(0.4, 1.7, 1.2).rotateY(turnOut(west[0], west[2])).translate(p[0], y, p[1]), GLASS)); }
  tower(76.8, -23.6, 8.2, 11, 'open');
  tower(70, 6.8, 6.4, 11, 'white', 5.4);
  tower(64.4, 25.8, 6.4, 11, 'white', 5.4);
  // The gatehouse, with the way in under it.
  const south: P2[] = [[58, -11], [70, -8], [66.6, 13.7], [50.6, 16.6]], north: P2[] = [[49.8, 21], [66, 18.2], [62, 31], [47.4, 27.4]], over: P2[] = [[50.6, 16.6], [66.6, 13.7], [66, 18.2], [49.8, 21]];
  for (const p of [south, north]) { rock.push(prism(p, FOOT, 0, ROCK)); walls.ring(p, 0, 13.4, { style: 'plaster', colour: WHITE, bay: 3.7, floor: 4.4, seed: 0.6 }); }
  walls.ring(over, 4.7, 13.4, { style: 'plaster', colour: WHITE, bay: 3.7, floor: 4.3, above: true, seed: 0.6 });
  pale.push(prism(over, 4.5, 4.75, WHITE));
  const outer = strip([68.4, 11], [66.3, 21], 1.4); rock.push(prism(outer, 5, 11, ROCK));
  slate.push(roof([63.4, -9.5], [55, 28.6], 14.4, 13.4, 23, 6, SLATE));
  for (let i = 0; i < 4; i++) { const [x, z] = along([63.4, -9.5], [55, 28.6], 0.2 + i * 0.2, -7); pale.push(...dormer(x, 13, z, -Math.PI / 2 - turnOut([63.4, -9.5], [55, 28.6]), 2, 2.6, WHITE, SLATE, GLASS)); }

  // The south side over the mirror pool: a lower wall, the Petit Gouvernement and the River tower.
  wall([[30, -62], [31, -58.4], [-5, -36], [-9, -38]], 6.8);
  parapet([29.4, -61.4], [-8.4, -37.6], 6.8, ROCK); brackets([29.6, -62], [-8.6, -38.2], 6.3);
  wall([[-9, -38], [-5, -36], [-24, -24], [-29, -26]], 6.8);
  const ga: P2 = [-27, -21.4], gb: P2 = [-4.6, -33.6];
  walls.ring(strip(ga, gb, 8.4), 0, 8.6, { style: 'plaster', colour: WHITE, bay: 3.6, floor: 4.3, seed: 0.3 });
  slate.push(roof(ga, gb, 8.4, 8.6, 16, 0, SLATE));
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const [x, z] = along(ga, gb, 0.14 + i * 0.24, s * 4.2); pale.push(...dormer(x, 8.2, z, s * Math.PI / 2 - turnOut(ga, gb), 2.1, 3.1, WHITE, SLATE, GLASS)); }
  for (const t of [0, 1]) { const [x, z] = along(ga, gb, t, 0); pale.push(faces([[[along(ga, gb, t, 4.2)[0], 8.6, along(ga, gb, t, 4.2)[1]], [along(ga, gb, t, -4.2)[0], 8.6, along(ga, gb, t, -4.2)[1]], [x, 16, z]]], WHITE)); rock.push(dye(box(1.1, 4.5, 2, x, 16.2, z), 0xb0765a)); }
  const house: P2[] = [[-35, -18.6], [-29.6, -14], [-24, -18], [-29, -26], [-34, -23]];
  walls.ring(house, FOOT + 6, 14.5, { style: 'plaster', colour: 0xddd5c3, bay: 3.2, floor: 3.6, seed: 0.8 });
  slate.push(spire(house, 14.5, 21.5, SLATE));
  tower(-40.4, -20, 6.9, 6.6, 'open');

  // The Harnachement and the thick walls on the east and north, made for guns.
  const ha: P2 = [-33.6, 36.8], hb: P2 = [-22.4, -7.4];
  walls.ring(strip(ha, hb, 16.6), 0, 11.6, { style: 'plaster', colour: 0xddd6c6, bay: 3.4, floor: 3.9, seed: 0.45 });
  slate.push(roof(ha, hb, 16.6, 11.6, 19.6, 8, SLATE));
  wall([[-43, -12], [-54, 33], [-50, 37], [-39, -11]], 7);
  parapet([-43, -12], [-53.6, 33], 7, ROCK);
  const shoe: P2[] = [[-54, 33], [-73, 33], [-78, 34], [-81, 36], [-83, 39], [-84.6, 43], [-84.6, 47], [-83, 51], [-80, 54], [-75, 57], [-69, 57], [-51, 54], [-52, 46], [-55, 46]];
  wall(shoe, 6.4);
  for (let i = 0; i < 11; i++) parapet(shoe[i], shoe[i + 1], 6.4, ROCK);
  wall([[-51, 54], [-48, 52], [-26, 56], [0, 56], [15, 57], [15, 54], [2, 49], [-20, 48], [-51, 45]], 7);
  for (const [a, b] of [[[-51, 54], [-26, 56]], [[-26, 56], [0, 56]]] as [P2, P2][]) parapet(a, b, 7, ROCK);
  wall([[0, 56], [1.4, 76], [22, 69], [17, 57]], 6);
  wall([[17, 57], [42, 58], [43, 55], [17, 54]], 4.6); wall([[55, 47], [52, 45], [56, 31], [60, 32]], 6.4); wall(disc(50.6, 56.8, 8, 24), 0.6);
  // The old keep and the gatekeeper's house in the yard.
  const keep: P2[] = [[10, 42], [4, 42], [1, 47], [2, 49], [9, 54], [15, 54], [16, 49], [14, 46]];
  rock.push(prism(keep, 0, 12.4, ROCK)); slate.push(spire(keep, 12.4, 17, SLATE));
  walls.ring([[7, 30], [14, 33], [10, 42], [3, 39]], 0, 6.2, { style: 'plaster', colour: WHITE, bay: 3.4, floor: 3.1 });
  slate.push(spire([[6.6, 29.6], [14.4, 32.6], [10.2, 42.4], [2.6, 39.4]], 6.2, 12, SLATE));
  // The well, under its crown of wrought iron.
  rock.push(lathe([[1.7, 0], [1.7, 0.95], [1.9, 1.05], [1.9, 1.2], [1.35, 1.2], [1.35, 0.4]], WHITE, 8).translate(36, 0, -20));
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, x = Math.cos(a), z = Math.sin(a); iron.push(dye(bar([36 + 1.6 * x, 1.1, -20 + 1.6 * z], [36 + 1.1 * x, 3.6, -20 + 1.1 * z], 0.05, 0.05, 4), 0x2c2f31), dye(bar([36 + 1.1 * x, 3.6, -20 + 1.1 * z], [36, 4.7, -20], 0.05, 0.05, 4), 0x2c2f31)); }
  // Flags of the city fly from two towers.
  for (const [x, z, y] of [[44.3, -68.9, 8.4], [76.8, -23.6, 11]]) iron.push(dye(rod(0.07, 0.05, 7, x, y, z, 5), 0xd9d9d6), dye(box(2.2, 1.4, 0.05, x + 1.1, y + 6.1, z), 0xf1f1ee), dye(box(2.2, 0.35, 0.06, x + 1.1, y + 6.1, z), 0x1d1d1f));
  return group(made(rock, 'ashlar'), made(pale, 'stone'), made(slate, 'slate'), solid(dark, 0.3, 0.2), solid(iron, 0.6, 0.2), walls.mesh());
}

export default [
  { name: 'Château des ducs de Bretagne', lat: 47.216138, lon: -1.549145, look: 181.3, build: castle,
    move(o, _, night) { flood(o, night, 0xffcf94, 0.5, 26); } },
] satisfies Landmark[];
