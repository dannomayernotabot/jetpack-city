import { describe, expect, it } from 'vitest';
import { originAt } from '../src/shared/geo';
import { BREAKS } from '../src/surf/breaks';
import { Frame } from '../src/surf/frame';
import { asInSeattle, bearingOf, SKIES, skyOf } from '../src/surf/skies';

// The four lights of surfing. Where the sun stands decides whether a wave glows, so that is what is looked at.

/** What Sky.set of scene/sky.ts makes of a bearing that was meant for Seattle. */
const turned = (bearing: number, lat: number) => { const t = 270 + (bearing - 270) * Math.min(1, Math.abs(lat) / 38); return (((lat < 0 ? 180 - t : t) % 360) + 360) % 360; };
const apart = (a: number, b: number) => Math.abs((((a - b + 180) % 360) + 360) % 360 - 180);

describe('the light to surf in', () => {
  it('has the four that the menu shows, each with a name of its own', () => {
    expect(SKIES.map((s) => s.id)).toEqual(['day', 'sunset', 'night', 'storm']); expect(new Set(SKIES.map((s) => s.name)).size).toBe(4); for (const s of SKIES) { expect(s.name.length).toBeLessThan(18); expect(skyOf(s.id)).toBe(s); }
  });
  it('knows its way around a wave, for a left and for a right', () => {
    for (const b of BREAKS) {
      const f = new Frame(b, originAt(b.lat, b.lon)), at = (way: number) => { const a = (bearingOf(b, way) * Math.PI) / 180, x = Math.sin(a), z = -Math.cos(a); return [x * f.ux + z * f.uz, x * f.nx + z * f.nz]; };
      const [u0, n0] = at(0), [u1, n1] = at(90); expect(u0).toBeCloseTo(1, 5); expect(n0).toBeCloseTo(0, 5); expect(u1).toBeCloseTo(0, 5); expect(n1).toBeCloseTo(-1, 5);
    }
  });
  it('puts the sun where the wave wants it, in every part of the world', () => {
    for (const lat of [-64, -38, -17.9, -3, 3, 21.7, 39.6, 68]) for (let b = 0; b < 360; b += 17) expect(apart(turned(asInSeattle(b, lat), lat), b)).toBeLessThan(0.01);
    for (const b of BREAKS) for (const s of SKIES) {
      // Ahead of the surfer and out at sea, never behind him or over the beach: that is where it shines through the lip.
      const l = s.light(b), [high, bearing] = l.sun, way = turned(bearing, b.lat), ahead = apart(way, bearingOf(b, 0)), out = apart(way, bearingOf(b, 90)); expect(ahead).toBeLessThan(70); expect(out).toBeLessThanOrEqual(90.01); expect(high).toBeGreaterThan(3); expect(high).toBeLessThan(45);
    }
  });
  it('is a light that the sky can take', () => {
    for (const b of BREAKS) for (const s of SKIES) {
      const l = s.light(b), w = l.sky; for (const v of [l.sunPower, l.soft, l.give, l.air, l.exposure, w.sky, w.thick, w.dense, w.glow]) { expect(Number.isFinite(v)).toBe(true); expect(v).toBeGreaterThan(0); }
      for (const v of [w.cover, w.cirrus, w.pale, w.soft, l.wet, l.night, s.glow]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } expect(Math.abs(s.glassy)).toBeLessThanOrEqual(1);
    }
    const night = skyOf('night'); expect(night.light(BREAKS[0]).night).toBe(1); for (const s of SKIES) if (s !== night) { expect(s.glow).toBe(0); expect(s.light(BREAKS[0]).night).toBe(0); }
    expect(skyOf('storm').glassy).toBeLessThan(0); expect(skyOf('sunset').glassy).toBeGreaterThan(0.5); expect(night.glow).toBe(1);
  });
});
