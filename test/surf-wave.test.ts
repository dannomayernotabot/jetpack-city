import { describe, expect, it } from 'vitest';
import type { Spot, WaveShape } from '../src/surf/types';
import { BEHIND, makeWave, SKIN, Swell, type Breaker } from '../src/surf/wave';

const SHAPES: Record<string, WaveShape> = {
  reef: { height: 3.6, vary: 0.2, steep: 0.9, hollow: 0.95, peel: 9.5, drift: 2.6, flow: 3, length: 190, mix: { fat: 0.1, wall: 1, barrel: 1.6, ramp: 0.7 } },
  point: { height: 2.3, vary: 0.15, steep: 0.65, hollow: 0.45, peel: 8, drift: 2, flow: 2, length: 330, mix: { fat: 0.5, wall: 1.8, barrel: 0.6, ramp: 0.8 } },
  giant: { height: 17, vary: 0.2, steep: 0.6, hollow: 0.25, peel: 15, drift: 4, flow: 5, length: 420, mix: { fat: 0.5, wall: 2, barrel: 0.25, ramp: 0.2 } },
  // Nothing a break may be should break the wave.
  soft: { height: 1, vary: 0, steep: 0, hollow: 0, peel: 5, drift: 1.5, flow: 1, length: 90, mix: { fat: 1, wall: 0, barrel: 0, ramp: 0 } },
  slab: { height: 6, vary: 0.3, steep: 1, hollow: 1, peel: 13, drift: 3, flow: 5, length: 140, mix: { fat: 0, wall: 0.1, barrel: 3, ramp: 0 } },
};
const spot = (): Spot => ({ n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: 1, ty: 0 }), a = spot(), b = spot();
const each = (fn: (w: Breaker, shape: WaveShape, name: string) => void, seeds = 8) => { for (const [name, shape] of Object.entries(SHAPES)) for (let seed = 0; seed < seeds; seed++) fn(makeWave(shape, seed * 977 + 3), shape, name); };
/** Turns the clock to when the place u has this stage. */
function to(w: Breaker, u: number, stage: number) { w.time = 0; const t = w.until(u); let lo = t - 20, hi = t + 20; for (let i = 0; i < 50; i++) { w.time = (lo + hi) / 2; if (w.cut(u).stage < stage) lo = w.time; else hi = w.time; } w.time = hi; }
const middle = (w: Breaker, kind: string) => { const s = w.sections.find((s) => s.kind === kind); return s ? (s.from + s.to) / 2 : null; };
/** Repeatable numbers for places and times. */
function dice(seed: number) { return () => (seed = (seed * 48271) % 2147483647) / 2147483647; }

describe('the plan of a wave', () => {
  it('covers the whole ride, begins fairly and ends in one closeout', () => each((w, shape) => {
    const s = w.sections; expect(s[0]).toMatchObject({ kind: 'wall', from: 0 }); expect(s.at(-1)!.kind).toBe('closeout'); expect(s.at(-1)!.to).toBeCloseTo(shape.length, 6);
    expect(s.filter((x) => x.kind === 'closeout')).toHaveLength(1);
    s.forEach((x, i) => { if (i) expect(x.from).toBe(s[i - 1].to); expect(x.to - x.from).toBeGreaterThan(14.5); expect(x.to - x.from).toBeLessThan(45.5); expect(w.section((x.from + x.to) / 2)).toBe(x); });
    expect(w.section(-50)).toBe(s[0]); expect(w.section(shape.length + 50)).toBe(s.at(-1));
  }, 60));
  it('keeps to the mix of the break', () => {
    const count: Record<string, number> = {}; for (let i = 0; i < 300; i++) for (const s of makeWave(SHAPES.reef, i).sections.slice(1, -1)) count[s.kind] = (count[s.kind] ?? 0) + 1;
    expect(count.barrel).toBeGreaterThan(count.ramp); expect(count.wall).toBeGreaterThan(count.fat); expect(count.fat).toBeGreaterThan(0);
    for (let i = 0; i < 100; i++) expect(makeWave(SHAPES.reef, i).sections.some((s) => s.kind === 'barrel')).toBe(true);
  });
  it('is the same wave for the same seed and another one for the next', () => {
    const x = makeWave(SHAPES.reef, 5), y = makeWave(SHAPES.reef, 5), z = makeWave(SHAPES.reef, 6); expect(y.sections).toEqual(x.sections); expect(y.height).toBe(x.height); expect(z.sections).not.toEqual(x.sections); expect(z.height).not.toBe(x.height);
    // How one got to a moment makes no difference, nor what was asked before.
    for (let i = 0; i < 1500; i++) { x.step(1 / 60); x.at(i % 90, 0.3); } y.time = x.time; expect({ ...y.at(31, 0.7) }).toEqual({ ...x.at(31, 0.7) }); expect(y.peel).toBe(x.peel);
  });
});

describe('its life', () => {
  it('comes in from far out, stands up at the line-up and drifts on to the shore', () => each((w, shape) => {
    expect(w.n).toBeLessThan(-110); expect(w.cut(0).height).toBeLessThan(0.01);
    let was = w.n; for (let t = 0; t < w.end; t += 0.5) { w.time = t; expect(w.n).toBeGreaterThanOrEqual(was); was = w.n; }
    to(w, 0, 0.1); expect(Math.abs(w.n)).toBeLessThan(0.5 * w.height + 1);
    w.time += w.until(0); expect(w.peel).toBeCloseTo(0, 3); expect(w.n).toBeGreaterThan(0); expect(w.n).toBeLessThan(2 * w.height + 3);
    const n = w.n; w.step(10); expect(w.n - n).toBeCloseTo(10 * shape.drift, 6);
  }));
  it('grows as it comes, and is highest where it breaks', () => {
    const w = makeWave(SHAPES.reef, 3), seen: number[] = []; for (const t of [6, 10, 14, 18]) { w.time = t; seen.push(w.cut(0).height); } expect(seen).toEqual([...seen].sort((p, q) => p - q)); expect(seen[1]).toBeLessThan(0.6 * w.height);
    w.time = 0; w.time = w.until(60); expect(w.cut(62).height).toBeGreaterThan(0.8 * w.height); expect(w.cut(140).height).toBeLessThan(0.65 * w.height); expect(w.cut(20).height).toBeLessThan(0.75 * w.height);
  });
  it('breaks along the crest, always onwards, about as fast as it should', () => each((w, shape) => {
    let was = -Infinity; for (w.time = 0; w.time < w.end; w.step(0.1)) { const p = w.peel; expect(p).toBeGreaterThan(was); if (p > 0 && p < shape.length) expect(Math.abs(w.until(p))).toBeLessThan(1e-4); was = p; }
    w.time = 0; const last = w.sections.at(-1)!, go = last.from / (w.until(last.from) - w.until(0)); expect(go).toBeGreaterThan(shape.peel * 0.65); expect(go).toBeLessThan(shape.peel * 1.25);
    // The closeout runs away from everybody.
    expect((last.to - last.from) / (w.until(last.to) - w.until(last.from))).toBeGreaterThan(shape.peel * 2.2);
    for (let i = 1; i < 60; i++) { const u = (i / 60) * shape.length; expect(w.until(u)).toBeGreaterThan(w.until(u - 1)); }
  }));
  it('goes through its stages from the shoulder to the foam, over the length of a pocket', () => each((w, _, name) => {
    w.time = 0; w.time = w.until(w.sections.at(-3)!.from); const p = w.peel; let was = 4; expect(w.cut(p).stage).toBeCloseTo(1, 3);
    for (let u = p - 60; u < p + 90; u += 0.5) { const { stage } = w.cut(u); if (u > -5) { expect(stage).toBeLessThan(was + 0.05); was = stage; } expect(stage >= 0 && stage <= 3).toBe(true); }
    expect(w.cut(p + 70).stage).toBe(0); if (p > 75) expect(w.cut(p - 70).stage).toBeGreaterThan(2.9);
    if (name === 'reef') { expect(w.cut(p + 15).stage).toBeLessThan(0.15); expect(w.cut(p + 6).stage).toBeGreaterThan(0.3); }
  }));
  it('lies flat at both ends, before it is born and when it is gone', () => each((w, shape) => {
    for (const t of [0, 12, 20, 30, w.last, w.end]) { w.time = t; for (let s = -1.2; s < 2.2; s += 0.04) for (const u of [-90, shape.length + 90, ...(t === 0 || t === w.end ? [20, 60] : [])]) { w.at(u, s, a); expect(Math.abs(a.y)).toBeLessThan(0.01); expect(a.ny).toBeGreaterThan(0.999); } }
    expect(w.over).toBe(true); w.time = w.last - 1; expect(w.over).toBe(false); w.time = w.end + 0.1; expect(w.gone).toBe(true);
    for (const u of [0, 40]) for (const t of [15, 22, 30]) { w.time = t; for (const s of [-1, 2]) { w.at(u, s, a); expect(a.y).toBe(0); expect(a.ny).toBe(1); } }
  }, 4));
});

describe('its skin', () => {
  it('never jumps, tears or turns to nonsense, in any place at any time', () => each((w, shape, name) => {
    const r = dice(name.length * 7 + w.seed + 1), e = 1e-4, far = (p: Spot, q: Spot) => Math.hypot(p.n - q.n, p.y - q.y) / e, turn = (p: Spot, q: Spot) => Math.hypot(p.nu - q.nu, p.nn - q.nn, p.ny - q.ny) / e, most: Record<string, number> = {};
    // Nonsense poisons the sum, and so the largest of all.
    const note = (what: string, v: number) => { most[what] = Math.max(most[what] ?? 0, v); };
    const sane = (p: Spot) => note('length', Math.abs(Math.hypot(p.nu, p.nn, p.ny) - 1) + Math.abs(Math.hypot(p.tn, p.ty) - 1) + Math.abs(p.nn * p.tn + p.ny * p.ty) + 0 * (p.n + p.y));
    for (let i = 0; i < 2000; i++) {
      const u = -95 + r() * (shape.length + 190), s = -1.1 + r() * 3.2, k = r(); w.time = 0; const t = i % 3 ? Math.min(Math.max(w.until(u) + (r() - 0.45) * 5, 0), w.end) : r() * w.end; w.time = t;
      // Metres for each metre along the crest, for each second and for a whole length of skin. A jump would show as thousands.
      w.at(u, s, a); sane(a); w.at(u + e, s, b); note('u', far(a, b)); note('turn u', turn(a, b)); w.at(u, s + e, b); note('s', far(a, b) / (w.height + 2)); w.time = t + e; w.at(u, s, b); note('t', far(a, b) / (w.height + 1)); note('turn t', turn(a, b));
      for (const side of ['lip', 'roof'] as const) {
        w.time = t; if (!w[side](u, k, a)) continue; sane(a); if (w[side](u + e, k, b)) note('lip u', far(a, b)); if (w[side](u, k + e, b)) note('lip k', far(a, b) / w.height);
        w.time = t + e; if (w[side](u, k, b)) note('lip t', far(a, b) / (w.height + 1));
      }
    }
    expect(most.length).toBeLessThan(1e-8); for (const [what, v] of Object.entries({ u: 5, 'turn u': 25, s: 16, t: 5, 'turn t': 25, 'lip u': 9, 'lip k': 3.5, 'lip t': 9 })) expect(most[what], what).toBeLessThan(v);
  }, 5));
  it('has normals that stand on it, out of the water, and tangents that run up it', () => each((w, shape) => {
    const r = dice(w.seed + 9), e = 1e-5, c = spot(); let bad = 0, all = 0, along = 1;
    for (let i = 0; i < 1500; i++) {
      const u = r() * shape.length, s = -0.95 + r() * 2.9; w.time = 0; w.time = Math.max(w.until(u) + (r() - 0.5) * 6, 1); w.at(u, s, a); w.at(u, s + e, b); w.at(u + 0.01, s, c);
      const dn = b.n - a.n, dy = b.y - a.y, l = Math.hypot(dn, dy), un = (c.n - a.n) / 0.01, uy = (c.y - a.y) / 0.01; along = Math.min(along, (dn * a.tn + dy * a.ty) / l);
      // Across both directions in the skin.
      all++; if (Math.abs(a.nn * dn + a.ny * dy) / l > 2e-3 || Math.abs(a.nu + a.nn * un + a.ny * uy) > 0.03 * Math.hypot(1, un, uy)) bad++;
    }
    expect(bad / all).toBeLessThan(0.002); expect(along).toBeGreaterThan(0.9999);
    w.time = 0; w.time = w.until(40); for (const u of [45, 60, 80]) { w.at(u, 0.5, a); expect(a.nn).toBeGreaterThan(0); expect(a.ty).toBeGreaterThan(0); w.at(u, 1.5, b); expect(b.nn).toBeLessThan(0); expect(b.ny).toBeGreaterThan(0); }
  }, 4));
  it('runs from flat water through a low trough up to the crest, by its length', () => each((w) => {
    const u = middle(w, 'wall')!; for (const stage of [0.05, 0.4, 0.8]) {
      to(w, u, stage); const c = { ...w.cut(u) }, low = { ...w.at(u, 0) }, top = { ...w.at(u, 1) }; expect(low.y).toBeLessThan(0); expect(low.y).toBeGreaterThan(-0.17 * w.height); expect(top.y - low.y).toBeCloseTo(c.height, 5); expect(Math.abs(low.n)).toBeLessThan(0.3 * w.height); expect(low.ny).toBeGreaterThan(0.95);
      let run = 0; w.at(u, 0, a); for (let i = 1; i <= 400; i++) { w.at(u, i / 400, b); run += Math.hypot(b.n - a.n, b.y - a.y); Object.assign(a, b); } expect(run / c.span).toBeCloseTo(1, 1);
      // Even steps of s are even steps on the face.
      w.at(u, 0.3, a); w.at(u, 0.4, b); const x = Math.hypot(b.n - a.n, b.y - a.y); w.at(u, 0.7, a); w.at(u, 0.8, b); expect(x / Math.hypot(b.n - a.n, b.y - a.y)).toBeCloseTo(1, 1);
    }
  }));
  it('can be looked up from above', () => each((w, shape) => {
    const r = dice(w.seed + 2); for (let i = 0; i < 300; i++) {
      const u = r() * shape.length, s = -1.3 + r() * 3.6; w.time = 0; w.time = Math.max(w.until(u) + (r() - 0.5) * 8, 1); w.at(u, s, a); const near = w.find(u, a.n, s); expect(near).toBeCloseTo(s, 3);
      const top = w.find(u, a.n); w.at(u, top, b); expect(b.n).toBeCloseTo(a.n, 4); expect(b.y).toBeGreaterThan(a.y - 1e-4);
    }
    expect(w.find(50, 500)).toBeLessThan(-1); expect(w.find(50, -500)).toBeGreaterThan(2);
  }, 4));
});

describe('the lip', () => {
  it('encloses air a surfer fits into, and comes down ahead of the trough', () => {
    for (let seed = 0; seed < 12; seed++) {
      const w = makeWave({ ...SHAPES.reef, vary: 0 }, seed), u = middle(w, 'barrel')!; to(w, u, 1.3); const c = { ...w.cut(u) }; expect(c.tube).toBeGreaterThan(0.75);
      // Measured with a plumb line: from the water up to whatever hangs above it.
      let best = 0, wide = 0; for (let n = -3; n < 3; n += 0.1) { const s = w.find(u, n, 0.15), floor = w.at(u, s).y; let roof = Infinity; for (let i = 0; i <= 200; i++) { w.lip(u, i / 200, a); if (Math.abs(a.n - n) < 0.06) roof = Math.min(roof, a.y); w.at(u, 0.4 + i * 0.003, b); if (Math.abs(b.n - n) < 0.06 && b.ny < 0) roof = Math.min(roof, b.y); } if (roof < 9) { best = Math.max(best, roof - floor); if (roof - floor > 1.4) wide += 0.1; } }
      expect(best).toBeGreaterThan(2); expect(wide).toBeGreaterThan(1.5); expect(Math.abs(best / 2 - c.tube)).toBeLessThan(0.5);
      for (const stage of [1.001, 1.5, 2]) { to(w, u, stage); w.lip(u, 1, a); expect(a.n).toBeGreaterThan(0.3 * w.height); w.at(u, w.find(u, a.n), b); expect(Math.abs(a.y - b.y)).toBeLessThan(0.06 * w.height); }
    }
  });
  it('leaves a tube of some 5 to 15 metres behind it', () => {
    for (let seed = 0; seed < 12; seed++) {
      const w = makeWave(SHAPES.reef, seed), s = w.sections.find((x) => x.kind === 'barrel')!; w.time = 0; w.time = w.until(s.to - 6); const p = w.peel; let open = 0; for (let d = 0; d < 40; d += 0.25) if (w.cut(p - d).tube > 0.6) open += 0.25;
      expect(open).toBeGreaterThan(5); expect(open).toBeLessThan(20); expect(w.cut(p + 3).tube).toBe(0); expect(w.cut(p - 40).tube).toBe(0);
    }
  });
  it('is thrown from nothing, falls, and ends as foam on the skin, without popping up or away', () => each((w) => {
    for (const kind of ['wall', 'barrel', 'ramp', 'fat', 'closeout']) {
      const u = middle(w, kind); if (u === null) continue; to(w, u, 0.6); expect(w.lip(u, 1)).toBeNull(); expect(w.roof(u, 0)).toBeNull();
      const long = (side: 'lip' | 'roof') => { let run = 0; w[side](u, 0, a); for (let i = 1; i <= 30; i++) { w[side](u, i / 30, b); run += Math.hypot(b.n - a.n, b.y - a.y); Object.assign(a, b); } return run; };
      to(w, u, 0.622); expect(long('lip')).toBeLessThan(0.02 * w.height); to(w, u, 0.9); expect(long('lip')).toBeGreaterThan(0.05 * w.height);
      // Root and edge are shut at all times: no slit between its two sides, nor to the back of the wave.
      for (const stage of [0.65, 0.8, 1, 1.6, 2.2, 2.6, 2.9]) { to(w, u, stage); w.roof(u, 0, a); w.at(u, BEHIND, b); expect(Math.hypot(a.n - b.n, a.y - b.y)).toBeLessThan(1e-6); w.roof(u, 1, a); w.lip(u, 1, b); expect(Math.hypot(a.n - b.n, a.y - b.y)).toBeLessThan(1e-6); }
      to(w, u, 2.999); for (let k = 0; k <= 1; k += 0.1) { w.lip(u, k, a); w.at(u, w.find(u, a.n), b); expect(Math.abs(a.y - b.y)).toBeLessThan(0.05 * w.height); }
      w.time += 1; expect(w.lip(u, 0.5)).toBeNull();
    }
  }));
  it('hangs over only where the wave is hollow', () => {
    let soft = 0; for (let seed = 0; seed < 20; seed++) {
      const w = makeWave(SHAPES.point, seed), over = (u: number, stage: number) => { to(w, u, stage); let most = 1; for (let s = 0.1; s < 1; s += 0.02) most = Math.min(most, w.at(u, s).ny); return most; };
      const wall = middle(w, 'wall')!, barrel = middle(w, 'barrel'), fat = middle(w, 'fat'), ramp = middle(w, 'ramp'); expect(over(wall, 1)).toBeGreaterThan(-0.25); expect(w.cut(wall).tube).toBeLessThan(0.2);
      if (barrel !== null) { expect(over(barrel, 1)).toBeLessThan(-0.7); expect(w.cut(barrel).tube).toBeGreaterThan(0.5); } if (fat !== null) { soft++; expect(over(fat, 1)).toBeGreaterThan(0.1); }
      // A ramp throws whoever comes up it upwards.
      if (ramp !== null) { to(w, ramp, 0.75); w.at(ramp, 0.93, a); expect(a.ty).toBeGreaterThan(0.93); }
    } expect(soft).toBeGreaterThan(3);
  });
  it('has the air of the tube on the side its normals point to', () => {
    const w = makeWave(SHAPES.reef, 1), u = middle(w, 'barrel')!; to(w, u, 1.4); const eye = { ...w.at(u, 0.3) }, n = eye.n + eye.nn * 1.2, y = eye.y + eye.ny * 1.2;
    for (let s = 0.02; s < 1; s += 0.05) { w.at(u, s, a); expect((n - a.n) * a.nn + (y - a.y) * a.ny).toBeGreaterThan(0); } for (let k = 0; k <= 1; k += 0.1) { w.lip(u, k, a); expect((n - a.n) * a.nn + (y - a.y) * a.ny).toBeGreaterThan(0); w.roof(u, k, a); expect((n - a.n) * a.nn + (y - a.y) * a.ny).toBeLessThan(0); }
  });
});

describe('the swell', () => {
  it('never lets one wait, and always has more waves behind', () => { for (const shape of Object.values(SHAPES)) {
    const s = new Swell(shape, 11), heights = new Set<number>(); let was = s.next(), pause = 0, behind = 9, close = 99, most = 0, soon = 9;
    for (let t = 0; t < 300; t += 0.05) {
      s.step(0.05); const w = s.next(); heights.add(w.height); soon = Math.min(soon, w.until(0)); if (w !== was) { pause = Math.max(pause, w.until(0)); was = w; }
      behind = Math.min(behind, s.waves.length - 1 - s.waves.indexOf(w)); most = Math.max(most, s.waves.length); for (let i = 1; i < s.waves.length; i++) close = Math.min(close, s.waves[i - 1].n - s.waves[i].n);
    }
    expect(soon).toBeGreaterThan(0.2); expect(behind).toBeGreaterThanOrEqual(2); expect(most).toBeLessThan(12); expect(close).toBeGreaterThan(4 + shape.height);
    // One stands up about a second before the lip falls.
    expect(pause).toBeLessThan(shape.height > 10 ? 9 : 6.2); if (shape.vary) expect(heights.size).toBeGreaterThan(20);
  } });
  it('holds the others back while one is ridden, and sends the next soon after', () => { for (const shape of Object.values(SHAPES)) {
    const s = new Swell(shape, 4); for (let i = 0; i < 400; i++) s.step(1 / 30); while (s.next().until(0) > 1) s.step(1 / 30); const mine = s.next(), at = mine.time; s.take(mine);
    // For as long as there is anything of it.
    for (let i = 0; i < 25 * 30 && !mine.over; i++) { s.step(1 / 30); const w = s.next(); expect(w).not.toBe(mine); expect(w.until(0)).toBeGreaterThan(2); expect(mine.n - w.n).toBeGreaterThan(Math.max(12, 2 * shape.height)); expect(mine.time - at).toBeCloseTo((i + 1) / 30, 5); }
    const next = s.next(); s.take(null); let t = 0; while (next.until(0) > 1) { s.step(1 / 30); t += 1 / 30; } expect(t).toBeLessThan(5); expect(s.next()).toBe(next);
    const out: Breaker[] = []; expect(s.others(next, out)).toBe(out); expect(out).toHaveLength(s.waves.length - 1); expect(out).not.toContain(next);
  } });
  it('is the same swell again for the same seed', () => {
    const x = new Swell(SHAPES.point, 2), y = new Swell(SHAPES.point, 2), z = new Swell(SHAPES.point, 3); for (let i = 0; i < 3000; i++) for (const s of [x, y, z]) s.step(1 / 60);
    expect(y.waves.map((w) => [w.seed, w.time, w.n])).toEqual(x.waves.map((w) => [w.seed, w.time, w.n])); expect(z.waves.map((w) => w.seed)).not.toEqual(x.waves.map((w) => w.seed));
  });
});

it('is quick enough to be drawn anew for every picture', () => {
  const w = makeWave(SHAPES.reef, 3); let best = Infinity; expect(SKIN[0]).toBe(-1); expect(SKIN[SKIN.length - 1]).toBe(2);
  for (let i = 0; i < 150; i++) { w.time = 15 + i * 0.1; const t = performance.now(); for (let x = 0; x < 200; x++) for (let j = 0; j < 48; j++) w.at(x * 1.3 - 60, -1 + (3 * j) / 47, a); best = Math.min(best, performance.now() - t); }
  // About 0.7 ms on its own; the rest is for a machine that is busy with other tests.
  expect(best).toBeLessThan(4);
});
