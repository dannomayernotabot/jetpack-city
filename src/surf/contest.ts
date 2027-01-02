import { clamp, hash } from '../shared/geo';
import type { Rival } from './rivals';
import type { Break, BreakId, HeatView, Podium, Standing, TourRow, TourView } from './types';

// Contests. Sixteen surfers, four to a heat, the best two go on: round 1, semi-final, final. In a heat the best two waves count.
// All of it follows from a seed: the rivals surf the same waves however often one looks, and a contest can be taken up again from its seed and the places so far.

export const ROUNDS = ['Round 1', 'Semi-final', 'Final'] as const;
/** Seconds of a heat, and waves one may take. */
export const HEAT = 210, WAVES = 6;
/** How many go on, or win. */
const THROUGH = [2, 2, 1];
/** Ranking points by place. Third and fourth in a heat of an early round share theirs with those of the other heats. */
const PRIZE: Record<number, number> = { 1: 10000, 2: 7600, 3: 6000, 4: 4800, 5: 3500, 7: 2700, 9: 1600, 13: 900 };
export const prizeFor = (place: number) => PRIZE[place] ?? 0;
/** The place in the whole contest that a place in a heat means, for those whose contest ends there. */
const ends = (round: number, place: number) => (round === 2 ? place : round === 1 ? (place === 3 ? 5 : 7) : place === 3 ? 9 : 13);
export const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** A wave of a rival: when it is scored, in seconds from the start, and what the judges gave. */
export interface Surfed { at: number; score: number }
/** A rival's wave that has just been scored. */
export interface RivalRide {
  name: string; cc: string; line: string; score: number; /** With the best two. */ total: number; /** In the heat, now. */ place: number;
  /** It counts: one of their best two. */ counted: boolean; /** It has pushed you out of the places that go on. */ passed: boolean; /** It has taken the lead. */ leads: boolean; /** In the last seconds. */ late: boolean;
}

/** About -1 to 1, mostly near 0. */
const bell = (seed: number, k: number) => (hash(seed, k, 31) + hash(seed, k, 32) + hash(seed, k, 33)) / 1.5 - 1;
const hundredths = (v: number) => Math.round(v * 100) / 100;
const numberOf = (...a: number[]) => a.reduce((s, v) => Math.floor(hash(s, v, 4711) * 2 ** 31), 17);

/** What a rival gets for an ordinary wave. level: how much stronger all of them have become. In the first heat they are not quite awake yet, or nobody new would ever see a second one. */
export const levelOf = (r: Rival, b: Pick<Break, 'id'>, round: number, level: number) => 0.5 + 6.9 * r.skill + (r.likes === b.id ? 0.6 : 0) + (round ? 0.35 * round : -1.1) + level;

/** Nobody is as good every year: how everybody is this season, a little up or down. The same season always brings the same. */
const inForm = (them: readonly Rival[], season: number): Rival[] => them.map((r, i) => ({ ...r, skill: clamp(r.skill + 0.1 * clamp(bell(numberOf(season, i, 5), 7) * 1.7, -1, 1), 0.1, 1) }));

/** All waves of one rival in one heat. */
export function plan(r: Rival, b: Pick<Break, 'id'>, round: number, seed: number, level = 0): Surfed[] {
  const day = bell(seed, 1) * 2.6, usual = levelOf(r, b, round, level) + day, n = 4 + Math.floor(hash(seed, 2) * 3), out: Surfed[] = [];
  for (let i = 0; i < n; i++) {
    // Now and then one goes wrong, for the good ones less often.
    const fell = hash(seed, 10 + i, 1) < 0.3 - 0.16 * r.skill, v = usual + bell(seed, 20 + i) * 2, mark = fell ? v * (0.15 + 0.4 * hash(seed, 30 + i)) : v;
    // The mean of three judges in tenths.
    out.push({ at: 14 + ((i + 0.15 + 0.7 * hash(seed, 40 + i)) * (HEAT - 22)) / n, score: hundredths(Math.round(clamp(mark, 0.3, 9.93) * 30) / 30) });
  }
  // Many of them keep their priority for a last wave just before the horn, and it is often the better half that comes late.
  if (hash(seed, 3) < 0.6 + 0.12 * round) out[n - 1] = { at: HEAT - 2 - 16 * hash(seed, 4), score: hundredths(Math.min(9.93, out[n - 1].score + 0.6)) };
  const best = out.reduce((a, w, i) => (w.score > out[a].score ? i : a), 0), late = Math.floor(n / 2) + Math.floor(hash(seed, 5) * (n - Math.floor(n / 2)));
  if (best < late && hash(seed, 6) < 0.5) [out[best].score, out[late].score] = [out[late].score, out[best].score];
  return out;
}

// Counting. In whole hundredths, so that a tie is a tie.

const cents = (v: number) => Math.round(v * 100);
const falling = (a: readonly number[]) => a.map(cents).sort((x, y) => y - x);
/** Below zero if a is ahead of b: the better two, then the best single wave, then the next best ones. */
export function ahead(a: readonly number[], b: readonly number[]): number {
  const x = falling(a), y = falling(b), two = (v: number[]) => (v[0] ?? 0) + (v[1] ?? 0); let d = two(y) - two(x);
  for (let i = 0; !d && i < Math.max(x.length, y.length); i++) d = (y[i] ?? 0) - (x[i] ?? 0);
  return d;
}
/** The one score that takes somebody with these waves into the best so many: 0 if already there, null if not even a 10 is enough, or if nobody has a mark to beat yet. Whoever got a score first keeps the place in a dead heat. */
export function needed(mine: readonly number[], others: readonly (readonly number[])[], through: number): number | null {
  const mark = [...others].sort(ahead)[through - 1] ?? []; if (!falling(mark)[0]) return mine.length ? 0 : null;
  if (ahead(mine, mark) < 0) return 0;
  const best = falling(mine)[0] ?? 0, two = falling(mark);
  // Either it ties and the better single wave decides, or it takes a hundredth more.
  for (let x = Math.max(1, two[0] + (two[1] ?? 0) - best); x <= 1000; x++) if (ahead([...mine, x / 100], mark) < 0) return x / 100;
  return null;
}

interface Entry { name: string; cc: string; line: string; you: boolean; waves: number[]; /** When the last one came that counted. */ at: number }

/** One heat as it runs: the clock, the rivals' waves as they come in, and your own. */
export class Heat {
  /** Seconds to the horn. */ left = HEAT;
  /** session.ts sets it while you are on a wave. A wave taken before the horn still counts after it. */ riding = false;
  /** Waves you may still take. */ waves = WAVES;
  readonly through: number; private all: Entry[]; private coming: { who: Entry; wave: Surfed }[]; private changed = 0; private seen = -1; private rows: Standing[] = [];

  constructor(readonly b: Break, readonly round: number, rivals: readonly Rival[], readonly seed: number, readonly level = 0) {
    this.through = THROUGH[round] ?? 1;
    this.all = [{ name: 'You', cc: '', line: '', you: true, waves: [], at: 0 }, ...rivals.map((r) => ({ name: r.name, cc: r.cc, line: r.line, you: false, waves: [], at: 0 }))];
    this.coming = rivals.flatMap((r, i) => plan(r, b, round, numberOf(seed, i), level).map((wave) => ({ who: this.all[i + 1], wave }))).sort((a, c) => a.wave.at - c.wave.at);
  }

  get over() { return this.left <= 0 && !this.riding; }
  /** Their names. */
  get rivals() { return this.all.slice(1).map((e) => e.name); }

  /** Lets the clock run. Nobody has to watch it: once your waves are used up, it goes faster. */
  step(dt: number): RivalRide[] {
    if (this.left <= 0) return [];
    this.left = Math.max(0, this.left - dt * (this.waves || this.riding ? 1 : 10));
    const now = HEAT - this.left, out: RivalRide[] = [];
    while (this.coming.length && this.coming[0].wave.at <= now) {
      const { who, wave } = this.coming.shift()!, before = this.sorted(), safe = before.findIndex((e) => e.you) < this.through, led = before[0];
      this.score(who, wave.score); const after = this.sorted(), place = after.indexOf(who) + 1;
      out.push({ name: who.name, cc: who.cc, line: who.line, score: wave.score, total: totalOf(who.waves), place, counted: falling(who.waves).slice(0, 2).includes(cents(wave.score)),
        passed: safe && this.all[0].waves.length > 0 && after.findIndex((e) => e.you) >= this.through, leads: place === 1 && led !== who, late: this.left < 20 });
    }
    return out;
  }

  /** Your wave has been judged. */
  add(score: number) {
    if (this.over || !this.waves) return;
    this.riding = false; this.waves--; this.score(this.all[0], hundredths(clamp(Number.isFinite(score) ? score : 0, 0, 10)));
  }

  view(): HeatView {
    // Asked for in every picture, but it only changes with a new score.
    if (this.seen !== this.changed) {
      const rows = this.sorted(); this.seen = this.changed;
      this.rows = rows.map((e): Standing => ({
        name: e.name, cc: e.cc, you: e.you, best: falling(e.waves).slice(0, 2).map((v) => v / 100), waves: e.waves.length, total: totalOf(e.waves),
        need: e.waves.length && rows.indexOf(e) < this.through ? 0 : needed(e.waves, rows.filter((o) => o !== e).map((o) => o.waves), this.through),
      }));
    }
    return { round: ROUNDS[this.round] ?? 'Final', left: this.left, waves: this.waves, through: this.through, over: this.over, standings: this.rows };
  }
  /** Your place in this heat. */
  get place() { return this.sorted().findIndex((e) => e.you) + 1; }

  podium(): Podium {
    const place = this.place, outcome = place > this.through ? 'out' : this.round >= 2 ? 'won' : 'through';
    return { place, of: this.all.length, prize: outcome === 'through' ? 0 : prizeFor(ends(this.round, place)), outcome, standings: this.view().standings, news: [] };
  }

  private score(e: Entry, v: number) { e.waves.push(v); e.at = ++this.changed; }
  /** Equal in everything: the one who was there first stays ahead. */
  private sorted() { return [...this.all].sort((a, b) => ahead(a.waves, b.waves) || a.at - b.at); }
}
const totalOf = (waves: readonly number[]) => { const v = falling(waves); return ((v[0] ?? 0) + (v[1] ?? 0)) / 100; };

/** The rivals of a heat in the order in which it ends without you. */
const settled = (who: readonly Rival[], b: Break, round: number, seed: number, level: number) =>
  who.map((r, i) => ({ r, waves: plan(r, b, round, numberOf(seed, i), level).map((w) => w.score) })).sort((a, c) => ahead(a.waves, c.waves)).map((e) => e.r);

/** A whole contest: your way through it, and what becomes of everybody else meanwhile. */
export class Contest {
  /** Your places in the heats so far: with the seed they are all it takes to go on another day. */ readonly past: number[] = [];
  round = 0; heat!: Heat;
  /** Everybody whose contest is over, and the place. Yours is under ''. */ readonly places = new Map<string, number>();
  /** Null is you. */ private draw: (Rival | null)[][];

  /** field: the fifteen others. */
  constructor(readonly b: Break, readonly field: readonly Rival[], readonly seed: number, readonly level = 0, past: readonly number[] = []) {
    const order = [...field].sort((x, y) => y.skill - x.skill), used = new Set<Rival>();
    const pick = (from: number, to: number, k: number) => { const pool = order.slice(from, to).filter((r) => !used.has(r)), r = pool[Math.floor(hash(seed, k, 9) * pool.length)]; if (r) used.add(r); return r ?? null; };
    // One good surfer, one fair and one of the last are in your first heat. The others are spread evenly.
    const first = [null, pick(0, 8, 1), pick(8, 12, 2), pick(12, 15, 3)], rest = order.filter((r) => !used.has(r)), others: Rival[][] = [[], [], []];
    rest.forEach((r, i) => { const row = Math.floor(i / 3), k = i % 3; others[row % 2 ? 2 - k : k].push(r); });
    this.draw = [first, ...others]; this.begin();
    for (const place of past) { if (this.done || this.round >= 2 || place > THROUGH[this.round]) break; this.next(place); }
  }
  get done() { return this.places.has(''); }
  /** In the whole contest, once it is over for you. */
  get place() { return this.places.get('') ?? 0; }

  /** Your heat has ended with this place: on to the next round, or the rest of the contest runs without you. */
  next(place = this.heat.place) {
    if (this.done) return;
    this.past.push(place); this.close(place);
    while (this.done && this.draw.length) this.close(0);
    if (!this.done) this.begin();
  }

  private key(h: number) { return numberOf(this.seed, this.round, h); }
  private begin() { const h = this.draw.findIndex((d) => d.includes(null)); this.heat = new Heat(this.b, this.round, this.draw[h].filter((r) => r !== null), this.key(h), this.level); }
  /** Ends the round for everybody and draws the next one. */
  private close(mine: number) {
    const { round } = this, go = THROUGH[round], order = this.draw.map((d, h) => {
      const o: (Rival | null)[] = settled(d.filter((r) => r !== null), this.b, round, this.key(h), this.level); if (d.includes(null)) o.splice(mine - 1, 0, null); return o;
    });
    for (const o of order) o.forEach((r, i) => { if (round === 2 || i >= go) this.places.set(r?.name ?? '', ends(round, i + 1)); });
    // Winners meet the seconds of the heat next to theirs.
    this.draw = round === 2 ? [] : round === 1 ? [[order[0][0], order[1][1], order[1][0], order[0][1]]] : [[order[0][0], order[1][1], order[2][0], order[3][1]], [order[1][0], order[0][1], order[3][0], order[2][1]]];
    this.round = Math.min(2, round + 1);
  }
}

/** They take it easier at the first stops of a season. */
const WARMING = [-0.35, -0.1, 0.1, 0.2, 0.35];

/** As kept between two visits. */
export interface TourSaved { v: 1; season: number; stop: number; titles: number; you: number[]; them: Record<string, number[]>; /** A contest in the middle of which somebody has stopped: the places so far. */ open?: number[] }
const whole = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isPlace = (v: unknown): v is number => whole(v, 1, 16) && v in PRIZE;
const sum = (places: readonly number[]) => places.reduce((a, p) => a + prizeFor(p), 0);

/** The season: one contest at every break, in order, fifteen others, and a champion at the end. */
export class Tour {
  /** From 1. */ season = 1; /** The next contest, 5 once the season is over. */ stop = 0; /** Won so far. */ titles = 0;
  private you: number[] = []; private them = new Map<string, number[]>(); private open: number[] = [];

  constructor(private stops: readonly Break[], private rivals: readonly Rival[]) { this.clear(); }

  /** Is this break's contest the next one? After the last one the first of a new season is. */
  counts(id: BreakId) { return this.stops[this.stop >= this.stops.length ? 0 : this.stop]?.id === id; }
  /** How strong the rivals are: a little more at every stop, and from season to season, but not for ever. */
  get level() { return Math.min(0.75, (this.season - 1) * 0.15) + (WARMING[this.stop] ?? 0); }

  /** The contest at a break, if it is the next one: a new one, or the one that was left in the middle. After the last one this opens a new season. */
  enter(id: BreakId): Contest | null {
    if (!this.counts(id)) return null;
    if (this.stop >= this.stops.length) { this.season++; this.stop = 0; this.clear(); }
    return new Contest(this.stops[this.stop], inForm(this.rivals, this.season), numberOf(this.season, this.stop, 16), this.level, this.open);
  }
  /** One heat further. Kept, so that one can go on from there another day. */
  reached(id: BreakId, past: readonly number[]) { if (this.counts(id)) this.open = [...past]; }

  /** The contest is over, with a place from 1 to 16. Where the others came in is known from it; without that it is played out here. Returns what is new. */
  result(id: BreakId, place: number, others?: ReadonlyMap<string, number>): string[] {
    if (!this.counts(id) || this.stop >= this.stops.length) return [];
    const before = this.rank, had = this.stop > 0, mine = isPlace(place) ? place : 13; this.you.push(mine); this.open = [];
    const all = others ?? this.without(mine);
    for (const r of this.rivals) { const p = all.get(r.name); this.them.get(r.name)!.push(isPlace(p) ? p : 13); }
    this.stop++;
    const now = this.rank, rows = this.rows(), news = [`+${prizeFor(mine).toLocaleString('en')} ranking points`];
    if (this.stop < this.stops.length) {
      if (now === 1) news.push(had && before === 1 ? 'Still leading the world tour' : 'You lead the world tour!');
      else news.push(`${ordinal(now)} on the world tour, ${(rows[0].points - sum(this.you)).toLocaleString('en')} points behind ${rows[0].name}`);
    } else if (now === 1) { this.titles++; news.push(this.titles > 1 ? `World champion for the ${ordinal(this.titles)} time!` : 'World champion!'); }
    else news.push(`The season ends with ${rows[0].name} as the champion. You are ${ordinal(now)}.`);
    return news;
  }
  /** Your place in the ranking. */
  get rank() { return this.rows().findIndex((r) => r.you) + 1; }

  view(): TourView { return { season: this.season, stop: this.stop, rows: this.rows(), titles: this.titles }; }

  toJSON(): TourSaved { return { v: 1, season: this.season, stop: this.stop, titles: this.titles, you: [...this.you], them: Object.fromEntries(this.them), ...(this.open.length ? { open: [...this.open] } : {}) }; }
  /** Whatever was kept: what makes no sense is left out, and a season that cannot be read starts anew. Never throws. */
  static fromJSON(data: unknown, stops: readonly Break[], rivals: readonly Rival[]): Tour {
    const t = new Tour(stops, rivals); if (!data || typeof data !== 'object') return t;
    const d = data as Partial<TourSaved>;
    if (whole(d.titles, 0, 9999)) t.titles = d.titles;
    if (whole(d.season, 1, 9999)) t.season = Math.max(t.season, d.season);
    if (d.v !== 1 || !whole(d.stop, 0, stops.length) || !Array.isArray(d.you) || d.you.length !== d.stop || !d.you.every(isPlace)) return t;
    t.stop = d.stop; t.you = [...d.you]; const them = d.them && typeof d.them === 'object' ? d.them : {};
    // Somebody new among the rivals, or a row that is broken: they have been there, and went out early.
    for (const r of rivals) { const row: unknown = Object.hasOwn(them, r.name) ? them[r.name] : null; t.them.set(r.name, Array.from({ length: d.stop }, (_, i) => (Array.isArray(row) && isPlace(row[i]) ? row[i] : 13))); }
    if (Array.isArray(d.open) && d.open.length < 3 && d.stop < stops.length && d.open.every((p) => p === 1 || p === 2)) t.open = [...d.open];
    return t;
  }

  private clear() { this.you = []; this.open = []; this.them = new Map(this.rivals.map((r) => [r.name, []])); }
  private rows(): TourRow[] {
    const pad = (p: readonly number[]) => this.stops.map((_, i) => p[i] ?? null);
    const rows: TourRow[] = [{ name: 'You', cc: '', you: true, points: sum(this.you), places: pad(this.you) }, ...this.rivals.map((r) => { const p = this.them.get(r.name)!; return { name: r.name, cc: r.cc, you: false, points: sum(p), places: pad(p) }; })];
    // Equal points: the better single result counts, and before the first contest the list is as it stands.
    const best = (r: TourRow) => Math.min(...r.places.map((p) => p ?? 99));
    return rows.sort((a, b) => b.points - a.points || best(a) - best(b));
  }
  /** Plays a contest in which you come in at this place. */
  private without(place: number) {
    const c = new Contest(this.stops[this.stop], inForm(this.rivals, this.season), numberOf(this.season, this.stop, 16), this.level);
    // Through as the second, until the round in which this place is given out.
    const at = place >= 9 ? 0 : place >= 5 ? 1 : 2; for (let i = 0; i < at; i++) c.next(2);
    c.next(at === 2 ? place : place === 9 || place === 5 ? 3 : 4); return c.places;
  }
}
