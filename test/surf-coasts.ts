import { expect } from 'vitest';
import { originAt } from '../src/shared/geo';
import { isAnywhere, type Shore } from '../src/surf/anywhere';
import type { Break, Controls } from '../src/surf/types';

// Coasts drawn with a ruler, seen from a beach at 0, 0 with the sea to the north, z < 0; then turned every way round and held up to a mirror.
export type Coast = (x: number, z: number) => boolean;
export const box = (x: number, z: number, a: number, b: number, c: number, d: number) => x >= a && x <= c && z >= b && z <= d;
export const COASTS: Record<string, Coast> = {
  straight: (_, z) => z < -20,
  crooked: (x, z) => z < -40 + 18 * Math.sin(x / 60) + 7 * Math.sin(x / 13),
  bay: (x, z) => z < -500 || Math.hypot(x, z + 500) < 480,
  headland: (x, z) => z < -20 && !box(x, z, -520, -420, -200, 0),
  island: (x, z) => Math.hypot(x, z - 180) > 200,
  beside: (x, z) => z < -20 && !box(x, z, -12, -260, 6, 0),
  groynes: (x, z) => z < -20 && !(Math.abs(((x + 2000) % 420) - 210) < 5 && z > -95),
  sound: (_, z) => z < -20 && z > -1500,
};
/** Nothing to surf on the sea here. */
export const NONE: Record<string, Coast> = {
  river: (_, z) => z < -10 && z > -180, canal: (_, z) => z < -5 && z > -25, pond: (x, z) => Math.hypot(x, z + 150) < 130, desert: () => false, inland: (_, z) => z < -700, open: () => true,
  harbour: (x, z) => box(x, z, -180, -380, 180, -10) && !(Math.abs(((x + 1000) % 60) - 30) < 4 && z > -120) || z < -430 || box(x, z, 100, -440, 150, -370),
};
export interface Spy extends Shore { asks: number; version: number }
export const world = (coast: Coast, turn = 0, mirror = false, more: Partial<Shore> = {}): Spy => {
  const c = Math.cos(turn), s = Math.sin(turn), w: Spy = { asks: 0, version: 0, tile: () => 1, ...more, wet: (x, z) => { w.asks++; const a = x * c + z * s, b = z * c - x * s; return (!w.tile || !!w.tile(x, z)) && coast(mirror ? -a : a, b); } }; return w;
};
export const turns = Array.from({ length: 12 }, (_, i) => i * 30 * Math.PI / 180 + 0.07), rio = originAt(-22.98, -43.2), here = { x: 0, z: 0 }, hints = { cc: 'br', name: 'Somewhere' };

const bright = (c: number) => ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11;
export function worded(b: Break) {
  expect(b.about).toMatch(/^[A-Z].{20,149}\.$/); expect(`${b.about} ${b.name} ${b.where} ${b.contest}`).not.toMatch(/undefined|NaN|\bMasters\b|\bPro\b|championship|challenge/i); expect(b.contest.length).toBeLessThan(44); expect(b.cc).toMatch(/^[a-z]{2}$/);
  for (const k of ['vary', 'steep', 'hollow'] as const) { expect(b.wave[k]).toBeGreaterThanOrEqual(0); expect(b.wave[k]).toBeLessThanOrEqual(1); }
  for (const v of Object.values(b.wave.mix)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(10); }
  expect(b.wave.height).toBeGreaterThanOrEqual(0.7); expect(b.wave.height).toBeLessThanOrEqual(5); expect(b.danger).toBeGreaterThanOrEqual(1); expect(b.danger).toBeLessThanOrEqual(5); expect(Number.isInteger(b.danger)).toBe(true);
  const { deep, lip, foam } = b.colours; expect(bright(deep)).toBeLessThan(bright(lip)); expect(bright(lip)).toBeLessThan(bright(foam)); expect(b.bearing).toBeGreaterThanOrEqual(0); expect(b.bearing).toBeLessThan(360); expect(isAnywhere(b.id)).toBe(true);
}
export const quiet = (): Controls => ({ steer: 0, go: 0, stall: 0, load: false, pop: false, grab: false });
