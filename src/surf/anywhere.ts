import { landOf } from '../cities';
import { clamp, hash, mix, smooth, tint, toLatLon, toLocal, type Origin } from '../shared/geo';
import type { Break, BreakId, WaveShape } from './types';

// A break at any shore of the world. All that is known is whether a point is water, so the coast has to tell where the waves go: where the sea
// is open they come from there, and the ride lies where there is room for it. What the map cannot tell, how high they are and how they break,
// is guessed from where on the globe that is and which way the shore looks. Nothing is left to chance: the same beach always has the same wave.

/** What has to be known of a place. The World of the game is one of these as it stands. Only wet() is a must; the rest makes it better. */
export interface Shore {
  wet(x: number, z: number): boolean;
  /** How high the ground lies, and the same with the water on it. */ land?(x: number, z: number): number; bed?(x: number, z: number): number;
  /** Nothing where the map has not come yet. Water that goes on beyond that is taken for more of the same. */ tile?(x: number, z: number): unknown;
  onPier?(x: number, z: number): boolean; indoors?(x: number, z: number): boolean;
  /** Counts up whenever more of the map has come. */ readonly version?: number;
}
export interface Hints {
  cc: string; /** The beach or the town. */ name?: string; /** Instead of the sea and the country. */ where?: string; /** Region.sea. */ sea?: readonly [number, number];
}
interface At { x: number; z: number }

/** From so far away one still sees the shore one is offered. */
const NEAR = 250;
/** Farther out than this nobody asks whether the sea goes on. */
const REACH = 4000;
/** Metres out to the line-up, and between the ride and anything hard. */
const OUT = [120, 200] as const, ROOM = 48;
/** What a ride may have, and what it needs. */
const LONG = 460, SHORT = 150;
const DEG = Math.PI / 180, TURN = Math.PI * 2;

// ---- The chart ----

const WATER = 1, LAND = 2, DARK = 3;
const ask = (w: Shore, x: number, z: number) => w.wet(x, z) ? w.onPier?.(x, z) ? LAND : WATER : w.tile && !w.tile(x, z) ? DARK : LAND;
/** Asking the map takes a while, so no square is asked twice. */
class Chart {
  private at = { x: 0, z: 0 }; private w!: Shore; private readonly n: number; private readonly a: Uint8Array;
  constructor(private readonly step: number, private readonly half: number) { this.n = 2 * half + 1; this.a = new Uint8Array(this.n ** 2); }
  over(w: Shore | null, at: At) { if (w) { this.a.fill(0); this.at = { x: at.x, z: at.z }; } this.w = w!; }
  look(x: number, z: number) {
    const { step, half, n, a, at } = this, i = Math.round((x - at.x) / step) + half, j = Math.round((z - at.z) / step) + half; if (i < 0 || j < 0 || i >= n || j >= n) return ask(this.w, x, z);
    const k = j * n + i; return a[k] || (a[k] = ask(this.w, at.x + (i - half) * step, at.z + (j - half) * step));
  }
}
const close = new Chart(5, 190), wide = new Chart(40, 106);

/** Metres of water from a point in one direction. A pier or a breakwater in the way does not stop the sea, land does. Negative where the map ends too early to tell. */
function open(x: number, z: number, dx: number, dz: number) {
  let dry = 0, all = 0;
  for (let s = 0; s < REACH;) {
    const step = s < 300 ? 5 : s < 700 ? 12 : s < 1500 ? 25 : 60, v = (s < 700 ? close : wide).look(x + dx * s, z + dz * s);
    if (v === DARK) return s < 300 ? -1 : REACH; s += step; if (v !== LAND) { dry = 0; continue; } dry += step; all += step; if (dry > 45 || all > 90) return s - dry;
  }
  return REACH;
}

interface Coast { x: number; z: number; /** Out to sea. */ dx: number; dz: number; /** How much of the half circle in front is open sea, from 0 to 1. */ open: number; /** Metres to the land opposite, as far as one looks. */ across: number; far: number }

/** Where the water begins around a point, the nearest first and not two next to each other. */
function edges(at: At): (At & { far: number })[] {
  const all: (At & { far: number })[] = [], out: typeof all = [], G = 10, n = NEAR / G, water = (i: number, j: number) => close.look(at.x + i * G, at.z + j * G) === WATER;
  const row = new Uint8Array((2 * n + 1) ** 2), k = (i: number, j: number) => (j + n) * (2 * n + 1) + i + n;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) row[k(i, j)] = i * i + j * j <= (n + 1) ** 2 && water(i, j) ? 1 : 0;
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) for (const [a, b] of [[1, 0], [0, 1]]) {
    if (i + a > n || j + b > n || row[k(i, j)] === row[k(i + a, j + b)]) continue;
    const x = at.x + (i + a / 2) * G, z = at.z + (j + b / 2) * G, far = Math.hypot(x - at.x, z - at.z); if (far <= NEAR) all.push({ x, z, far });
  }
  all.sort((p, q) => p.far - q.far);
  for (const p of all) { if (out.length > 30) break; if (out.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 45)) out.push(p); }
  return out;
}
/** Which way the sea lies, from all the water and land around. */
function outward(x: number, z: number): [number, number] | null {
  let a = 0, b = 0, all = 0;
  for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) { const r = Math.hypot(i, j); if (!r || r > 7.3) continue; const v = close.look(x + i * 15, z + j * 15), s = v === WATER ? 1 : v === LAND ? -1 : 0; a += s * i; b += s * j; all += r; }
  const l = Math.hypot(a, b); return l < all * 0.14 ? null : [a / l, b / l];
}
/** Whether there is a sea out there, or a lake like one. A river has its other bank too close, a harbour its moles. */
function coast(p: At & { far: number }): Coast | null {
  const d = outward(p.x, p.z); if (!d) return null;
  const [dx, dz] = d, x = p.x + dx * 30, z = p.z + dz * 30, run: number[] = [], ray = (k: number) => { const a = k * 15 * DEG, c = Math.cos(a), s = Math.sin(a); return open(x, z, dx * c - dz * s, dx * s + dz * c); };
  let far = 0; for (const k of [0, 2, -2, 1, -1]) { const r = run[k + 5] = ray(k); if (r < 330) return null; if (r > 850) far++; }
  if (far < 2) return null; for (const k of [3, -3, 4, -4, 5, -5]) run[k + 5] = Math.max(ray(k), 0);
  let sum = 0, all = 0; for (let k = -5; k <= 5; k++) { const w = Math.cos(k * 15 * DEG); sum += w * run[k + 5] / REACH; all += w; }
  return { ...p, dx, dz, open: sum / all, across: run.slice(3, 8).sort((a, b) => a - b)[2] };
}

// ---- The sea there ----

const facing = (a: number, b: number) => Math.cos((a - b) * DEG);
/** Waters with land around them: south, north, west, east, how high the waves are on a good day, and the way the shore has to look if that matters. Without a name where people do not agree on one. The first that fits counts. */
const SEAS: readonly [name: string, number, number, number, number, high: number, look?: number][] = [
  ['San Francisco Bay', 37.4, 37.99, -122.482, -121.9, 0.85], ['New York Harbor', 40.6, 40.9, -74.1, -73.9, 0.85], ['Long Island Sound', 40.8, 41.35, -73.85, -72, 0.95], ['Chesapeake Bay', 36.95, 39.7, -77.4, -75.97, 0.9], ['Puget Sound', 47, 48.3, -123.2, -122.1, 0.85],
  ['the Strait of Georgia', 48.9, 50.2, -125.2, -122.6, 1], ['Guanabara Bay', -22.951, -22.68, -43.3, -43.03, 0.85], ['the River Plate', -35.6, -33.9, -59, -56.2, 1.1], ['the Tagus', 38.64, 38.95, -9.23, -8.9, 1], ['the IJsselmeer', 52.3, 53.07, 5, 5.85, 0.8],
  ['the Oslofjord', 59, 59.93, 10.2, 10.95, 0.8], ['the Bosphorus', 41, 41.23, 28.96, 29.15, 0.85], ['Tokyo Bay', 35.2, 35.75, 139.6, 140.13, 0.85], ['the Inland Sea', 33.9, 34.78, 130.95, 135.5, 0.85], ['Port Phillip', -38.25, -37.8, 144.35, 145.15, 0.95], ['Sydney Harbour', -33.87, -33.8, 151.1, 151.265, 0.85],
  ['the Norwegian Sea', 61, 66.5, 4.4, 14.5, 1.7], ['the Irish Sea', 51.9, 54.9, -6.5, -2.7, 0.95], ['the English Channel', 48.6, 51.15, -3.6, 1.6, 1.2], ['the Skagerrak', 57.5, 60, 7, 11.6, 1.1], ['the North Sea', 50.9, 61, -3.6, 9.6, 1.45],
  ['the Baltic', 53.4, 60.8, 9.6, 30.5, 0.95], ['the Baltic', 60.8, 66, 17, 30.5, 0.85], ['the Sea of Marmara', 40.25, 41.06, 26.6, 30, 0.75], ['the Black Sea', 40.9, 47.4, 27.4, 42, 1],
  ['the Mediterranean', 30, 42.7, -5.5, 36.5, 1.1], ['the Mediterranean', 42.7, 46, 3, 20, 1], ['the Red Sea', 12.5, 30, 32.3, 43.4, 0.95], ['the Gulf', 23.9, 30.6, 47.6, 56.3, 0.85], ['the Caspian Sea', 36.4, 47.3, 46.5, 54.9, 1],
  ['the Gulf of Mexico', 22.5, 31, -98, -81.7, 1.15], ['the Gulf of Mexico', 18, 22.5, -98, -87.2, 1.15], ['the Caribbean', 9.1, 18.45, -83.9, -61, 1.35], ['the Caribbean', 15.8, 22.4, -88.5, -74.5, 1.25], ['Hudson Bay', 51, 64, -95, -77, 0.9],
  ['', 30.5, 41, 117, 126.7, 0.9], ['', 33, 41.5, 126.7, 131, 1.3], ['', 35.4, 46, 131, 141.4, 1.4, 315], ['', 0, 23.5, 99.5, 120.9, 1.35], ['', -8, 0, 105.5, 119, 0.95, 0],
];
/** Coasts that everybody who surfs has heard of, and some in the lee of islands: where, how many degrees around it, so many times as high, and the way the shore looks. */
const KNOWN: readonly [lat: number, lon: number, reach: number, times: number, look?: number][] = [
  [21.3, -157.8, 2, 1.45, 330], [21.3, -157.8, 2, 0.66, 180], [33.4, -118.2, 1.3, 0.62], [37.5, -122.5, 1.6, 1.15], [43.7, -1.45, 0.6, 1.12], [39.6, -9.08, 0.12, 1.7], [-8.7, 115.2, 0.6, 1.2], [-2, 99.6, 1.6, 1.25],
  [-17.7, -149.5, 0.6, 1.25], [-17.8, 177.2, 0.6, 1.25], [53.5, -9.8, 2, 1.1], [28.4, -14.5, 2.6, 1.1], [15.86, -97.07, 0.3, 1.5], [-33.9, 115, 0.5, 1.2], [-34.05, 18.35, 0.4, 1.12], [-34.4, -72, 0.7, 1.12], [35.3, 140.4, 0.5, 1.15],
];
interface Sea { name: string; /** An open beach on a good day, in metres. */ high: number; lake: boolean; ocean: boolean; /** Degrees in the water in summer, more or less. */ heat: number }
/** look: compass bearing in which one sees the sea from the beach. level: how high the water stands. */
export function seaAt(lat: number, lon: number, look: number, level = 0): Sea {
  const a = Math.abs(lat), inside = ([, s, n, w, e, , to]: (typeof SEAS)[number]) => lat > s && lat < n && lon > w && lon < e && (to === undefined || facing(look, to) > 0);
  const own = SEAS.find(inside), lake = Math.abs(level) > 5 && own?.[0] !== 'the Caspian Sea';
  // Cold water comes up along the west of every continent, and a shallow sea with land around it is warm in summer.
  const cold = lon > -126 && lon < -109 && lat > 22 && lat < 49 || lon > -83 && lon < -69 && lat > -46 && lat < -3 || lon > 9 && lon < 18.7 && lat > -36 && lat < -14 ? 6 : lon > -19 && lon < -5.5 && lat > 14 && lat < 44 ? 3 : 0;
  const heat = 29 - 0.0058 * a * a - cold + (own && /Med|Mar|Black|Gulf|Red|Carib/.test(own[0]) ? 5 : 0) - (lake ? 2 : 0);
  if (lake) return { name: 'the lake', high: 0.95, lake, ocean: false, heat }; if (own) return { name: own[0] || 'the sea', high: own[5], lake, ocean: false, heat };
  const name = lat < -31 && lon > 114 && lon < 150 && facing(look, 180) > 0.5 ? 'the Southern Ocean' : lat > 68 && lon > 16 ? 'the Arctic Ocean' : lon > 20 && lat < 31 && lon < (lat > 5 ? 99.5 : lat > -6.5 ? 106 : 129) ? 'the Indian Ocean'
    : lon > -100 && lon < 60 && !(lat < 9.1 && lon < -69.5) && !(lat < 17.5 && lon < -83.8) ? 'the Atlantic' : 'the Pacific';
  // The storms are far up north and far down south, and go east. What they send arrives from the west, in the tropics from the south.
  const north = lat > 24 || lat > 12 && (name === 'the Atlantic' || lon < -130 || lon > 120), from = north ? 300 : 218, belt = 1.35 + 0.7 * smooth(8, 24, a) + smooth(24, 44, a) * (lat < 0 ? 1.2 : 1) - 1.4 * smooth(60, 74, a);
  let high = belt * mix(0.55, 1.1, (1 + facing(look, from)) / 2); for (const [y, x, r, k, to] of KNOWN) if (Math.hypot(lat - y, (lon - x) * Math.cos(lat * DEG)) < r && (to === undefined || facing(look, to) > 0)) high *= k;
  return { name, high, lake, ocean: true, heat };
}
/** A number from 0 to 1 that changes slowly over some kilometres: neighbours are alike, and a step to the side does not make another wave. */
function local(lat: number, lon: number, k: number) {
  const a = lat / 0.06, b = lon / 0.06, i = Math.floor(a), j = Math.floor(b), t = smooth(0, 1, a - i), s = smooth(0, 1, b - j);
  return mix(mix(hash(i, j, k), hash(i, j + 1, k), s), mix(hash(i + 1, j, k), hash(i + 1, j + 1, k), s), t);
}
const tenth = (v: number) => Math.round(v * 10) / 10, hundredth = (v: number) => Math.round(v * 100) / 100;
/** How the wave there breaks. open: how much of the sea in front is open, from 0 to 1. Its length is what one would like to have. */
export function shapeAt(lat: number, lon: number, sea: Sea, open: number): WaveShape {
  const r = (k: number) => local(lat, lon, 300 + k), a = Math.abs(lat), height = clamp(sea.high * mix(0.5, 1, smooth(0.2, 0.75, open)) * (0.84 + 0.34 * r(0)), 0.7, 5), big = smooth(0.7, 4.2, height);
  // Reefs grow where it is warm, and they make hollow waves. A little one over sand is a soft one.
  const reef = sea.ocean ? 1 - smooth(18, 30, a) : 0, hollow = clamp(0.1 + 0.42 * r(1) + 0.3 * big + 0.2 * reef * smooth(1, 1.8, height), 0.08, 0.94), steep = clamp(0.36 + 0.42 * hollow + 0.14 * big + 0.12 * r(2), 0.35, 1);
  const peel = tenth(7.6 + 3.6 * big + 1.9 * r(3) * mix(0.3, 1, big));
  return {
    height: tenth(height), vary: hundredth(0.12 + 0.08 * r(4)), steep: hundredth(steep), hollow: hundredth(hollow), peel, drift: tenth(2 + 0.3 * height), flow: tenth(1.1 + height + 0.5 * hollow),
    length: clamp(Math.round(peel * (24 + 18 * r(5))), 200, LONG), mix: { fat: tenth(0.3 + 1.5 * (1 - steep)), wall: tenth(2.4 + 1.6 * r(6)), barrel: tenth(0.2 + 5 * hollow ** 2), ramp: tenth(0.6 + 2.4 * r(7)) },
  };
}

// ---- Where the ride goes ----

interface Ride { x: number; z: number; /** To the shore. */ nx: number; nz: number; hand: 1 | -1; long: number; score: number; /** The line-up lies beside land that sticks out. */ point: boolean; /** Land sticks out at both ends. */ bay: boolean; /** Beside something narrow: a pier, a mole, rocks. */ pier: boolean }
/** Columns of water from so far out in to the beach, so far to both sides. */
const SIDE = 528, COL = 8, COLS = 2 * SIDE / COL + 1, SEAWARD = 440, HERE = 328, INLAND = 248;
/** Where land begins in every column, seen from the sea, the same without piers, and whether there is some far out as well. */
const first = new Float32Array(COLS), shore = new Float32Array(COLS), rocks = new Uint8Array(COLS), spare = new Float32Array(COLS);
/** The waves need not come straight in. */
const TILTS = [0, -12, 12, -24, 24];
/** What sticks out less than 60 m wide is gone after this. */
function smoothed() {
  for (let i = 0; i < COLS; i++) { let m = -999; for (let j = Math.max(i - 3, 0); j <= i + 3 && j < COLS; j++) m = Math.max(m, first[j]); spare[i] = m; }
  for (let i = 0; i < COLS; i++) { let m = 999; for (let j = Math.max(i - 3, 0); j <= i + 3 && j < COLS; j++) m = Math.min(m, spare[j]); shore[i] = m; }
}

/** What the sea leaves free in front of this piece of coast, the best first. */
function rides(c: Coast, s: WaveShape, taste: number): Ride[] {
  const out: Ride[] = [], room = ROOM + s.height, slant = s.drift / s.peel;
  let top = 0;
  for (const tilt of TILTS) {
    // Nothing to be gained any more.
    if (top > 1.14) break;
    const q = tilt * DEG, nx = -(c.dx * Math.cos(q) - c.dz * Math.sin(q)), nz = -(c.dx * Math.sin(q) + c.dz * Math.cos(q)), ax = -nz, az = nx;
    for (let i = 0; i < COLS; i++) {
      const t = i * COL - SIDE, x = c.x + t * ax, z = c.z + t * az, dry = (n: number) => { const v = close.look(x + n * nx, z + n * nz); return v === LAND || v === DARK && n > -100; }; let n = -SEAWARD; rocks[i] = 0;
      for (; n < INLAND; n += 16) if (dry(n)) { if (n >= -HERE) break; rocks[i] = 1; }
      first[i] = dry(n - 8) ? n - 8 : n;
    }
    smoothed();
    for (const hand of [1, -1] as const) for (const part of [0.5, 0.25, 0.75, 0]) {
      const from = Math.round((SIDE - hand * part * s.length) / COL), col = (u: number) => from + hand * Math.round(u / COL), at = (u: number) => { const i = col(u); return i < 0 || i >= COLS ? -999 : first[i]; };
      // As far as it goes before something is in the way, and as near to the beach as it can be.
      let best: Ride | null = null;
      for (let long = s.length; long >= SHORT; long -= 24) {
        let most = at(0) - OUT[0], gap = 0, n = 0, stones = 0;
        for (let u = -40; u <= long + 48; u += COL) { const f = at(u), way = slant * clamp(u, 0, long); most = Math.min(most, f - room - way); if (u >= 0 && u <= long) { gap += Math.min(f, INLAND) - way; n++; stones += rocks[clamp(col(u), 0, COLS - 1)]; } }
        gap = gap / n - most; if (most < 20 - HERE || gap > 260 || at(0) - most > OUT[1] + 45) continue;
        // The ends of the coast against the line it has in front of the ride.
        const line = (u: number) => shore[clamp(col(u), 0, COLS - 1)], s0 = line(0), rise = (line(long) - s0) / long; let a = 999, b = 999; for (let u = 40; u <= 170; u += COL) { a = Math.min(a, line(-u) - s0 + rise * u); b = Math.min(b, line(long + u) - s0 - rise * (long + u)); }
        const bay = a < -45 && b < -45, point = !bay && a < -45; let pier = false; for (let u = -140; u < 0; u += COL) { const i = clamp(col(u), 0, COLS - 1); if (first[i] < shore[i] - 50) pier = true; }
        const score = long / s.length + 0.25 * Math.min(1, long / 260) - Math.abs(gap - 150) / 500 - Math.abs(tilt) / 110 - (Math.abs(0.5 - part) * 0.16) - c.far / 900 - stones / n * 0.35 + (point || pier ? 0.12 : 0) + (hand === (taste < 0.5 ? 1 : -1) ? 0.05 : 0);
        if (!best || score > best.score) { const t = from * COL - SIDE; best = { x: c.x + t * ax + most * nx, z: c.z + t * az + most * nz, nx, nz, hand, long, score, point, bay, pier }; }
      }
      if (best) { out.push(best); top = Math.max(top, best.score); }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
/** The chart is a coarse one. This asks the map itself, along the whole ride, and says how much of it can be had. */
function free(w: Shore, r: Ride, s: WaveShape): number {
  const ux = -r.nz * r.hand, uz = r.nx * r.hand, slant = s.drift / s.peel, clear = (u: number, n: number, dark = false) => { const v = ask(w, r.x + u * ux + n * r.nx, r.z + u * uz + n * r.nz); return v === WATER || dark && v === DARK; };
  for (let k = 0; k < 16; k++) if (!clear(80 * Math.cos(k * TURN / 16), 80 * Math.sin(k * TURN / 16), Math.sin(k * TURN / 16) < 0)) return 0;
  let u = -40; for (; u <= r.long + 50; u += 3) { const n = slant * clamp(u, 0, r.long); if (!clear(u, n) || !clear(u, n + 20) || !clear(u, n + 41 + s.height) || u % 2 && !clear(u, n - 80, true)) break; }
  return u > r.long + 50 ? r.long : Math.floor(u - 60);
}
/** Where the bike stands: on the sand, dry and low, not on a pier or in a house, and with the whole ride before it. */
function stand(w: Shore, at: At, r: Ride, s: WaveShape, sea: number): At | null {
  const ux = -r.nz * r.hand, uz = r.nx * r.hand, slant = s.drift / s.peel; let best: At | null = null, least = Infinity;
  for (let u = -160; u <= r.long + 160; u += 16) {
    let n = slant * clamp(u, 0, r.long); const p = (a: number, b: number) => close.look(r.x + (u + b) * ux + (n + a) * r.nx, r.z + (u + b) * uz + (n + a) * r.nz);
    // A breakwater is not the beach.
    while (n < 560 && (p(0, 0) !== LAND || p(18, 0) !== LAND || p(36, 0) !== LAND)) n += 6; if (n >= 560) continue;
    for (const inland of [14, 22, 32, 45]) {
      // Not on the very edge either, and with land behind it. A mole has water on both sides.
      if ([[0, 0], [-6, 0], [6, 0], [0, 6], [0, -6]].some(([a, b]) => p(inland + a, b) !== LAND)) continue;
      const x = r.x + u * ux + (n + inland) * r.nx, z = r.z + u * uz + (n + inland) * r.nz; if (ask(w, x, z) !== LAND || w.onPier?.(x, z) || w.indoors?.(x, z)) continue;
      const thin = [[30, 0], [60, 0], [95, 0], [12, 30], [12, -30], [12, 65], [12, -65]].filter(([a, b]) => p(inland + a, b) === WATER).length, up = w.land ? Math.max(w.land(x, z) - sea - 3, 0) : 0;
      const bad = Math.abs(u - r.long / 2) / 60 + inland / 14 + thin * 1.2 + up / 2 + Math.hypot(x - at.x, z - at.z) / 200; if (bad < least) { least = bad; best = { x, z }; }
    }
  }
  return best;
}

// ---- What people say about it ----

const TALL: readonly [number, string][] = [[1, 'Knee-high'], [1.4, 'Waist-high'], [1.9, 'Chest-high'], [2.6, 'Head-high'], [3.6, 'Well overhead'], [9, 'Huge']];
const pick = <T>(list: readonly T[], r: number) => list[Math.min(Math.floor(r * list.length), list.length - 1)];
interface Scene { sea: Sea; coast: Coast; ride: Ride; wave: WaveShape; warm: boolean; r: (k: number) => number }
/** Nothing here that is not so: what the map shows, and what the wave will do. */
function about({ sea, coast: c, ride, wave: w, warm, r }: Scene): string {
  const narrow = c.across < 2600, tall = TALL.find(([m]) => w.height < m)![1], hand = ride.hand > 0 ? 'right' : 'left', far = Math.round(w.length / 10) * 10;
  const place = sea.lake ? pick(['Fresh water, so no salt in your eyes.', 'The ducks go first. That is the only rule on this lake.', 'Nobody believes there is surf on a lake until they have had one.'], r(0))
    : narrow ? pick(['The ferries would like you to know that they were here first.', 'Land all around, and still a wave finds its way in.', 'Sheltered water, until a set comes round the corner.'], r(0))
      : ride.bay ? pick(['A bay with a headland at each end and one good wave in the middle.', 'The bay bends the swell until it fits.', 'Two headlands hold the wind off.'], r(0))
        : ride.point ? pick(['It starts beside the point and runs into open water.', 'Sit close to the corner: that is where they all begin.', 'The corner of the coast does all the work.'], r(0))
          : ride.pier ? pick(['Start beside what sticks out into the sea there, not on it.', 'The sand has piled up on one side, and the wave knows it.'], r(0))
          : sea.ocean ? pick([`All of ${sea.name} in front of you, and nothing in between.`, `This is where ${sea.name} ends.`, `An open beach, and ${sea.name} knows the way.`], r(0))
            : pick([`There is more in ${sea.name} than people think.`, `An open beach${sea.name === 'the sea' ? '' : ` on ${sea.name}`}, and room for everybody.`, 'Short waves, short waits. Nobody gets bored here.'], r(0));
  const wave = w.hollow > 0.66 ? pick([`${tall} and hollow: pull in to the ${hand} and hold on.`, `${tall}, and it throws. Look for the tube on the ${hand}.`], r(1))
    : w.height > 3.4 ? pick([`${tall}. Look twice before you paddle.`, `${tall}, and it means it. Go ${hand}, and go early.`], r(1))
      : w.length > 330 ? pick([`${tall}, and it runs ${far} m to the ${hand}.`, `${tall} walls to the ${hand}, longer than your legs last.`], r(1))
        : w.mix.ramp > w.mix.wall * 0.75 ? pick([`${tall}, to the ${hand}, with a lip made for jumping.`, `${tall} ramps to the ${hand}.`], r(1))
          : w.height < 1.4 ? pick([`${tall}, soft and all yours.`, `${tall}, to the ${hand}, and kind to beginners.`], r(1)) : pick([`${tall} and clean, to the ${hand}.`, `${tall}, to the ${hand}, with room to turn.`], r(1));
  const cold = !warm && sea.heat < 10 ? ' Bring gloves.' : ''; return `${place} ${wave}${cold}`;
}
const CUPS = ['Sunday Cup', 'Driftwood Trophy', 'Barefoot Classic', 'Last Light Cup', 'Seagull Trophy', 'Ice Cream Cup', 'High Tide Social', 'Low Tide Trophy', 'Towel Classic', 'Lunch Break Cup', 'Sandcastle Cup', 'Lost Flip-Flop Trophy'] as const;
const COLD = ['Woolly Hat Cup', 'Hot Chocolate Trophy', 'Blue Lips Classic', 'Two Pairs of Socks Cup'] as const, FRESH = ['Duck Pond Derby', 'Sweet Water Cup', 'Pedal Boat Trophy', 'Rubber Ring Classic'] as const, FERRY = ['Ferry Wake Cup', 'Harbour Light Trophy', 'Slow Boat Classic'] as const;

/** Like the sea of the region, but the way the waves want it: deep, the thin lip with the sun behind it, and foam in the shade. */
function colours([deep, over]: readonly [number, number], sea: Sea, r: number): Break['colours'] {
  const d = tint(tint(deep, 0x07303c, 0.42), sea.lake ? 0x1d4a50 : 0x0a4f66, 0.3 * r); return { deep: d, lip: tint(tint(over, 0x62d6b8, 0.4), 0xa8e6d8, 0.16), foam: tint(0xd3dde4, over, 0.2) };
}
const north = (v: number, a: string, b: string) => `${Math.abs(v).toFixed(2)}° ${v < 0 ? b : a}`;
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40);
/** What BreakId has to become. Until it has, this is a BreakId only by name. */
export type AtId = `at:${string}`;
export const isAnywhere = (id: string): id is AtId => id.startsWith('at:');
/** Which of the five it has most in common with, for all that keeps one line for each of them. */
export const like = ({ id, wave: w }: Pick<Break, 'id' | 'wave'>): BreakId => !isAnywhere(id) ? id : w.hollow > 0.66 ? w.height > 2.6 ? 'teahupoo' : 'pipeline' : w.length > 330 ? 'jeffreys' : 'snapper';

// ---- All of it ----

interface Kept { x: number; z: number; name?: string; version?: number; found: Break | null; beach?: At }
const kept = new WeakMap<Shore, Kept[]>();

/** The best place to surf at the nearest shore, or null if there is none within 250 m. Takes some milliseconds; asked again at the same beach it is the same one, at once. */
export function findBreak(at: At, world: Shore, origin: Origin, o: Hints): Break | null {
  const had = kept.get(world) ?? []; if (!kept.has(world)) kept.set(world, had);
  for (const k of had) if (k.name === o.name && (k.found ? Math.hypot(k.x - at.x, k.z - at.z) < 40 || Math.hypot(k.beach!.x - at.x, k.beach!.z - at.z) < 60 : k.version === world.version && Math.hypot(k.x - at.x, k.z - at.z) < 20)) return k.found;
  const k: Kept = { x: at.x, z: at.z, name: o.name, version: world.version, found: null };
  try { close.over(world, at); wide.over(world, at); const f = search(at, world, origin, o); if (f) { k.found = f; const [x, z] = toLocal(origin, f.beach.lat, f.beach.lon); k.beach = { x, z }; } } finally { close.over(null, at); wide.over(null, at); }
  had.unshift(k); had.length = Math.min(had.length, 12); return k.found;
}
function search(at: At, world: Shore, origin: Origin, o: Hints): Break | null {
  const [lat0, lon0] = toLatLon(origin, at.x, at.z), taste = local(lat0, lon0, 299); let best: (Scene & { beach: At }) | null = null, tried = 0;
  for (const p of edges(at)) {
    // What lies nearer wins unless it is clearly worse.
    if (best && (tried > 6 || best.ride.score > 1.16 - p.far / 900)) break;
    const c = coast(p); if (!c) continue; tried++;
    // Heights near the shore are a mixture of both. Only a lake is high up everywhere.
    const level = [90, 300, 600].reduce((a, s) => { const y = (world.bed ?? world.land)?.call(world, c.x + c.dx * s, c.z + c.dz * s) ?? 0; return Math.abs(y) < Math.abs(a) ? y : a; }, Infinity), sea = seaAt(lat0, lon0, (Math.atan2(c.dx, -c.dz) / DEG + 360) % 360, level), wave = shapeAt(lat0, lon0, sea, c.open);
    let go = 0;
    for (const r of rides(c, wave, taste)) {
      if (best && r.score <= best.ride.score || ++go > 8) break;
      const long = free(world, r, wave); if (long < SHORT) continue; const ride = { ...r, long, score: r.score - (r.long - long) / wave.length }; if (best && ride.score <= best.ride.score) continue;
      const mine: WaveShape = { ...wave, length: long, peel: Math.min(wave.peel, tenth(Math.max(7.5, long / 19))) };
      const beach = stand(world, at, ride, mine, level); if (!beach) continue;
      best = { sea, coast: c, ride, wave: mine, warm: sea.heat > 22, beach, r: () => 0 }; break;
    }
  }
  if (!best) return null;
  const { sea, coast: c, ride, wave, warm, beach } = best, cell = (v: number) => Math.round(v / 0.05), r = best.r = (k: number) => hash(cell(lat0), cell(lon0), 400 + k), ux = -ride.nz * ride.hand, uz = ride.nx * ride.hand;
  const six = (x: number, z: number) => toLatLon(origin, x, z).map((v) => Math.round(v * 1e6) / 1e6) as [number, number], [lat, lon] = six(ride.x, ride.z), [blat, blon] = six(beach.x, beach.z);
  const go = wave.drift * ride.long / wave.peel / 2, mx = ride.x + ux * ride.long / 2 + ride.nx * go, mz = ride.z + uz * ride.long / 2 + ride.nz * go, compass = (x: number, z: number) => Math.round(((Math.atan2(x, -z) / DEG + 360) % 360) * 10) / 10 % 360;
  // Found again under its name as long as that is known, in whatever corner of the beach one stands.
  const name = o.name?.trim().slice(0, 48), id: AtId = name ? `at:${slug(name) || 'here'}:${Math.round(lat)}:${Math.round(lon)}` : `at:${lat.toFixed(2)}:${lon.toFixed(2)}`, land = landOf(o.cc), Big = sea.name[0].toUpperCase() + sea.name.slice(1);
  const cup = pick(sea.lake ? FRESH : c.across < 2600 ? FERRY : sea.heat < 12 ? COLD : CUPS, r(2));
  return {
    id: id as unknown as BreakId, name: name ? `Surf at ${name}` : sea.name === 'the sea' ? `Surf at ${north(lat, 'N', 'S')}, ${north(lon, 'E', 'W')}` : `Surf on ${sea.name}`, where: o.where ?? [sea.lake ? 'A lake' : Big, land].filter(Boolean).join(', '), cc: o.cc.toLowerCase(),
    lat, lon, bearing: compass(ride.nx, ride.nz), side: ride.hand > 0 ? 'right' : 'left', beach: { lat: blat, lon: blon, look: compass(mx - beach.x, mz - beach.z) }, about: about(best), wave, colours: colours(o.sea ?? [0x2c5f6c, 0x6fb5a8], sea, r(3)),
    danger: clamp(Math.round(0.6 + wave.height * (0.55 + 0.55 * wave.hollow)), 1, 5), warm, contest: name && name.length < 18 ? `${name} ${cup}` : cup,
  };
}

/** Quick enough to be asked every second on the way: whether there may be something to surf here. findBreak has the last word. */
export function canSurf(at: At, world: Shore): boolean {
  const many = 24, run: (number | null)[] = [], far: boolean[] = []; let dry = ask(world, at.x, at.z) !== WATER;
  for (let k = 0; k < many; k++) {
    const a = k * TURN / many, dx = Math.cos(a), dz = Math.sin(a), water = (r: number) => { const v = ask(world, at.x + dx * r, at.z + dz * r); return v === WATER || v === DARK && r > 400; }; let from: number | null = null;
    if (!water(330) || !water(420)) { for (let r = 31; !dry && r < NEAR; r += 31) dry = !water(r); run.push(null); continue; } far[k] = water(620) && water(900);
    for (let r = 310; r >= 0; r -= 31) if (!water(r)) { from = r + 31; if (r < NEAR) dry = true; break; } run.push(from === null ? 0 : from > 310 ? null : from);
  }
  // Open water has to fill a good part of the circle, and along the shore there has to be room on one side.
  let best = -1, most = 0; for (let k = 0; k < many; k++) { let n = 0; while (n < many && run[(k + n) % many] !== null) n++; if (n > most) { most = n; best = k; } if (n === many) break; }
  if (most < 4 || !dry) return false; let out = 0; for (let n = 0; n < most; n++) if (far[(best + n) % many]) out++; if (out < 3) return false;
  const k = (best + (most - 1) / 2), a = k * TURN / many, dx = Math.cos(a), dz = Math.sin(a), from = Math.max(run[Math.floor(k) % many] ?? 0, run[Math.ceil(k) % many] ?? 0), x = at.x + dx * (from + 150), z = at.z + dz * (from + 150);
  const along = (s: number) => { let n = 0; for (let t = 25; t <= 250; t += 25) { if (ask(world, x - dz * s * t, z + dx * s * t) !== WATER) break; n += 25; } return n; };
  return along(1) + along(-1) >= 250;
}
