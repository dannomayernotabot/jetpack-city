import { expect, it } from 'vitest';
import { distance, originAt, toLocal } from '../src/shared/geo';
import { BOARDS, boardOf } from '../src/surf/boards';
import { BREAKS, breakOf } from '../src/surf/breaks';
import { Frame } from '../src/surf/frame';
import { RIVALS } from '../src/surf/rivals';
import type { BoardId, BreakId } from '../src/surf/types';

// The sea around the line-up, the ride and the beach, as few corners as will do: latitude and longitude in hundred-thousandths of a degree
// from the first two numbers. © OpenStreetMap contributors (ODbL), by way of Overture Maps, December 2026.
const SEA: Record<BreakId, [lat: number, lon: number, corners: number[]]> = {
  snapper: [-28.16, 153.55, [-410, -247, -379, -197, -342, -175, -299, -173, -287, -160, -278, -100, -257, -46, -214, -43, -205, -24, -208, -3, -311, 47, -327, 41, -346, 61, -360, 119, -395, 152, 21, 152, 21, -489, -424, -489, -424, -320]],
  jeffreys: [-34.03, 24.94, [287, -864, 121, -790, 7, -754, -102, -680, -193, -634, -325, -596, -390, -600, -431, -622, -431, -334, 288, -334]],
  pipeline: [21.66, -158.05, [320, -348, 460, -231, 631, -47, 759, -47, 759, -545, 320, -545]],
  teahupoo: [-17.87, -149.25, [826, 153, 879, 50, 868, -7, 947, 25, 1000, 26, 1019, 16, 1019, -491, 70, -491, 70, 199, 813, 199]],
  nazare: [39.61, -9.09, [-303, 450, -204, 444, 112, 393, 445, 398, 548, 420, 548, -312, -498, -312, -498, 436]],
};
const IDS = Object.keys(SEA) as BreakId[], KINDS: BoardId[] = ['shortboard', 'fish', 'longboard', 'stepup', 'gun'], POWERS = ['speed', 'turn', 'air', 'hold', 'paddle'] as const;
const between = (v: number, lo: number, hi: number, what: string) => { expect(v, what).toBeGreaterThanOrEqual(lo); expect(v, what).toBeLessThanOrEqual(hi); };
const all = <T>(l: readonly T[], of: (v: T) => unknown) => expect(new Set(l.map(of)).size).toBe(l.length);
/** One or two lines, a whole sentence, and nothing that belongs to somebody. */
const words = (s: string, most: number) => { between(s.length, 12, most, s); expect(s).toMatch(/^[A-Z].*\.$/); expect(s).not.toMatch(/\bWSL\b|Masters|\bPro\b|red bull|quik|billabong|rip curl|hurley|vans|\bAI\b/i); };

/** One break laid out on the ground, with a way to ask whether there is water somewhere. */
function lay(id: BreakId) {
  const b = breakOf(id), origin = originAt(b.lat, b.lon), f = new Frame(b, origin), [lat, lon, c] = SEA[id];
  const ring = Array.from({ length: c.length / 2 }, (_, i) => toLocal(origin, lat + c[2 * i] / 1e5, lon + c[2 * i + 1] / 1e5));
  const wet = (x: number, z: number) => ring.reduce((inside, [ax, az], i) => { const [bx, bz] = ring[(i || ring.length) - 1]; return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !inside : inside; }, false);
  return { b, f, wet, drift: b.wave.length / b.wave.peel * b.wave.drift, beach: toLocal(origin, b.beach.lat, b.beach.lon) };
}

it('has five breaks, each with everything the menu and the wave need', () => {
  expect(BREAKS.map((b) => b.id).sort()).toEqual([...IDS].sort()); all(BREAKS, (b) => b.name); all(BREAKS, (b) => b.contest); all(BREAKS, (b) => b.cc); all(BREAKS, (b) => b.colours.deep);
  for (const b of BREAKS) {
    expect(breakOf(b.id)).toBe(b); words(b.about, 150); expect(b.cc).toMatch(/^[a-z]{2}$/); expect(b.contest).not.toMatch(/masters|\bpro\b|championship|challenge/i);
    between(b.danger, 1, 5, b.id); between(b.bearing, 0, 360, b.id); between(b.beach.look, 0, 360, b.id);
    for (const c of Object.values(b.colours)) between(c, 1, 0xffffff, b.id);
    const light = (c: number) => (c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11; expect(light(b.colours.deep)).toBeLessThan(light(b.colours.lip)); expect(light(b.colours.lip)).toBeLessThan(light(b.colours.foam));
  }
});

it('gives every wave a shape that can be ridden, and a character of its own', () => {
  for (const { id, wave: w } of BREAKS) {
    for (const k of ['vary', 'steep', 'hollow'] as const) between(w[k], 0, 1, `${id} ${k}`);
    between(w.peel, 7.5, 16, id); between(w.drift, 2, 4, id); between(w.length / w.peel, 18, 45, id); expect(Object.keys(w.mix).sort()).toEqual(['barrel', 'fat', 'ramp', 'wall']);
    for (const v of Object.values(w.mix)) between(v, 0, 10, id);
  }
  const by = Object.fromEntries(BREAKS.map((b) => [b.id, b.wave])) as Record<BreakId, (typeof BREAKS)[0]['wave']>, most = (id: BreakId, of: (w: (typeof BREAKS)[0]['wave']) => number) => { for (const o of IDS) if (o !== id) expect(of(by[id]), `${id} against ${o}`).toBeGreaterThan(of(by[o])); };
  most('jeffreys', (w) => w.length); most('jeffreys', (w) => w.length / w.peel); most('teahupoo', (w) => w.hollow); most('teahupoo', (w) => -w.length); most('nazare', (w) => w.height); most('snapper', (w) => w.mix.ramp / w.mix.barrel);
  expect(BREAKS.filter((b) => b.wave.tow).map((b) => b.id)).toEqual(['nazare']); between(by.nazare.height * (1 - by.nazare.vary), 16, 20, 'the smallest'); between(by.nazare.height * (1 + by.nazare.vary), 16, 20, 'the biggest');
  // The tour gets harder from stop to stop.
  BREAKS.slice(1).forEach((b, i) => { expect(b.wave.height).toBeGreaterThan(BREAKS[i].wave.height); expect(b.danger).toBeGreaterThanOrEqual(BREAKS[i].danger); });
});

it.each(IDS)('lays the ride at %s over water all the way, and the beach on dry land in front of it', (id) => {
  const { b, f, wet, drift, beach } = lay(id), L = b.wave.length;
  // To sit there, the whole ride, the wave in front of the board, and room to kick out.
  for (let i = 0; i <= 50; i++) { const u = (L + 50) * i / 50, n = drift * Math.min(1, u / L); for (const m of [0, 20, 40 + b.wave.height]) expect(wet(...f.world(u, n + m)), `${u.toFixed(0)} m along, ${m} m ahead`).toBe(true); }
  for (const u of [-60, 0, L]) expect(wet(...f.world(u, -80))).toBe(true);
  expect(wet(...beach)).toBe(false);
  const [u, n] = f.local(...beach); expect(n).toBeGreaterThan(drift); between(Math.hypot(u, n), 100, 1000, 'from the beach to the line-up');
  // From there one looks at the middle of the ride, and it is not more than a kilometre away at the end of it.
  const [x, z] = f.world(L / 2, drift / 2), look = (b.beach.look * Math.PI) / 180, dx = x - beach[0], dz = z - beach[1];
  expect((dx * Math.sin(look) - dz * Math.cos(look)) / Math.hypot(dx, dz)).toBeGreaterThan(Math.cos(Math.PI / 9));
  // Facing the shore, a right goes to the right.
  const turn = f.nx * f.uz - f.nz * f.ux; expect(turn).toBeCloseTo(b.side === 'right' ? 1 : -1);
  // The bike gets there from the line-up within the same piece of map.
  expect(distance(b, b.beach)).toBeLessThan(1000);
});

it('has five boards, and none of them makes another one useless', () => {
  expect(BOARDS.map((b) => b.id)).toEqual(KINDS); all(BOARDS, (b) => b.name); expect(BOARDS[0].stars).toBe(0);
  for (const b of BOARDS) {
    expect(boardOf(b.id)).toBe(b); words(b.about, 110); between(b.long, 1.6, 3, b.id); between(b.wide, 0.45, 0.6, b.id); expect(b.colours).toHaveLength(3);
    for (const p of POWERS) between(b[p], 0, 1, `${b.id} ${p}`);
    for (const o of BOARDS) if (o !== b) expect(POWERS.some((p) => b[p] > o[p] + 0.05), `${b.id} against ${o.id}`).toBe(true);
  }
  // Every star counts for something, and the gun can be had before Nazaré, where it is needed.
  BOARDS.slice(1).forEach((b, i) => expect(b.stars).toBeGreaterThan(BOARDS[i].stars)); expect(boardOf('gun').stars).toBeLessThanOrEqual(15);
  const best = (p: (typeof POWERS)[number]) => BOARDS.reduce((a, b) => (b[p] > a[p] ? b : a)).id; expect(POWERS.map(best)).toEqual(['gun', 'shortboard', 'shortboard', 'gun', 'longboard']);
});

it('has fifteen rivals from all over, and somebody at home at every break', () => {
  expect(RIVALS).toHaveLength(15); all(RIVALS, (r) => r.name); all(RIVALS, (r) => r.name.split(' ')[0]); all(RIVALS, (r) => r.name.split(' ')[1]); all(RIVALS, (r) => r.line); expect(new Set(RIVALS.map((r) => r.cc)).size).toBeGreaterThan(11);
  for (const r of RIVALS) { between(r.skill, 0.3, 1, r.name); expect(r.cc).toMatch(/^[a-z]{2}$/); words(r.line, 60); }
  for (const id of IDS) expect(RIVALS.some((r) => r.likes === id), id).toBe(true);
});
