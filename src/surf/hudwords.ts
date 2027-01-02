import type { Board, HeatView, LiveView, Ridden, SectionKind, Standing, TourView } from './types';

// Words, figures and shapes for the screen. Nothing here needs a browser.

/** 4:05. Goes up to the next second, so that 0:00 is really the end. */
export const clock = (s: number) => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
export const marks = (n: number) => n.toFixed(2);
/** 12,480. By hand, since this runs while the points fly. */
export const many = (n: number) => String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+$)/g, ',');
export const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
export const factor = (n: number) => `×${Number.isInteger(Math.round(n * 10) / 10) ? Math.round(n) : n.toFixed(1)}`;
export const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** Sentences are joined with a full stop, whoever wrote them. */
export const said = (...parts: string[]) => parts.filter(Boolean).map((p) => p.replace(/[.\s]+$/, '')).join('. ') + '.';

export const GRABS = { none: '', indy: 'Indy', mute: 'Mute', method: 'Method', stalefish: 'Stalefish' } as const;
/** From 1 to 5. */
export const DANGERS = ['Friendly', 'Lively', 'Serious', 'Heavy', 'Monstrous'];

const last = (v: HeatView) => /^(the )?final/i.test(v.round);
/** Where you stand, from 1, or 0 if you are not in it. */
export const placed = (rows: Standing[]) => rows.findIndex((r) => r.you) + 1;
/** What you have to do in this heat. */
export function needs(v: HeatView): string {
  const me = v.standings.find((r) => r.you);
  if (!me) return '';
  const final = last(v);
  if (!me.total) return 'Your best two waves count';
  if (me.need === 0) return final ? 'You are in the lead' : 'That takes you through';
  if (!v.waves) return 'Out of reach now';
  if (me.need === null) return v.waves > 1 ? 'You need two good waves' : 'Out of reach now';
  return `You need ${marks(me.need)}${final ? ' to win' : ''}`;
}
/** Under the score of a wave: where that leaves you. */
export function stands(v: HeatView): string {
  const at = placed(v.standings);
  return at ? `You are ${nth(at)} of ${v.standings.length}. ${needs(v)}.` : '';
}

/** The highest and the lowest do not count. Of several that are equal only one goes. */
export function struck(judges: readonly number[]): boolean[] {
  if (judges.length < 4) return judges.map(() => false);
  const high = judges.indexOf(Math.max(...judges)), low = judges.lastIndexOf(Math.min(...judges));
  return judges.map((_, i) => i === high || i === low);
}
export function headline(r: Pick<Ridden, 'score' | 'fell'>): string {
  const s = r.score;
  if (s >= 9.995) return 'A perfect ten';
  if (s >= 9) return 'Out of this world';
  if (s >= 8) return 'Excellent wave';
  if (s >= 6.5) return 'Very good wave';
  if (s >= 5) return 'Good wave';
  if (s >= 3) return r.fell ? 'Good while it lasted' : 'A fair wave';
  if (s >= 1.5) return r.fell ? 'The sea won that one' : 'A start';
  return r.fell ? 'Washed away' : 'Just a taste';
}

/** The chain never takes more than about this many letters. What does not fit any more is counted. */
export function linked(chain: readonly string[], room: number): { more: number; shown: string[] } {
  let from = chain.length, used = 0;
  while (from > 0) { used += chain[from - 1].length + 3; if (used > room && from < chain.length) break; from--; }
  return { more: from, shown: chain.slice(from) };
}

/** How the strip shows each kind of section: its name, its colour, and how high it stands there. */
export const LOOKS: Record<SectionKind, { name: string; colour: string; high: number }> = {
  fat: { name: 'Soft', colour: '#56758b', high: 0.58 },
  wall: { name: 'Wall', colour: '#1673ad', high: 0.72 },
  barrel: { name: 'Tube', colour: '#0b7f78', high: 0.9 },
  ramp: { name: 'Ramp', colour: '#f2a316', high: 1 },
  closeout: { name: 'End', colour: '#c23a26', high: 1 },
};
export interface Piece { kind: SectionKind; /** Shares of the strip, 0 where it begins behind you, 1 as far as one can see. */ from: number; to: number }
/** Cuts the wave ahead to what the strip has room for. back and reach: metres behind and in front of you. */
export function strip(ahead: LiveView['ahead'], back: number, reach: number): Piece[] {
  const at = (m: number) => Math.min(Math.max((m + back) / (back + reach), 0), 1), out: Piece[] = [];
  for (const a of ahead) { const from = at(a.from), to = at(a.to); if (to > from) out.push({ kind: a.kind, from, to }); }
  return out;
}

/** Where the tour goes on. After the last contest the first one of a new season is next. */
export const nextStop = <T>(t: Pick<TourView, 'stop'>, stops: readonly T[]): T => stops[t.stop % stops.length];

type Point = [along: number, half: number];
const PLANS: Record<Board['id'], { rail: Point[]; /** How far a swallow tail is cut in. */ notch?: number }> = {
  shortboard: { rail: [[0, 0], [0.07, 0.3], [0.18, 0.63], [0.34, 0.9], [0.52, 1], [0.7, 0.95], [0.86, 0.76], [0.96, 0.52], [1, 0.34]] },
  fish: { rail: [[0, 0], [0.05, 0.42], [0.15, 0.76], [0.32, 0.96], [0.48, 1], [0.68, 0.95], [0.86, 0.82], [0.96, 0.7], [1, 0.62]], notch: 0.1 },
  longboard: { rail: [[0, 0], [0.006, 0.28], [0.03, 0.56], [0.1, 0.8], [0.26, 0.96], [0.48, 1], [0.72, 0.94], [0.9, 0.74], [0.98, 0.52], [1, 0.36]] },
  stepup: { rail: [[0, 0], [0.07, 0.27], [0.19, 0.6], [0.36, 0.9], [0.52, 1], [0.7, 0.91], [0.86, 0.65], [0.96, 0.34], [1, 0]] },
  gun: { rail: [[0, 0], [0.07, 0.24], [0.21, 0.6], [0.4, 0.94], [0.52, 1], [0.68, 0.87], [0.84, 0.55], [0.95, 0.24], [1, 0]] },
};
/** A board from above, nose up, its middle line at x 0, as the path of an SVG. Metres times scale. */
export function outline(b: Pick<Board, 'id' | 'long' | 'wide'>, scale: number, wider = 1): string {
  const plan = PLANS[b.id], h = b.long * scale, w = (b.wide * scale * wider) / 2, f = (n: number) => String(Math.round(n * 100) / 100);
  const side = (k: number) => plan.rail.map(([a, r]): Point => [r * w * k, a * h]), right = side(1), left = side(-1).reverse();
  // A curve through all the points: each handle follows its neighbours.
  const curve = (p: Point[]) => p.slice(1).map((to, i) => {
    const from = p[i], before = p[i - 1] ?? from, after = p[i + 2] ?? to;
    return `C${f(from[0] + (to[0] - before[0]) / 6)} ${f(from[1] + (to[1] - before[1]) / 6)} ${f(to[0] - (after[0] - from[0]) / 6)} ${f(to[1] - (after[1] - from[1]) / 6)} ${f(to[0])} ${f(to[1])}`;
  }).join('');
  const tail = plan.notch ? `L0 ${f(h * (1 - plan.notch))}` : '';
  return `M0 0${curve(right)}${tail}L${f(left[0][0])} ${f(left[0][1])}${curve(left)}Z`;
}

export interface Box { left: number; top: number; right: number; bottom: number }
/** Which box the arrow key leads to: the next one that way, and rather one in the same line. -1 if there is none. */
export function towards(from: Box, all: readonly Box[], way: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): number {
  const flat = way === 'ArrowLeft' || way === 'ArrowRight', sign = way === 'ArrowRight' || way === 'ArrowDown' ? 1 : -1;
  const mid = (b: Box): Point => [(b.left + b.right) / 2, (b.top + b.bottom) / 2], [x, y] = mid(from);
  let best = -1, least = Infinity;
  all.forEach((b, i) => {
    const [bx, by] = mid(b), on = (flat ? bx - x : by - y) * sign;
    if (on < 4) return;
    // How far the two are apart across the way, 0 as long as they overlap.
    const off = flat ? Math.max(b.top - from.bottom, from.top - b.bottom, 0) : Math.max(b.left - from.right, from.left - b.right, 0);
    const far = on + off * 3 + Math.abs(flat ? by - y : bx - x) * 0.2;
    if (far < least) { least = far; best = i; }
  });
  return best;
}
/** What stands in [brackets] is a key. */
export const keyed = (text: string) => text.split(/\[(.+?)\]/).map((words, i) => ({ words, key: i % 2 === 1 })).filter((p) => p.words);
