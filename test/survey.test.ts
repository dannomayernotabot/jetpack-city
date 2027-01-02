// @ts-expect-error the project does not carry the types of node
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { originAt, tileSize } from '../src/shared/geo';
import { regionFor } from '../src/shared/region';
import { speciesOf } from '../src/shared/species';
import { LATE, SURVEY, type Late } from '../src/shared/types';
import { buildTile, type Site } from '../src/worker/build';
import { treesOf } from '../src/worker/grove';
import { clearBelow } from '../src/worker/spans';
import { coverage, type Sheet, unpack } from '../src/worker/survey';
// @ts-expect-error a tool without types
import { packed, squares } from '../tools/honolulu/trees.mjs';
// @ts-expect-error a tool without types
import { Pack } from '../tools/seattle/pack.mjs';
// @ts-expect-error a tool without types
import { SIZE } from '../tools/seattle/shape.mjs';

it('reads back what tools/seattle packs', async () => {
  const p = new Pack(), rings = [[[10, 20], [900.5, 20], [900.5, 1600]], [[3, 4], [1, 2], [-7.5, 1655]]], spots = [{ x: 1200, z: 700, h: 0 }, { x: 5, z: 12, h: 300 }, { x: 800, z: 13, h: -1 }];
  p.shapes('ring', rings); p.spots('tree', spots, { h: (o: { h: number }) => o.h }, 8);
  const s = await unpack(new Uint8Array(p.done()).buffer);
  s.shapes('ring', SIZE).forEach((r, i) => r.forEach((v, k) => expect(Math.abs(v - rings[i][k >> 1][k % 2])).toBeLessThan(0.03)));
  // Sorted by place, and each keeps its own number.
  const at = s.spots('tree', SIZE, 8), h = s.list('tree.h');
  expect([...h]).toEqual([300, -1, 0]);
  [5, 12, 800, 13, 1200, 700].forEach((v, i) => expect(Math.abs(at[i] - v)).toBeLessThan(0.11));
  expect(s.list('nothing').length).toBe(0);
});

it('keeps what is known of a tree with it when others make way for a bridge', () => {
  const props = { trees: [0, 0, 0, 1, 0, 0, 50, 0, 0, 1, 0, 0, 90, 0, 0, 1, 0, 0], forms: [1, 8, 3, 0.3, 2, 9, 4, 0.4, 3, 10, 5, 0.5], lamps: [], signals: [], posts: [0, 0, 0.2, 9, 50, 0, 0.2, 9, 90, 0, 0.2, 9] };
  clearBelow((x) => (x === 50 ? 6 : Infinity), props, 0, 0);
  expect(props.trees.filter((_, i) => i % 6 === 0)).toEqual([0, 90]);
  expect(props.forms).toEqual([1, 8, 3, 0.3, 3, 10, 5, 0.5]);
  expect(props.posts).toEqual([0, 0, 0.2, 9, 90, 0, 0.2, 9]);
});

it('corrects feet, fills missing heights by species and keeps one trunk at a spot', () => {
  const csv = ['scientific_name,common_name,latitude_coordinate,longitude_coordinate,height_M,diameter_breast_height_CM,retired_date',
    ...[5, 9, 0, 50, 0.5].map((h, i) => `Cocos nucifera,"Palm, coconut",21.31,-157.85${i},${h * 3.28084 ** 2},NA,NA`),
    'Cocos nucifera,Coconut,21.310001,-157.85,NA,0,NA', 'NA,Coconut,21.311,-157.85,NA,0,NA', 'Cocos nucifera,Coconut,NA,-157.85,NA,0,NA'];
  const trees = [...squares(csv.join('\r\n')).values()].flatMap(tile => tile.trees);
  expect(trees.map(t => t.h)).toEqual([5, 9, 7, 7, 7].map(h => expect.closeTo(h)));
  expect(trees.every(t => t.name === 'coconut' && t.trunk === 0)).toBe(true);
});

it('reads a measured coconut from an installed partial square', async () => {
  const pack = coverage(1008, 7198, 'survey')!;
  expect(pack.partial).toBe(true);
  const sheet = await unpack(new Uint8Array(readFileSync(`public/${pack.slug}/s-trees-1008-7198.bin`)).buffer);
  const trees = treesOf(sheet, tileSize(originAt(21.345, -157.85)), true);
  expect(trees.find(t => Math.hypot(t.x - 841.53, t.z - 1082.09) < .2)).toMatchObject({ s: speciesOf('coconut'), h: 8.5, r: 4.4, trunk: .38 });
});

function ground(origin: Site['origin'], tile: object, survey: object, photo?: object) {
  const none = { get: async () => null }, elev = { floor: 0, need: async () => true, patch: () => ({ at: () => 0 }), tops: () => 0 };
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return new Proxy({}, { get: () => () => {} }); } transferToImageBitmap() {} });
  return { origin, region: regionFor(origin.lat, origin.lon, 'us'), survey, elev, tiles: { get: async () => tile }, facts: none, aerial: { get: async () => photo ?? null }, land: none, clear: [], known: [], rails: [] } as unknown as Site;
}

it('keeps photo trees while waiting, then clears just the guesses and posts under surveyed crowns or within 8 m', async ({ onTestFinished }) => {
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const origin = originAt(21.345, -157.85), size = tileSize(origin), late = vi.fn();
  let sheet: Sheet | undefined;
  const survey = { has: async () => true, get: async (kind: string) => {
    if (kind !== 'trees') return null;
    if (!sheet) throw Error('late');
    return sheet;
  } };
  const site = ground(origin, { layers: {} }, survey, { cover: () => new Uint8Array(2), shade: () => 55, wooded: (x: number, z: number) => x < 200 && z > 100 && z < 200 ? .83 : 0 });
  const before = await buildTile(site, 1008, 7198, 0, false, late);
  expect(before.missing! & (SURVEY | LATE)).toBe(SURVEY);
  expect(late).not.toHaveBeenCalled();
  expect(before.trees.length).toBeGreaterThan(60);
  const tile = { tx: 1008, ty: 7198, trees: [{ x: 125, z: 125, h: 8, r: 2, name: 'coconut', trunk: .3 }, { x: 175, z: 175, h: 14, r: 11, name: 'monkeypod', trunk: .8 }] };
  const next = { trees: [{ x: size - 1, z: 150, r: 11 }] };
  sheet = await unpack(new Uint8Array(packed(tile, new Map([['s-trees-1007-7198.bin', next]]))).buffer);
  const after = await buildTile(site, 1008, 7198, 0, false, late);
  const surveyed = [...treesOf(sheet, size, true), { x: -1, z: 150, r: 11 }], keep = [];
  for (let i = 0; i < before.trees.length; i += 6) {
    const [x, , z] = before.trees.subarray(i, i + 3);
    if (surveyed.every(t => Math.hypot(x - before.x - t.x, z - before.z - t.z) >= Math.max(8, t.r))) keep.push(...before.trees.subarray(i, i + 6));
  }
  expect(keep.length).toBeGreaterThan(0);
  expect(keep.length).toBeLessThan(before.trees.length);
  expect([...after.trees.slice(12)]).toEqual(keep);
  expect([...after.forms!.filter((_, i) => i % 4 === 0)]).toEqual([speciesOf('coconut'), speciesOf('monkeypod'), ...Array(keep.length / 6).fill(-1)]);
  expect(after.posts.length / 4).toBe(after.trees.length / 6);
  expect(after.missing! & (SURVEY | LATE)).toBe(0);
});

it('leaves the lawn and paths under a partial survey as mapped', async ({ onTestFinished }) => {
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const origin = originAt(21.345, -157.85), trees = Array.from({ length: 25 }, (_, i) => ({ x: 120 + (i % 5) * 12, z: 120 + Math.floor(i / 5) * 12, h: 14, r: 11, name: 'monkeypod', trunk: .8 }));
  const sheet = await unpack(new Uint8Array(packed({ tx: 1008, ty: 7198, trees }, new Map())).buffer);
  const built = await buildTile(ground(origin, { layers: {} }, { has: async () => true, get: async (kind: string) => kind === 'trees' ? sheet : null }), 1008, 7198, 0, false, vi.fn());
  expect(built.forms!.filter((s, i) => i % 4 === 0 && s === speciesOf('monkeypod')).length).toBe(25);
  expect(built.meshes.woods).toBeUndefined();
});

it('keeps the same trees from another start and when the survey comes late', async ({ onTestFinished }) => {
  const origin = originAt(47.61, -122.33);
  const layer = (type: number, properties: object, p: number[][]) => ({ extent: SIZE, length: 1, feature: () => ({ type, properties, loadGeometry: () => [p.map(([x, y]) => ({ x, y }))] }) });
  const tile = { layers: {
    building: layer(3, { render_height: 6 }, [[81, 62], [99, 62], [99, 74], [81, 74], [81, 62]]),
    landuse: layer(3, { class: 'park' }, [[20, 20], [160, 20], [160, 80], [20, 80], [20, 20]]),
    transportation: layer(2, { class: 'path', subclass: 'footway' }, [[30, 50], [150, 50]]),
  } };
  const p = new Pack();
  p.spots('tree', [{ x: 42, z: 52.1 }, { x: 95, z: 57 }], { h: () => 32, r: () => 40, s: () => 0, t: () => 12, p: () => 0 }, 8);
  const sheet = await unpack(new Uint8Array(p.done()).buffer);
  let slow = false, finish!: () => Promise<Late>;
  const survey = { has: async () => true, get: async (kind: string) => { if (kind === 'book' || kind === 'heights') return null; if (slow) throw Error(); return sheet; } };
  const site = ground(origin, tile, survey);
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const early = await buildTile(site, 2624, 5721, 0);
  const away = await buildTile({ ...site, origin: originAt(47.65, -122.36) }, 2624, 5721, 0);
  expect(early.groves).toHaveLength(4);
  expect(away.groves).toEqual(early.groves);
  for (let i = 0; i < early.trees.length; i += 6) {
    expect((away.trees[i] - away.x) / away.size).toBeCloseTo((early.trees[i] - early.x) / early.size, 6);
    expect((away.trees[i + 2] - away.z) / away.size).toBeCloseTo((early.trees[i + 2] - early.z) / early.size, 6);
    expect(away.trees.slice(i + 3, i + 6)).toEqual(early.trees.slice(i + 3, i + 6));
  }
  slow = true;
  const late = await buildTile(site, 2624, 5721, 0, false, (job) => { finish = job; });
  slow = false;
  const { grown } = await finish();
  expect(early.lamps.length).toBeGreaterThan(0);
  expect(early.trees).toHaveLength(12);
  expect(late.trees).toHaveLength(0);
  for (const key of ['lamps', 'solid', 'cars', 'signals', 'things'] as const) expect(late[key]).toEqual(early[key]);
  for (const key of ['trees', 'forms', 'groves'] as const) expect(grown![key]).toEqual(early[key]);
  expect(grown!.relief.every((v, i) => v === early.relief![i])).toBe(true);
  for (const key of ['posts', 'yard'] as const) expect([...late[key], ...grown![key]]).toEqual([...early[key]]);
});
