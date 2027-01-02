import { describe, expect, it } from 'vitest';
import { canSurf, findBreak, like, seaAt, shapeAt, type Shore } from '../src/surf/anywhere';
import { boardOf } from '../src/surf/boards';
import { Frame } from '../src/surf/frame';
import { Ride } from '../src/surf/ride';
import type { Break } from '../src/surf/types';
import { makeWave } from '../src/surf/wave';
import { originAt, toLocal } from '../src/shared/geo';
import { box, COASTS, here, hints, NONE, quiet, rio, turns, world, worded } from './surf-coasts';

/** All that the game takes for granted about a break. */
function sound(b: Break, w: Shore, o = rio) {
  const f = new Frame(b, o), { length: L, drift, peel, height } = b.wave, way = drift * L / peel, wet = (u: number, n: number) => w.wet(...f.world(u, n)), [bx, bz] = toLocal(o, b.beach.lat, b.beach.lon), [bu, bn] = f.local(bx, bz);
  for (let u = -36; u <= L + 48; u += 6) for (const m of [0, 20, 40 + height]) expect(wet(u, Math.min(Math.max(u / L, 0), 1) * way + m), `water at ${u}, ${m}`).toBe(true);
  for (const u of [-60, 0, L]) expect(wet(u, -80) || !w.tile!(...f.world(u, -80))).toBe(true);
  expect(w.wet(bx, bz)).toBe(false); expect(bn).toBeGreaterThan(Math.min(Math.max(bu / L, 0), 1) * way + 20); const off = Math.hypot(bu, bn); expect(off).toBeGreaterThan(80); expect(off).toBeLessThan(900);
  const [mx, mz] = f.world(L / 2, way / 2), look = Math.atan2(mx - bx, -(mz - bz)) * 180 / Math.PI; expect(Math.abs(((look - b.beach.look + 540) % 360) - 180)).toBeLessThan(5);
  expect(L).toBeGreaterThanOrEqual(150); expect(L / peel).toBeGreaterThan(17); expect(L / peel).toBeLessThan(45); expect(peel).toBeGreaterThanOrEqual(7.5); expect(peel).toBeLessThanOrEqual(16); expect(drift).toBeGreaterThanOrEqual(2); expect(drift).toBeLessThanOrEqual(4);
  worded(b); return { f, off };
}

describe('a wave at any beach', () => {
  for (const [name, coast] of Object.entries(COASTS)) it(`finds room for it: ${name}, turned all round and in the mirror`, () => {
    for (const turn of turns) for (const mirror of [false, true]) {
      const w = world(coast, turn, mirror), b = findBreak(here, w, rio, hints); expect(b, `${turn} ${mirror}`).not.toBeNull(); expect(w.asks).toBeLessThan(40_000);
      sound(b!, w); w.asks = 0; expect(canSurf(here, w), `hint at ${turn} ${mirror}`).toBe(true); expect(w.asks).toBeLessThan(450);
    }
  });
  for (const [name, coast] of Object.entries(NONE)) it(`leaves it: ${name}`, () => {
    for (const turn of turns) { const w = world(coast, turn); expect(findBreak(here, w, rio, hints), `${turn}`).toBeNull(); expect(canSurf(here, w), `hint at ${turn}`).toBe(false); }
  });
  it('comes straight in from the sea, and starts at the headland', () => {
    for (const turn of turns) {
      const shoreward = (turn * 180 / Math.PI + 180) % 360, b = findBreak(here, world(COASTS.straight, turn), rio, hints)!; expect(Math.abs(((b.bearing - shoreward + 540) % 360) - 180)).toBeLessThan(13);
      const one = findBreak(here, world(COASTS.headland, turn), rio, hints)!, two = findBreak(here, world(COASTS.headland, turn, true), rio, hints)!; expect([one.side, two.side]).toEqual(['left', 'right']);
    }
  });
  it('makes do with what has been loaded, and looks again when there is more', () => {
    let far = 700; const w = world(COASTS.straight, 0.4, false, { tile: (x, z) => Math.max(Math.abs(x), Math.abs(z)) < far || undefined }); sound(findBreak(here, w, rio, hints)!, w); expect(canSurf(here, w)).toBe(true);
    const v = world(COASTS.straight, 0.4, false, { tile: (x, z) => Math.max(Math.abs(x), Math.abs(z)) < far || undefined }); far = 120; expect(findBreak(here, v, rio, hints)).toBeNull(); const asks = v.asks; far = 700; expect(findBreak(here, v, rio, hints)).toBeNull(); expect(v.asks).toBe(asks); v.version++; expect(findBreak(here, v, rio, hints)).not.toBeNull();
  });
  it('is the same one whenever one comes back, and free of charge the second time', () => {
    const w = world(COASTS.crooked), b = findBreak(here, w, rio, hints)!; w.asks = 0; expect(findBreak({ x: 25, z: 10 }, w, rio, hints)).toBe(b); const [x, z] = toLocal(rio, b.beach.lat, b.beach.lon); expect(findBreak({ x: x + 12, z }, w, rio, hints)).toBe(b); expect(w.asks).toBe(0);
    expect(findBreak(here, world(COASTS.crooked), rio, hints)).toEqual(b);
    for (const at of [-60, -30, 30, 60]) { const c = findBreak({ x: at, z: 0 }, world(COASTS.crooked), rio, hints)!; expect(c.id).toBe(b.id); expect(Math.abs(c.wave.height - b.wave.height)).toBeLessThan(0.3); }
    expect(findBreak(here, w, rio, { ...hints, name: 'Elsewhere' })!.name).toBe('Surf at Elsewhere');
  });
  it('does not put the bike on a pier or into a house', () => {
    const pier = (x: number, z: number) => box(x, z, -45, -230, 45, 20), house = (_: number, z: number) => z > -4, w = world(COASTS.straight, 0, false, { onPier: pier, indoors: house }), b = findBreak(here, w, rio, hints)!, [x, z] = toLocal(rio, b.beach.lat, b.beach.lon);
    sound(b, w); expect(pier(x, z)).toBe(false); expect(house(x, z)).toBe(false);
  });
});

describe('what kind of wave it is', () => {
  const high = (lat: number, lon: number, look: number, level = 0) => shapeAt(lat, lon, seaAt(lat, lon, look, level), 1).height, name = (lat: number, lon: number, look: number, level = 0) => seaAt(lat, lon, look, level).name;
  it('fits the place on the globe', () => {
    for (const [lat, lon, look] of [[21.66, -158.05, 320], [43.66, -1.44, 270], [-34.4, -72, 250], [-43.9, 170, 300], [39.6, -9.08, 270]]) expect(high(lat, lon, look), `${lat} ${lon}`).toBeGreaterThan(2.4);
    for (const [lat, lon, look, level] of [[41.38, 2.19, 120, 0], [59.47, 24.83, 320, 0], [47.35, 8.54, 200, 406], [21.27, -157.83, 200, 0], [25.14, 55.18, 300, 0], [40.7, -74.02, 250, 0]]) expect(high(lat, lon, look, level), `${lat} ${lon}`).toBeLessThan(1.5);
    expect(name(41.38, 2.19, 120)).toBe('the Mediterranean'); expect(name(-22.98, -43.18, 140)).toBe('the Atlantic'); expect(name(-33.89, 151.28, 120)).toBe('the Pacific'); expect(name(-8.7, 115.1, 240)).toBe('the Indian Ocean'); expect(name(47.35, 8.54, 200, 406)).toBe('the lake'); expect(name(-38.4, 142.5, 190)).toBe('the Southern Ocean');
    expect(seaAt(-22.98, -43.18, 140).heat).toBeGreaterThan(22); expect(seaAt(62.5, 6.1, 300).heat).toBeLessThan(12);
  });
  it('can be put into words everywhere', () => {
    const texts = new Set<string>(), sizes = new Set<number>(); let i = 0;
    for (let lat = -54; lat <= 69; lat += 4.1) for (let lon = -178; lon < 180; lon += 23.7) {
      const o = originAt(lat, lon), coast = Object.values(COASTS)[i++ % 8], b = findBreak(here, world(coast, i), o, { cc: 'NO', name: i % 3 ? undefined : 'Skjærgårdens Søndre Badestrand' })!; expect(b).not.toBeNull(); worded(b); texts.add(b.about); sizes.add(b.wave.height);
    }
    expect(texts.size).toBeGreaterThan(60); expect(sizes.size).toBeGreaterThan(20);
  });
  it('can stand in for one of the five where there is a line for each of them', () => {
    const b = findBreak(here, world(COASTS.straight), rio, hints)!, of = (w: Partial<Break['wave']>) => like({ id: b.id, wave: { ...b.wave, hollow: 0.3, length: 250, height: 1.5, ...w } }); expect(like({ id: 'nazare', wave: b.wave })).toBe('nazare');
    expect([of({}), of({ length: 400 }), of({ hollow: 0.8 }), of({ hollow: 0.8, height: 3.4 })]).toEqual(['snapper', 'jeffreys', 'pipeline', 'teahupoo']);
  });
  it('carries somebody who only holds on for a good while', () => {
    for (const [lat, lon, look] of [[41.38, 2.19, 120], [-22.98, -43.18, 140], [43.66, -1.44, 270], [21.66, -158.05, 320]]) {
      const wave = shapeAt(lat, lon, seaAt(lat, lon, look), 1), b = { ...findBreak(here, world(COASTS.straight), rio, hints)!, wave };
      for (let seed = 1; seed < 5; seed++) { const w = makeWave(wave, seed), r = new Ride(b, boardOf('shortboard')), c = quiet(); w.time = w.first - 6; for (let t = 0; t < 70 && !r.surfer.end; t += 1 / 30) { w.step(1 / 30); c.go = r.surfer.mode === 'ride' ? 0 : 1; c.pop = r.drop !== null && r.drop >= 0; r.step(1 / 30, c, w); } expect(r.seconds, `${lat} ${seed}`).toBeGreaterThan(7); }
    }
  });
});
