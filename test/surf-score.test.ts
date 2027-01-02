import { expect, it } from 'vitest';
import { clamp, hash } from '../src/shared/geo';
import { hardness, meanOf, nameOf, panel, plain, quality, Tally, type WaveCard } from '../src/surf/score';
import type { Break, BreakId, Deed, Surfer, TrickKind } from '../src/surf/types';

const spot = (id: BreakId, height = 3) => ({ id, name: id, wave: { height, vary: 0.2, length: 300 } }) as Break;
const PLACES: Break[] = [spot('snapper', 2), spot('jeffreys', 2.6), spot('pipeline', 3.4), spot('teahupoo', 4), spot('nazare', 15)];
const PIPE = PLACES[2], BAY = PLACES[1];
const deed = (kind: TrickKind, o: Partial<Deed> = {}): Deed => ({ kind, at: 0, speed: 0.7, amount: 100, critical: 0.6, clean: 0.8, section: 'wall', ...o });
const surfer = (o: Partial<Surfer> = {}) => ({ mode: 'ride', u: 0, s: 0.5, speed: 12, heading: 0, tube: 0, tubed: 0, high: 0, ...o }) as Surfer;
/** Lets a while go by on the open face. */
const glide = (t: Tally, seconds: number, o: Partial<Surfer> = {}) => { const s = surfer(o); for (let i = 0; i < Math.round(seconds * 30); i++) t.step(1 / 30, s); };

/** Somebody of a certain skill, 0 to 1, rides one wave: made up, but with the moves, the gaps and the falls one would expect. */
function surf(b: Break, skill: number, seed: number): WaveCard {
  let k = 0; const r = () => hash(seed, k++, 5), near = (m: number, by = 0.16) => clamp(m + (r() + r() - 1) * by * 1.6, 0.02, 1);
  const form = near(skill, 0.1), t = new Tally(b, b.wave.height * (0.85 + 0.3 * r())), run = () => near(0.42 + 0.52 * form), edge = () => near(0.1 + 0.85 * form), neat = () => near(0.5 + 0.47 * form);
  const hollow = { pipeline: 0.5, teahupoo: 0.65, jeffreys: 0.2, snapper: 0.15, nazare: 0.02 }[b.id], ramp = { pipeline: 0.15, teahupoo: 0.05, jeffreys: 0.12, snapper: 0.35, nazare: 0.02 }[b.id];
  const length = 9 + 16 * form + 6 * r(); let time = 0, fell = false, u = 0;
  const wait = (s: number, o: Partial<Surfer> = {}) => { for (let i = 0; i < s * 20; i++) { time += 0.05; u += 0.5; t.step(0.05, surfer({ u, speed: 8 + 7 * form, ...o })); } };
  const put = (kind: TrickKind, amount: number, o: Partial<Deed> = {}) => t.add({ kind, at: time, amount, speed: run(), critical: edge(), clean: neat(), section: 'wall', ...o });
  put('drop', 1); wait(0.8);
  while (time < length && !fell) {
    wait(0.4 + (r() < 0.3 ? 3.2 : 1.6) * (1.3 - form) * r()); put('bottom', 50 + 60 * form); wait(0.5 + 0.8 * (1 - form), { heading: 0.8 });
    const risk = 0.012 + 0.05 * (1 - form), x = r();
    if (r() < risk) { fell = true; break; }
    if (x < hollow * (0.35 + 0.65 * form)) { const s = (0.4 + 4.6 * form * form) * (0.5 + r()); wait(s, { tube: 0.3 + 0.6 * form }); if (r() < 0.09 - 0.05 * form) { fell = true; break; } put('tube', s); }
    else if (x > 1 - ramp * form * 1.6 && form > 0.35) { const spin = form * r() > 0.5 ? 360 : form * r() > 0.35 ? 180 : 0; wait(0.9, { mode: 'air' }); if (r() < 0.2 - 0.14 * form) { fell = true; break; } put('air', 0.4 + 2 * form * r(), { spin, flips: 0, grab: r() < form ? 'indy' : 'none', held: 0.6 }); }
    else if (form < 0.3) put(r() < 0.6 ? 'carve' : 'cutback', 40 + 50 * r());
    else { const all: [TrickKind, number][] = [['carve', 90], ['snap', 110], ['lip', 120], ['cutback', 140], ['roundhouse', 230], ['floater', 1.2], ['slide', 70]], [kind, amount] = all[Math.floor(r() * (form > 0.5 ? 7 : 4))]; put(kind, amount * (0.6 + 0.6 * form)); }
  }
  const safe = r() < 0.35 + 0.6 * form; if (!fell && safe) put('kickout', 1);
  return t.close(surfer({ u, mode: fell || !safe ? 'fall' : 'out', end: fell ? 'wipeout' : safe ? 'kickout' : 'closeout' }), time);
}
const many = (b: Break, skill: number, n = 300) => Array.from({ length: n }, (_, i) => surf(b, skill, i * 7 + Math.round(skill * 100))), mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const at = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))];

it('calls the moves by their names', () => {
  const names: [Deed, string][] = [
    [deed('bottom', { amount: 60 }), 'Bottom turn'], [deed('snap'), 'Snap'], [deed('lip'), 'Off the lip'], [deed('roundhouse', { amount: 240 }), 'Roundhouse cutback'], [deed('floater', { amount: 1 }), 'Floater'],
    [deed('tube', { amount: 0.6 }), 'Cover-up'], [deed('tube', { amount: 1.5 }), 'Tube'], [deed('tube', { amount: 3.2 }), 'Deep tube'], [deed('tube', { amount: 6 }), 'Tube of the day'],
    [deed('air', { amount: 1 }), 'Air'], [deed('air', { amount: 1, spin: 170 }), 'Air reverse'], [deed('air', { amount: 1, grab: 'indy', held: 0.5 }), 'Indy air'], [deed('air', { amount: 1, spin: -350, grab: 'method', held: 0.5 }), '360 method'],
    [deed('air', { amount: 2, spin: 540 }), 'Alley-oop 540'], [deed('air', { amount: 2, spin: 725, grab: 'stalefish', held: 1 }), '720 stalefish'], [deed('air', { amount: 2, flips: 1 }), 'Backflip'], [deed('air', { amount: 2, flips: 1, spin: 180 }), 'Rodeo'], [deed('air', { amount: 2, flips: 2 }), 'Double backflip'],
    [deed('drop', { critical: 0.9 }), 'Late drop'], [deed('kickout', { clean: 0.9 }), 'Flying kick-out'],
  ];
  for (const [d, name] of names) expect(nameOf(d), d.kind).toBe(name);
});

it('pays more for what is harder, faster, closer to the lip, cleaner and bigger', () => {
  const all: Partial<Record<TrickKind, number>> = { carve: 60, snap: 90, lip: 90, cutback: 120, roundhouse: 220, floater: 1, slide: 60, air: 1, tube: 2 };
  for (const [kind, amount] of Object.entries(all) as [TrickKind, number][]) {
    const one = deed(kind, { amount, speed: 0.5, critical: 0.5, clean: 0.5 }), worth = plain(one);
    for (const better of [{ critical: 0.9 }, { clean: 0.9 }, { amount: amount * 1.3 }, ...(kind === 'tube' ? [] : [{ speed: 0.9 }])]) { expect(plain({ ...one, ...better }), `${kind} ${JSON.stringify(better)}`).toBeGreaterThan(worth); expect(quality({ ...one, ...better })).toBeGreaterThan(quality(one)); }
  }
  const air = (o: Partial<Deed>) => hardness(deed('air', { amount: 1, ...o }));
  expect(air({ spin: 180 })).toBeGreaterThan(air({})); expect(air({ spin: 360 })).toBeGreaterThan(air({ spin: 180 })); expect(air({ spin: 360, grab: 'mute', held: 1 })).toBeGreaterThan(air({ spin: 360 }));
  // A bottom turn holds things together, it does not pay.
  expect(plain(deed('bottom'))).toBeLessThan(plain(deed('snap')) / 2);
});

it('pays less for the same again, next to nothing for the third in a row, and in full for something else', () => {
  const best = { speed: 1, critical: 1, clean: 1 }, snap = deed('snap', { ...best, amount: 160 }), worth = (t: Tally, d: Deed) => { const m = t.add(d); return m.points / m.times / plain(d); };
  const t = new Tally(BAY); for (const share of [1, 0.6, 0.1, 0.1, 0.1]) expect(worth(t, snap)).toBeCloseTo(share, 1);
  // Another name for a turn at the lip does not help, but a floater does.
  expect(worth(t, deed('lip', best))).toBeCloseTo(0.1, 1); expect(worth(t, deed('floater', { ...best, amount: 1.5 }))).toBeCloseTo(1, 1);
  // And with something else in between it goes down step by step.
  const u = new Tally(BAY); for (const share of [1, 0.6, 0.3, 0.1, 0.1]) { expect(worth(u, snap)).toBeCloseTo(share, 1); u.add(deed('cutback', { ...best, amount: 150 })); }
  // Another spin is another jump.
  const a = t.add(deed('air', { amount: 1 })), b = t.add(deed('air', { amount: 1, spin: 360 })); expect(b.points / b.times).toBeGreaterThan(a.points / a.times);
});

it('grows a multiplier in halves up to eight, faster with different moves', () => {
  const same = new Tally(BAY), mixed = new Tally(BAY), kinds: TrickKind[] = ['carve', 'snap', 'lip', 'cutback', 'roundhouse', 'floater', 'slide', 'air'], far: Partial<Record<TrickKind, number>> = { roundhouse: 260, floater: 1.6, air: 1.5 };
  const first = mixed.add(deed(kinds[0])); expect(first.times).toBe(1); same.add(deed('carve'));
  for (const k of kinds.slice(1)) { mixed.add(deed(k, { amount: far[k] ?? 130, speed: 0.95, critical: 0.95, clean: 1 })); same.add(deed('carve', { speed: 0.95, critical: 0.95, clean: 1 })); expect(mixed.times * 2).toBe(Math.round(mixed.times * 2)); }
  expect(mixed.times).toBeGreaterThanOrEqual(6); expect(same.times).toBeLessThan(mixed.times - 2);
  for (const k of kinds) mixed.add(deed(k, { amount: 200, speed: 1, critical: 1, clean: 1 })); expect(mixed.times).toBeLessThanOrEqual(8);
  expect(mixed.flow).toBeGreaterThan(same.flow); expect(mixed.flow).toBeLessThanOrEqual(1);
});

it('lets a chain run out and keeps its points; the flow lets go slowly', () => {
  const t = new Tally(BAY); t.add(deed('snap')); t.add(deed('lip')); const points = t.points, flow = t.flow; expect(t.hold).toBe(1); expect(t.chain).toEqual(['Snap', 'Off the lip']);
  glide(t, 2); expect(t.hold).toBeGreaterThan(0.2); expect(t.hold).toBeLessThan(0.7); glide(t, 3);
  expect(t.hold).toBe(0); expect(t.chain).toEqual([]); expect(t.banked).toBe(points); expect(t.open).toBe(0); expect(t.flow).toBeGreaterThan(flow * 0.5); expect(t.flow).toBeLessThan(flow);
  // Out of a good flow the next chain does not start at the bottom.
  for (const k of ['carve', 'cutback', 'slide', 'snap', 'lip'] as const) t.add(deed(k, { amount: 150, speed: 1, critical: 1, clean: 1 })); glide(t, 6); expect(t.times).toBeGreaterThan(1); expect(t.times).toBeLessThan(3);
});

it('holds longer after a bottom turn and on the way up, and for good in the tube and in the air', () => {
  const left = (f: (t: Tally) => void) => { const t = new Tally(BAY); t.add(deed('snap')); glide(t, 1); f(t); return t.hold; }, plainly = left((t) => glide(t, 1.5));
  expect(left((t) => { t.add(deed('bottom')); glide(t, 1.5); })).toBeGreaterThan(plainly + 0.1); expect(left((t) => glide(t, 1.5, { heading: 1 }))).toBeGreaterThan(plainly + 0.1);
  expect(left((t) => glide(t, 1.5, { mode: 'air' }))).toBeCloseTo(left(() => {})); expect(left((t) => glide(t, 1.5, { tube: 0.5 }))).toBe(1);
  // Bottom turn after bottom turn links nothing.
  expect(left((t) => { for (let i = 0; i < 9; i++) { t.add(deed('bottom')); glide(t, 0.6); } })).toBe(0);
  const t = new Tally(BAY); t.add(deed('bottom')); expect(t.chain).toEqual([]); expect(t.hold).toBe(0);
});

it('loses the open chain with a fall, and only that', () => {
  const t = new Tally(BAY); t.add(deed('snap')); glide(t, 8); const safe = t.points; t.add(deed('lip')); t.add(deed('cutback')); expect(t.points).toBeGreaterThan(safe);
  const risk = Math.round(t.open); t.step(1 / 30, surfer({ mode: 'fall' })); expect(t.points).toBe(safe); expect(t.lost).toBe(risk); expect([t.flow, t.times, t.hold, t.chain.length]).toEqual([0, 1, 0, 0]);
  const r = t.close(surfer({ mode: 'fall', end: 'wipeout' }), 14); expect(r.fell).toBe(true); expect(r.points).toBe(safe); expect(r.tricks).toHaveLength(3); expect(r.longest).toBe(2);
});

it('brings everything home with a kick-out or at the end of the wave', () => {
  const ride = () => { const t = new Tally(BAY); for (const k of ['snap', 'lip', 'cutback'] as const) t.add(deed(k)); return t; }, a = ride(), open = a.points; a.add(deed('kickout', { clean: 1 }));
  const out = a.close(surfer({ mode: 'out', end: 'kickout' }), 15); expect(out.fell).toBe(false); expect(out.points).toBeGreaterThan(open * 1.09); expect(out.best?.name).toBe('Off the lip');
  const b = ride(); b.step(1 / 30, surfer({ mode: 'fall', end: 'closeout' })); const end = b.close(surfer({ mode: 'fall', end: 'closeout' }), 15); expect(end.fell).toBe(false); expect(end.points).toBe(open); expect(end.score).toBeLessThan(out.score);
  expect(new Tally(BAY).close(surfer({ mode: 'fall', end: 'missed' }), 0)).toMatchObject({ score: 0, points: 0, best: null, longest: 0 });
});

it('runs up points in the tube, faster the longer it lasts, and pays them once', () => {
  const t = new Tally(PIPE); t.add(deed('drop', { critical: 0.8 })); const start = t.points, at: number[] = []; for (let i = 0; i < 4; i++) { glide(t, 1, { tube: 0.7 }); at.push(t.points - start); }
  const gains = at.map((v, i) => v - (at[i - 1] ?? 0)); for (let i = 1; i < 4; i++) expect(gains[i]).toBeGreaterThan(gains[i - 1]); expect(t.times).toBeGreaterThan(2);
  const before = t.points, m = t.add(deed('tube', { amount: 4, critical: 0.7, clean: 0.9 })); expect(m.name).toBe('Deep tube'); expect(m.wow).toBeGreaterThanOrEqual(2);
  // Coming out is worth as much again and more, but the seconds do not count twice.
  expect(t.points - before).toBeGreaterThan(before - start); expect(t.points - before).toBeLessThan((before - start) * 4); expect(Math.abs(t.points - start - m.points)).toBeLessThan(10);
  const r = t.close(surfer({ mode: 'out', end: 'kickout' }), 9); expect(r.tubed).toBeCloseTo(4, 0);
  // Whoever does not come out again has nothing.
  const lost = new Tally(PIPE); glide(lost, 3, { tube: 0.7 }); expect(lost.points).toBeGreaterThan(400); lost.step(1 / 30, surfer({ mode: 'fall', end: 'clipped' })); expect(lost.points).toBe(0);
  // And a step more or less does not matter: the same tube at another frame rate.
  const slow = new Tally(PIPE), fast = new Tally(PIPE); for (let i = 0; i < 60; i++) slow.step(1 / 20, surfer({ tube: 0.7 })); for (let i = 0; i < 360; i++) fast.step(1 / 120, surfer({ tube: 0.7 })); expect(slow.points / fast.points).toBeCloseTo(1, 1);
});

it('makes safe what somebody comes out of cleanly, and the chain goes on', () => {
  const t = new Tally(PIPE); t.add(deed('snap')); glide(t, 3, { tube: 0.7 }); const links = t.chain.length; t.add(deed('tube', { amount: 3, critical: 0.7, clean: 0.9 }));
  const safe = t.points, times = t.times; expect([t.secured, t.open, t.safe]).toEqual([1, 0, safe]); expect(t.chain.length).toBe(links + 1); expect(times).toBeGreaterThan(1.5); expect(t.hold).toBe(1);
  // What comes after it is at stake again, and no more than that.
  t.add(deed('cutback', { amount: 150 })); expect(t.open).toBeGreaterThan(0); t.step(1 / 30, surfer({ mode: 'fall', end: 'wipeout' })); expect(t.points).toBe(safe); expect(t.lost).toBeGreaterThan(0);
  // A big jump does it too, a little one and a tube one only just got out of do not.
  const after = (d: Deed) => { const u = new Tally(PIPE); u.add(d); return u.secured; };
  expect(after(deed('air', { amount: 1.2 }))).toBe(1); expect(after(deed('air', { amount: 0.6 }))).toBe(0); expect(after(deed('tube', { amount: 3, clean: 0.3 }))).toBe(0); expect(after(deed('snap'))).toBe(0);
});

it('begins with the way one got up: a perfect start pays twice, and everything after it more', () => {
  const ride = (clean: number) => { const t = new Tally(BAY), drop = t.add(deed('drop', { clean, critical: 0.5 })); t.add(deed('snap', { amount: 130 })); t.add(deed('cutback', { amount: 150 })); return { drop: drop.points, r: t.close(surfer({ mode: 'out', end: 'kickout' }), 15) }; };
  const perfect = ride(1), fine = ride(0.8), asleep = ride(0.1); expect(perfect.drop).toBeGreaterThan(fine.drop * 1.9); expect(perfect.r.points).toBeGreaterThan(fine.r.points * 1.6); expect(fine.r.points).toBeGreaterThan(asleep.r.points);
  expect(perfect.r.score).toBeGreaterThan(asleep.r.score * 1.25);
});

it('makes little of the same thing over and over, and much of a wave with many faces', () => {
  const good = { speed: 0.8, critical: 0.75, clean: 0.85 }, ride = (b: Break, deeds: Deed[]) => { const t = new Tally(b); t.add(deed('drop', good)); for (const d of deeds) { t.add(d); glide(t, 1); } return t.close(surfer({ mode: 'out', end: 'kickout' }), 24); };
  const two = Array.from({ length: 12 }, (_, i) => deed(i % 2 ? 'snap' : 'slide', { ...good, amount: i % 2 ? 140 : 80 })), many = (['lip', 'cutback', 'floater', 'air', 'snap', 'roundhouse'] as const).map((k) => deed(k, { ...good, amount: { lip: 150, cutback: 150, floater: 1.5, air: 1.5, snap: 140, roundhouse: 260 }[k] }));
  for (const b of PLACES) { const dull = ride(b, two), rich = ride(b, many); expect(dull.score, b.id).toBeLessThan(5); expect(rich.score, b.id).toBeGreaterThan(dull.score + 2.5); expect(rich.points).toBeGreaterThan(dull.points * 2); expect(dull.times).toBeLessThan(rich.times); }
});

it('begins at nine for a long tube with a way out, where the wave is known for tubes', () => {
  const ride = (b: Break, amount: number, clean: number, critical = 0.7) => meanOf(panel(b, { deeds: [deed('drop'), deed('tube', { amount, clean, critical })], time: amount + 6, linked: 0.8, fell: false, end: 'kickout', size: b.wave.height })), [bank, , pipe, reef] = PLACES;
  for (const b of [pipe, reef]) { expect(ride(b, 10.9, 0.9)).toBeGreaterThan(9); expect(ride(b, 10.9, 0.1)).toBeLessThan(8); expect(ride(b, 3, 0.9)).toBeLessThan(8); expect(ride(b, 10.9, 0.9, 0.2)).toBeLessThan(8); } expect(ride(bank, 10.9, 0.9)).toBeLessThan(8);
});

it('drops the highest and the lowest judge and counts in hundredths', () => {
  expect(meanOf([5, 7.4, 7.5, 7.4, 9])).toBe(7.43); expect(meanOf([10, 10, 10, 10, 2])).toBe(10); expect(meanOf([0, 0, 0, 0, 0])).toBe(0); expect(meanOf([])).toBe(0);
  for (let i = 0; i < 40; i++) {
    const r = surf(PLACES[i % 5], (i % 10) / 10, i); expect(r.judges).toHaveLength(5); expect(r.score).toBe(meanOf(r.judges));
    for (const j of r.judges) { expect(j).toBeGreaterThanOrEqual(0); expect(j).toBeLessThanOrEqual(10); expect(j * 10).toBeCloseTo(Math.round(j * 10)); }
    // They differ, but have seen the same wave.
    expect(Math.max(...r.judges) - Math.min(...r.judges)).toBeLessThan(1.4); expect(surf(PLACES[i % 5], (i % 10) / 10, i)).toEqual(r);
  }
});

it('judges every wave by what it is known for', () => {
  const seen = (deeds: Deed[]) => ({ deeds, time: 18, linked: 0.7, fell: false, end: 'kickout' as const, size: 0 }), score = (b: Break, deeds: Deed[]) => meanOf(panel(b, { ...seen(deeds), size: b.wave.height })), good = { speed: 0.8, critical: 0.75, clean: 0.85 };
  const tube = [deed('drop', good), deed('tube', { ...good, amount: 3 }), deed('snap', good)], turns = [deed('snap', { ...good, amount: 140 }), deed('roundhouse', { ...good, amount: 260 }), deed('lip', { ...good, amount: 140 }), deed('cutback', { ...good, amount: 150 })], airs = [deed('air', { ...good, amount: 1.5, spin: 360 }), deed('air', { ...good, amount: 1.5, grab: 'indy', held: 1 })];
  const [bank, bay, pipe, reef, canyon] = PLACES;
  for (const b of [bank, bay]) { expect(score(pipe, tube)).toBeGreaterThan(score(b, tube)); expect(score(reef, tube)).toBeGreaterThan(score(b, tube)); }
  for (const b of [bank, pipe, reef]) expect(score(bay, turns)).toBeGreaterThan(score(b, turns)); for (const b of [bay, pipe, reef]) expect(score(bank, airs)).toBeGreaterThan(score(b, airs));
  // On something huge, staying on one's feet is an achievement, and a bigger one a greater one.
  const little = [deed('drop'), deed('carve', { amount: 60 })]; expect(score(canyon, little)).toBeGreaterThan(score(bay, little) + 0.8);
  expect(meanOf(panel(canyon, { ...seen(little), size: 18 }))).toBeGreaterThan(meanOf(panel(canyon, { ...seen(little), size: 12 })));
  // A fall costs about a third. Ten times the same is not worth ten different ones.
  const fell = meanOf(panel(bay, { ...seen(turns), fell: true, end: 'wipeout', size: 2.6 })) / score(bay, turns); expect(fell).toBeGreaterThan(0.55); expect(fell).toBeLessThan(0.75);
  expect(score(bay, Array.from({ length: 4 }, () => deed('snap', { ...good, amount: 140 })))).toBeLessThan(score(bay, turns) - 0.7);
});

it('gives about one for a first ride, 4 to 7 for a good one, more than 7.5 for an excellent one, and hardly ever a ten', () => {
  const rides = (skill: number) => PLACES.flatMap((b) => many(b, skill, 120).filter((r) => !r.fell).map((r) => r.score)), median = (skill: number) => at(rides(skill), 0.5);
  const first = median(0.12), good = median(0.5), excellent = median(0.75); expect(first).toBeGreaterThan(0.5); expect(first).toBeLessThan(2); expect(good).toBeGreaterThan(4); expect(good).toBeLessThan(7); expect(excellent).toBeGreaterThan(7.5); expect(excellent).toBeLessThan(9.5);
  const best = PLACES.flatMap((b) => many(b, 1, 400)), tens = best.filter((r) => r.score >= 9.995).length / best.length; expect(tens).toBeLessThan(0.05);
  // But it can be done.
  const all = { speed: 1, critical: 1, clean: 1 }, perfect = (time: number) => meanOf(panel(PIPE, { deeds: [deed('drop', all), deed('tube', { ...all, amount: 7 }), deed('air', { ...all, amount: 3, spin: 540, grab: 'method', held: 1 }), deed('lip', { ...all, amount: 170 }), deed('tube', { ...all, amount: 4 }), deed('roundhouse', { ...all, amount: 300 })], time, linked: 1, fell: false, end: 'kickout', size: 4 }));
  const shots = Array.from({ length: 20 }, (_, i) => perfect(25 + i * 0.1)); expect(Math.min(...shots)).toBeGreaterThan(9.8); expect(shots).toContain(10);
  // Points and marks mean the same thing, if not in the same words.
  const points = (skill: number) => mean(PLACES.flatMap((p) => many(p, skill, 80).map((r) => r.points))); expect(points(0.9)).toBeGreaterThan(points(0.5) * 3); expect(points(0.5)).toBeGreaterThan(points(0.1) * 3);
});
