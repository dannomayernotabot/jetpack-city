import { beforeAll, describe, expect, it } from 'vitest';
import { boardOf } from '../src/surf/boards';
import { BREAKS, breakOf } from '../src/surf/breaks';
import { Ride } from '../src/surf/ride';
import type { Board, Break, BreakId, Controls, Deed, Surfer, TrickKind } from '../src/surf/types';
import { type Eye, eyeOf, free, good, idle, learner, masher, type Player, sense, start, usual } from './surf-players';
import { makeWave, type Breaker } from '../src/surf/wave';
import { hash } from '../src/shared/geo';

// Scripted players ride whole waves here: see surf-players.ts.

interface Played { deeds: Deed[]; time: number; end: Surfer['end']; fell: boolean; launched: number; surfer: Surfer; ride: Ride; wave: Breaker; before: Eye | null }
interface How { dt?: number; lag?: number; board?: Board; calm?: boolean; each?: (s: Surfer, r: Ride, w: Breaker, d: Deed[]) => boolean | void; on?: boolean }
/** One wave from the line-up to the end of it, or until `each` says it has seen enough. */
function play(b: Break, seed: number, player: Player, how: How = {}): Played {
  const dt = how.dt ?? 1 / 30, lag = Math.round((how.lag ?? 0) / dt), w = makeWave(b.wave, seed * 7907 + 11) as Breaker, ride = new Ride(b, how.board ?? usual(b.id), how.calm), s = ride.surfer, deeds: Deed[] = [], eyes: Eye[] = [], cut = w.cut(0);
  const c: Controls = { steer: 0, go: 0, stall: 0, load: false, pop: false, grab: false }; let launched = 0, was = s.mode as string, before: Eye | null = null; w.time = w.first - 6;
  for (let t = 0; t < 70; t += dt) {
    w.step(dt); eyes.push(eyeOf(s, ride, w, cut));
    const now = eyes[eyes.length - 1]; if (eyes.length > lag + 1) eyes.shift(); const e = { ...eyes[0], mode: s.mode };
    player(e, c, dt, ride, w); const done = ride.step(dt, c, w); for (const d of done) deeds.push(d);
    if (s.mode === 'air' && was !== 'air') launched++; if (s.mode === 'fall' && was !== 'fall') before = { ...now, mode: was as Surfer['mode'] }; was = s.mode;
    if (how.each?.(s, ride, w, done) || (!how.on && s.end)) break;
  }
  return { deeds, time: ride.seconds, end: s.end, fell: s.mode === 'fall', launched, surfer: s, ride, wave: w, before };
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, share = (a: Played[], of: (p: Played) => boolean) => a.filter(of).length / a.length;
const has = (p: Played, ...kinds: TrickKind[]) => p.deeds.some((d) => kinds.includes(d.kind));

describe.each(BREAKS.map((b) => [b.id, b] as const))('forty waves at %s', (_, b) => {
  /** With `enough`, all but the first eight stop after so many seconds: those who cruise take longest and tell least. */
  const many = (make: (seed: number) => Player, lag = 0, enough = 99) => Array.from({ length: 40 }, (__, i) => play(b, i, make(i), { lag, each: (_s, r) => i >= 8 && r.seconds > enough }));
  let falls: Played[] = [];
  beforeAll(() => { falls = []; });

  it('carry those who only stand up for a while, and then the foam has them', () => {
    const all = many(idle, 0, 99); expect(share(all, (p) => p.time >= 7)).toBeGreaterThan(0.95); expect(share(all, (p) => p.launched > 0)).toBe(0); expect(mean(all.map((p) => p.deeds.length))).toBeLessThan(4);
    // None of them gets to the end of the wave, and none gets a tube for it.
    expect(share(all, (p) => p.end === 'closeout')).toBeGreaterThan(0.95); expect(mean(all.map((p) => p.time))).toBeLessThan(b.wave.height > 8 ? 22 : 14); expect(share(all, (p) => has(p, 'tube'))).toBeLessThan(0.1);
  });
  it('give something to those who hit any key', () => {
    const all = many(masher); falls.push(...all); expect(share(all, (p) => p.deeds.length >= 2)).toBeGreaterThan(0.7); expect(mean(all.map((p) => p.time))).toBeGreaterThan(7);
  });
  it('let learners learn', () => {
    const all = many(learner, 0.2, 20); falls.push(...all); expect(mean(all.map((p) => p.time))).toBeGreaterThan(16); expect(share(all, (p) => p.deeds.length >= 4)).toBeGreaterThan(0.85); expect(share(all, (p) => p.fell && p.end !== 'closeout')).toBeLessThan(0.3);
  });
  it('reward the good', () => {
    const all = many(good, 0.12); falls.push(...all); expect(share(all, (p) => p.deeds.length >= 8)).toBeGreaterThan(0.55); expect(share(all, (p) => has(p, 'tube', 'air'))).toBeGreaterThan(0.5); expect(share(all, (p) => p.fell && p.end !== 'closeout')).toBeLessThan(0.35);
    expect(share(all, (p) => has(p, 'kickout'))).toBeGreaterThan(0.2);
  });
  it('end for a reason one would agree with', () => {
    expect(falls.length).toBe(120);
    for (const p of falls) {
      if (!p.end) { expect(p.time).toBeGreaterThan(20); continue; } if (!p.fell) { expect(p.end).toBe('kickout'); continue; }
      const e = p.before!; expect(['wipeout', 'clipped', 'closeout', 'landing']).toContain(p.end);
      if (p.end === 'landing') expect(e.mode).toBe('air'); else expect(e.mode).toBe('ride');
      if (p.end === 'closeout') expect(e.stage).toBeGreaterThan(1.05);
      if (p.end === 'clipped') { expect(p.surfer.tubed).toBeGreaterThan(0); expect(e.stage).toBeGreaterThan(1); }
    }
  });
});

// ---- One thing at a time ----

type Keys = (e: Eye, c: Controls, t: number, dt: number, r: Ride, w: Breaker) => void;
/** Stands up when it is time, and then does what it is told, `t` seconds into the ride. */
const then = (keys: Keys, when = 0): Player => { const up = start(when); let t = 0; return (e, c, dt, r, w) => { c.pop = false; if (up(e, c)) return; free(c); t += dt; keys(e, c, t, dt, r, w); }; };
const hold = (e: Eye, at: number) => sense((at - e.reach) * 2 - e.heading);
/** Down, round, up with bent knees and off the lip; `air` has the keys up there. */
const jumper = (air: (e: Eye, c: Controls, t: number) => void): Player => {
  let part = 0, high = 0;
  return then((e, c, t, dt) => {
    if (e.mode === 'air') { high += dt; return air(e, c, high); } if (high > 0) { c.steer = hold(e, 0.4); return; }
    if (t < 2.5) return; if (part === 0) { c.go = 1; c.steer = e.heading > -0.8 ? -1 : 0; if (e.s < 0.2) part = 1; return; }
    c.load = true; c.steer = e.heading < 1 ? 1 : 0; if ((1 - e.reach) * e.span < 0.6 + 0.1 * e.speed && e.heading > 0.3) { c.load = false; c.pop = true; }
  });
};
const turnTo = (degrees: number, tuck = false) => (e: Eye, c: Controls) => { c.steer = Math.abs(e.spin) < degrees - 70 ? -1 : 0; c.load = tuck; };
/** What came of it on eight waves: the first deed of that kind of each, and who was still up a second later. */
function tries(id: BreakId, make: () => Player, kind: TrickKind, how: How = {}) {
  const got: Deed[] = [], ends: Played[] = [];
  for (let i = 0; i < 8; i++) { let after = 99; const p = play(breakOf(id), i, make(), { dt: 1 / 60, ...how, each: (_, r, __, d) => { if (after === 99 && d.some((x) => x.kind === kind)) after = r.seconds; return r.seconds > after + 1; } }); const d = p.deeds.find((x) => x.kind === kind); if (d) got.push(d); ends.push(p); }
  return { got, up: share(ends, (p) => !p.fell), ends };
}

describe('taking off', () => {
  const at = (id: BreakId, player: Player, seed = 3) => { let fast = 0; const p = play(breakOf(id), seed, player, { each: (s, r) => { if (r.seconds > 0.9 && !fast) fast = s.speed; return r.seconds > 2.5; } }); return { ...p, fast, drop: p.deeds.find((d) => d.kind === 'drop') }; };
  const nothing: Keys = () => {};
  it('is best at the right moment', () => {
    for (const { id } of BREAKS) {
      const now = at(id, then(nothing, 0)), early = at(id, then(nothing, -0.55)), late = at(id, then(nothing, 0.3)), forgot = at(id, (e, c) => { free(c); c.go = e.mode === 'paddle' || e.mode === 'wait' ? 1 : 0; });
      expect(now.fast).toBeGreaterThan(early.fast * 1.15); expect(now.fast).toBeGreaterThan(forgot.fast); for (const p of [now, early, late, forgot]) { expect(p.surfer.mode).toBe('ride'); expect(p.drop).toBeDefined(); }
      expect(now.drop!.clean).toBeGreaterThan(0.95); expect(early.drop!.clean).toBeLessThan(0.6); expect(late.drop!.clean).toBeGreaterThan(0.5); expect(late.drop!.critical).toBeGreaterThan(now.drop!.critical); expect(forgot.drop!.clean).toBeLessThan(0.5);
    }
  });
  it('shows a needle that runs from early to late, and only while one paddles', () => {
    const seen: number[] = []; play(breakOf('pipeline'), 1, (e, c) => { free(c); c.go = e.mode === 'wait' || e.mode === 'paddle' ? 1 : 0; }, { each: (s, r) => { if (r.drop !== null) { seen.push(r.drop); expect(s.mode).toBe('paddle'); } return s.mode === 'ride'; } });
    expect(seen[0]).toBeLessThan(-0.9); expect(seen[seen.length - 1]).toBeGreaterThan(0.33); for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]);
  });
  it('lets a wave go by', () => {
    for (const { id } of BREAKS) {
      const p = play(breakOf(id), 2, (_, c) => free(c)); expect(p.surfer.mode).toBe('wait'); expect(p.end).toBe('missed'); expect(p.deeds).toHaveLength(0);
      // Who stops paddling in time stays where he is.
      let tried = false; const q = play(breakOf(id), 2, (e, c) => { free(c); if (e.mode === 'paddle' && e.drop !== null) tried = true; c.go = tried ? 0 : 1; }); expect(q.surfer.mode).toBe('wait'); expect(q.end).toBe('missed'); expect(Math.abs(q.surfer.u)).toBeLessThan(6);
    }
  });
  it('is pulled by a rope where nobody can paddle', () => {
    const speed = (id: BreakId) => { let v = 0; play(breakOf(id), 1, then(nothing), { each: (s) => { if (s.mode === 'paddle') v = s.speed; return s.mode === 'ride'; } }); return v; };
    expect(speed('nazare')).toBeGreaterThan(8); expect(speed('snapper')).toBeLessThan(4);
  });
});

describe('moves', () => {
  it('jumps and turns in the air', () => {
    const plain = tries('snapper', () => jumper(() => {}), 'air'); expect(plain.got.length).toBe(8); expect(plain.up).toBe(1); for (const d of plain.got) { expect(d.amount).toBeGreaterThan(0.5); expect(d.amount).toBeLessThan(3.5); expect(Math.abs(d.spin!)).toBeLessThan(40); }
    const once = tries('snapper', () => jumper(turnTo(360)), 'air'); expect(once.got.length).toBeGreaterThan(6); for (const d of once.got) expect(Math.abs(Math.abs(d.spin!) - 360)).toBeLessThan(30);
    const more = tries('snapper', () => jumper(turnTo(540, true)), 'air'); expect(more.got.filter((d) => Math.abs(d.spin!) > 500).length).toBeGreaterThan(3);
    // Only the highest have time for two whole turns, and who does not let go in time lies in the water.
    const twice = tries('snapper', () => jumper(turnTo(720, true)), 'air'); expect(twice.got.filter((d) => Math.abs(d.spin!) > 660).length).toBeGreaterThan(1); for (const d of twice.got) if (Math.abs(d.spin!) > 660) expect(d.amount).toBeGreaterThan(1.3);
    const never = tries('pipeline', () => jumper((_, c) => { c.steer = -1; }), 'air'); expect(never.ends.some((p) => p.end === 'landing')).toBe(true); for (const d of never.got) expect(d.clean).toBeLessThan(0.99);
  });
  it('grabs and flips', () => {
    const grab = (keys: (c: Controls) => void) => tries('pipeline', () => jumper((e, c, t) => { if (t > 0.15 && e.high > 0.3) { c.grab = true; keys(c); } }), 'air').got;
    for (const [name, keys] of [['method', (c: Controls) => { c.stall = 1; }], ['mute', (c: Controls) => { c.go = 1; }], ['indy', () => {}]] as const) { const got = grab(keys); expect(got.length).toBeGreaterThan(6); for (const d of got) { expect(d.grab).toBe(name); expect(d.held).toBeGreaterThan(0.2); expect(d.flips).toBe(0); } }
    const over = tries('pipeline', () => jumper((_, c, t) => { c.stall = t > 0.1 && t < 0.4 ? 1 : 0; }), 'air'); expect(over.got.filter((d) => d.flips === 1).length).toBeGreaterThan(5); expect(over.up).toBeGreaterThan(0.7);
  });
  it('turns back to the foam, and off it again', () => {
    const back = (from: number, foam: boolean) => () => { let part = 0; return then((e, c) => { if (part === 0) { c.go = 1; c.steer = hold(e, 0.55); if (e.ahead > from) part = 1; } else if (part === 1) { c.steer = -1; if (foam ? e.stage > 1 || e.ahead < 0 : e.heading < -2.4) part = 2; } else c.steer = e.heading < -0.2 ? 1 : 0; }); };
    for (const [id, from] of [['jeffreys', 14], ['teahupoo', 14], ['nazare', 30]] as const) { const cut = tries(id, back(from, false), 'cutback'); expect(cut.got.length).toBeGreaterThan(5); expect(cut.up).toBeGreaterThan(0.7); for (const d of cut.got) { expect(d.amount).toBeGreaterThan(120); expect(d.amount).toBeLessThan(215); } }
    const round = tries('snapper', back(9, true), 'roundhouse'); expect(round.got.length).toBeGreaterThan(5); expect(round.up).toBeGreaterThan(0.7); for (const d of round.got) expect(d.critical).toBeGreaterThan(0.8);
  });
  it('slides along the top of the lip, and with the tail', () => {
    const float = (off: boolean) => () => { let on = 0, near = false; return then((e, c, _, dt) => { if (e.ahead < 2.5) near = true; if (!near) { c.stall = 1; c.steer = hold(e, 0.6); return; } c.go = 1; if (e.reach > 0.97 && e.stage > 0.7) on += dt; c.steer = off && on > 0.9 ? -1 : e.heading < 0.45 ? 1 : 0; }); };
    const well = tries('snapper', float(true), 'floater'), on = tries('snapper', float(false), 'floater'); expect(well.got.length).toBeGreaterThan(5); expect(well.up).toBe(1); expect(mean(well.got.map((d) => d.clean))).toBeGreaterThan(0.8);
    // Who only leans on the lip until the board comes down by itself has not done a floater.
    expect(on.got).toHaveLength(0);
    const slide = (long: number) => () => { let part = 0, l = 0; return then((e, c, t, dt) => { if (t < 2) return; if (part === 0) { c.steer = e.heading > -0.8 ? -1 : 0; if (e.s < 0.2) part = 1; } else if (part === 1) { c.steer = e.heading < 0.9 ? 1 : 0; if (e.reach > 0.72) part = 2; } else if (part === 2) { l += dt; c.steer = -1; c.grab = true; if (l > long) part = 3; } }); };
    for (const id of ['snapper', 'jeffreys', 'pipeline'] as const) { const short = tries(id, slide(0.5), 'slide'); expect(short.got.length).toBeGreaterThan(6); expect(short.up).toBe(1); const long = tries(id, slide(2), 'slide'); expect(share(long.ends, (p) => p.end === 'wipeout')).toBeGreaterThan(0.7); }
  });
  it('waits for the tube and comes out of it, unless it wants too much', () => {
    const tube = (deep: number, out: number) => () => { let inside = 0; return then((e, c, _, dt) => { if (e.roof) inside += dt; const d = e.stage - 1, want = inside > out ? -1 : deep; c.stall = d < want ? 1 : 0; c.go = d > want ? 1 : 0; c.steer = sense((0.42 - e.reach) * 2 - e.heading - 0.1); }); };
    for (const id of ['pipeline', 'teahupoo'] as const) {
      const wise = tries(id, tube(0.35, 2), 'tube'), greedy = tries(id, tube(0.8, 9), 'tube'); expect(wise.got.length).toBeGreaterThan(6); expect(wise.up).toBeGreaterThan(0.8);
      for (const d of wise.got) { expect(d.amount).toBeGreaterThan(1); expect(d.amount).toBeLessThan(8); } expect(mean(wise.got.map((d) => d.clean))).toBeGreaterThan(0.85); expect(greedy.up).toBeLessThan(0.6); expect(greedy.ends.some((p) => p.end === 'clipped')).toBe(true);
    }
  });
  it('goes out over the back when one wants to', () => {
    for (const id of ['jeffreys', 'pipeline', 'teahupoo', 'nazare'] as const) {
      const out = tries(id, () => then((e, c, t) => { if (t < 12) { c.go = 1; c.steer = hold(e, 0.5); return; } c.load = true; c.steer = 1; if (e.reach > 0.85 && e.heading > 0.4) { c.load = false; c.pop = true; } }), 'kickout');
      expect(out.got.length).toBeGreaterThan(4); for (const p of out.ends) if (p.deeds.some((d) => d.kind === 'kickout')) { expect(p.surfer.mode).toBe('out'); expect(p.end).toBe('kickout'); }
    }
  });
});

describe('the board', () => {
  it('draws lines from the trough to the lip and back', () => {
    for (const { id } of BREAKS) {
      let low = true, turns = 0, lowest = 1; const p = play(breakOf(id), 1, good(1), { lag: 0.12, each: (s, r) => { if (s.mode !== 'ride' || r.seconds < 1.5) return; lowest = Math.min(lowest, s.s); if (low && r.reach > 0.75) { low = false; turns++; } else if (!low && r.reach < 0.25) low = true; } });
      expect(turns / p.time).toBeGreaterThan(id === 'nazare' ? 0.1 : 0.14); expect(lowest).toBeGreaterThan(-0.9);
    }
  });
  it('never jumps about and always has a number for everything', () => {
    for (const b of BREAKS) for (const make of [masher, good]) for (let i = 0; i < 5; i++) {
      let u = 0, n = 0, y = 0, lean = 0, crouch = 0, tube = 0, first = true; const fast = b.id === 'nazare' ? 75 : 36;
      play(b, i, make(i), { dt: 1 / 60, each: (s, r) => {
        for (const k of ['u', 'n', 'y', 's', 'vu', 'vs', 'speed', 'heading', 'rate', 'lean', 'tube', 'high', 'spin', 'flip', 'crouch', 'spray', 'side', 'slide', 'flow'] as const) if (!Number.isFinite(s[k])) throw new Error(`${k} is ${s[k]}`);
        for (const k of ['tube', 'crouch', 'spray', 'slide', 'flow'] as const) if (s[k] < 0 || s[k] > 1) throw new Error(`${k} is ${s[k]}`);
        if (!first && s.mode !== 'wait') { const most = Math.max((Math.hypot(s.u - u, s.n - n, s.y - y) * 60) / fast, Math.abs(s.lean - lean) / 0.35, Math.abs(s.crouch - crouch) / 0.25, Math.abs(s.tube - tube) / 0.3); if (most > 1) throw new Error(`${b.id} ${i} jumps at ${r.seconds}`); }
        ({ u, n, y, lean, crouch, tube } = s); first = false;
      } });
    }
  });
  it('rides the same with few pictures a second and with many, and leaves the clock of the wave alone', () => {
    // The keys change thirty times a second in all of them.
    const ride = (many: number, calm = false) => {
      const b = breakOf('jeffreys'), w = makeWave(b.wave, 4711), r = new Ride(b, boardOf('shortboard'), calm), c: Controls = { steer: 0, go: 0, stall: 0, load: false, pop: false, grab: false }, deeds: Deed[] = []; const from = (w as Breaker).first - 6; w.time = from;
      for (let i = 0; i < 30 * 22; i++) {
        const k = Math.floor(i / 9), x = hash(k, 3, 9), up = r.surfer.mode === 'wait' || r.surfer.mode === 'paddle', was = c.load; c.go = up || x > 0.5 ? 1 : 0; c.steer = up ? 0 : k % 4 < 2 ? 0.8 : -0.8; c.load = !up && k % 7 === 5; c.pop = up ? r.drop !== null && r.drop > 0 : was && !c.load;
        for (let j = 0; j < many; j++) { w.time = from + (i + (j + 1) / many) / 30; const now = w.time; for (const d of r.step(1 / 30 / many, c, w)) deeds.push(d); expect(w.time).toBe(now); c.pop = false; }
      }
      return { s: { ...r.surfer }, deeds: deeds.map((d) => d.kind).join(' '), time: r.seconds };
    };
    const few = ride(1), two = ride(2), lots = ride(4), calm = ride(2, true); expect(few.time).toBeGreaterThan(5); expect(few.deeds.split(' ').length).toBeGreaterThan(3);
    for (const other of [two, lots, calm]) { expect(other.deeds).toBe(few.deeds); expect(other.time).toBeCloseTo(few.time, 3); for (const k of ['u', 's', 'n', 'y', 'speed', 'heading'] as const) expect(other.s[k]).toBeCloseTo(few.s[k], 2); }
  });
  it('comes up again after a fall, and sits down in the line-up when told to', () => {
    let down = 0, out = 0; const p = play(breakOf('pipeline'), 2, then((_, c) => { c.stall = 1; }), { on: true, dt: 1 / 60, each: (s) => { if (s.mode === 'fall') down += 1 / 60; if (s.mode === 'out') out += 1 / 60; return out > 3; } });
    expect(down).toBeGreaterThan(1.4); expect(down).toBeLessThan(1.8); expect(p.surfer.mode).toBe('out'); expect(['clipped', 'closeout']).toContain(p.end); expect(p.surfer.tube).toBeLessThan(0.01);
    p.ride.wait(); expect(p.surfer.mode).toBe('wait'); expect(p.surfer.end).toBeUndefined(); expect(p.surfer.u).toBe(0); expect(p.ride.seconds).toBe(0);
    // And it can take the next one.
    const w = makeWave(breakOf('pipeline').wave, 99) as Breaker, c: Controls = { steer: 0, go: 1, stall: 0, load: false, pop: false, grab: false }; w.time = w.first - 5;
    for (let i = 0; i < 600; i++) { w.step(1 / 60); c.pop = (p.ride.drop ?? -1) >= 0; p.ride.step(1 / 60, c, w); } expect(p.surfer.mode).toBe('ride'); expect(p.ride.seconds).toBeGreaterThan(3);
  });
  it('makes a difference', () => {
    const b = breakOf('jeffreys'), ahead = (board: Board) => mean([1, 2, 3, 4].map((i) => { let far = 0, n = 0; play(b, i, then((e, c) => { c.steer = hold(e, 0.45); c.go = 1; }), { board, each: (_, r) => { if (r.seconds > 4) { far += r.front; n++; } return r.seconds > 9; } }); return far / n; }));
    // The wave sets the pace for all of them. A fast board holds it further out in front of the lip.
    expect(ahead(boardOf('gun'))).toBeGreaterThan(ahead(boardOf('longboard')) + 2);
    const rate = (board: Board) => { let most = 0; play(b, 1, then((_, c, t) => { c.steer = t > 2 ? -1 : 0; }), { board, each: (s, r) => { if (r.seconds > 2) most = Math.max(most, -s.rate); return r.seconds > 3; } }); return most; };
    expect(rate(boardOf('shortboard'))).toBeGreaterThan(rate(boardOf('longboard')) * 1.1);
    const air = (board: Board) => mean(tries('snapper', () => jumper(() => {}), 'air', { board }).got.map((d) => d.amount)); expect(air(boardOf('shortboard'))).toBeGreaterThan(air(boardOf('longboard')) * 1.1);
  });
});

describe('fair play', () => {
  const none: Player = (e, c) => { free(c); c.go = e.mode === 'paddle' || e.mode === 'wait' ? 1 : 0; };
  /** Every so many seconds the other way, up with bent knees: over the lip, onto it and off it again, at the worst of moments. */
  const wild = (long: number): Player => then((_, c, t) => { const up = t % long < long * 0.55; c.steer = up ? 1 : -1; c.load = up; c.go = 1; });
  it('never takes the surfer from one place to another in one picture', () => {
    for (const b of BREAKS) for (const [k, player] of [good(3), masher(4), wild(2.6), wild(1.5), good(8), masher(9)].entries()) {
      let u = 0, n = 0, y = 0, was = '', over = 0; const dt = 1 / 60;
      play(b, 20 + k, player, { dt, on: true, each: (s, r) => {
        const d = Math.hypot(s.u - u, s.n - n, s.y - y), room = (s.speed * 1.35 + 9 + 2.4 * Math.sqrt(b.wave.height)) * dt + 0.06;
        if (was && was !== 'wait' && s.mode !== 'wait') expect(d, `${b.id}, player ${k}, ${was} to ${s.mode} after ${r.seconds.toFixed(2)} s`).toBeLessThan(room * 1.6);
        // Whoever swims is lifted and let down by the sea, and not thrown about by it.
        if (s.end && was === s.mode && s.since > 1) expect(Math.abs(s.y - y) / dt, `${b.id}, player ${k}, swimming`).toBeLessThan(7);
        u = s.u; n = s.n; y = s.y; was = s.mode; if (s.end) over += dt; return over > 5;
      } });
    }
  });
  it('comes down from the lip of a giant no faster than the water falls, and does not call a hop a jump', () => {
    const b = breakOf('nazare'); let most = 0, jumps = 0;
    for (let k = 1; k <= 14; k++) {
      let y: number | null = null; const p = play(b, k, masher(k), { dt: 1 / 60, each: (s, r) => { const on = s.mode === 'ride' && r.seconds > 1; if (on && y !== null) most = Math.max(most, (y - s.y) * 60 - s.speed); y = on ? s.y : null; } });
      for (const d of p.deeds) if (d.kind === 'air') { jumps++; expect(d.amount).toBeGreaterThan(0.3); }
    }
    expect(most).toBeLessThan(11); expect(jumps).toBeGreaterThan(4);
  });
  it('lets the first waves of a life go easy, and after that one has to stand up oneself', () => {
    for (const b of BREAKS) {
      const after = (waves: number, player = none) => play(b, 5, player, { each: (_, r) => { if (r.seconds === 0) r.waves = waves; return r.seconds > 3; } });
      const first = after(0); expect(first.surfer.mode, b.id).toBe('ride'); expect(first.deeds.find((d) => d.kind === 'drop')!.clean).toBeLessThan(0.3); expect(after(1).surfer.mode).toBe('ride');
      const later = after(12); expect(later.end, b.id).toBe('missed'); expect(later.surfer.mode).toBe('wait'); expect(after(12, then(() => {})).surfer.mode).toBe('ride');
    }
  });
  it('gives the board its way, and nobody else the praise for it', () => {
    // Up, and nothing but up: it stays on the wave by itself, and that is not surfing.
    for (const b of BREAKS) for (const seed of [1, 2]) { const p = play(b, seed, then((_, c) => { c.steer = 1; })), own = p.deeds.filter((d) => !['drop', 'bottom', 'kickout'].includes(d.kind)); expect(own.length, `${b.id}: ${own.map((d) => d.kind)}`).toBeLessThan(4); }
  });
});
