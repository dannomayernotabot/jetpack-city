import * as THREE from 'three';
import { clamp, mix, smooth } from '../shared/geo';
import { shutter } from '../scene/film/lens';
import { world } from '../scene/materials';
import { blow, flowPast, leaveRoom } from '../scene/water';
import { Spray, type Scene } from './foam';
import type { Frame } from './frame';
import { lace } from './lace';
import { BOIL, GO, Look, shelter } from './sea';
import type { Break, Cut, Moment, Spot, Surfer, Wave } from './types';
import { BEHIND, Breaker, SKIN } from './wave';

// The sea around a surf break. wave.ts knows where every point of a wave is; here that becomes skins that can be drawn: one band for each wave, from
// the flat water before it to where the next one begins, and a hood for the lip it throws. All bands share the same columns, fine where one looks
// and where it breaks. A wave farther off makes do with every second or fourth of them, but along the line between two bands both have the same
// points. So it is one sheet, without a gap, that can turn over.

/** Columns along the crest, how many steps the lip has, which columns each of the waves takes, the best first, how many of them have a lip, and the width of the picture of foam. */
const PLAN = { 1: [105, 7, [1, 4, 4], 1, 256], 2: [137, 10, [1, 4, 4, 4], 2, 256], 3: [177, 14, [1, 2, 4, 4, 4, 4], 3, 512] } as const;
/** The line between two bands is worked out at every so many columns and is straight in between. */
const STRIDE = 4, FRINGE = 3;
/** The table of a wave reaches this far beyond the ride on both sides; out there it is flat. */
const SIDE = 92;
/** What is kept for every point of a line: how far to the shore, height, normal along the crest, to the shore and up, old foam. */
const LINE = 6;

const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 }, cut: Cut = { height: 0, stage: 0, span: 1, tube: 0 };
/** What the neighbours of a wave add at one place: height, and how that rises along the crest and towards the shore. */
const add = new Float64Array(4);
/** The point to be written next: x, y, z, normal, u, q; fresh, old, thin, open; sun, drawn, boil, torn (each from 0 to 1); how far its water has come since the last picture, to the shore and up; and n. As arguments these would be thousands of boxed numbers in every picture. */
const P = new Float64Array(19);
/** How light gets through so much water, measured against how deep it gets at all: most of it is gone soon, a little comes far. */
/** The bend of smooth, for a number that is where it is between 0 and 1 already. Small enough to be built into the loops below, so that nothing is boxed for it. */
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const through = (x: number) => 0.8 / (1 + x * x) + 0.2 / (1 + x * 0.35);

const attribute = (g: THREE.BufferGeometry, name: string, a: Float32Array | Int16Array | Uint8Array, size: number, whole = false) => { const b = new THREE.BufferAttribute(a, size, whole); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); return a; };
/** A net of points that is filled anew for every picture. */
class Net {
  readonly mesh: THREE.Mesh; readonly pos: Float32Array; readonly nor: Int16Array; readonly q: Float32Array; readonly kind: Uint8Array; readonly state: Uint8Array; readonly go: Int16Array; private readonly g = new THREE.BufferGeometry(); private readonly per: number; private readonly all: THREE.BufferAttribute[] = []; private readonly more: number; private readonly half: number;
  /** strips: how many rows hang together, one number for each piece of the net. With a step it has only every so many columns, but all of them along its two ends. bends: after which rows there is one more point halfway to the next, see bend. */
  constructor(cols: number, readonly rows: number, strips: readonly number[], look: THREE.Material, readonly step = 1, readonly bends: readonly number[] = []) {
    const few = (cols - 1) / step + 1, more = this.more = few * rows, own = this.half = more + (few - 1) * (step - 1) * 2, n = own + few * bends.length, g = this.g, index: number[] = [], tri = (a: number, b: number, c: number) => { index.push(a, b, c); };
    this.pos = attribute(g, 'position', new Float32Array(n * 3), 3) as Float32Array; this.nor = attribute(g, 'normal', new Int16Array(n * 4), 4, true) as Int16Array; this.q = attribute(g, 'q', new Float32Array(n * 2), 2) as Float32Array;
    this.kind = attribute(g, 'kind', new Uint8Array(n * 4), 4, true) as Uint8Array; this.state = attribute(g, 'state', new Uint8Array(n * 4), 4, true) as Uint8Array; this.go = attribute(g, 'go', new Int16Array(n * 2), 2, true) as Int16Array;
    for (let i = 0; i < few - 1; i++) {
      const o = i * rows, half = step >> 1, first = step > 1 ? 1 : 0;
      for (let s = 0, r = 0; s < strips.length; r += strips[s++]) for (let j = r + first; j < r + strips[s] - 1 - first; j++) { const a = o + j, b = a + rows, k = bends.indexOf(j); if (k < 0) { tri(a, b, a + 1); tri(a + 1, b, b + 1); } else { const c = this.half + i * bends.length + k, d = c + bends.length; tri(a, b, c); tri(c, b, d); tri(c, d, a + 1); tri(a + 1, d, b + 1); } }
      if (!first) continue;
      for (let side = 0; side < 2; side++) {
        const a = o + (side ? rows - 2 : 1), b = a + rows, c = this.end(i * step + half, side);
        for (let j = 0; j < step; j++) { const p = this.end(i * step + j, side), q = this.end(i * step + j + 1, side), t = j < half ? a : b; if (side) tri(p, t, q); else tri(p, q, t); } if (side) tri(a, b, c); else tri(a, c, b);
      }
    }
    for (const k in g.attributes) this.all.push(g.attributes[k] as THREE.BufferAttribute);
    this.per = index.length / (few - 1); g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1)); this.mesh = new THREE.Mesh(g, look); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  /** The point at one of the ends, side 0 or 1, for any column. */
  end(i: number, side: number) { const { step } = this, j = i % step; return j ? this.more + (((i - j) / step) * (step - 1) + j - 1) * 2 + side : (i / step) * this.rows + (side ? this.rows - 1 : 0); }
  /** Point i is as P says. */
  put(i: number) {
    const { pos, nor, q, kind, state, go } = this, a = i * 3, b = i * 4, c = i * 2; pos[a] = P[0]; pos[a + 1] = P[1]; pos[a + 2] = P[2]; nor[b] = P[3] * 32767; nor[b + 1] = P[4] * 32767; nor[b + 2] = P[5] * 32767; q[c] = P[6]; q[c + 1] = P[7];
    kind[b] = P[8] * 255; kind[b + 1] = P[9] * 255; kind[b + 2] = P[10] * 255; kind[b + 3] = P[11] * 255; state[b] = P[12] * 255; state[b + 1] = P[13] * 255; state[b + 2] = P[14] * 255; state[b + 3] = P[15] * 255; go[c] = P[16] * 32767; go[c + 1] = P[17] * 32767;
  }
  /** Makes point i the same as point k. */
  same(i: number, k: number) {
    const { pos, nor, q, kind, state, go } = this, a = i * 3, b = k * 3, c = i * 4, d = k * 4; pos[a] = pos[b]; pos[a + 1] = pos[b + 1]; pos[a + 2] = pos[b + 2]; q[i * 2] = q[k * 2]; q[i * 2 + 1] = q[k * 2 + 1]; go[i * 2] = go[k * 2]; go[i * 2 + 1] = go[k * 2 + 1];
    for (let j = 0; j < 4; j++) { nor[c + j] = nor[d + j]; kind[c + j] = kind[d + j]; state[c + j] = state[d + j]; }
  }
  /** Between two rows the skin goes on bending as the normals at both of them say: a round wall with corners would put a corner into everything that is drawn on it. For column i, once its rows are there. */
  bend(i: number) {
    const { pos, nor, q, kind, state, go, bends, rows } = this; for (let k = 0, c = this.half + i * bends.length; k < bends.length; k++, c++) {
      const a = i * rows + bends[k], A = a * 3, B = A + 3, C = c * 3, a4 = a * 4, b4 = a4 + 4, c4 = c * 4, a2 = a * 2, c2 = c * 2, x = pos[B] - pos[A], y = pos[B + 1] - pos[A + 1], z = pos[B + 2] - pos[A + 2], ax = nor[a4], ay = nor[a4 + 1], az = nor[a4 + 2], bx = nor[b4], by = nor[b4 + 1], bz = nor[b4 + 2];
      const ka = (x * ax + y * ay + z * az) / 8589410312, kb = (x * bx + y * by + z * bz) / 8589410312, nx = ax + bx, ny = ay + by, nz = az + bz, l = 32767 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      pos[C] = pos[A] + x * 0.5 + bx * kb - ax * ka; pos[C + 1] = pos[A + 1] + y * 0.5 + by * kb - ay * ka; pos[C + 2] = pos[A + 2] + z * 0.5 + bz * kb - az * ka; nor[c4] = nx * l; nor[c4 + 1] = ny * l; nor[c4 + 2] = nz * l;
      q[c2] = (q[a2] + q[a2 + 2]) * 0.5; q[c2 + 1] = (q[a2 + 1] + q[a2 + 3]) * 0.5; go[c2] = (go[a2] + go[a2 + 2]) >> 1; go[c2 + 1] = (go[a2 + 1] + go[a2 + 3]) >> 1; for (let j = 0; j < 4; j++) { kind[c4 + j] = (kind[a4 + j] + kind[b4 + j]) >> 1; state[c4 + j] = (state[a4 + j] + state[b4 + j]) >> 1; }
    }
  }
  /** Shows the columns from a to b. */
  send(a: number, b: number) {
    this.mesh.visible = b > a; if (b <= a) return; this.g.setDrawRange(a * this.per, (b - a) * this.per);
    for (let i = 0; i < this.all.length; i++) { const t = this.all[i]; t.clearUpdateRanges(); if (this.step === 1) { t.addUpdateRange(a * this.rows * t.itemSize, (b - a + 1) * this.rows * t.itemSize); if (this.bends.length) t.addUpdateRange((this.half + a * this.bends.length) * t.itemSize, (b - a + 1) * this.bends.length * t.itemSize); } t.needsUpdate = true; }
  }
  hide() { this.mesh.visible = false; }
  dispose() { this.g.dispose(); this.mesh.removeFromParent(); }
}

/**
 * Where the points of a net were in the last picture, so that each of them can say how far its water has come since. The water goes its own way through the net: a wave runs on beneath it,
 * and it climbs up the face and out into the lip. But q stays with it. So it is looked for where the same q was in the last picture. A wrong way would smear the picture, see film/steady.ts.
 */
class Trail {
  /** Metres to the shore, height and q of every point, now and in the last picture; the columns of that one. */ private now: Float32Array; private was: Float32Array; private readonly here: Float64Array; private readonly line: Float32Array; private wave: Wave | null = null; private last = -9; private on = false; private had = false; /** How far all water has run past since, along the crest and to the shore. */ private goneU = 0; private goneN = 0;
  /** Which columns are filled: from, to and every so many. */ private a = 0; private z = -1; private step = 1; private at = 0;
  constructor(cols: number, private readonly rows: number) { this.now = new Float32Array(cols * rows * 3); this.was = new Float32Array(cols * rows * 3); this.here = new Float64Array(cols); this.line = new Float32Array(rows * 3); }
  /** Before picture number n, which has other columns than the one before: old are those. */
  turn(w: Wave, old: Float64Array, n: number, goneU: number, goneN: number) { this.goneU = goneU; this.goneN = goneN; const t = this.was; this.was = this.now; this.now = t; this.here.set(old); this.at = this.a; this.on = this.wave === w && this.last === n - 1 && this.z > this.a; this.wave = w; this.last = n; }
  /** After it. */
  done(a: number, z: number, step: number) { this.a = a; this.z = z; this.step = step; }
  cut() { this.last = -9; }
  /** Fetches the line that the water at u lay in, in the last picture. */
  find(u: number) {
    const { here, step, a, z, line, was } = this; u += this.goneU; this.had = this.on && u > here[a] - 0.01 && u < here[z] + 0.01; if (!this.had) return; let i = this.at; while (i > a && here[i] > u) i -= step; while (i + step < z && here[i + step] < u) i += step; this.at = i;
    const t = clamp((u - here[i]) / (here[i + step] - here[i] || 1), 0, 1), many = line.length, p = i * many, d = step * many; for (let k = 0; k < many; k++) line[k] = was[p + k] + (was[p + k + d] - was[p + k]) * t;
  }
  /** Row r of column i is at n, y and q now: keeps that. */
  put(i: number, r: number, n: number, y: number, q: number) { const { now } = this, o = (i * this.rows + r) * 3; now[o] = n; now[o + 1] = y; now[o + 2] = q; }
  /** The same for the point in P, and writes there how far its water has come. a, z: from which row to which its skin goes. */
  way(i: number, r: number, a: number, z: number) {
    const { now } = this, k = (i * this.rows + r) * 3, n = P[18], y = P[1]; let q = P[7]; now[k] = n; now[k + 1] = y; now[k + 2] = q; if (!this.had) { P[16] = -this.goneN / GO; P[17] = 0; return; } const { line } = this; q += this.goneN; let j = r; if (line[r * 3 + 2] < q) while (j > a && j > r - 9 && line[j * 3 + 2] < q) j--; else while (j < z - 1 && j < r + 9 && line[j * 3 + 5] > q) j++; if (j === z) j--;
    const o = j * 3, d = line[o + 2] - line[o + 5], t = d > 1e-5 ? clamp((line[o + 2] - q) / d, -3, 4) : r > j ? 1 : 0; P[16] = clamp((n - line[o] - (line[o + 3] - line[o]) * t) / GO, -1, 1); P[17] = clamp((y - line[o + 1] - (line[o + 4] - line[o + 1]) * t) / GO, -1, 1);
  }
}

/** What is read straight from a cross-section of wave.ts: every row, how the skin runs there, and how much of its lip is foam that rolls down. */
interface Cross { readonly n: Float64Array; readonly y: Float64Array; readonly tn: Float64Array; readonly ty: Float64Array; height: number; roll: number }
/** One wave as it is now, by itself: rows of points for every column, n and y and the normal, and what its columns are like. */
class Band {
  wave: Wave | null = null; /** Comes up to 1 once it is drawn, and goes down when there is no room for it. */ share = 0; keep = true; /** It has a lip somewhere. */ lips = false; /** Where its water was in the last picture, and that of its lip. */ readonly trail: Trail; over: Trail | null = null;
  /** What it is drawn with in this picture. Only the columns that this takes are complete; the others know just the flats and the back. */ skin!: Net;
  readonly n: Float32Array; readonly y: Float32Array; readonly nu: Float32Array; readonly nn: Float32Array; readonly ny: Float32Array; /** Room to work out nn and ny in. */ readonly mn: Float32Array; readonly my: Float32Array;
  /** How much of its height counts here, its stage, its height, where its trough was when it broke, how far a thrown lip has left the crumbling kind behind, the tip of the lip. */
  readonly part: Float32Array; readonly stage: Float32Array; readonly high: Float32Array; readonly broke: Float32Array; readonly clear: Float32Array; readonly tipN: Float32Array; readonly tipY: Float32Array;
  constructor(cols: number, readonly rows: number) {
    this.trail = new Trail(cols, rows); const f = (k: number) => new Float32Array(k), all = cols * rows; this.n = f(all); this.y = f(all); this.nu = f(all); this.nn = f(all); this.ny = f(all); this.mn = f(all); this.my = f(all);
    this.part = f(cols); this.stage = f(cols); this.high = f(cols); this.broke = f(cols); this.clear = f(cols); this.tipN = f(cols); this.tipY = f(cols);
  }
}

export class Water {
  readonly group = new THREE.Group();
  /** Metres from the line-up to the shore where the sheet ends, and how much farther that is with each metre along the crest. Waves are gone when they get there. May be changed before the first picture. */
  room: number; slant: number;
  /** How far the water has run past, in metres along the crest and to the shore: what lies on it lay there when this was nought. For a wave on which one stays in one place. */ readonly run = new THREE.Vector2(); private readonly ran = new THREE.Vector2(); /** And since the last picture. */ private goneU = 0; private goneN = 0;
  /** Number of the picture, and the columns of the last one. */ private count = 0; private readonly before: Float64Array;
  /** 0 to 1: at night whatever is stirred shines blue. */ glow = 0;
  /** 1 without any wind, as smooth as a mirror; 0 in a light breeze; down to -1 in a gale. */ glassy = 0;
  /** The crest from here to there, and as far out as new waves come from. */ private readonly from: number; private readonly to: number; private readonly back: number;
  private readonly cols: number; private readonly steps: number; private readonly trough: number; private readonly crest: number; private readonly over: number; private readonly rows: number;
  private readonly u: Float64Array; private readonly front: Float32Array; private readonly bands: Band[]; private readonly order: Band[] = []; private readonly nets: Net[]; private readonly hoods: Net[]; private readonly lines: Float32Array[]; private readonly look: Look; readonly spray: Spray; /** See shade. */ private open = 1; private readonly who: Uint8Array; private readonly past: Float64Array;
  /** By row: where foam lies on the face by itself, where the skin begins to be drawn up, where it shows that it is. */ private readonly face: Float32Array; private readonly pull: Float32Array; private readonly ribs: Float32Array;
  private readonly sun = { u: 0, n: 0, y: 1 }; private readonly scene: Scene; private made = false; /** How far ahead of the trough the crest is, and of which wave. */ private top = 0; private mine: Band | null = null; private since = 0;

  constructor(private readonly b: Break, private readonly frame: Frame, detail: 1 | 2 | 3) {
    const [cols, steps, each, lips, wide] = PLAN[detail], h = b.wave.height, rows = this.rows = SKIN.length, s = Array.from(SKIN);
    this.cols = cols; this.steps = steps; this.trough = s.indexOf(0); this.crest = s.indexOf(1); this.over = s.findIndex((v) => v >= BEHIND - 1e-6);
    this.face = Float32Array.from(s, (v) => smooth(-0.16, 0.05, v) * (1 - smooth(1.08, 1.5, v))); this.pull = Float32Array.from(s, (v) => smooth(0, 0.3, v)); this.ribs = Float32Array.from(s, (v) => smooth(0, 0.35, v) * (1 - smooth(1, 1.2, v)));
    this.room = 78 + 5 * Math.max(h - 4, 0); this.slant = b.wave.drift / b.wave.peel; this.from = -SIDE; this.to = b.wave.length + SIDE; const big = h * (1 + b.wave.vary); this.back = -(130 + 9 * big + 8 * Math.max(big - 6, 0) + 3.2 * big);
    this.u = new Float64Array(cols); this.before = new Float64Array(cols); this.who = new Uint8Array(each.length); this.past = new Float64Array(each.length * 4); this.front = new Float32Array(cols); this.look = new Look(b, frame, lace(wide), detail > 1); this.group.position.set(frame.x, frame.sea, frame.z); this.group.name = 'surf';
    const { material } = this.look; this.bands = each.map(() => new Band(cols, rows)); /** Close by the walls of a tube are so near that the face and the lip of the best wave get a point more between two. */ const more = (from: number, to: number) => (detail === 3 ? Array.from({ length: to - from }, (_, k) => from + k) : []);
    this.nets = each.map((step, k) => new Net(cols, rows + 2, [rows + 2], material, step, k ? [] : more(this.trough, this.crest + 1))); this.lines = Array.from({ length: each.length + 1 }, () => new Float32Array(cols * LINE));
    this.hoods = Array.from({ length: lips }, (_, k) => new Net(cols, 2 * (steps + 1) + FRINGE, [steps + 1 + FRINGE, steps + 1], material, 1, k ? [] : [...more(0, steps), ...more(steps + 1 + FRINGE, 2 * steps + 1 + FRINGE)]));
    for (const n of this.nets) this.group.add(n.mesh); for (const n of this.hoods) this.group.add(n.mesh);
    const o = this.bands[0]; this.scene = { wave: null!, cols, rows, crest: this.crest, u: this.u, stage: o.stage, high: o.high, clear: o.clear, part: o.part, n: o.n, y: o.y, tipN: o.tipN, tipY: o.tipY };
    this.spray = new Spray(b, frame, detail); this.group.add(this.spray.group);
  }

  update(m: Moment, eye: THREE.Vector3) {
    const { frame: f, order, nets, hoods } = this; this.group.position.set(f.x, f.sea, f.z); shutter.value = 0;
    this.choose(m); const main = order.length ? this.near(m) : null;
    // Without a wave the flat sheet does.
    if (!!main !== this.made) { this.made = !!main; leaveRoom(main ? { at: [f.x, f.z], along: [f.ux, f.uz], ahead: [f.nx, f.nz], from: this.from, to: this.to, back: this.back, front: this.room, slant: this.slant, colour: this.b.colours.deep, reach: 260 } : null); }
    const to = world.sun.value; this.sun.u = to.x * f.ux + to.z * f.uz; this.sun.n = to.x * f.nx + to.z * f.nz; this.sun.y = Math.max(to.y, 0.02);
    for (let i = 0; i < nets.length; i++) nets[i].hide(); for (let i = 0; i < hoods.length; i++) hoods[i].hide();
    const { run, ran } = this; this.goneU = run.x - ran.x; this.goneN = run.y - ran.y; if (Math.abs(this.goneU) + Math.abs(this.goneN) > 9) this.goneU = this.goneN = 0; ran.copy(run); this.count++;
    if (main) {
      this.before.set(this.u); this.spread(main, eye); this.deal(main); const last = order.length, { lines } = this;
      for (let k = 0; k < last; k++) this.measure(order[k]);
      for (let k = 0; k <= last; k++) this.part(k, lines[k]);
      for (let k = 0; k < last; k++) this.lay(k, lines[k], lines[k + 1]);
      let hood = 0; if (main.lips) this.hood(main, hoods[hood++]);
      for (let k = 0; k < last && hood < hoods.length; k++) if (order[k] !== main && order[k].lips) this.hood(order[k], hoods[hood++]);
      const c = this.scene; c.wave = main.wave!; c.stage = main.stage; c.high = main.high; c.clear = main.clear; c.part = main.part; c.n = main.n; c.y = main.y; c.tipN = main.tipN; c.tipY = main.tipY;
    }
    const { goneU: pastU, goneN: pastN } = this, glow = this.glow * smooth(0.1, 0.8, world.night.value), q = main ? this.lies(main, m.surfer) : m.surfer.n;
    this.spray.update(m, main ? this.scene : null, eye, world.sun.value, pastU, pastN, q, glow); this.tell(m, main, pastU, pastN, glow, eye, q); this.shade(main, m.surfer, m.dt);
  }
  /** How light it is where the surfer is: as for the water there, see lay. */
  private shade(b: Band | null, s: Surfer, dt: number) {
    let open = 1; if (b && (s.mode === 'ride' || s.mode === 'fall')) {
      const { u, cols, rows } = this; let i = 0; while (i < cols - 2 && u[i + 1] < s.u) i++; const o = i * rows + this.crest, st = b.stage[i], y = s.y + 0.9, over = b.tipN[i] - s.n;
      if (over > 0 && y < b.y[o]) { const in_ = Math.max(b.wave!.peel - s.u, 0) / (1.5 * b.wave!.height), low = 0.8 / (1 + in_ * in_), v = smooth(-0.15, 1.7, (b.tipY[i] - y) / (over + 0.05)); open = mix(1, v + (1 - v) * low, b.clear[i] * smooth(0.62, 0.9, st) * (1 - smooth(2.1, 2.8, st)) * smooth(0, 0.8, over)); }
    }
    this.open += (open - this.open) * (1 - Math.exp(-dt * 9)); const k = this.open, l = this.look.tint; shelter.value.setRGB(k + (1 - k) * 0.3 * l.r, k + (1 - k) * 0.3 * l.g, k + (1 - k) * 0.3 * l.b);
  }
  /** For a cut in a film: what flies, the line of the board and all foam that somebody has left belong to another moment. */
  cut() { this.spray.clear(); this.ran.copy(this.run); for (const p of this.look.on.uTrail.value) p.set(1e6, 1e6, 0, 9); for (const b of this.bands) { b.trail.cut(); b.over?.cut(); } this.open = 1; }
  /** Where the water under somebody lay before the wave lifted it, in metres to the shore. */
  private lies(b: Band, s: Surfer) {
    const { u, cols, rows } = this; let i = 0, e = cols - 1; while (e - i > 1) { const k = (i + e) >> 1; if (u[k] <= s.u) i = k; else e = k; } if (b.wave !== null && Math.abs(s.n - b.n[i * rows + this.trough]) > 6 * b.wave.height || i % b.skin.step) return s.n;
    const { q, step } = b.skin, z = Math.min(i + step, cols - 1); let r = 0; while (r < rows - 2 && SKIN[r + 1] < s.s) r++; const t = clamp((s.s - SKIN[r]) / (SKIN[r + 1] - SKIN[r]), 0, 1), p = ((i / step) * (rows + 2) + r + 1) * 2 + 1, o = ((z / step) * (rows + 2) + r + 1) * 2 + 1;
    return mix(mix(q[p], q[p + 2], t), mix(q[o], q[o + 2], t), clamp((s.u - u[i]) / (u[z] - u[i] || 1), 0, 1));
  }
  /** How far inside of the tube the eye is, from 0 to 1. */
  private within(b: Band | null, eye: THREE.Vector3) {
    if (!b?.lips) return 0; const { u, cols, rows, frame: f } = this, ex = eye.x - f.x, ez = eye.z - f.z, eu = ex * f.ux + ez * f.uz, en = ex * f.nx + ez * f.nz, y = eye.y - f.sea; let i = 0; while (i < cols - 2 && u[i + 1] < eu) i++; const h = b.wave!.height;
    return b.clear[i] * smooth(0.62, 0.9, b.stage[i]) * smooth(-0.1 * h, 0.1 * h, b.tipN[i] - en) * smooth(0, 0.15 * h, b.y[i * rows + this.crest] - y);
  }
  /** The white line that the board leaves lies on the water, so its points stay where they are on it. */
  private follow(m: Moment, main: Band | null, q: number) {
    const { run } = this, { uTrail: { value: at }, uTrailAt: { value: box } } = this.look.on, s = m.surfer, on = main && (s.mode === 'ride' || s.mode === 'popup') ? 1 : 0, u = s.u + run.x - 0.5, n = q + run.y; this.since += m.dt;
    const first = at[0], lost = Math.hypot(u - first.x, n - first.y) > 9; if (lost) for (const p of at) p.set(u, n, 0, 9);
    for (const p of at) p.w += m.dt;
    if (this.since > 0.13) { this.since = 0; const last = at.pop()!; last.copy(at[0]); at.splice(1, 0, last); }
    first.set(u, n, on * clamp(s.speed / 11, 0, 1.2) * (0.55 + 0.45 * s.spray), 0); let a = Infinity, c = Infinity, d = -Infinity, e = -Infinity; for (const p of at) { a = Math.min(a, p.x); d = Math.max(d, p.x); c = Math.min(c, p.y); e = Math.max(e, p.y); } box.set((a + d) / 2, (c + e) / 2, (d - a) / 2 + 2.6, (e - c) / 2 + 2.6);
  }
  /** What the shader has to know about this picture. */
  private tell(m: Moment, main: Band | null, pastU: number, pastN: number, glow: number, eye: THREE.Vector3, q: number) {
    const { on } = this.look, { run, frame: f } = this, s = m.surfer, w = main?.wave; on.uRun.value.set(run.x, run.y, pastU, pastN); if (main) flowPast(run.x * f.ux + run.y * f.nx, run.x * f.uz + run.y * f.nz); const { hits } = this.spray; for (let i = 0; i < hits.length; i++) { const h = hits[i]; on.uSplash.value[i].set(h.u + run.x, h.n + run.y, h.wide, h.much); }
    on.uSea.value = f.sea; on.uSlant.value = this.slant; on.uRim.value.set(this.from, this.to, this.back, this.room); on.uGlow.value = glow; blow(this.glassy > 0 ? mix(1, 0.3, this.glassy) : 1 - 1.1 * this.glassy, 1);
    if (w) { const h = w.height; // The crest as it stands just ahead of where the lip falls.
      const x = w.peel + 0.8 * h, { u, cols, rows } = this; let i = 0, e = cols - 1; while (e - i > 1) { const k = (i + e) >> 1; if (u[k] <= x) i = k; else e = k; } const top = main.n[i * rows + this.crest] - w.n;
      this.top = this.top && main === this.mine ? mix(this.top, top, 1 - Math.exp(-m.dt * 6)) : top; this.mine = main; on.uSoft.value = (1 - main.clear[i]) * (1 - 0.9 * smooth(6, 12, h)); on.uWall.value.set(w.n + this.top, 0.94 * h * main.share, w.peel, Math.max(7.5 * (h / 3.6) ** 0.4 * w.shape.peel, 20));
    } else on.uWall.value.y = 0;
    on.uOut.value = 1 - this.within(main, eye); this.follow(m, main, q);
    const up = s.mode === 'ride' || s.mode === 'popup' || s.mode === 'paddle'; on.uHim.value.set(f.x + s.u * f.ux + s.n * f.nx, f.sea + s.y, f.z + s.u * f.uz + s.n * f.nz, up ? clamp(s.speed / 14, 0, 1.3) * (0.5 + 0.5 * s.spray) : s.mode === 'wait' ? 0.16 : s.mode === 'fall' ? 0.5 : 0);
  }

  /** Gives every wave a band, the one that is ridden first. If there are too many the ones that matter least sink into the sea, over a second. */
  private choose(m: Moment) {
    const { bands, order } = this; let first = true;
    for (const b of bands) {
      if (!b.wave) continue; first = false; b.keep = b.wave === m.wave || m.next.includes(b.wave); b.share = clamp(b.share + (b.keep ? m.dt : -m.dt * 1.2), 0, 1); if (!b.share || !b.keep && b.wave instanceof Breaker && b.wave.gone) b.wave = null;
    }
    if (m.wave) this.take(m.wave, true, first); for (const w of m.next) if (!(w instanceof Breaker && w.gone)) this.take(w, false, first);
    order.length = 0;
    // The nearest to the shore first.
    for (const b of bands) if (b.wave) { let i = order.length; order.push(b); while (i && order[i - 1].wave!.n < b.wave.n) { order[i] = order[i - 1]; i--; } order[i] = b; }
  }
  private take(w: Wave, mine: boolean, first: boolean) {
    let free: Band | null = null, far: Band | null = null; for (const b of this.bands) { if (b.wave === w) return; if (!b.wave) free ??= b; else if (!far || Math.abs(b.wave.until(0)) > Math.abs(far.wave!.until(0))) far = b; }
    free ??= mine ? far : null; if (!free) return; free.wave = w; free.trail.cut(); free.over?.cut(); free.keep = true; free.lips = false; free.share = first || w.time < 4 || mine ? 1 : 0.001;
  }
  /** The band one looks at: the wave that is ridden, or the one that is about to break. */
  private near(m: Moment): Band {
    const { order } = this; let best = order[0], mark = Infinity; for (const b of order) { const t = b.wave!.until(0), v = b.wave === m.wave ? -1 : t > -4 ? Math.abs(t) : 20 - t; if (v < mark) { mark = v; best = b; } } return best;
  }
  /** The finest net is for the one that is looked at, the next for one that breaks as well. */
  private deal(main: Band) {
    const { order, nets } = this; let second: Band | null = null, next = 1; for (const b of order) if (b !== main && (!second || b.lips && !second.lips)) second = b;
    main.skin = nets[0]; if (second) second.skin = nets[next++]; for (const b of order) if (b !== main && b !== second) b.skin = nets[next++];
  }
  /** Lays the columns: so close together that they look equally wide from the eye, and twice as close around the lip. */
  private spread(main: Band, eye: THREE.Vector3) {
    const { u, cols, front, from, to } = this, w = main?.wave, f = this.frame, ex = eye.x - f.x, ez = eye.z - f.z, eu = ex * f.ux + ez * f.uz, en = ex * f.nx + ez * f.nz, h = w?.height ?? 1, away = Math.max(Math.hypot(Math.max(Math.abs(en - (w?.n ?? 0) + h * 0.5) - h * 0.8, 0), Math.max(Math.abs(eye.y - f.sea - h * 0.4) - h * 0.6, 0)), 2.6 + 0.3 * h);
    const p = w ? clamp(w.peel, from, to) : 0, wide = 3.2 * h + 3, much = w ? 1.1 * Math.min(1, 6 * h / away) : 0, sum = (x: number) => Math.asinh((x - eu) / away) + much * Math.atan((x - p) / wide), a = sum(from), all = sum(to) - a;
    for (let i = 0, x = from; i < cols; i++) {
      const goal = a + all * i / (cols - 1); let lo = x, hi = to;
      for (let k = 0; k < 40 && hi - lo > 1e-4; k++) { const q = (x - eu) / away, e = (x - p) / wide, v = sum(x) - goal; if (v > 0) hi = x; else lo = x; const next = x - v / (1 / (away * Math.sqrt(1 + q * q)) + much / (wide * (1 + e * e))); if (Math.abs(next - x) < 1e-4) { x = next; break; } x = next > lo && next < hi ? next : (lo + hi) / 2; }
      u[i] = x = i === cols - 1 ? to : i ? clamp(x, u[i - 1], to) : from; front[i] = this.room + this.slant * x;
    }
  }

  /** Asks the wave for its points. */
  private measure(b: Band) {
    const { u, cols, rows, trough: low, over } = this, { n, y, nu, nn, ny } = b, { step } = b.skin, wide = Math.max(step, 2), w = b.wave!, h = w.height, drift = w.shape.drift, soft = w instanceof Breaker ? w['a'] : null; b.lips = false;
    const ebb = w instanceof Breaker ? 1 - smooth(w.end - 6, w.end - 0.5, w.time) : 1, trough = w.n, line = h * 1.2 + 4;
    for (let i = 0; i < cols; i += wide) this.ask(b, i, soft, trough, drift, line, ebb);
    for (let i = wide; i < cols; i += wide) {
      // A column between two calm ones, green or all foam, is read off a straight line, and so is what the neighbours of a coarse net have to know.
      const g = i - wide, a = b.stage[g], z = b.stage[i], calm = a < 0.05 && z < 0.05 || a >= 3 && z >= 3 && u[i] - u[g] < 1.2;
      for (let j = g + 1; j < i; j++) {
        if (!(j % step) && !calm) { this.ask(b, j, soft, trough, drift, line, ebb); continue; }
        const t = (u[j] - u[g]) / (u[i] - u[g] || 1), all = !(j % step); b.part[j] = mix(b.part[g], b.part[i], t); b.broke[j] = Math.max(b.broke[g], b.broke[i]) > 1e5 ? 1e6 : mix(b.broke[g], b.broke[i], t); b.stage[j] = z; b.high[j] = mix(b.high[g], b.high[i], t); b.clear[j] = mix(b.clear[g], b.clear[i], t);
        for (let r = 0, p = g * rows, q = i * rows, k = j * rows; r < rows; r++) { if (r === low && !all) r = over; n[k + r] = n[p + r] + (n[q + r] - n[p + r]) * t; y[k + r] = y[p + r] + (y[q + r] - y[p + r]) * t; nn[k + r] = nn[p + r] + (nn[q + r] - nn[p + r]) * t; ny[k + r] = ny[p + r] + (ny[q + r] - ny[p + r]) * t; if (!soft) nu[k + r] = nu[p + r] + (nu[q + r] - nu[p + r]) * t; }
        b.tipN[j] = n[j * rows + this.crest]; b.tipY[j] = y[j * rows + this.crest];
      }
    }
    if (!soft) return;
    // How the skin runs along the crest is seen from one column to the next. So far nn and ny hold how it runs from the flats to the back, and together they give the normal.
    for (let i = 0; i < cols; i += step) {
      const o = i * rows, a = i ? i - step : i, z = i < cols - 1 ? i + step : i, A = a * rows - o, Z = z * rows - o, da = u[i] - u[a], dz = u[z] - u[i], ka = da > 1e-6 ? dz > 1e-6 ? dz / (da * (da + dz)) : 1 / da : 0, kz = dz > 1e-6 ? da > 1e-6 ? da / (dz * (da + dz)) : 1 / dz : 0;
      for (let p = o; p < o + rows; p++) {
        const N = n[p], Y = y[p], tn = nn[p], ty = ny[p], un = (N - n[p + A]) * ka + (n[p + Z] - N) * kz, uy = (Y - y[p + A]) * ka + (y[p + Z] - Y) * kz, x = tn * uy - ty * un, r = 1 / Math.sqrt(x * x + tn * tn + ty * ty); b.nu[p] = x * r; b.mn[p] = ty * r; b.my[p] = -tn * r;
      }
    }
    nn.set(b.mn); ny.set(b.my);
    if (step > 1) for (let i = step; i < cols; i += step) for (let j = i - step + 1; j < i; j++) { const t = (u[j] - u[i - step]) / (u[i] - u[i - step] || 1), p = (i - step) * rows, q = i * rows, k = j * rows; for (let r = 0; r < rows; r++) { if (r === low) r = over; nu[k + r] = nu[p + r] + (nu[q + r] - nu[p + r]) * t; nn[k + r] = nn[p + r] + (nn[q + r] - nn[p + r]) * t; ny[k + r] = ny[p + r] + (ny[q + r] - ny[p + r]) * t; } }
  }
  /** One column. What a Breaker has worked out for its cross-section lies at the very points asked for here, so it is read from there; any other wave is asked for each. */
  private ask(b: Band, i: number, soft: Cross | null, trough: number, drift: number, line: number, ebb: number) {
    const { rows } = this, { n, y, nu, nn, ny } = b, w = b.wave!, x = this.u[i], o = i * rows; w.cut(x, cut); const left = w.until(x), st = cut.stage; b.stage[i] = st; b.high[i] = cut.height; b.broke[i] = left < 0 ? trough + drift * left : 1e6;
    // wave.ts keeps to itself how much a lip only crumbles; a place without one is taken for the soft kind.
    b.clear[i] = soft ? 1 - soft.roll : cut.tube > 0 ? 1 : 0; b.part[i] = b.share * ebb * smooth(2, line + 26, this.front[i] - trough);
    // A wave that sinks towards its ends says so in its cut.
    if (soft) { const f = soft.height > 1e-6 ? cut.height / soft.height : 1; for (let r = 0, p = o; r < rows; r++, p++) { n[p] = trough + soft.n[r]; y[p] = soft.y[r] * f; nn[p] = soft.tn[r]; ny[p] = soft.ty[r] * f; } }
    else for (let r = 0, p = o; r < rows; r++, p++) { w.at(x, SKIN[r], spot); n[p] = trough + spot.n; y[p] = spot.y; nu[p] = spot.nu; nn[p] = spot.nn; ny[p] = spot.ny; }
    if (lives(st, cut.height) && w.lip(x, 1, spot)) { b.lips = true; b.tipN[i] = trough + spot.n; b.tipY[i] = spot.y; } else { b.tipN[i] = n[o + this.crest]; b.tipY[i] = y[o + this.crest]; }
  }
  /** Adds what one wave does to the water at add[3], somewhere on the flats in front of it or down its back. */
  private tail(b: Band, i: number, behind: boolean) {
    const { rows, trough, over } = this, o = i * rows, p = b.n, n = add[3]; if (behind ? n <= p[o + rows - 1] : n >= p[o]) return;
    let a = behind ? o + over : o; const end = o + (behind ? rows - 2 : trough - 1); while (a < end && p[a + 1] > n) a++;
    const c = a + 1, t = clamp((p[a] - n) / (p[a] - p[c] || 1), 0, 1), k = b.part[i], ka = k * (1 - t) / b.ny[a], kc = k * t / b.ny[c]; add[0] += k * (b.y[a] + (b.y[c] - b.y[a]) * t);
    add[1] -= ka * b.nu[a] + kc * b.nu[c]; add[2] -= ka * b.nn[a] + kc * b.nn[c];
  }
  /** What all waves but one do to the water there; the first few of them are already past it. */
  private others(i: number, n: number, past: number, but: number) { const { order } = this; add[0] = add[1] = add[2] = 0; add[3] = n; for (let x = 0; x < order.length; x++) if (x !== but) this.tail(order[x], i, x < past); }
  /** The same for many points of one column, all of them between from and to: first who reaches as far as that, then each of the points. */
  private reach(i: number, from: number, to: number, past: number, but: number) {
    const { order, who, rows } = this, o = i * rows; let c = 0; for (let x = 0; x < order.length; x++) { const p = order[x].n; if (x !== but && (x < past ? to > p[o + rows - 1] : from < p[o])) who[c++] = x; } return c;
  }
  /** What old needs to know of each wave that has broken in this column: where, how much of it counts, where its trough is, and how long it takes for a metre. Gives how many there are. */
  private broken(i: number) {
    const { order, past } = this, o = i * this.rows + this.trough; let c = 0; for (let k = 0; k < order.length; k++) {
      const b = order[k], at = b.broke[i], w = b.wave!; if (at > 1e5) continue; const much = b.part[i] * smooth(0.03, 0.25, b.high[i] / w.height); if (much < 0.004) continue;
      past[c] = at; past[c + 1] = much; past[c + 2] = b.n[o]; past[c + 3] = 1 / (w.shape.drift * 2.64 * Math.sqrt(w.height)); c += 4;
    } return c;
  }
  /** The share of the water that old foam covers at q of the point to be written: the more, the less time has gone by since a wave broke over it. */
  private old(count: number) {
    const { past } = this, q = P[7]; let most = 0; for (let k = 0; k < count; k += 4) {
      const x = q - past[k] + 3; if (x <= 0) continue; const age = (past[k + 2] - q) * past[k + 3]; if (age < -0.02) continue; const a = age > 0 ? age : 0, t = x < 6 ? x / 6 : 1, v = past[k + 1] * t * t * (3 - 2 * t) / (1 + a * (0.75 + 0.45 * a)); if (v > most) most = v;
    } P[9] = most;
  }

  /** The line between wave k - 1 and wave k, or one of the two outer edges. */
  private part(k: number, line: Float32Array) {
    const { order, cols, u, front } = this, last = order.length; let at = this.back;
    if (k && k < last) { const a = order[k - 1].wave!, c = order[k].wave!, x = a.n - 0.7 * a.height, z = c.n + 0.4 * c.height; at = x > z ? z + (x - z) * 0.36 : (x + z) / 2; }
    for (let i = 0; i < cols; i += STRIDE) {
      const o = i * LINE, n = k ? Math.min(at, front[i]) : front[i]; this.others(i, n, k, -1); if (!k || k === last) add[0] = add[1] = add[2] = 0; const addU = add[1], addN = add[2]; const l = 1 / Math.sqrt(addU * addU + addN * addN + 1);
      line[o] = n; line[o + 1] = add[0]; line[o + 2] = -addU * l; line[o + 3] = -addN * l; line[o + 4] = l; P[7] = n; this.old(this.broken(i)); line[o + 5] = P[9];
      for (let j = Math.max(i - STRIDE + 1, 0); j < i; j++) { const a = (i - STRIDE) * LINE, b = j * LINE, t = (u[j] - u[i - STRIDE]) / (u[i] - u[i - STRIDE] || 1); for (let x = 0; x < LINE; x++) line[b + x] = line[a + x] + (line[o + x] - line[a + x]) * t; }
    }
  }

  /** Fills the net of one band, number k from the shore, between two lines. */
  private lay(k: number, head: Float32Array, foot: Float32Array) {
    const { order, cols, rows, u, trough, crest, over, face, pull, ribs, who, frame: f, sun } = this, b = order[k], { n, y, nu, nn, ny } = b, w = b.wave!, net = b.skin, { step } = net, h = w.height, ratio = clamp(w.shape.drift / w.shape.flow, 0.35, 0.85), R = rows + 2, { trail } = b, still = -this.goneN / GO, slope = sun.y / Math.max(Math.abs(sun.n), 0.05), deep = 0.45 + 0.03 * h; this.trace(trail, w);
    for (let i = 0; i < cols; i++) {
      const o = i * rows, ui = u[i], L = i * LINE, from = Math.max(head[L], foot[L]), tail = foot[L];
      for (let side = 0; side < 2; side++) {
        const e = side ? foot : head, at = e[L], id = net.end(i, side); P[0] = ui * f.ux + at * f.nx; P[1] = e[L + 1]; P[2] = ui * f.uz + at * f.nz; P[3] = e[L + 2] * f.ux + e[L + 3] * f.nx; P[4] = e[L + 4]; P[5] = e[L + 2] * f.uz + e[L + 3] * f.nz; P[6] = ui; P[7] = at; P[8] = 0; P[9] = e[L + 5]; P[10] = 0; P[11] = 1; P[12] = 1; P[13] = 0; P[14] = 0; P[15] = 0; P[16] = still; P[17] = 0; net.put(id);
      }
      if (i % step) continue; trail.find(ui); const were = this.broken(i), some = this.reach(i, tail, from, k, k);
      const part = b.part[i], stage = b.stage[i], high = b.high[i], clear = b.clear[i], tall = smooth(0.03 * h, 0.25 * h, high), broken = tall * smooth(1.75, 2.7, stage), late = tall * smooth(2.5, 3, stage), tipN = b.tipN[i], tipY = b.tipY[i], topN = n[o + crest], topY = Math.max(y[o + crest], 0.01), early = stage < 0.02;
      const mouth = Math.max(w.peel - ui, 0) / (1.5 * h), low = 0.8 / (1 + mouth * mouth), hang = clear * smooth(0.62, 0.9, stage) * (1 - smooth(2.1, 2.8, stage)), shelter = clear * (1 - smooth(2.4, 2.95, stage)), rip = part * smooth(0.1, 0.75, stage) * Math.max(1 - broken, shelter), splash = tall * clear * smooth(0.93, 1.08, stage) * (1 - smooth(2.2, 2.9, stage)), roll = tall * (1 - clear) * smooth(0.7, 1.4, stage), comes = smooth(0.62, 2.3, stage), pile = tall * clear * smooth(1.35, 2.3, stage), cap = tall * (1 - clear) * smooth(0.62, 0.95, stage), far0 = part * (1 - broken * 0.8) * smooth(0.02, 0.5, stage), base = (i / step) * R;
      // Where this water lay before: on the face a metre of skin holds less than a metre of it, and down the back that evens out again.
      let q = n[o + trough], drop = 0, far = rows - 1, deepest = over, below = crest; const ridge = n[o + over], run = Math.max(ridge - Math.max(tail, n[o + rows - 1]), 0.1);
      for (let r = 0; r < rows; r++) {
        const p = o + r, at = n[p], id = base + r + 1; if (r <= trough ? at >= from : r >= over && at <= tail) { net.same(id, base + (r <= trough ? 0 : R - 1)); trail.put(i, r, at, r <= trough ? head[L + 1] : foot[L + 1], at); continue; }
        add[0] = add[1] = add[2] = 0; add[3] = at; for (let x = 0; x < some; x++) this.tail(order[who[x]], i, who[x] < k); const e = ny[p], a = part * nu[p] - add[1] * e, c = part * nn[p] - add[2] * e, l = 1 / Math.sqrt(a * a + c * c + e * e), yp = y[p], fade = k ? 1 : ease((from - at) / 7);
        if (r <= trough) q = at; else if (r <= over) { const dn = at - n[p - 1], dy = yp - y[p - 1]; q -= Math.sqrt(dn * dn + dy * dy) * (1 + (ratio - 1) * pull[r]); drop = q - at; } else { q = at + drop * (1 - ease((ridge - at) / run)); }
        // How much water there is behind a point, straight through to the other side.
        let thin = 0;
        if (!early && part > 0.02 && yp > 0.25 * topY) {
          if (r <= crest) {
            // To the back along the level and straight up to the top; for a wall between two planes these two say how thick it is across.
            while (far > over && y[o + far - 1] < yp) far--; const c = o + far, d = c - 1, level = Math.max(at - (far > over ? mix(n[d], n[c], clamp((y[d] - yp) / (y[d] - y[c] || 1), 0, 1)) : n[c]), 0);
            while (deepest < rows - 2 && n[o + deepest + 1] > at) deepest++; const g = o + deepest, up = Math.max((at >= n[g] ? topY + 0.04 * high : mix(y[g], y[g + 1], clamp((n[g] - at) / (n[g] - n[g + 1] || 1), 0, 1))) - yp, 0); thin = level * up / (Math.sqrt(level * level + up * up) || 1);
          } else if (r >= over) { while (below > trough && y[o + below] > yp) below--; thin = n[o + below] - at; } else thin = 0.05 * high;
          thin = through(Math.max(thin, 0) / deep) * far0;
        }
        // The sky over somebody who stands here: up to the tip of the lip, and the light from the mouth of the tube.
        let open = 1; if (hang > 0 && r <= crest && tipN > at) { const v = ease(((tipY - yp) / (tipN - at + 0.05) + 0.15) / 1.85); open = 1 + (v + (1 - v) * low - 1) * hang; }
        // Whether the sun comes over the crest, or from the shore over it to the back.
        const sea = sun.n < 0, d = sea ? at - topN : topN - at, lit = d <= 0 && (!sea || r > crest) ? 1 : 1 - part * (1 - 0.2 * ease(-d / (0.45 * h))) * (1 - ease((yp + Math.max(d, 0) * slope - topY + 0.12 * h) / (0.22 * h)));
        let fresh = 0, spl = 0; if (stage > 0.62) {
          if (splash && r <= trough + 6) { const x = (at - tipN) / (0.28 * h + 0.3); spl = splash * Math.exp(-x * x); }
          // A lip that crumbles is white all the way back to the top of the wave. Far back in a tube the wall is still drawn up, with threads of white on it.
          fresh = part * Math.max(Math.max(Math.max(broken, pile) * (r <= crest && tipN > at ? 1 - 0.65 * shelter : 1), roll ? roll * ease((SKIN[r] - 1 + 1.1 * comes) / (0.05 + 0.2 * comes)) : 0, r >= crest ? cap : 0) * face[r], spl);
        }
        // Foam boils wherever it is, but what lies under a lip has to stay under it.
        const boils = stage >= 3 ? broken : mix(late, broken, r > crest ? ease((SKIN[r] - 1) * 5) : ease((at - tipN) / (0.25 * h)));
        P[0] = ui * f.ux + at * f.nx; P[1] = (part * yp + add[0]) * fade; P[2] = ui * f.uz + at * f.nz; P[3] = (a * f.ux + c * f.nx) * l; P[4] = e * l; P[5] = (a * f.uz + c * f.nz) * l; P[6] = ui; P[7] = q;
        P[8] = fresh; P[9] = 0; if (were) this.old(were); P[10] = thin; P[11] = open; P[12] = lit; P[13] = rip * ribs[r]; P[14] = stage > 0.62 ? part * Math.min(high * 0.34 * boils * face[r] + spl * 0.1 * h, BOIL) / BOIL : 0; P[15] = 0; P[18] = at; trail.way(i, r, 0, rows - 1); net.put(id);
      }
      net.bend(i / step);
    }
    trail.done(0, cols - 1, step); net.send(0, (cols - 1) / step);
  }
  private trace(t: Trail, w: Wave) { t.turn(w, this.before, this.count, this.goneU, this.goneN); }

  /** The lip: its upper side with a torn edge, and its underside. */
  private hood(b: Band, net: Net) {
    const { u, cols, steps, rows, crest, over, frame: f, order } = this, w = b.wave!, h = w.height, { stage, n, y } = b, { step } = b.skin, R = net.rows, ratio = clamp(w.shape.drift / w.shape.flow, 0.35, 0.85), trail = b.over ??= new Trail(cols, R), low = steps + 1 + FRINGE, deep = 0.45 + 0.03 * h; let a = cols, z = -1;
    for (let i = 0; i < cols; i += step) if (lives(stage[i], b.high[i])) { a = Math.min(a, i); z = i; } if (z < 0) return; a = Math.max(a - step, 0); z = Math.min(z + step, cols - 1); const me = order.indexOf(b); this.trace(trail, w);
    for (let i = a; i <= z; i += step) {
      const ui = u[i], st = stage[i], o = i * rows, part = b.part[i], clear = b.clear[i], live = lives(st, b.high[i]), top = o + crest, mine = (i / step) * (rows + 2) + crest + 1, col = ((i - a) / step) * R; trail.find(ui); this.others(i, n[top], me, me);
      const dy = add[0], crumble = (1 - clear) * smooth(0.62, 0.95, st), q0 = b.skin.q[mine * 2 + 1], root = b.skin.kind[mine * 4 + 2] / 255, rootWhite = b.skin.kind[mine * 4] / 255, rootOld = b.skin.kind[mine * 4 + 1] / 255, torn = Math.max(tattered(ui / Math.sqrt(h / 3.6)), crumble, smooth(1.3, 2, st)), tear = clamp(0.11 * h, 0.22, 1.1) * smooth(0.64, 0.8, st) * (0.3 + 1.5 * torn) * (0.35 + 1.3 * uneven(ui)), eaten = 0.72 * crumble * smooth(0.64, 0.8, st) * (1 - smooth(2.3, 2.9, st)), light = clear * smooth(0.62, 0.9, st) * (1 - smooth(2.1, 2.8, st)), inside = Math.max(w.peel - ui, 0) / (1.5 * h), mouth = 0.8 / (1 + inside * inside), lump = lumps(h, st, clear), climb = mix(0.98 - 0.14 * torn, -0.42, smooth(0.95, 2.05, st)), drawn = (0.5 + 0.5 * clear) * (1 - smooth(1.2, 2.1, st)), done = 0.95 * smooth(1.8, 2.5, st), from = 0.35 * (1 - smooth(0.8, 1.1, st)), sink = smooth(2.5, 3, st) * (0.22 * b.high[i] + 0.1), tucked = Math.max(smooth(2.3, 2.6, st), smooth(0.25, 0.7, 1 - clear)); let tn = 0, ty = 0, arc = 0, ln = 0, ly = 0, un = 0, uy = 0, unu = 0, unn = 0, uny = 1;
      for (let j = 0; j <= steps + FRINGE; j++) {
        const k = Math.min(j / steps, 1), out = j > steps ? (j - steps) / FRINGE : 0, roof = col + j;
        if (live && !out) { const p = w instanceof Breaker ? w.roof(ui, k, spot) : w.lip(ui, k, spot); if (p) { un = w.n + p.n; uy = p.y; unu = p.nu; unn = p.nn; uny = p.ny; tn = p.tn; ty = p.ty; } }
        else if (!out) { if (st >= 3) w.at(ui, 1 - k, spot); else { spot.n = n[o + over] - w.n; spot.y = y[o + over]; spot.nu = 0; spot.nn = b.nn[o + over]; spot.ny = b.ny[o + over]; } un = w.n + spot.n; uy = spot.y; unu = spot.nu; unn = spot.nn; uny = spot.ny; tn = ty = 0; }
        if (j && !out) arc += Math.sqrt((un - ln) * (un - ln) + (uy - ly) * (uy - ly)); if (!out) { ln = un; ly = uy; }
        // Foam boils to both sides of where it is, and nothing may come through from below. Points move within their column, so the more a skin leans along the crest the farther they have to.
        const boil = out ? 0 : part * lump * k * (1 - k) * 4, lean = 1 / Math.max(unn * unn + uny * uny, 0.4), rise = boil * 0.42 * lean - sink, N = un + unn * rise + tn * tear * out, Y = uy + uny * rise + (ty - 0.35 * out) * tear * out, q = q0 - ratio * (arc + tear * out), l = 1 / (Math.sqrt(part * part * (unu * unu + unn * unn) + uny * uny) || 1);
        P[0] = ui * f.ux + N * f.nx; P[1] = part * Y + dy; P[2] = ui * f.uz + N * f.nz; P[3] = (part * (unu * f.ux + unn * f.nx)) * l; P[4] = uny * l; P[5] = (part * (unu * f.uz + unn * f.nz)) * l; P[6] = ui; P[7] = q;
        // From where it lands the white climbs up the curtain.
        const white = Math.max(part * (out ? 1 : Math.min(1, crumble + clear * ease((k - climb) / 0.36))), rootWhite * (1 - ease(k / 0.4)));
        if (out) { P[8] = part * (0.2 + 0.8 * torn); P[9] = P[8]; P[10] = 0.5; P[11] = 1; P[12] = 1; P[13] = 0; P[14] = 0; P[15] = eaten + (1 - eaten) * out; P[18] = N; trail.way(i, j, 0, low - 1); net.put(roof); continue; }
        // Where a lip comes down the face as foam its torn edge is under water, and the two would meet in a straight line: so holes are eaten into it before that, through both skins in the same places.
        const rag = eaten * ease((k - 0.52) / 0.48);
        // The underside, and how thick the sheet is between the two.
        const under = col + steps + 1 + FRINGE + j; let N2 = un, Y2 = uy, lu = -unu, lnn = -unn, lny = -uny;
        // Once all is foam the lip goes under it: two skins in one place would fight for it.
        if (live && w.lip(ui, k, spot)) { N2 = w.n + spot.n; Y2 = spot.y; lu = spot.nu; lnn = spot.nn; lny = spot.ny; } else if (!live && st < 3) { N2 = n[top]; Y2 = y[top]; lu = b.nu[top]; lnn = b.nn[top]; lny = b.ny[top]; }
        const thin = mix(root, part * (1 - crumble) * through(Math.sqrt((N2 - un) * (N2 - un) + (Y2 - uy) * (Y2 - uy)) / deep), ease(k / 0.3));
        P[8] = white; P[9] = white; P[10] = thin; P[11] = 1; P[12] = 1; P[13] = drawn; P[14] = Math.min(boil, BOIL) / BOIL; P[15] = rag; P[18] = N; trail.way(i, j, 0, low - 1); net.put(roof);
        // A lip that only crumbles, or is foam already, has no underside one could see: it goes under the upper side, or the two would cross.
        const deeper = sink + boil * 0.14 * lean; N2 = mix(N2, un - unn * 0.15, tucked) - unn * deeper; Y2 = mix(Y2, uy - uny * 0.15, tucked) - uny * deeper;
        P[0] = ui * f.ux + N2 * f.nx; P[1] = part * Y2 + dy; P[2] = ui * f.uz + N2 * f.nz; P[3] = lu * f.ux + lnn * f.nx; P[4] = lny; P[5] = lu * f.uz + lnn * f.nz; P[6] = ui; P[7] = q;
        // What foam the face has drawn up goes on along the ceiling, and gets lost there.
        P[8] = mix(rootWhite, part * Math.min(1, crumble + clear * Math.max(0.7 * ease((k - 0.82) / 0.23), done)), ease(k / 0.3)); P[9] = rootOld * (1 - ease(k / 0.7)); P[10] = thin; P[11] = 1 + (mix(mouth, 1, from * ease((k - 0.3) / 0.7)) - 1) * light; P[12] = 1; P[13] = drawn; P[14] = 0; P[15] = rag; P[18] = N2; trail.way(i, low + j, low, R - 1); net.put(under);
      }
      net.bend((i - a) / step);
    }
    trail.done(a, z, step); net.send(0, (z - a) / step);
  }

  dispose() { blow(1); shutter.value = 1; shelter.value.setRGB(1, 1, 1); if (this.made) leaveRoom(null); this.made = false; for (const n of this.nets) n.dispose(); for (const n of this.hoods) n.dispose(); this.spray.dispose(); this.look.dispose(); this.group.removeFromParent(); }
}
/** The edge of a lip is clean glass for a long way, and then torn for some metres. */
const tattered = (x: number) => smooth(0.12, 0.75, 0.55 * Math.sin(x * 0.83 + 1.9 * Math.sin(x * 0.29)) + 0.45 * Math.sin(x * 2.1 + 1.3 * Math.sin(x * 0.71 + 2)));
/** It never hangs down the same way twice: from 0 to 1, in steps of a metre or two. */
const uneven = (x: number) => 0.5 + 0.22 * Math.sin(x * 2.9 + 1.7 * Math.sin(x * 0.63)) + 0.17 * Math.sin(x * 5.3 + 2.1 * Math.sin(x * 1.31 + 1)) + 0.11 * Math.sin(x * 1.07);
/** Whether wave.ts has a lip for a place with this stage and height. */
const lives = (stage: number, high: number) => stage > 0.62 && stage < 3 && high >= 0.05;
/** How far the foam of a lip boils up. */
const lumps = (h: number, stage: number, clear: number) => h * (0.11 * (1 - clear) * smooth(0.7, 1.4, stage) + 0.24 * smooth(1.5, 2.4, stage));
