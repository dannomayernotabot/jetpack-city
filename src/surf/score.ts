import { clamp, hash, smooth } from '../shared/geo';
import { like } from './anywhere';
import type { Break, BreakId, Deed, Marked, Ridden, Surfer, TrickKind } from './types';

// What surfing is worth. Points are for the player and run up at once; the judges look at the whole wave afterwards and give 0 to 10.
// Both ask the same question about a move: how hard is it, and how well was it done?

/** A ride and what only some goals ask for. Whatever takes a Ridden takes this too. In both, top is in km/h as on the screen, longest counts the links of the best chain, highest is the best jump that was landed. */
export interface WaveCard extends Ridden { /** Metres, trough to crest, at the take-off. */ size: number; /** The best multiplier of the ride. */ times: number; /** Different moves. */ kinds: number; end: Surfer['end'] }

interface Worth { /** Points for an ordinary one. */ base: number; /** The amount that only just counts, and the one that could not be more. */ lo: number; hi: number; /** How hard it is at both, 0 to 1. */ easy: number; hard: number }
const WORTH: Record<TrickKind, Worth> = {
  drop: { base: 120, lo: 0, hi: 1, easy: 0.16, hard: 0.5 },
  bottom: { base: 50, lo: 30, hi: 130, easy: 0.08, hard: 0.2 },
  carve: { base: 120, lo: 30, hi: 120, easy: 0.16, hard: 0.36 },
  snap: { base: 210, lo: 50, hi: 160, easy: 0.3, hard: 0.56 },
  lip: { base: 260, lo: 50, hi: 170, easy: 0.4, hard: 0.74 },
  cutback: { base: 220, lo: 80, hi: 190, easy: 0.3, hard: 0.56 },
  roundhouse: { base: 360, lo: 170, hi: 320, easy: 0.5, hard: 0.76 },
  floater: { base: 240, lo: 0.4, hi: 2.4, easy: 0.34, hard: 0.72 },
  slide: { base: 110, lo: 56, hi: 150, easy: 0.16, hard: 0.4 },
  tube: { base: 0, lo: 0, hi: 1, easy: 0, hard: 1 },
  air: { base: 300, lo: 0.3, hi: 3, easy: 0.38, hard: 0.64 },
  kickout: { base: 50, lo: 0, hi: 1, easy: 0.06, hard: 0.1 },
};
/** The second, the third and every other time the same move is done on one wave. */
const AGAIN = [1, 0.6, 0.3, 0.1];
/** And how far such a move still fills the meter: only something new keeps a chain going for long. */
const STALE = [1, 0.9, 0.6, 0.35];
/** What looks alike from the beach. All turns at the lip are one thing, done harder or softer, and so are all ways back to the foam. */
type Kin = 'drop' | 'top' | 'cut' | 'float' | 'slide' | 'tube' | 'air';
const KIN: Record<TrickKind, Kin> = { drop: 'drop', bottom: 'top', carve: 'top', snap: 'top', lip: 'top', cutback: 'cut', roundhouse: 'cut', floater: 'float', slide: 'slide', tube: 'tube', air: 'air', kickout: 'top' };
/** Whoever does the same thing this many times running gets nothing for it any more, and the chain does not hold any longer for it either. */
const ENOUGH = 3;
/** What a perfect start is worth: its points so many times, and the chain begins at that multiplier. A start as clean as this is one. */
const START = 2, CLEAN = 0.85;
/** What one comes out of as clean as this, after so many seconds or from so many metres up, is safe at once. The chain goes on. */
const SAFE = { clean: 0.55, tube: 1, air: 1 };
/** Moves that only hold others together: they are not counted in a chain. */
const between = (k: TrickKind) => k === 'bottom' || k === 'kickout';

/** Seconds a chain lives without a new move: less of it the more there is to lose. */
const LIFE = 3.8, LIFE_TOP = 2.8;
/** A good bottom turn keeps it alive for longer than the meter can show. */
const SPARE = 1.25;
/** Points a second in the tube: what it starts with, and how it grows with every second in there. */
const TUBE = 190, GROW = 0.38;
const MOST = 8;

const share = (d: Deed) => { const w = WORTH[d.kind]; return d.kind === 'drop' ? clamp(d.critical, 0, 1) : clamp((d.amount - w.lo) / (w.hi - w.lo), 0, 1); };
/** Half turns in the air, as somebody on the beach would count them. */
const halves = (d: Deed) => Math.floor((Math.abs(d.spin ?? 0) + 50) / 180);
const flips = (d: Deed) => Math.round(Math.abs(d.flips ?? 0));
const held = (d: Deed) => (d.grab && d.grab !== 'none' && (d.held ?? 1) > 0.15 ? clamp(0.4 + (d.held ?? 1) * 0.6, 0, 1) : 0);

const GRABS = { none: '', indy: 'indy', mute: 'mute', method: 'method', stalefish: 'stalefish' } as const;
const big = (s: string) => s[0].toUpperCase() + s.slice(1);
/** What people on the beach call it. */
export function nameOf(d: Deed): string {
  const a = d.amount;
  switch (d.kind) {
    case 'drop': return d.critical > 0.7 && d.clean > 0.5 ? 'Late drop' : d.clean > 0.85 ? 'Perfect drop' : 'Drop';
    case 'bottom': return a > 95 && d.speed > 0.6 ? 'Deep bottom turn' : 'Bottom turn';
    case 'carve': return a > 90 ? 'Full carve' : 'Carve';
    case 'snap': return a > 130 ? 'Vertical snap' : d.critical > 0.8 ? 'Pocket snap' : 'Snap';
    case 'lip': return d.critical > 0.85 && d.speed > 0.7 ? 'Lip smash' : 'Off the lip';
    case 'cutback': return 'Cutback';
    case 'roundhouse': return 'Roundhouse cutback';
    case 'floater': return d.section === 'closeout' ? 'Closeout floater' : a > 1.5 ? 'Long floater' : 'Floater';
    case 'slide': return a > 90 ? 'Long tail slide' : 'Tail slide';
    case 'tube': return a < 0.8 ? 'Cover-up' : a < 2.5 ? 'Tube' : a < 5 ? 'Deep tube' : 'Tube of the day';
    case 'kickout': return d.clean > 0.75 ? 'Flying kick-out' : 'Kick-out';
  }
  const n = halves(d), f = flips(d), g = GRABS[held(d) ? d.grab ?? 'none' : 'none'];
  if (f) return `${f > 1 ? 'Double ' : ''}${n ? 'rodeo' : 'backflip'}${n > 1 ? ` ${n * 180}` : ''}${g && ` ${g}`}`.replace(/^./, (c) => c.toUpperCase());
  if (!n) return g ? `${big(g)} air` : a > 2 ? 'Big air' : 'Air';
  if (n === 1) return g ? `${big(g)} air reverse` : 'Air reverse';
  if (n === 2) return g ? `360 ${g}` : 'Full rotation 360';
  if (n === 3) return g ? `Alley-oop 540 ${g}` : 'Alley-oop 540';
  return `${n * 180}${g ? ` ${g}` : ' air'}`;
}
/** Two deeds with the same key are the same move to those who watch. */
const keyOf = (d: Deed) => (d.kind === 'air' ? `air ${halves(d)} ${flips(d)} ${held(d) ? d.grab : ''}` : d.kind);

/** 0 to 1: how hard such a move is, however it was done. */
export function hardness(d: Deed): number {
  // A tube is how deep it was, much more than how long.
  if (d.kind === 'tube') return 0.96 * (1 - Math.exp(-d.amount / 2.8)) * (0.1 + 0.9 * d.critical);
  const w = WORTH[d.kind]; let h = w.easy + (w.hard - w.easy) * share(d);
  if (d.kind === 'air') h += [0, 0.1, 0.24, 0.34, 0.42][Math.min(halves(d), 4)] + 0.24 * Math.min(flips(d), 2) + 0.07 * held(d);
  return Math.min(h, 1);
}
/** 0 to 1: how well it was done. A move on the shoulder at walking speed is half a move. */
export const execution = (d: Deed) => clamp((0.4 + 0.3 * d.speed + 0.3 * d.critical) * (0.5 + 0.5 * d.clean), 0, 1);
/** What judges and crowd see of it. */
export const quality = (d: Deed) => hardness(d) * (d.kind === 'tube' ? 0.4 + 0.6 * d.clean : execution(d));

/** Points a tube of so many seconds has run up at x1. */
const inside = (t: number) => TUBE * (t + (GROW * t * t) / 2);
const depth = (critical: number) => 0.3 + 1.1 * clamp(critical, 0, 1);
/** So much of it is paid while one is in there. The rest is for coming out again, as clean as that was. */
const PART = 0.4;
/** What a move is worth at x1 the first time it is done. */
export function plain(d: Deed): number {
  if (d.kind === 'tube') return inside(d.amount) * depth(d.critical) * (PART + (1 - PART) * d.clean) + 120 * d.clean * Math.min(d.amount, 3);
  let base = WORTH[d.kind].base; if (d.kind === 'air') base += 210 * halves(d) + 420 * flips(d) + 130 * held(d);
  if (d.kind === 'drop' && d.clean > CLEAN) base *= START;
  return base * (0.5 + share(d)) * (0.55 + 0.65 * d.speed) * (0.55 + 0.85 * d.critical) * (0.35 + 0.65 * d.clean);
}

/** Runs along with one ride: points, chain and flow while it lasts, and the judges at its end. */
export class Tally {
  /** The links of the open chain, oldest first. */ readonly chain: string[] = [];
  readonly tricks: Marked[] = [];
  /** 0 to 1, for how long the chain still holds. */ hold = 0;
  /** 0 to 1, fills with moves and lets go slowly. session.ts hands it on to the surfer. */ flow = 0;
  /** Safe for good, and what a fall would cost right now. */ banked = 0; open = 0; /** Chains brought home. */ brought = 0;
  /** What has been made safe while the chain went on: how often, and how much the last time. */ secured = 0; safe = 0;
  /** What the last fall has cost. */ lost = 0;
  fell = false;
  private heat = 1; private left = 0; private done = new Map<string, number>(); private last: TrickKind | null = null;
  /** What this chain has in it already, and the kind of thing that was done last, how many times running. */ private has = new Set<string>(); private kin: Kin | null = null; private running = 0;
  private longest = 0; private most = 1;
  // The tube one is in: seconds, what it has paid so far, and for how long the curtain has been gone again.
  private deep = 0; private paid = 0; private clear = 0; /** What it had paid when the wave closed on them. */ private kept = 0;
  private tubed = 0; private time = 0; private alive = 0; private top = 0; private from: number | null = null; private far = 0;

  /** size is the height of this very wave; without it the ordinary one of the break is meant. */
  constructor(private b: Break, private size = b.wave.height) {}

  get points() { return Math.round(this.banked + this.open); }
  /** What the next move is multiplied by: x1 to x8 in halves. */
  get times() { return Math.floor(this.heat * 2 + 1e-6) / 2; }

  /** A move is done: what it is called and what it is worth. */
  add(d: Deed): Marked {
    const key = keyOf(d), n = this.done.get(key) ?? 0, times = this.times, v = quality(d); this.done.set(key, n + 1);
    if (!between(d.kind)) { const kin = KIN[d.kind]; this.running = kin === this.kin ? this.running + 1 : 1; this.kin = kin; }
    const dull = !between(d.kind) && d.kind !== 'tube' && this.running >= ENOUGH;
    // Every tube is another one, and every second of it was hard to get.
    const fresh = d.kind === 'tube' ? 1 : dull ? AGAIN[3] : AGAIN[Math.min(n, 3)];
    let points: number;
    if (d.kind === 'tube') {
      // Most of it has been paid while it lasted. The rest is for coming out again.
      const all = Math.max(Math.round((plain(d) * times) / 10) * 10, this.paid); points = Math.round(all / 10) * 10; this.open += points - this.paid;
      this.warm(d.amount, Math.min(this.deep, d.amount)); this.tubed += Math.max(0, d.amount - this.deep); this.deep = this.paid = this.clear = 0;
    } else {
      points = Math.round((plain(d) * fresh * times) / 10) * 10;
      // Whoever leaves the wave on their own terms gets something on all that was still open.
      if (d.kind === 'kickout') points += Math.round((this.open * 0.1 * d.clean) / 10) * 10;
      this.open += points;
      // Only what this chain does not have yet makes the next move worth more, and what looks like something in it, half as much.
      if (d.kind === 'drop') { if (d.clean > CLEAN) this.heat = Math.max(this.heat, START); }
      else if (!between(d.kind) && !this.has.has(key)) this.heat = Math.min(MOST, this.heat + (0.25 + 1.2 * v) * (this.has.has(KIN[d.kind]) ? 0.5 : 1) * (1 + 0.35 * this.flow));
    }
    if (!between(d.kind)) this.has.add(key).add(KIN[d.kind]);
    if (between(d.kind)) { if (this.last !== 'bottom' && this.left > 0) this.left = Math.min(SPARE, this.left + 0.25 + 0.3 * d.clean); }
    else if (!dull) { this.chain.push(nameOf(d)); this.longest = Math.max(this.longest, this.chain.length); this.left = Math.max(this.left, STALE[Math.min(n, 3)]); }
    this.hold = clamp(this.left, 0, 1); this.last = d.kind; this.most = Math.max(this.most, this.times);
    this.flow = clamp(this.flow + (between(d.kind) ? 0.03 : 0.05 + 0.22 * v * (0.4 + 0.6 * fresh)), 0, 1);
    // Judges are strict about tubes, the beach is not.
    const loud = d.kind === 'tube' ? 1.4 * v : v, wow = d.kind === 'bottom' ? 0 : loud > 0.72 ? 3 : loud > 0.54 ? 2 : loud > 0.36 ? 1 : 0;
    const m: Marked = { deed: d, name: nameOf(d), points, times, wow: fresh < 0.5 ? Math.min(wow, 1) : wow };
    this.tricks.push(m);
    // Out of a tube, or down again from far up: that nobody takes away any more. The chain and its multiplier go on.
    if (this.open > 0 && d.clean >= SAFE.clean && (d.kind === 'tube' ? d.amount >= SAFE.tube : d.kind === 'air' && d.amount >= SAFE.air)) { this.safe = Math.round(this.open); this.secured++; this.banked += this.open; this.open = 0; }
    return m;
  }

  step(dt: number, s: Surfer) {
    if (s.mode === 'fall') { if (s.end !== 'closeout') return this.fall(); if (this.paid) this.kept = this.paid; return this.bank(); }
    if (this.fell || (s.mode !== 'ride' && s.mode !== 'air')) return;
    this.time += dt; this.top = Math.max(this.top, s.speed); this.from ??= s.u; this.far = Math.max(this.far, s.u - this.from);
    const roof = s.mode === 'ride' && s.tube > 0.02;
    if (roof) {
      this.deep += dt; this.tubed += dt; this.clear = 0;
      // Under the lip for a blink is no tube yet.
      if (this.deep > 0.3) {
        const now = PART * TUBE * (1 + GROW * this.deep) * depth(s.tube) * this.times * dt; this.paid += now; this.open += now; this.left = Math.max(this.left, 1);
        this.warm(this.deep, this.deep - dt); this.flow = Math.min(1, this.flow + 0.06 * dt); this.most = Math.max(this.most, this.times);
      }
    } else if (this.deep && (this.clear += dt) > 0.7) this.deep = this.paid = this.clear = 0;
    if (this.left <= 0) { this.flow = Math.max(0, this.flow - 0.035 * dt); return; }
    this.alive += dt;
    // Nothing runs out in the tube or in the air, and on the way up to the lip there is time to aim.
    if (!roof && s.mode === 'ride') { this.left -= (dt * (s.heading > 0.35 ? 0.5 : 1)) / (LIFE + ((LIFE_TOP - LIFE) * (this.heat - 1)) / (MOST - 1)); this.flow = Math.max(0, this.flow - 0.012 * dt); }
    this.hold = clamp(this.left, 0, 1); if (this.left <= 0) this.bank();
  }

  /** The ride is over: what the judges say. seconds is the time on the wave. */
  close(s: Surfer, seconds: number): WaveCard {
    // The end of the wave has caught them: it was ridden for as long as there was any. Only the bonus for leaving in time is gone.
    // And a tube nobody came out of was still seen, as far as it went.
    if (this.deep > 0.5) { const d: Deed = { kind: 'tube', at: seconds - this.deep, speed: 0.7, amount: this.deep * 0.7, critical: 0.5, clean: 0, section: 'barrel' }; this.tricks.push({ deed: d, name: nameOf(d), points: Math.round((this.paid || this.kept) / 10) * 10, times: this.times, wow: 0 }); }
    if (s.end ? s.end !== 'closeout' && s.end !== 'kickout' : s.mode === 'fall') this.fall();
    this.bank();
    const time = Math.max(seconds, 0), { tricks, fell } = this;
    const judges = s.end === 'missed' ? [0, 0, 0, 0, 0] : panel(this.b, { deeds: tricks.map((m) => m.deed), time, linked: clamp(this.alive / Math.max(time, 1), 0, 1), fell, end: s.end, size: this.size });
    const tubes = tricks.filter((m) => m.deed.kind === 'tube').reduce((a, m) => a + m.deed.amount, 0);
    return {
      score: meanOf(judges), judges, points: this.points, best: tricks.reduce<Marked | null>((a, m) => (!a || m.points > a.points ? m : a), null), tricks: [...tricks], longest: this.longest,
      tubed: Math.max(tubes, this.tubed), time, fell, far: this.far, top: this.top * 3.6, highest: tricks.reduce((a, m) => (m.deed.kind === 'air' ? Math.max(a, m.deed.amount) : a), 0),
      size: this.size, times: this.most, kinds: kindsOf(tricks.map((m) => m.deed)), end: s.end,
    };
  }

  /** The multiplier climbs with every second in the tube, and faster the longer it lasts. */
  private warm(to: number, from: number) { if (to > from) this.heat = Math.min(MOST, this.heat + 0.35 * (to - from) + 0.025 * (to * to - from * from)); }
  /** The chain has come to its end without a fall: all of it is safe, and the flow decides where the next one starts. */
  private bank() { if (this.open > 0) this.brought++; this.banked += this.open; this.open = this.left = this.hold = this.paid = 0; this.chain.length = 0; this.has.clear(); this.heat = this.fell ? 1 : 1 + this.flow * 1.6; }
  private fall() { if (this.fell) return; this.fell = true; this.lost = Math.round(this.open); this.open = this.flow = 0; this.bank(); }
}

/** Different moves that are worth the name. */
const kindsOf = (deeds: readonly Deed[]) => new Set(deeds.filter((d) => !between(d.kind) && d.kind !== 'drop' && quality(d) > 0.08).map(keyOf)).size;

// The judges. Hard moves near the lip, the best ones first, different ones, linked, and a clean end. What counts for more depends on the wave.

/** What the judges have seen. */
export interface Seen { deeds: readonly Deed[]; /** Seconds on the wave. */ time: number; /** Share of it with a chain alive. */ linked: number; fell: boolean; end: Surfer['end']; /** Metres. */ size: number }
interface Taste { tube: number; air: number; turn: number; drop: number; /** For staying on one's feet on something huge. */ nerve: number; /** How freely they give here: a wave that is over soon has room for less. */ even: number }
const TASTE: Record<BreakId, Taste> = {
  pipeline: { tube: 1.58, air: 0.95, turn: 0.84, drop: 1.25, nerve: 0, even: 1.54 },
  teahupoo: { tube: 1.5, air: 0.95, turn: 0.92, drop: 1.25, nerve: 0.1, even: 1.38 },
  jeffreys: { tube: 0.9, air: 1.1, turn: 1.04, drop: 0.8, nerve: 0, even: 1.35 },
  snapper: { tube: 0.78, air: 1.42, turn: 0.94, drop: 1.2, nerve: 0, even: 1.28 },
  nazare: { tube: 1.2, air: 1.3, turn: 0.77, drop: 1.7, nerve: 0.3, even: 1.26 },
};
/** Where a long tube with a clean way out is a nine, whatever else was done. */
const HOLLOW = new Set<BreakId>(['pipeline', 'teahupoo']);
/** How much the best move counts, the second best, and so on. */
const RANK = [1, 0.75, 0.36, 0.22, 0.14, 0.09, 0.05, 0.03];
/** They have seen that one already: what the next one of the same family still counts. Other jumps are not quite the same, and no two tubes are. */
const SEEN: Record<'same' | 'air' | 'tube', number[]> = { same: [1, 0.35, 0.15, 0.05, 0], air: [1, 0.57, 0.3, 0.15, 0.15], tube: [1, 0.6, 0.4, 0.4, 0.4] };
/** Below so many different things, and without a turn that came at the right moment, a wave stays an ordinary one. */
const FEW = 3, PLAIN = 0.81, RICH = 1.25;
/** One number for the whole wave, and the curve that makes 0 to 10 of it: every further point is harder to get than the last. */
function verdict(t: Taste, seen: Seen, usual: number, hollow: boolean): number {
  const kin = new Map<Kin, { d: Deed; v: number }[]>(), worth: { d: Deed; v: number }[] = []; let care = 0, many = 0, sure = 0, turns = 0, start = 0.1, long = 0;
  for (const d of seen.deeds) {
    if (between(d.kind)) continue;
    const k = KIN[d.kind], all = kin.get(k) ?? []; all.push({ d, v: quality(d) }); kin.set(k, all);
    if (d.kind === 'drop') start = d.clean; if (k === 'top') { sure += d.clean; turns++; } if (d.kind !== 'tube' || d.clean) { care += d.clean; many++; }
    if (hollow && d.kind === 'tube' && d.clean > 0.5) long = Math.max(long, smooth(5.5, 8, d.amount) * smooth(0.45, 0.65, d.critical));
  }
  let kinds = 0;
  for (const [k, all] of kin) {
    all.sort((a, b) => b.v - a.v); if (k !== 'drop') kinds += clamp(all[0].v / 0.16, 0, 1);
    const same = new Map<string, number>(), taste = k === 'tube' || k === 'air' || k === 'drop' ? t[k] : t.turn;
    all.forEach(({ d, v }, i) => { const key = keyOf(d), n = same.get(key) ?? 0; same.set(key, n + 1); worth.push({ d, v: v * taste * (k === 'air' ? Math.min(SEEN.air[Math.min(i, 4)], SEEN.same[Math.min(n, 4)]) : SEEN[k === 'tube' ? k : 'same'][Math.min(i, 4)]) }); });
  }
  worth.sort((a, b) => b.v - a.v);
  const size = clamp(seen.size / usual, 0.6, 1.5), moves = worth.reduce((a, w, i) => a + w.v * (RANK[i] ?? 0), 0), steady = clamp(seen.time / 14, 0, 1), some = (by: number) => Math.min(1, moves * by);
  const bold = worth.slice(0, 3).reduce((a, w) => a + w.d.critical * (0.5 + 0.5 * w.d.speed), 0) / 3;
  // Who hits the lip at the right moment time after time has shown something too.
  kinds += smooth(0.64, 0.92, sure / Math.max(turns, 1)) * Math.min(1, turns / 4);
  let all = moves * (0.9 + 0.1 * size) + 0.16 * seen.linked * some(1.5) + 0.2 * bold * some(1.5) + 0.1 * steady * some(2) + t.nerve * size * steady * some(1) * (seen.fell ? 0.35 : 1);
  if (!seen.fell && seen.end !== 'closeout') all += 0.05;
  all *= t.even * (PLAIN + (RICH - PLAIN) * clamp(kinds - FEW, 0, 1)) * (0.85 + 0.15 * smooth(0.3, 0.72, care / Math.max(many, 1)));
  // A short wave with one good move is not a whole ride. And all of it begins with the way one got up.
  const mark = (0.9 + 9.05 * (1 - Math.exp(-0.14 * all ** 2.9))) * (0.72 + 0.28 * clamp(seen.time / 9, 0, 1)) * (0.7 + 0.3 * start);
  return Math.max(mark, seen.fell ? 0 : 9.2 * long) * (seen.fell ? 0.66 : seen.end === 'closeout' ? 0.95 : 1);
}
const ORDER: BreakId[] = ['pipeline', 'teahupoo', 'jeffreys', 'snapper', 'nazare'];
/** Five judges, the same ones at a break every time. They like a little more of this or that, and do not always look at the same moment. */
export function panel(b: Break, seen: Seen): number[] {
  const id = like(b), place = ORDER.indexOf(id), mine = TASTE[id], wave = seen.deeds.reduce((a, d) => (a * 31 + Math.round((d.at + d.amount + d.speed) * 100)) | 0, Math.round(seen.time * 100));
  return [0, 1, 2, 3, 4].map((j) => {
    const off = (k: number, by: number) => 1 + (hash(place * 8 + j, k, 77) - 0.5) * 2 * by;
    const t: Taste = { tube: mine.tube * off(1, 0.07), air: mine.air * off(2, 0.07), turn: mine.turn * off(3, 0.07), drop: mine.drop * off(4, 0.1), nerve: mine.nerve * off(6, 0.08), even: mine.even * off(5, 0.02) };
    const mark = verdict(t, seen, b.wave.height, HOLLOW.has(id)) * off(7, 0.02); return Math.round(clamp(mark + (hash(wave, j, 78) - 0.5) * 0.4 * Math.min(1, mark / 4), 0, 10) * 10) / 10;
  });
}
/** The highest and the lowest do not count; the rest is a mean in hundredths. */
export function meanOf(judges: readonly number[]): number {
  if (judges.length < 3) return 0;
  const s = [...judges].sort((a, b) => a - b).slice(1, -1); return Math.round((s.reduce((a, v) => a + v, 0) / s.length) * 100) / 100;
}
