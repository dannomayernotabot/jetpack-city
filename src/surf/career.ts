import { isAnywhere } from './anywhere';
import { BOARDS } from './boards';
import { BREAKS } from './breaks';
import { Contest, ordinal, prizeFor, ROUNDS, Tour, type TourSaved } from './contest';
import { RIVALS, type Rival } from './rivals';
import type { WaveCard } from './score';
import type { Board, BoardId, Break, BreakId, MenuView, Podium, Ridden } from './types';

// What stays from one visit to the next: goals and their stars, boards, records and the world tour. All of it on this device only.

type Ride = Ridden & Partial<WaveCard>;
export interface Goal {
  id: string; text: string; /** Done from here on. */ target: number;
  /** What a ride is worth to it. Absent: it is about the place in the contest. */ of?: (r: Ride) => number;
  /** The best so far in words. */ show: (v: number) => string;
}
/** Places are kept upside down, so that more is better everywhere. */
const placing = (place: number) => 17 - place;
const contest = (text: string, place: number): Omit<Goal, 'id'> => ({ text, target: placing(place), show: (v) => (v === 16 ? 'won' : ordinal(17 - v)) });

const sec = (v: number) => `${(Math.floor(v * 10 + 1e-6) / 10).toFixed(1)} s`, moves = (v: number) => `${v} ${v === 1 ? 'move' : 'moves'}`, mark = (v: number) => v.toFixed(2), metres = (v: number) => `${Math.floor(v)} m`;
const tubes = (r: Ride) => r.tricks.filter((t) => t.deed.kind === 'tube').map((t) => t.deed.amount), deepest = (r: Ride) => Math.max(0, ...tubes(r));
const jumps = (r: Ride) => r.tricks.filter((t) => t.deed.kind === 'air');
const multiplier = (r: Ride) => r.times ?? Math.max(1, ...r.tricks.map((t) => t.times));
/** Different moves, or the names of them if nobody has counted. */
const different = (r: Ride) => r.kinds ?? new Set(r.tricks.filter((t) => !['drop', 'bottom', 'kickout'].includes(t.deed.kind)).map((t) => t.name)).size;
const wins = contest('Win the contest', 1);

/** Five at every break, from the first wave to what takes weeks, each about what this wave is known for. */
export function goalsOf(b: Break): Goal[] {
  const far = Math.round((b.wave.length * 0.4) / 10) * 10, tall = Math.round(b.wave.height * (1 + b.wave.vary * 0.4));
  const list: Record<BreakId, Omit<Goal, 'id'>[]> = {
    snapper: [
      { text: 'Ride one wave for 15 seconds', target: 15, of: (r) => r.time, show: sec },
      { text: 'Link five moves', target: 5, of: (r) => r.longest, show: moves },
      { text: 'Jump a metre high and land it', target: 1, of: (r) => r.highest, show: (v) => `${(Math.floor(v * 10 + 1e-6) / 10).toFixed(1)} m` },
      { text: 'Land a 360', target: 360, of: (r) => Math.max(0, ...jumps(r).map((t) => Math.floor((Math.abs(t.deed.spin ?? 0) + 50) / 180) * 180)), show: (v) => `${v}°` },
      wins,
    ],
    jeffreys: [
      { text: `Ride ${far} m along the wave`, target: far, of: (r) => r.far, show: metres },
      { text: 'Four different moves on one wave', target: 4, of: different, show: moves },
      { text: 'Push the multiplier to ×5', target: 5, of: multiplier, show: (v) => `×${v}` },
      { text: 'Score 8.00', target: 8, of: (r) => r.score, show: mark },
      wins,
    ],
    pipeline: [
      { text: 'Get into a tube and out again', target: 0.5, of: (r) => deepest({ ...r, tricks: r.tricks.filter((t) => t.deed.clean > 0) }), show: sec },
      { text: 'Stay in one tube for 3 seconds', target: 3, of: deepest, show: sec },
      { text: 'A tube and a jump on the same wave', target: 2, of: (r) => +(deepest(r) >= 0.5) + +(jumps(r).length > 0), show: (v) => `${v} of 2` },
      { text: 'Make 25,000 points on one wave', target: 25000, of: (r) => r.points, show: (v) => Math.round(v).toLocaleString('en') },
      wins,
    ],
    teahupoo: [
      { text: 'Make the drop and ride out without falling', target: 1, of: (r) => +(!r.fell && r.time >= 6), show: () => 'made it' },
      { text: 'Take off late and make it', target: 70, of: (r) => Math.max(0, ...r.tricks.filter((t) => t.deed.kind === 'drop' && t.deed.clean > 0.5).map((t) => Math.round(t.deed.critical * 100))), show: (v) => (v >= 70 ? 'made it' : 'stand up later') },
      { text: 'Six seconds of tube on one wave', target: 6, of: (r) => tubes(r).reduce((a, v) => a + v, 0), show: sec },
      contest('Reach the final of the contest', 4),
      { text: 'Score 9.50', target: 9.5, of: (r) => r.score, show: mark },
    ],
    nazare: [
      { text: 'Stay on your feet for 12 seconds', target: 12, of: (r) => r.time, show: sec },
      { text: 'Reach 80 km/h', target: 80, of: (r) => r.top, show: (v) => `${Math.floor(v)} km/h` },
      { text: `Ride a wave of ${tall} m and do not fall`, target: tall, of: (r) => (r.fell || r.time < 8 ? 0 : (r.size ?? b.wave.height)), show: metres },
      { text: 'Three different moves, then out over the back', target: 3, of: (r) => (r.end ? r.end === 'kickout' : !r.fell && r.tricks.some((t) => t.deed.kind === 'kickout')) ? different(r) : 0, show: moves },
      wins,
    ],
  };
  return list[b.id].map((g, i) => ({ ...g, id: `${b.id}-${i + 1}` }));
}

/** How the sea is, in a few words: '3.6 m, clean'. heights are those of the waves that are on their way, if they are known. */
export function todayOf(b: Break, heights: readonly number[] = []): string {
  const { wave: w } = b, h = heights.length ? heights.reduce((a, v) => a + v, 0) / heights.length : w.height, big = h / w.height;
  const size = h >= 10 ? String(Math.round(h)) : h.toFixed(1).replace(/\.0$/, '');
  const mood = h >= 10 ? 'as tall as a house' : w.hollow > 0.75 ? 'hollow and heavy' : w.hollow > 0.5 ? 'clean and hollow' : w.steep > 0.6 ? 'clean and fast' : 'clean';
  return `${size} m, ${big > 1.12 ? `${mood}, a big day` : mood}`;
}

export interface Bests { /** The best wave. */ score: number; /** Seconds in one tube. */ tube: number; /** Metres. */ air: number; /** The longest ride, in seconds and in metres. */ time: number; far: number; points: number }
const none = (): Bests => ({ score: 0, tube: 0, air: 0, time: 0, far: 0, points: 0 });
/** What is kept. Anything in it may be missing or nonsense when it comes back. */
interface Saved { v: 1; rides: number; entered: number; board: BoardId; /** Goals that have been reached, and how near one has come to each. */ done: string[]; near: Record<string, number>; records: Partial<Record<BreakId, Bests>>; tour: unknown }
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'surf';
/** Of so many other beaches the best is kept: of those where one has been last. */
const BEACHES = 100;
/** How far somebody has come on the tour. */
const along = (t: TourSaved) => t.season * 100 + t.stop * 10 + (t.open?.length ?? 0);
const local = (): Store | null => { try { return localStorage; } catch { return null; } };
const figure = (v: unknown, most = 1e9) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, most) : 0);
const table = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** What there is to surf, on what and against whom. Tests bring their own. */
export interface World { breaks: readonly Break[]; boards: readonly Board[]; rivals: readonly Rival[] }

export class Career {
  readonly tour: Tour;
  /** Waves one has stood up on. */ rides = 0; private entered = 0; private chosen: BoardId; private done = new Set<string>(); private near = new Map<string, number>(); private records = new Map<BreakId, Bests>();
  private goals: Map<BreakId, Goal[]>; /** The contest that counts for the tour, while it is on. */ private counting: Contest | null = null;

  constructor(private store: Store | null = local(), private world: World = { breaks: BREAKS, boards: BOARDS, rivals: RIVALS }) {
    this.goals = new Map(world.breaks.map((b) => [b.id, goalsOf(b)])); const d = this.gather();
    this.tour = Tour.fromJSON(d.tour, world.breaks, world.rivals);
    const open = world.boards.filter((x) => x.stars <= this.stars); this.chosen = (open.find((x) => x.id === d.board) ?? open[0] ?? world.boards[0]).id;
  }

  /** One for every goal. */
  get stars() { return this.done.size; }
  get allStars() { return [...this.goals.values()].reduce((a, g) => a + g.length, 0); }
  /** Never stood on a board before. */
  get fresh() { return this.rides === 0; }
  get board(): Board { return this.world.boards.find((b) => b.id === this.chosen)!; }
  /** Takes a board, if it is open yet. */
  choose(id: BoardId): boolean {
    const b = this.world.boards.find((x) => x.id === id); if (!b || b.stars > this.stars) return false;
    this.chosen = id; this.write(); return true;
  }
  best(id: BreakId): Bests { return this.records.get(id) ?? none(); }

  menu(b: Break, today = todayOf(b)): MenuView {
    const { score, tube, air } = this.best(b.id);
    return {
      break: b, today, stars: this.stars, allStars: this.allStars, best: { score, tube, air }, tour: this.tour.view(), counts: this.tour.counts(b.id), fresh: this.fresh,
      goals: (this.goals.get(b.id) ?? []).map((g) => { const v = this.near.get(g.id); return { id: g.id, text: g.text, done: this.done.has(g.id), ...(v ? { best: g.show(v) } : {}) }; }),
      boards: this.world.boards.map((x) => ({ ...x, open: x.stars <= this.stars, chosen: x.id === this.chosen })),
    };
  }

  /** A wave is over, in a contest or not. Returns what there is to shout about: stars first, then boards, then records. */
  ridden(b: Break, r: Ridden): string[] {
    // Whoever has not got up yet still wants to be shown how.
    if (r.time > 2) this.rides++;
    const news = this.reach(b, (g) => (g.of ? g.of(r) : 0)), old = this.best(b.id), now: Bests = { score: r.score, tube: deepest(r), air: r.highest, time: r.time, far: r.far, points: r.points };
    // The very first one is no record, and neither is a hair more than last time.
    if (old.score && now.score > old.score) news.push(`Your best wave at ${b.name}: ${mark(now.score)}`);
    if (now.tube >= 1 && old.tube && now.tube > old.tube + 0.1) news.push(`Your longest tube here: ${sec(now.tube)}`);
    if (now.air >= 0.8 && old.air && now.air > old.air + 0.1) news.push(`Your highest jump here: ${now.air.toFixed(1)} m`);
    if (now.time >= 15 && old.time && now.time > old.time + 1) news.push(`Your longest ride here: ${Math.floor(now.time)} s`);
    const top = none(); for (const k of Object.keys(top) as (keyof Bests)[]) top[k] = Math.max(old[k], figure(now[k])); this.records.delete(b.id); this.records.set(b.id, top);
    this.write(); return news;
  }

  /** The contest at this break. If it is the next one of the tour it counts, and goes on where it was left. */
  contest(b: Break): Contest {
    this.counting = this.tour.enter(b.id);
    const c = this.counting ?? new Contest(b, this.world.rivals, 7001 + this.entered++ * 13); this.write(); return c;
  }
  /** contest.heat is over: what came of it. If it went well, contest.heat is the next one afterwards. */
  finish(c: Contest): Podium {
    const p = c.heat.podium(), counts = c === this.counting; c.next();
    if (!c.done) { if (counts) this.tour.reached(c.b.id, c.past); p.news.push(`${ROUNDS[c.round]} next, against ${c.heat.rivals.slice(0, -1).join(', ')} and ${c.heat.rivals.at(-1)}`); this.write(); return p; }
    p.prize = counts ? prizeFor(c.place) : 0; if (p.outcome === 'out' && c.place <= 4) p.title = `${['Second', 'Third', 'Fourth'][c.place - 2]} in the final`;
    p.news.push(p.outcome === 'won' ? `You win the ${c.b.contest}!` : `${ordinal(c.place)} of ${c.field.length + 1} in the contest`, ...this.reach(c.b, (g) => (g.of ? 0 : placing(c.place))));
    if (counts) { p.news.push(...this.tour.result(c.b.id, c.place, c.places)); this.counting = null; p.tour = this.tour.view(); }
    this.write(); return p;
  }

  /** Looks at the goals of a break again. */
  private reach(b: Break, value: (g: Goal) => number): string[] {
    const had = this.stars, news: string[] = [];
    for (const g of this.goals.get(b.id) ?? []) {
      const v = figure(value(g)); if (v > (this.near.get(g.id) ?? 0)) this.near.set(g.id, v);
      if (v >= g.target && !this.done.has(g.id)) { this.done.add(g.id); news.push(`New star: ${g.text}`); }
    }
    for (const x of this.world.boards) if (x.stars > had && x.stars <= this.stars) news.push(`New board: ${x.name}`);
    return news;
  }
  private read(): Partial<Record<keyof Saved, unknown>> { try { return table(JSON.parse(this.store?.getItem(KEY) ?? 'null')); } catch { return {}; } }
  /** Takes in what is kept. It only ever adds: another window may have been out there meanwhile. */
  private gather() {
    const d = this.read(), near = table(d.near), done: unknown[] = Array.isArray(d.done) ? d.done : [], records = table(d.records);
    this.rides = Math.max(this.rides, Math.floor(figure(d.rides))); this.entered = Math.max(this.entered, Math.floor(figure(d.entered)));
    // Only goals that there are today: with another list the old stars for those that have gone go too.
    for (const g of [...this.goals.values()].flat()) { if (done.includes(g.id)) this.done.add(g.id); const v = figure(near[g.id]); if (v > (this.near.get(g.id) ?? 0)) this.near.set(g.id, v); }
    for (const id of [...this.world.breaks.map((b) => b.id), ...(Object.keys(records).filter(isAnywhere).slice(-BEACHES) as string[] as BreakId[])]) {
      const r = table(records[id]), best = this.best(id); this.records.set(id, { score: Math.max(best.score, figure(r.score, 10)), tube: Math.max(best.tube, figure(r.tube)), air: Math.max(best.air, figure(r.air)), time: Math.max(best.time, figure(r.time)), far: Math.max(best.far, figure(r.far)), points: Math.max(best.points, figure(r.points)) });
    }
    return d;
  }
  private write() {
    const kept = Tour.fromJSON(this.gather().tour, this.world.breaks, this.world.rivals).toJSON(), mine = this.tour.toJSON();
    const d: Saved = { v: 1, rides: this.rides, entered: this.entered, board: this.chosen, done: [...this.done], near: Object.fromEntries(this.near), records: Object.fromEntries(this.records), tour: along(kept) > along(mine) ? kept : mine };
    try { this.store?.setItem(KEY, JSON.stringify(d)); } catch { /* full, or not allowed here */ }
  }
}
