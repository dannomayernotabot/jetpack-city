import { expect, it } from 'vitest';
import { clamp, hash } from '../src/shared/geo';
import { BOARDS as REAL } from '../src/surf/boards';
import { BREAKS } from '../src/surf/breaks';
import { RIVALS } from '../src/surf/rivals';
import { ahead, Contest, Heat, HEAT, needed, ordinal, plan, prizeFor, Tour, WAVES } from '../src/surf/contest';
import { Career, goalsOf, todayOf, type World } from '../src/surf/career';
import type { Board, Break, BreakId, Deed, Marked, Ridden } from '../src/surf/types';

const spot = (id: BreakId) => ({ id, name: id, contest: `${id} cup`, wave: { height: id === 'nazare' ? 16 : 3, vary: 0.2, length: 400, hollow: 0.6, steep: 0.5 } }) as Break;
const STOPS: Break[] = (['snapper', 'jeffreys', 'pipeline', 'teahupoo', 'nazare'] as const).map(spot);

/** Somebody whose good waves get about this score: some are better, some worse, and now and then one goes wrong. */
function scores(level: number, seed: number) { let k = 0; const r = () => hash(seed, k++, 3); return () => { const v = level + ((r() + r() + r()) / 1.5 - 1) * 1.9; return clamp(r() < 0.18 ? v * 0.45 : v, 0, 10); }; }
/** Surfs a heat to its end: waits, rides, waits. */
function heat(h: Heat, next: () => number, seed = 1) {
  let t = 0; const r = (k: number) => hash(seed, k, 8), log: { lead: boolean; safe: boolean; left: number }[] = [];
  while (!h.over) {
    const wait = 10 + 8 * r(t++); for (let i = 0; i < wait && !h.over; i++) h.step(1);
    if (h.over || !h.waves) continue;
    h.riding = true; for (let i = 0; i < 14 + 14 * r(t); i++) h.step(1); h.add(next());
    const v = h.view().standings, i = v.findIndex((s) => s.you); log.push({ lead: i === 0, safe: i < h.through, left: h.left });
  }
  return log;
}
function contest(b: Break, level: number, seed: number, season = 0) { const c = new Contest(b, RIVALS, seed, season), next = scores(level, seed * 13 + 5); let k = 0; while (!c.done) { heat(c.heat, next, seed + k++); c.next(); } return c.place; }

// The counting

it('puts the better two waves in front, then the best one, then the next', () => {
  const order = (...all: number[][]) => [...all].sort(ahead);
  expect(order([5, 5], [9, 0.5], [6, 5])).toEqual([[6, 5], [5, 5], [9, 0.5]]); expect(order([6, 6, 1], [4, 8])).toEqual([[4, 8], [6, 6, 1]]); expect(order([7, 5], [5, 3, 7], [5, 4, 7])).toEqual([[5, 4, 7], [5, 3, 7], [7, 5]]);
  expect(ahead([3, 7, 5], [7, 5, 3])).toBe(0); expect(ahead([0.1, 0.2], [0.3])).toBeGreaterThan(0);
});

it('says exactly which score is needed', () => {
  // 15.50 is the second place. With an 8.00 in hand that takes a 7.51, or a 7.50 if the 8.00 is better than their best.
  expect(needed([8, 2], [[9, 9], [8, 7.5, 5], [1]], 2)).toBe(7.51); expect(needed([8, 2], [[9, 9], [7.75, 7.75], [1]], 2)).toBe(7.5);
  expect(needed([6], [[9, 9], [8, 7.5]], 2)).toBe(9.5); expect(needed([5, 5], [[9, 9], [8, 7.5]], 2)).toBeNull(); expect(needed([], [[5], [3, 1.43]], 2)).toBe(4.43);
  expect(needed([9, 9], [[5], [3]], 2)).toBe(0); expect(needed([1], [[], []], 2)).toBe(0); expect(needed([], [[], []], 2)).toBeNull();
  // Whatever the waves: this score is enough, and a hundredth less is not.
  let k = 0; const r = () => Math.round(hash(k++, 1) * (k % 3 ? 1000 : 20)) / (k % 3 ? 100 : 2), some = (n: number) => Array.from({ length: n }, r);
  for (let i = 0; i < 500; i++) {
    const mine = some(i % 4), others = [some(1 + (i % 3)), some(2), some(3)], through = 1 + (i % 2), x = needed(mine, others, through), inside = (extra: number[]) => others.filter((o) => ahead(o, [...mine, ...extra]) <= 0).length < through;
    if (x === 0) expect(inside([])).toBe(true); else if (x === null) expect(inside([10])).toBe(false); else { expect(inside([x])).toBe(true); expect(x < 0.02 || !inside([Math.round(x * 100 - 1) / 100])).toBe(true); }
  }
});

it('runs a heat: a clock, six waves, rivals who come in live, and the horn', () => {
  const h = new Heat(STOPS[2], 0, RIVALS.slice(4, 7), 5); expect(h.view()).toMatchObject({ round: 'Round 1', left: HEAT, waves: WAVES, through: 2, over: false }); expect(h.view().standings).toHaveLength(4); expect(h.view().standings.every((s) => s.need === null)).toBe(true);
  const seen: string[] = []; let scored = 0;
  for (let i = 0; i < 100; i++) for (const r of h.step(1)) {
    scored++; seen.push(r.name); const rows = h.view().standings, row = rows.find((s) => s.name === r.name)!; expect(rows.indexOf(row) + 1).toBe(r.place); expect(row.total).toBe(r.total); expect(r.counted).toBe(row.best.includes(r.score));
  }
  expect(scored).toBeGreaterThan(3); expect(new Set(seen).size).toBeGreaterThan(1); expect(h.left).toBe(HEAT - 100);
  h.add(6.5); h.add(7.43); h.add(3); let you = h.view().standings.find((s) => s.you)!; expect(you).toMatchObject({ best: [7.43, 6.5], waves: 3, total: 13.93 }); expect(h.view().waves).toBe(3);
  // A wave taken before the horn counts after it; nothing else does.
  h.riding = true; for (let i = 0; i < 130; i++) h.step(1); expect(h.view().left).toBe(0); expect(h.over).toBe(false); h.add(9); expect(h.over).toBe(true); h.add(10);
  you = h.view().standings.find((s) => s.you)!; expect(you).toMatchObject({ best: [9, 7.43], waves: 4 }); expect(h.step(1)).toEqual([]);
  const p = h.podium(); expect(p.of).toBe(4); expect(p.standings[p.place - 1].you).toBe(true); expect(p.outcome).toBe(p.place < 3 ? 'through' : 'out');
});

it('takes six waves at most, makes a broken score harmless and does not let anybody wait for the horn', () => {
  const h = new Heat(STOPS[0], 1, RIVALS.slice(0, 3), 9); for (const s of [5, NaN, -3, 44, 2, 1]) h.add(s); expect(h.view().standings.find((s) => s.you)).toMatchObject({ waves: 6, best: [10, 5] }); h.add(9); expect(h.waves).toBe(0);
  let t = 0; while (!h.over) { h.step(1); t++; } expect(t).toBeLessThan(25); expect(h.view().standings.filter((s) => !s.you).every((s) => s.waves >= 4)).toBe(true);
});

it('lets the rivals surf the same waves however often one looks, and keeps it open to the end', () => {
  expect(plan(RIVALS[3], STOPS[1], 1, 77)).toEqual(plan(RIVALS[3], STOPS[1], 1, 77)); expect(plan(RIVALS[3], STOPS[1], 1, 78)).not.toEqual(plan(RIVALS[3], STOPS[1], 1, 77));
  let late = 0, lead = 0; const n = 300;
  for (let s = 0; s < n; s++) {
    const h = new Heat(STOPS[s % 5], s % 3, [RIVALS[s % 5], RIVALS[6 + (s % 4)], RIVALS[10 + (s % 5)]], s); let first = '', horn = false;
    while (!h.over) for (const r of h.step(1)) { horn ||= r.late; if (r.leads) { if (first && first !== r.name) lead++; first = r.name; } expect(r.score).toBeGreaterThan(0); expect(r.score).toBeLessThan(10); }
    late += +horn;
  }
  expect(late / n).toBeGreaterThan(0.8); expect(lead / n).toBeGreaterThan(1.5);
  // Everybody is at their best where they like it most, the better ones are better, and later rounds are harder.
  const mean = (r: (typeof RIVALS)[number], b: BreakId, round = 0) => { let t = 0; for (let s = 0; s < 200; s++) { const w = plan(r, spot(b), round, s).map((x) => x.score).sort((a, c) => c - a); t += w[0] + w[1]; } return t / 200; };
  expect(mean(RIVALS[0], 'teahupoo')).toBeGreaterThan(mean(RIVALS[0], 'snapper')); expect(mean(RIVALS[0], 'snapper')).toBeGreaterThan(mean(RIVALS[14], 'snapper') + 2); expect(mean(RIVALS[5], 'snapper', 2)).toBeGreaterThan(mean(RIVALS[5], 'snapper'));
});

it('takes sixteen through three rounds to one winner', () => {
  for (let seed = 0; seed < 60; seed++) {
    const c = new Contest(STOPS[seed % 5], RIVALS, seed), past: number[] = []; expect(c.heat.rivals).toHaveLength(3);
    while (!c.done) { const again = new Contest(c.b, RIVALS, seed, 0, past); expect(again.round).toBe(c.round); expect(again.heat.view()).toEqual(c.heat.view()); const place = 1 + Math.floor(hash(seed, c.round, 2) * 3); past.push(place); c.next(place); }
    expect(c.places.size).toBe(16); expect([...c.places.values()].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 5, 7, 7, 9, 9, 9, 9, 13, 13, 13, 13]); expect(c.past).toEqual(past);
  }
  // Two in a row, and the last heat is the final.
  const c = new Contest(STOPS[0], RIVALS, 3); c.next(2); c.next(1); expect(c.heat.view()).toMatchObject({ round: 'Final', through: 1 }); c.next(1); expect(c.place).toBe(1); expect(c.heat.podium().of).toBe(4);
  expect([1, 2, 3, 4, 5, 7, 9, 13].map(prizeFor)).toEqual([10000, 7600, 6000, 4800, 3500, 2700, 1600, 900]); expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
});

it('is fair: whoever surfs fours gets out of round 1 half of the time, sixes always do, sevens and eights reach finals, more than that wins', () => {
  const n = 260, run = (level: number, season = 0) => { const p = Array.from({ length: n }, (_, i) => contest(STOPS[i % 5], level, i, season)), share = (m: number) => p.filter((x) => x <= m).length / n; return { on: share(7), final: share(4), win: share(1) }; };
  const two = run(2), four = run(4), six = run(6), seven = run(7.5), nine = run(8.7); expect(two.on).toBeLessThan(0.1); expect(four.on).toBeGreaterThan(0.35); expect(four.on).toBeLessThan(0.7); expect(four.final).toBeLessThan(0.05);
  expect(six.on).toBeGreaterThan(0.9); expect(six.final).toBeLessThan(0.35); expect(six.win).toBeLessThan(0.05);
  expect(seven.final).toBeGreaterThan(0.6); expect(seven.win).toBeGreaterThan(0.05); expect(seven.win).toBeLessThan(0.35); expect(nine.win).toBeGreaterThan(0.5); expect(nine.win).toBeLessThan(0.9);
  // Some seasons later it takes more.
  expect(run(7.5, 0.75).final).toBeLessThan(seven.final - 0.15);
});

// The tour

it('has a season of five contests, a ranking and a champion, and then a harder season', () => {
  const t = new Tour(STOPS, RIVALS); expect(t.view()).toMatchObject({ season: 1, stop: 0, titles: 0 }); expect(t.view().rows).toHaveLength(16); expect(t.counts('snapper')).toBe(true); expect(t.counts('pipeline')).toBe(false); expect(t.enter('pipeline')).toBeNull();
  const places = [1, 2, 5, 1, 1], before = t.level;
  places.forEach((place, i) => {
    const news = t.result(STOPS[i].id, place); expect(news[0]).toContain('ranking points'); const v = t.view(), you = v.rows.find((r) => r.you)!;
    expect(v.stop).toBe(i + 1); expect(you.points).toBe(places.slice(0, i + 1).reduce((a, p) => a + prizeFor(p), 0)); expect(you.places).toEqual([0, 1, 2, 3, 4].map((k) => (k <= i ? places[k] : null)));
    // Every place is given out once.
    expect(v.rows.map((r) => r.places[i]).sort((a, b) => a! - b!)).toEqual([1, 2, 3, 4, 5, 5, 7, 7, 9, 9, 9, 9, 13, 13, 13, 13]); for (let k = 1; k < 16; k++) expect(v.rows[k].points).toBeLessThanOrEqual(v.rows[k - 1].points);
    if (i === 4) expect(news.at(-1)).toBe('World champion!');
  });
  expect(t.view()).toMatchObject({ season: 1, stop: 5, titles: 1 }); expect(t.result('snapper', 1)).toEqual([]); expect(t.counts('snapper')).toBe(true);
  expect(t.enter('snapper')).toBeInstanceOf(Contest); expect(t.view()).toMatchObject({ season: 2, stop: 0, titles: 1 }); expect(t.view().rows.every((r) => r.points === 0)).toBe(true); expect(t.level).toBeGreaterThan(before);
});

it('crowns somebody else if you do not win, and it is not always the same one', () => {
  const champions = new Set<string>(), t = new Tour(STOPS, RIVALS);
  for (let s = 0; s < 12; s++) { t.enter('snapper'); let last: string[] = []; for (const b of STOPS) last = t.result(b.id, 9); const top = t.view().rows[0]; champions.add(top.name); expect(last.at(-1)).toContain(top.name); expect(top.points).toBeGreaterThan(20000); }
  expect(champions.size).toBeGreaterThan(2); expect(t.view().titles).toBe(0); expect(t.view().season).toBe(12);
});

it('has rivals who are better in one year than in another', () => {
  // Thirty seasons, and you go out early in all of them. The best of them wins most, but by no means most of the time.
  const won = new Map<string, number>(), t = new Tour(STOPS, RIVALS); for (let s = 0; s < 30; s++) { t.enter('snapper'); for (const b of STOPS) t.result(b.id, 13); const { name } = t.view().rows[0]; won.set(name, (won.get(name) ?? 0) + 1); }
  expect(Math.max(...won.values())).toBeLessThan(15); expect(won.size).toBeGreaterThan(4);
});

it('can be left and taken up again, in the middle of a season and of a contest', () => {
  const t = new Tour(STOPS, RIVALS); t.result('snapper', 2); const c = t.enter('jeffreys')!; c.next(1); t.reached('jeffreys', c.past);
  const back = Tour.fromJSON(JSON.parse(JSON.stringify(t)), STOPS, RIVALS), d = back.enter('jeffreys')!; expect(back.view()).toEqual(t.view()); expect(d.round).toBe(1); expect(d.heat.view()).toEqual(c.heat.view()); expect(d.heat.seed).toBe(c.heat.seed);
  expect(back.result('jeffreys', 1)).toHaveLength(2); expect(back.enter('pipeline')!.round).toBe(0);
});

it('makes the best of whatever has been kept', () => {
  const good = new Tour(STOPS, RIVALS); good.result('snapper', 1); good.result('jeffreys', 3); const j = JSON.parse(JSON.stringify(good)), from = (d: unknown) => Tour.fromJSON(d, STOPS, RIVALS).view(), fresh = { season: 1, stop: 0, titles: 0 };
  for (const d of [null, 7, 'x', [], {}, { v: 1 }, { ...j, stop: 99 }, { ...j, stop: 1 }, { ...j, you: [1, 6] }, { ...j, you: 'no' }, { ...j, season: -1, v: 2 }]) expect(from(d)).toMatchObject(fresh);
  // Titles stay, whatever happens to the season. A rival who is new or whose row is broken has gone out early.
  expect(from({ ...j, titles: 3, season: 4, you: null })).toMatchObject({ titles: 3, season: 4, stop: 0 }); const odd = from({ ...j, them: { ...j.them, [RIVALS[0].name]: [1, 'x'], [RIVALS[1].name]: null } });
  expect(odd.stop).toBe(2); expect(odd.rows.find((r) => r.name === RIVALS[0].name)!.places.slice(0, 2)).toEqual([1, 13]); expect(odd.rows.find((r) => r.name === RIVALS[1].name)!.places.slice(0, 2)).toEqual([13, 13]); expect(from({ ...j, them: 5, open: [3, 1] })).toMatchObject({ stop: 2 });
});

// What stays

const BOARDS = ([['shortboard', 0], ['fish', 3], ['longboard', 6], ['stepup', 10], ['gun', 15]] as const).map(([id, stars]) => ({ id, name: id, stars }) as Board);
const WORLD: World = { breaks: STOPS, boards: BOARDS, rivals: RIVALS };
const box = (start?: string) => { const kept = new Map<string, string>(start === undefined ? [] : [['surf', start]]); return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }; };
const trick = (d: Partial<Deed>, name = 'x'): Marked => ({ deed: { kind: 'snap', at: 0, speed: 0.7, amount: 1, critical: 0.5, clean: 0.8, section: 'wall', ...d }, name, points: 100, times: 1, wow: 0 });
const ride = (o: Partial<Ridden> = {}): Ridden => ({ score: 3, judges: [3, 3, 3, 3, 3], points: 500, best: null, tricks: [], longest: 1, tubed: 0, time: 8, fell: false, far: 60, top: 40, highest: 0, ...o });

it('has five different goals at every break, a star for each', () => {
  for (const b of STOPS) { const g = goalsOf(b); expect(g).toHaveLength(5); expect(new Set(g.map((x) => x.text)).size).toBe(5); expect(new Set(g.map((x) => x.id)).size).toBe(5); expect(g.some((x) => !x.of)).toBe(true); for (const x of g) { expect(x.target).toBeGreaterThan(0); expect(x.text.length).toBeLessThan(46); } }
  const c = new Career(box(), WORLD), v = c.menu(STOPS[0], 'x'); expect(v).toMatchObject({ stars: 0, allStars: 25, fresh: true, counts: true, today: 'x' }); expect(v.goals.every((g) => !g.done && g.best === undefined)).toBe(true); expect(c.menu(STOPS[1]).counts).toBe(false);
});

it('gives stars, says how near one is, opens boards and keeps records', () => {
  const s = box(), c = new Career(s, WORLD), [bank, , pipe, , canyon] = STOPS;
  expect(c.ridden(bank, ride({ time: 9.4 }))).toEqual([]); expect(c.menu(bank).goals[0]).toMatchObject({ done: false, best: '9.4 s' }); expect(c.menu(bank).fresh).toBe(false);
  expect(c.ridden(bank, ride({ time: 16, longest: 5, score: 5.5 }))).toEqual(['New star: Ride one wave for 15 seconds', 'New star: Link five moves', `Your best wave at ${bank.name}: 5.50`, 'Your longest ride here: 16 s']); expect(c.board.id).toBe('shortboard'); expect(c.choose('fish')).toBe(false);
  expect(c.ridden(pipe, ride({ tricks: [trick({ kind: 'tube', amount: 3.1 }), trick({ kind: 'air', amount: 1.3 })], highest: 1.3 }))).toEqual([...[0, 1, 2].map((i) => `New star: ${goalsOf(pipe)[i].text}`), 'New board: fish']);
  expect(c.stars).toBe(5); expect(c.choose('fish')).toBe(true); expect(c.menu(pipe).boards.map((b) => [b.open, b.chosen])).toEqual([[true, false], [true, true], [false, false], [false, false], [false, false]]); expect(c.menu(pipe).best).toEqual({ score: 3, tube: 3.1, air: 1.3 });
  // Not twice for the same.
  expect(c.ridden(pipe, ride({ tricks: [trick({ kind: 'tube', amount: 3.05 })] }))).toEqual([]);
  const tall = goalsOf(canyon)[2].target; c.ridden(canyon, { ...ride({ time: 14, fell: true }), size: tall + 1 } as Ridden); expect(c.menu(canyon).goals[2].done).toBe(false); c.ridden(canyon, { ...ride({ time: 14 }), size: tall + 1 } as Ridden); expect(c.menu(canyon).goals[2].done).toBe(true);
  // Another day.
  const d = new Career(s, WORLD); expect(d.menu(pipe)).toEqual(c.menu(pipe)); expect(d.board.id).toBe('fish'); expect(d.fresh).toBe(false);
});

it('keeps the best of other beaches too, and takes in what another window has kept meanwhile', () => {
  const at = { ...STOPS[0], id: 'at:somewhere:-23:-43' as BreakId }, s = box(), once = new Career(s, WORLD); once.ridden(at, ride({ score: 9.73, time: 21 })); const again = new Career(s, WORLD); expect(again.best(at.id)).toMatchObject({ score: 9.73, time: 21 }); again.choose('shortboard'); expect(new Career(s, WORLD).best(at.id).score).toBe(9.73);
  // Two windows: what is won in one of them is not taken away by the other.
  const a = new Career(s, WORLD), b = new Career(s, WORLD); b.ridden(STOPS[0], ride({ time: 16, longest: 5, score: 7 })); const c = b.contest(STOPS[0]); for (let i = 0; i < 3; i++) { c.heat.add(10); c.heat.add(10); c.heat.step(999); b.finish(c); }
  const had = new Career(s, WORLD), stop = had.tour.view(); expect(had.stars).toBe(3); expect(stop.stop).toBe(1); expect(a.stars).toBe(0); a.choose('shortboard'); a.ridden(STOPS[0], ride({ score: 2 })); const now = new Career(s, WORLD); expect(now.stars).toBe(3); expect(now.best(STOPS[0].id).score).toBe(7); expect(now.rides).toBeGreaterThanOrEqual(had.rides); expect(now.tour.view()).toEqual(stop);
  // Not without an end.
  for (let i = 0; i < 300; i++) a.ridden({ ...at, id: `at:beach-${i}:0:0` as BreakId }, ride()); a.ridden(at, ride()); new Career(s, WORLD).choose('shortboard'); const kept = Object.keys(JSON.parse(s.kept.get('surf')!).records); expect(kept.length).toBeLessThan(120); expect(kept).toContain(at.id); expect(kept).toContain(STOPS[0].id);
});
it('runs contests for the tour and for their own sake', () => {
  const s = box(), c = new Career(s, WORLD), [bank, bay] = STOPS; let t = c.contest(bank); const best = () => 9.9;
  heat(t.heat, best); const first = c.finish(t); expect(first.outcome).toBe('through'); expect(first.news[0]).toMatch(/^Semi-final next, against .+, .+ and .+$/); expect(first.prize).toBe(0);
  // The page is closed and opened again: the semi-final is still to come.
  const again = new Career(s, WORLD); t = again.contest(bank); expect(t.round).toBe(1); heat(t.heat, best); again.finish(t); heat(t.heat, best); const p = again.finish(t);
  expect(p).toMatchObject({ outcome: 'won', place: 1, prize: 10000 }); expect(p.tour?.stop).toBe(1); expect(p.news).toContain('You win the snapper cup!'); expect(p.news).toContain('New star: Win the contest'); expect(p.news).toContain('You lead the world tour!'); expect(again.menu(bay).counts).toBe(true);
  // The same break again is for fun, and the heats are others.
  const f = again.contest(bank); expect(f.round).toBe(0); heat(f.heat, () => 0.5); const q = again.finish(f); expect(q).toMatchObject({ outcome: 'out', prize: 0 }); expect(q.tour).toBeUndefined(); expect(q.title).toBeUndefined(); expect(q.news).toHaveLength(1); expect(again.tour.view().stop).toBe(1); expect(again.contest(bank).seed).not.toBe(f.seed);
  expect(again.menu(bank).goals[4]).toMatchObject({ done: true, best: 'won' });
  // Beaten in the final is not simply out.
  const g = again.contest(bank); heat(g.heat, best); again.finish(g); heat(g.heat, best); again.finish(g); expect(g.round).toBe(2); heat(g.heat, () => 0.5); const last = again.finish(g);
  expect(last.outcome).toBe('out'); expect(last.place).toBeLessThan(5); expect(last.title).toMatch(/^(Second|Third|Fourth) in the final$/);
});

it('never fails because of what is kept, or because nothing can be', () => {
  const angry = { getItem: (): string => { throw new Error('no'); }, setItem: () => { throw new Error('full'); } };
  for (const store of [null, undefined, angry]) { const c = new Career(store, WORLD); c.ridden(STOPS[0], ride({ time: 20 })); c.choose('shortboard'); c.contest(STOPS[0]); expect(c.stars).toBe(1); }
  const good = (() => { const s = box(), c = new Career(s, WORLD); c.ridden(STOPS[2], ride({ time: 20, tricks: [trick({ kind: 'tube', amount: 4 })] })); c.tour.result('snapper', 1); c.contest(STOPS[1]); return s.kept.get('surf')!; })();
  expect(new Career(box(good), WORLD).stars).toBe(2);
  for (const bad of ['', '{', 'null', '[]', '7', '"x"', '{"v":9}', '{"done":5,"near":[],"records":"x","tour":{"you":{}},"board":{},"rides":"many"}', '{"done":["nothing","snapper-1","snapper-1",null],"near":{"snapper-2":"4","snapper-1":1e999},"records":{"pipeline":null,"snapper":{"score":-4,"tube":null}},"board":"gun"}'])
    { const c = new Career(box(bad), WORLD); for (const b of STOPS) expect(c.menu(b).goals).toHaveLength(5); expect(c.stars).toBeLessThanOrEqual(1); expect(c.board.id).toBe('shortboard'); c.ridden(STOPS[0], ride()); }
  // Any one value in it turned into something else.
  const wrong = [null, -1, 1e99, 'x', [], {}, true], visit = (o: Record<string, unknown>) => { for (const k of Object.keys(o)) { const was = o[k]; for (const w of wrong) { o[k] = w; const c = new Career(box(JSON.stringify(root)), WORLD); for (const b of STOPS) c.menu(b); c.ridden(STOPS[1], ride()); const t = c.contest(STOPS[1]); t.next(); c.tour.result(STOPS[c.tour.stop % 5].id, 3); } o[k] = was; if (was && typeof was === 'object') visit(was as Record<string, unknown>); } }, root = JSON.parse(good) as Record<string, unknown>;
  visit(root);
});

it('knows the real breaks, boards and rivals', () => {
  const c = new Career(null); expect(c.allStars).toBe(25); expect(c.board.stars).toBe(0); expect(c.tour.view().rows).toHaveLength(16); expect(BREAKS.filter((b) => c.menu(b).counts).map((b) => b.id)).toEqual([BREAKS[0].id]);
  // Every board can be had, and the goals ask for nothing that the wave is too short for.
  for (const b of REAL) expect(b.stars).toBeLessThan(c.allStars);
  for (const b of BREAKS) { const g = goalsOf(b); expect(g.map((x) => x.text).join()).not.toContain('NaN'); const text = g.find((x) => / m along/.test(x.text)); if (text) expect(text.target).toBeLessThan(b.wave.length * 0.6); }
});

it('says how the sea is', () => { expect(todayOf(STOPS[0])).toBe('3 m, clean and hollow'); expect(todayOf(STOPS[0], [3.6, 3.7])).toBe('3.7 m, clean and hollow, a big day'); expect(todayOf(STOPS[4])).toMatch(/^16 m, /); });
