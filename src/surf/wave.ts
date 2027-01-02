import { clamp, hash, mix, smooth } from '../shared/geo';
import type { Cut, Section, SectionKind, Spot, Wave, WaveShape } from './types';

// A breaking wave as a pure function of its shape, a seed and the time. Nothing is simulated, so any part of it can be asked at any time.
//
// Every place u along the crest lives through the same story: a swell, a face that stands up, a lip that is thrown, a tube, foam. What
// differs is when, and how violent it is. `rows` holds both for every metre of the crest. A cross-section is drawn like a road: by the
// angle it has after so much of its length. Angles can be mixed without the skin ever getting a kink, and the overhang comes by itself
// once the angle goes past upright. 0 points out to sea, 90 up, 180 over the surfer's head to the shore.

/** The skin has knots at these s: the flats, the face up to the crest, a tight fold over the lip's edge, and the back. */
const FRONT = 5, FACE = 16, FOLD = 4, BACK = 8, KNOTS = FRONT + FACE + FOLD + BACK + 1, TROUGH = FRONT, CREST = FRONT + FACE, OVER = CREST + FOLD, END = KNOTS - 1;
/** Where on s the fold ends and the back begins. */
export const BEHIND = 1.06;
/** The knots themselves. A mesh that has its points at these draws the wave best. */
export const SKIN: ArrayLike<number> = Float64Array.from({ length: KNOTS }, (_, i) => i <= TROUGH ? i / FRONT - 1 : i <= CREST ? (i - TROUGH) / FACE : i <= OVER ? 1 + (i - CREST) / FOLD * (BEHIND - 1) : BEHIND + (i - OVER) / BACK * (2 - BEHIND));

const rad = (...d: number[]) => Float64Array.from(d, (v) => (v * Math.PI) / 180);
/** Angles of the face at its knots, from the trough to the crest. */
const SWELL = Float64Array.from({ length: FACE + 1 }, (_, i) => Math.sin(i / FACE * Math.PI));
const WALL = Float64Array.of(0, 0.07, 0.15, 0.23, 0.32, 0.42, 0.52, 0.62, 0.72, 0.81, 0.89, 0.95, 0.99, 1, 0.92, 0.6, 0);
const STEEP = rad(0, 4, 9, 15, 21, 28, 36, 45, 54, 63, 71, 78, 84, 88, 88, 68, 0);
const RAMP = rad(0, 3, 7, 12, 18, 25, 33, 42, 52, 62, 72, 81, 89, 95, 98, 94, 70);
const BARREL = rad(0, 5, 11, 18, 26, 35, 46, 60, 77, 95, 112, 126, 137, 146, 154, 161, 168);
const FOAM = rad(0, 34, 56, 64, 62, 56, 49, 43, 37, 31, 26, 21, 16, 11, 7, 3, 0);

/** What a kind of section does to the wave: how fast the break runs there, how high and steep it stands, how much slower it all happens. */
const KIND: Record<SectionKind, { run: number; high: number; steep: number; slow: number; ramp: number; hollow: (h: number) => number }> = {
  fat: { run: 0.74, high: 0.86, steep: 0.45, slow: 1.35, ramp: 0, hollow: () => 0 },
  wall: { run: 1, high: 1, steep: 1, slow: 1, ramp: 0, hollow: (h) => h * 0.45 },
  // It would not be called a barrel if it did not throw one, even where the wave is a soft one.
  barrel: { run: 1.13, high: 1.05, steep: 1.1, slow: 1, ramp: 0, hollow: (h) => 0.45 + h * 0.55 },
  ramp: { run: 1.12, high: 1.02, steep: 1.1, slow: 1, ramp: 1, /* Where all else is a tube it must not shut on somebody who comes through. */ hollow: (h) => 0.18 + h * 0.16 + 0.3 * smooth(0.6, 0.9, h) },
  closeout: { run: 4.6, high: 1, steep: 1.1, slow: 1, ramp: 0, hollow: (h) => 0.35 + h * 0.5 - 0.3 * smooth(0.45, 0.3, h) },
};
/** The wave breaks first a little beside the line-up, so that it already runs when it gets there. */
const PEAK = -10;
/** The table of the crest begins here, and ends this far beyond the ride. Out there the sheet is flat. */
const SIDE = 90;

/** From how hollow on the lip begins to leave the wave, and from when on it flies free. */
const LOOSE = 0.14, FREE = 0.5;

/** What is kept for every metre of the crest: when the lip falls, how hollow, steep, high and ramp-like it is, and how many seconds it takes to stand up, as a tube and to fall in. */
const FALLS = 0, HOLLOW = 1, UPRIGHT = 2, HIGH = 3, JUMP = 4, STAND = 5, TUBE = 6, CRASH = 7, BEND = 8, ROW = 9;

function sectionsOf(shape: WaveShape, seed: number): Section[] {
  const rnd = (i: number) => hash(seed, i, 71), kinds = ['fat', 'wall', 'barrel', 'ramp'] as const, first = 20 + 8 * rnd(0), last = 26 + 12 * rnd(1), room = Math.max(shape.length - first - last, 0);
  // A fast wave needs longer ones, or nobody could see them coming.
  const many = Math.max(Math.round(room / clamp(shape.peel * 2.9, 24, 37)), room ? 1 : 0), mean = room / (many || 1), lean = Array.from({ length: many }, (_, i) => rnd(10 + i)), middle = lean.reduce((a, b) => a + b, 0) / (many || 1);
  const most = Math.max(...lean.map((v) => Math.abs(v - middle)), 1e-9), spread = Math.min(0.7, Math.max(Math.min(45 / mean - 1, 1 - 15 / mean), 0) / most), sum = kinds.reduce((a, k) => a + shape.mix[k], 0) || 1, out: Section[] = [{ kind: 'wall', from: 0, to: first }];
  let at = first, was: SectionKind = 'wall';
  for (let i = 0; i < many; i++) {
    // The same again is less fun: a second try before it is allowed. Two soft ones in a row never.
    let kind: SectionKind = was;
    for (let t = 0; t < 3 && (!t || kind === was && (t < 2 || kind === 'fat')); t++) { let r = rnd(40 + i * 3 + t) * sum; kind = kinds.find((k) => (r -= shape.mix[k]) < 0) ?? 'wall'; }
    if (kind === 'fat' && was === 'fat') kind = 'wall';
    const to = i === many - 1 ? first + room : at + mean * (1 + spread * (lean[i] - middle));
    out.push({ kind, from: at, to }); at = to; was = kind;
  }
  // A hollow wave without a single tube would be a swindle.
  if (shape.hollow > 0.6 && many && !out.some((s) => s.kind === 'barrel')) out[1 + Math.floor(rnd(5) * many)].kind = 'barrel';
  // And nobody should have to come out of it when the wave is over: before the end there is always a wall, for one last move and the way out.
  const end = out[out.length - 1]; if (many && end.kind === 'barrel') { const wall = clamp(shape.peel * 1.9, 16, 24); if (end.to - end.from > wall + 15) { end.to -= wall; out.push({ kind: 'wall', from: end.to, to: at }); } else if (out.slice(0, -1).some((s) => s.kind === 'barrel')) end.kind = 'wall'; }
  out.push({ kind: 'closeout', from: at, to: Math.max(shape.length, at) }); return out;
}

/** One cross-section, worked out once for all the points on it. */
class Column {
  u = NaN; time = NaN;
  readonly n = new Float64Array(KNOTS); readonly y = new Float64Array(KNOTS); readonly tn = new Float64Array(KNOTS); readonly ty = new Float64Array(KNOTS); readonly long = new Float64Array(END);
  /** As in Cut. */
  height = 0; stage = 0; span = 1;
  /** How far the lip is on its way down, how much it is foam that rolls down the skin instead, how far down that has come. */
  fallen = 0; roll = 0; down = 0; /** How thick the foam on it is. */ puff = 0;
  /** How the lip leaves the crest: speed, direction, and how long it is on its way, for a wave of height 1. */
  vn = 0; vy = 0; air = 0;
  /** Twice the radius of the fold, which is how thick the lip is at its root. */
  root = 0;
}

const row = new Float64Array(ROW), blank = (): Spot => ({ n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 });
/** How far apart the two cross-sections are that tell how the skin runs along the crest. */
const STEP = 0.02;

export class Breaker implements Wave {
  time = 0; readonly height: number; readonly sections: readonly Section[];
  /** Seconds after which the lip falls at the line-up, the last of it has fallen, and nothing of it is left to see. */
  readonly first: number; readonly last: number; readonly end: number;
  private readonly rows: Float64Array; private readonly count: number; private readonly a = new Column(); private readonly b = new Column();
  /** How the wave comes in: metres from the line-up where the trough is when the lip falls, and how it slows down before. */
  private readonly near: number; private readonly rush: number; private readonly brake = 6; /** How much slower a big one lives, and how much finer a small one is carved. */ private readonly size: number; private readonly grain: number;
  private readonly p1: number; private readonly p2: number; private peaked = NaN; private peakAt = 0;
  readonly shape: WaveShape; readonly seed: number;
  constructor(shape: WaveShape, seed: number) {
    this.shape = shape; this.seed = seed;
    this.height = shape.height * (1 + shape.vary * (2 * hash(seed, 3, 9) - 1)); this.sections = sectionsOf(shape, seed);
    this.size = (this.height / 3.6) ** 0.4; this.grain = (this.height / 3.6) ** -0.7; this.p1 = hash(seed, 1, 8) * 6.28; this.p2 = hash(seed, 2, 8) * 6.28;
    this.rush = 6.5 * Math.sqrt(this.height / 3.6);
    // The trough passes the line-up just when the face begins to stand up there.
    const lift = 1.5 * this.size; this.near = shape.drift * lift + this.rush * lift * lift / (lift + this.brake);
    const far = 110 + 9 * this.height + 8 * Math.max(this.height - 6, 0); let t = 10; while (this.along(t) > -far) t += 0.25;
    this.first = t; this.count = Math.ceil(shape.length) + 2 * SIDE + 1; this.rows = new Float64Array(this.count * ROW); this.build();
    this.last = this.rows[(SIDE + Math.ceil(shape.length)) * ROW + FALLS]; this.end = this.last + 11;
  }
  /** Where the trough is so many seconds before the lip falls at the line-up. A swell runs fast in deep water and is slowed down by the reef. */
  private along(t: number) { return t > 0 ? this.near - this.shape.drift * t - this.rush * t * t / (t + this.brake) : this.near - this.shape.drift * t; }
  private build() {
    const { rows, shape, sections, count } = this, blend = clamp(this.height * 0.8, 6.5, 11), bendy = (u: number) => 0.16 * Math.sin(u / 17 + this.p1) + 0.1 * Math.sin(u / 7.3 + this.p2);
    let before = 0;
    for (let i = 0, t = 0; i < count; i++) {
      const u = i - SIDE, o = i * ROW; let run = 0, hollow = 0, steep = 0, high = 0, slow = 0, ramp = 0;
      sections.forEach((s, j) => {
        const w = (j ? smooth(s.from - blend, s.from + blend, u) : 1) - (j < sections.length - 1 ? smooth(s.to - blend, s.to + blend, u) : 0), k = KIND[s.kind];
        run += w * k.run; hollow += w * k.hollow(shape.hollow); steep += w * k.steep; high += w * k.high; slow += w * k.slow; ramp += w * k.ramp;
      });
      // It starts a little slower than it goes on: one has to get to one's feet.
      const speed = shape.peel * (u > PEAK ? run * (0.72 + 0.28 * smooth(0, 24, u)) : 1.5), x = u - PEAK, each = x / Math.sqrt(x * x + 30) / speed;
      if (i) t += (before + each) / 2; before = each;
      // The far side nobody rides is soft and low, and both ends run out into flat water.
      const wild = smooth(-34, -14, u), flat = smooth(-80, -28, u) * (1 - smooth(shape.length + 8, shape.length + 70, u)), calm = 1 - smooth(shape.length + 4, shape.length + 30, u);
      rows[o + FALLS] = t; rows[o + HOLLOW] = clamp(hollow, 0, 1) * (0.25 + 0.75 * wild) * calm; rows[o + UPRIGHT] = clamp(shape.steep * steep, 0, 1);
      rows[o + HIGH] = high * flat * (1 + 0.04 * Math.sin(u / 11 + this.p2)); rows[o + JUMP] = ramp;
      rows[o + STAND] = 1.9 * this.size * slow; rows[o + TUBE] = mix(1, (4.5 + 9.5 * rows[o + HOLLOW] ** 2) / Math.min(speed, shape.peel * 1.2), smooth(LOOSE, FREE, rows[o + HOLLOW])) * this.size; rows[o + CRASH] = 0.95 * this.size * slow;
      rows[o + BEND] = bendy(u) * this.height;
    }
    const shift = this.first - rows[SIDE * ROW + FALLS];
    for (let i = 0; i < count; i++) rows[i * ROW + FALLS] += shift;
  }
  /** One row of the table, or what lies between four of them, without a kink. */
  private look(u: number, out: Float64Array, only = ROW) {
    const { rows, count } = this, x = clamp(u + SIDE, 0, count - 1), i = Math.min(Math.floor(x), count - 2), t = x - i, a = Math.max(i - 1, 0) * ROW, b = i * ROW, c = b + ROW, d = Math.min(i + 2, count - 1) * ROW;
    const t2 = t * t, t3 = t2 * t, wa = (-t3 + 2 * t2 - t) / 2, wb = (3 * t3 - 5 * t2 + 2) / 2, wc = (-3 * t3 + 4 * t2 + t) / 2, wd = (t3 - t2) / 2;
    for (let j = 0; j < only; j++) out[j] = rows[a + j] * wa + rows[b + j] * wb + rows[c + j] * wc + rows[d + j] * wd;
  }

  get n() { return this.along(this.first - this.time); }
  get over() { return this.time > this.last + 2; }
  /** Nothing of it is left to see. */
  get gone() { return this.time > this.end; }
  get peel() {
    if (this.peaked === this.time) return this.peakAt;
    const { rows, count, time } = this; let lo = SIDE + PEAK, hi = count - 1; this.peaked = time;
    if (time <= rows[lo * ROW]) return this.peakAt = PEAK - (rows[lo * ROW] - time) * this.shape.peel;
    if (time >= rows[hi * ROW]) return this.peakAt = hi - SIDE + (time - rows[hi * ROW]) * this.shape.peel;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rows[m * ROW] <= time) lo = m; else hi = m; }
    let a = lo - SIDE, b = a + 1;
    for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (this.until(m) <= 0) a = m; else b = m; }
    return this.peakAt = (a + b) / 2;
  }
  step(dt: number) { this.time += dt; }
  until(u: number) { this.look(u, row, 1); return row[0] - this.time; }
  section(u: number) { const s = this.sections; for (let i = 0; i < s.length - 1; i++) if (u < s[i].to) return s[i]; return s[s.length - 1]; }

  /** Works out the cross-section at u, unless it is the one from before. */
  private fill(c: Column, u: number): Column {
    if (c.u === u && c.time === this.time) return c;
    c.u = u; c.time = this.time; this.look(u, row);
    const left = row[FALLS] - this.time, hollow = row[HOLLOW], steep = row[UPRIGHT], ramp = row[JUMP], stage = c.stage = stageOf(left, row[STAND], row[TUBE], row[CRASH]), full = this.height;
    /** Thrown clear of the wave, or only crumbling down it. */
    const thrown = smooth(LOOSE, FREE, hollow), ahead = Math.max(left, 0), far = ahead / (7.5 * this.size), since = Math.max(-left - row[TUBE], 0);
    const foam = mix(smooth(1.15, 3, stage), smooth(1.9, 3, stage), thrown), up = 1 / (1 + (ahead / (4.5 * this.size)) ** 2), stand = smooth(0, 0.8, stage), curl = smooth(0.3, 0.95, stage) * thrown, leap = ramp * smooth(0.1, 0.8, stage);
    const born = smooth(0, 5, this.time), ebb = 1 - smooth(this.last + 2, this.end, this.time), lump = 0.08 * Math.sin(u * 0.7 * this.grain + this.time * 0.8 + this.p1) + 0.05 * Math.sin(u * 1.6 * this.grain - this.time * 1.1 + this.p2);
    const high = c.height = full * row[HIGH] * born * ebb / (1 + far * far) * mix(1, 0.64 / (1 + (since / 7) ** 2) + lump, foam);
    const q = clamp((stage - 0.62) / 0.38, 0, 1); c.fallen = q * (0.45 + 0.55 * q); c.down = mix(smooth(0.62, 2.3, stage), c.fallen, thrown); c.roll = mix(1, smooth(2.3, 2.97, stage), thrown); c.puff = 0.4 * c.down * (1 - smooth(2.2, 3, stage));

    // The face, by its angles. Every weight is what is left over after the next one has taken its share.
    const { n, y, tn, ty, long } = c, W = 1 - foam, wb = W * curl, w4 = W * (1 - curl), wr = w4 * leap, w3 = w4 * (1 - leap), ws = w3 * stand * steep, w2 = w3 * stand * (1 - steep), w1 = w3 * (1 - stand);
    // Towards its ends the wave gets lower but not shorter: there the angles shrink instead.
    const least = Math.max(high, full * 1e-4), lie = least / Math.sqrt(least * least + 0.04 * full * full), soft = (mix(36, 60, steep) * w1 * up + 62 * w2) * Math.PI / 180, swell = w1 * (1 - up) * 20 * Math.PI / 180;
    let pn = 0, py = 0, cn = -1, cy = 0, tip = 0;
    tn[TROUGH] = -1; ty[TROUGH] = 0; n[TROUGH] = 0; y[TROUGH] = 0;
    for (let i = 1, was = 0; i <= FACE; i++) {
      const a = lie * (swell * SWELL[i] + soft * WALL[i] + ws * STEEP[i] + wr * RAMP[i] + wb * BARREL[i] + foam * FOAM[i]), sn = -Math.cos(a), sy = Math.sin(a), turn = a - was, k = TROUGH + i;
      // The chord of an arc between two directions; to within a thousandth without another sine.
      const e = (1 + turn * turn / 12) / 2; pn += (cn + sn) * e; py += (cy + sy) * e; n[k] = pn; y[k] = py; tn[k] = cn = sn; ty[k] = cy = sy; was = tip = a;
    }
    const each = least / py, low = -high * mix(0.06, 0.14, up) * (1 - foam), toe = row[BEND] * mix(0.35, 1, up) * born + foam * full * mix(0.6, 1.05, thrown) * row[HIGH];
    c.span = each * FACE;
    for (let k = TROUGH; k <= CREST; k++) { n[k] = n[k] * each + toe; y[k] = y[k] * each + low; if (k < CREST) long[k] = each; }

    // The fold over the edge, and behind it the long slope down the back.
    const slope = lie * mix(mix(5, 17, up), 12, foam) * Math.PI / 180, back = -slope, bow = (tip - back) / FOLD, arc = least * mix(0.05, 0.14, curl) / FOLD; c.root = 2 * arc * FOLD / Math.PI;
    let a = tip;
    for (let k = CREST; k < OVER; k++) { a -= bow; tn[k + 1] = -Math.cos(a); ty[k + 1] = Math.sin(a); const e = arc * (1 + bow * bow / 12) / 2; n[k + 1] = n[k] + (tn[k] + tn[k + 1]) * e; y[k + 1] = y[k] + (ty[k] + ty[k + 1]) * e; long[k] = arc; }
    const from = y[OVER], reach = full * 3.2 + 6, e0 = Math.tan(slope) * reach / Math.max(from, 1e-4) / 2.6, m = 2.6 * e0 / Math.sqrt(1 + e0 * e0);
    for (let j = 1; j <= BACK; j++) {
      const q = j / BACK, x = q * (0.45 + 0.55 * q), k = OVER + j, d = ((6 * x - 6) * x - m * ((3 * x - 4) * x + 1)) * from / reach, r = 1 / Math.sqrt(1 + d * d);
      n[k] = n[OVER] - x * reach; y[k] = from * ((2 * x - 3) * x * x + 1 - m * x * (x - 1) * (x - 1)); tn[k] = -r; ty[k] = d * r;
    }
    // The flats in front, which the wave has drawn down a little.
    const out = full * 1.8 + 4;
    for (let j = 1; j <= FRONT; j++) { const q = j / FRONT, x = q * (0.4 + 0.6 * q), k = TROUGH - j, d = -low * 6 * x * (1 - x) / out, r = 1 / Math.sqrt(1 + d * d); n[k] = n[TROUGH] + x * out; y[k] = low * (1 - x * x * (3 - 2 * x)); tn[k] = -r; ty[k] = -d * r; }
    for (let k = 0; k < END; k++) if (k < TROUGH || k >= OVER) long[k] = Math.hypot(n[k + 1] - n[k], y[k + 1] - y[k]);

    // The lip flies like anything that is thrown: away from the crest the way the skin points there, and then down.
    const throwing = (0.34 + 0.3 * hollow) * (1 + 0.05 * Math.sin(u * 0.8 * this.grain + this.p2) + 0.035 * Math.sin(u * 2.3 * this.grain - this.time * 2.2)), drop = high > 1e-4 ? (y[CREST] - low * 0.8) / high + 0.03 : 1, aim = (180 - 12 * curl - 45 * leap * (1 - curl)) * Math.PI / 180;
    c.vn = -Math.cos(aim) * throwing; c.vy = Math.sin(aim) * throwing * 0.8; c.air = c.vy + Math.sqrt(c.vy * c.vy + 2 * drop);
    return c;
  }

  cut(u: number, out: Cut = { height: 0, stage: 0, span: 1, tube: 0 }) {
    const c = this.fill(this.a, u); out.height = c.height; out.stage = c.stage; out.span = c.span; out.tube = hollowOf(c); return out;
  }
  at(u: number, s: number, out: Spot = blank()) {
    const a = this.fill(this.a, u);
    if (s <= -1 || s >= 2) { const k = s < 0 ? 0 : END, e = s < 0 ? -1 - s : 2 - s; out.n = a.n[k] + e * a.long[s < 0 ? 0 : END - 1] * 5; out.y = 0; out.nu = out.nn = out.ty = 0; out.ny = 1; out.tn = -1; return out; }
    const b = this.fill(this.b, u + STEP);
    return skin(a, b, s, out);
  }
  lip(u: number, k: number, out: Spot = blank()) { return this.sheet(u, k, 0, out); }
  /** The upper side of the lip. It begins on the back of the wave at s = BEHIND and meets the underside at the tip. */
  roof(u: number, k: number, out: Spot = blank()) { return this.sheet(u, k, 1, out); }
  private sheet(u: number, k: number, side: 0 | 1, out: Spot) {
    const a = this.fill(this.a, u); if (a.stage <= 0.62 || a.stage >= 3 || a.height < 0.05) return null;
    const b = this.fill(this.b, u + STEP); k = clamp(k, 0, 1);
    thrown(b, k, side, P); const bn = P.n, by = P.y; thrown(a, k, side, P);
    let tn = P.tn, ty = P.ty; const l = Math.hypot(tn, ty); if (l > 1e-9) { tn /= l; ty /= l; } else { tn = a.tn[CREST]; ty = a.ty[CREST]; }
    out.n = P.n; out.y = P.y; out.tn = tn; out.ty = ty; return face(out, (bn - P.n) / STEP, (by - P.y) / STEP, side ? -1 : 1);
  }
  find(u: number, at: number, near?: number) {
    const c = this.fill(this.a, u), { n } = c;
    if (at > n[0]) return -1 - (at - n[0]) / (c.long[0] * 5); if (at < n[END]) return 2 + (n[END] - at) / (c.long[END - 1] * 5);
    // Where the crest hangs over, one place on the map is up to three on the skin: take the one on top, or the one next to where one was.
    let best = 2, mark = Infinity;
    for (let i = 0; i < END; i++) {
      // Where the skin stands upright between two knots it turns round there, and both sides of that have to be looked at.
      const l = c.long[i], turns = c.tn[i] * c.tn[i + 1] < 0; let half = 1;
      if (turns) { let lo = 0, hi = 1; for (let j = 0; j < 30; j++) { half = (lo + hi) / 2; if (ease(half + 1e-6, n[i], n[i + 1], c.tn[i] * l, c.tn[i + 1] * l) - bent(n, c.tn, l, i, half) < 0 === c.tn[i] < 0) lo = half; else hi = half; } }
      for (let from = 0; from < 1; from = half, half = 1) {
        const p = bent(n, c.tn, l, i, from) - at, q = bent(n, c.tn, l, i, half) - at;
        if (p > 0 !== q > 0 || !q) {
          let lo = from, hi = half; for (let j = 0; j < 24; j++) { const m = (lo + hi) / 2; if (bent(n, c.tn, l, i, m) - at > 0 === p > 0) lo = m; else hi = m; }
          const t = (lo + hi) / 2, s = SKIN[i] + t * (SKIN[i + 1] - SKIN[i]), m = near === undefined ? -bent(c.y, c.ty, l, i, t) : Math.abs(s - near);
          if (m < mark) { mark = m; best = s; }
        }
        if (half === 1) break;
      }
    }
    return best;
  }
}

/** The stage of Cut, without a kink: seconds left until the lip falls, and how long it takes to stand up, to stay open, to fall in. */
function stageOf(left: number, stand: number, tube: number, crash: number) {
  const one = 2.1 / (stand + tube), two = 2 / (tube + crash);
  if (left >= stand) return 0; if (left > 0) return ease(left / stand, 1, 0, -one * stand, 0);
  if (left > -tube) return ease(-left / tube, 1, 2, one * tube, two * tube); return left > -tube - crash ? ease((-left - tube) / crash, 2, 3, two * crash, 0) : 3;
}
/** From a to b in t from 0 to 1, with the slopes p and q at its ends. */
const ease = (t: number, a: number, b: number, p: number, q: number) => { const r = 1 - t; return a * r * r * (1 + 2 * t) + b * t * t * (3 - 2 * t) + p * t * r * r - q * t * t * r; };
const bent = (p: Float64Array, d: Float64Array, l: number, i: number, t: number) => ease(t, p[i], p[i + 1], d[i] * l, d[i + 1] * l);
/** Turns the slopes along the crest and along the skin into the normal. */
function face(out: Spot, un: number, uy: number, side: number) {
  const nu = out.tn * uy - out.ty * un, r = side / Math.sqrt(nu * nu + 1); out.nu = nu * r; out.nn = out.ty * r; out.ny = -out.tn * r; return out;
}
const knot = (s: number) => s < 0 ? Math.min(Math.floor((s + 1) * FRONT), FRONT - 1) : s < 1 ? TROUGH + Math.min(Math.floor(s * FACE), FACE - 1) : s < BEHIND ? CREST + Math.min(Math.floor((s - 1) / (BEHIND - 1) * FOLD), FOLD - 1) : OVER + Math.min(Math.floor((s - BEHIND) / (2 - BEHIND) * BACK), BACK - 1);
function skin(a: Column, b: Column, s: number, out: Spot) {
  const i = knot(s), j = i + 1, t = (s - SKIN[i]) / (SKIN[j] - SKIN[i]), t2 = t * t, r = 1 - t, h1 = t2 * (3 - 2 * t), h0 = 1 - h1, g0 = t * r * r, g1 = -t2 * r, d1 = 6 * t * r, e0 = r * (1 - 3 * t), e1 = t * (3 * t - 2);
  const la = a.long[i], lb = b.long[i], an0 = a.n[i], an1 = a.n[j], ay0 = a.y[i], ay1 = a.y[j], tn0 = a.tn[i] * la, tn1 = a.tn[j] * la, ty0 = a.ty[i] * la, ty1 = a.ty[j] * la;
  const n = an0 * h0 + an1 * h1 + tn0 * g0 + tn1 * g1, y = ay0 * h0 + ay1 * h1 + ty0 * g0 + ty1 * g1, dn = (an1 - an0) * d1 + tn0 * e0 + tn1 * e1, dy = (ay1 - ay0) * d1 + ty0 * e0 + ty1 * e1, l = 1 / Math.sqrt(dn * dn + dy * dy);
  const un = (b.n[i] * h0 + b.n[j] * h1 + (b.tn[i] * g0 + b.tn[j] * g1) * lb - n) / STEP, uy = (b.y[i] * h0 + b.y[j] * h1 + (b.ty[i] * g0 + b.ty[j] * g1) * lb - y) / STEP;
  out.n = n; out.y = y; out.tn = dn * l; out.ty = dy * l; return face(out, un, uy, 1);
}
const P = { n: 0, y: 0, tn: 0, ty: 0 };
/** A point of the lip and its slope along k: thrown through the air, or rolling down the skin, or on its way from one to the other. side 1 is its upper side. */
function thrown(c: Column, k: number, side: 0 | 1, out: typeof P) {
  const { height: h, roll, root } = c, t = c.fallen * c.air, a = k * t; let n = c.n[CREST] + h * c.vn * a, y = c.y[CREST] + h * (c.vy * a - a * a / 2), dn = h * c.vn * t, dy = h * (c.vy - a) * t, thick = root * (1 - k * k);
  if (roll) {
    const s = Math.min(1 - c.down * k, 1 - 1e-12), i = knot(s), j = i + 1, w = SKIN[j] - SKIN[i], q = (s - SKIN[i]) / w, l = c.long[i], r = 1 - q;
    const e = 6 * q * r, e0 = r * (1 - 3 * q), e1 = q * (3 * q - 2), sn = ((c.n[j] - c.n[i]) * e + (c.tn[i] * e0 + c.tn[j] * e1) * l) * -c.down / w, sy = ((c.y[j] - c.y[i]) * e + (c.ty[i] * e0 + c.ty[j] * e1) * l) * -c.down / w;
    n = mix(n, bent(c.n, c.tn, l, i, q), roll); y = mix(y, bent(c.y, c.ty, l, i, q), roll); dn = mix(dn, sn, roll); dy = mix(dy, sy, roll);
    thick = mix(thick, root * (1 - k) + h * c.puff * k * (1 - k), roll);
  }
  const l = Math.hypot(dn, dy) || 1, gn = dy / l, gy = dn / l;
  if (!side) { n -= gn * roll * thick * 0.15; y += gy * roll * thick * 0.15; } else {
    // At its root it has to lie exactly on the back of the wave, and when it is born it still is the fold of the crest.
    const z = (1 - k) ** 3, young = smooth(0, 0.3, mix(c.fallen, c.down, roll)), un = n - c.n[CREST], uy = y - c.y[CREST];
    const back = -c.down * c.long[CREST - 1] * FACE, n0 = mix(h * c.vn * t, c.tn[CREST] * back, roll), y0 = mix(h * c.vy * t, c.ty[CREST] * back, roll), l0 = root / (Math.hypot(n0, y0) || 1);
    n += (c.n[OVER] - c.n[CREST] + y0 * l0) * z - gn * thick; y += (c.y[OVER] - c.y[CREST] - n0 * l0) * z + gy * thick;
    if (young < 1) {
      const s = BEHIND - (BEHIND - 1) * k, i = knot(s), q = (s - SKIN[i]) / (SKIN[i + 1] - SKIN[i]), e = 1e-4, fn = bent(c.n, c.tn, c.long[i], i, q), fy = bent(c.y, c.ty, c.long[i], i, q);
      dn = mix((fn - bent(c.n, c.tn, c.long[i], i, q + e)) / e + dn, dn, young); dy = mix((fy - bent(c.y, c.ty, c.long[i], i, q + e)) / e + dy, dy, young); n = mix(fn + un, n, young); y = mix(fy + uy, y, young);
    }
  }
  out.n = n; out.y = y; out.tn = dn; out.ty = dy;
}
/** Half the width and height of the air under the lip, whichever is less. */
function hollowOf(c: Column) {
  const shut = (1 - c.roll) * smooth(0.9, 1.04, c.stage); if (!shut) return 0;
  const { n, y, height: h } = c, floor = y[TROUGH], top = y[CREST] + h * Math.max(c.vy, 0) ** 2 / 2, mid = (floor + top) / 2; let i = TROUGH; while (i < CREST - 1 && y[i + 1] < mid) i++;
  const a = c.vy + Math.sqrt(Math.max(c.vy * c.vy + 2 * (y[CREST] - mid) / h, 0)), wall = mix(n[i], n[i + 1], clamp((mid - y[i]) / (y[i + 1] - y[i] || 1), 0, 1));
  return Math.max(Math.min(n[CREST] + h * c.vn * a - wall, top - floor), 0) / 2 * shut;
}

export function makeWave(shape: WaveShape, seed: number): Breaker { return new Breaker(shape, seed); }

/** So many seconds before the lip falls at the line-up it is too late for a wave. */
const LATE = 0.3;
/**
 * The waves that roll in, in a row that never ends. Each of them keeps its own clock and only the clocks are played with: a wave nobody took hurries
 * on to the beach, and while one is ridden the others wait their turn outside, just far enough away to be there again within seconds.
 */
export class Swell {
  readonly waves: Breaker[] = []; private readonly rate: number[] = []; private taken: Wave | null = null; private born = 0;
  /** The one after the last, and how many seconds later it will break. */
  private spare: Breaker; private gap = 0; private readonly shape: WaveShape; private readonly seed: number;
  constructor(shape: WaveShape, seed: number) {
    this.shape = shape; this.seed = seed;
    const first = this.make(); first.time = first.first - 4.5; this.waves.push(first); this.rate.push(1); this.spare = this.make(); this.fill();
  }
  private make() {
    const i = this.born++, w = makeWave(this.shape, Math.floor(hash(this.seed, i, 5) * 0x7fffffff));
    // Big ones need more room before them.
    this.gap = 4.9 + 0.7 * hash(this.seed, i, 6) + Math.max(w.height - 6, 0) * 0.18; return w;
  }
  /** Lets in all that are due. */
  private fill() {
    for (;;) {
      const time = this.spare.first - this.waves[this.waves.length - 1].until(0) - this.gap; if (time < 0) return;
      this.spare.time = time; this.waves.push(this.spare); this.rate.push(this.rate[this.rate.length - 1]); this.spare = this.make();
    }
  }
  step(dt: number) {
    const { waves, rate, taken } = this, mine = taken ? waves.indexOf(taken as Breaker) : -1; let hold = 1;
    if (mine >= 0 && mine + 1 < waves.length) { const far = waves[mine + 1].until(0), line = 3.4 + 0.07 * waves[mine + 1].height; hold = clamp((far - line) / 2, 0.02, 1); }
    for (let i = 0; i < waves.length; i++) {
      const gone = -waves[i].until(0), to = i === mine ? 1 : i > mine && mine >= 0 ? hold : 1 + 1.2 * smooth(0.5, 3, gone) + smooth(7, 13, gone);
      rate[i] += (to - rate[i]) * Math.min(dt * 2.5, 1); if (i === mine) rate[i] = 1; waves[i].step(dt * rate[i]);
    }
    this.fill();
    while (waves.length > 1 && waves[0].gone) { if (waves[0] === taken) this.taken = null; waves.shift(); rate.shift(); }
  }
  /** The next one that can still be caught. */
  next(): Breaker { const { waves, taken } = this; for (const w of waves) if (w !== taken && w.until(0) > LATE) return w; return waves[waves.length - 1]; }
  /** This one is ridden now: the ones behind it are held back. With null the ride is over and they may come. */
  take(w: Wave | null): void { this.taken = w; }
  /** All the others, the nearest to the line-up first, into a list that can be used again. */
  others(w: Wave | null, out: Wave[]): Wave[] { out.length = 0; for (const o of this.waves) if (o !== w) out.push(o); return out; }
}
