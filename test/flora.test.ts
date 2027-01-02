// @ts-expect-error the project does not carry the types of node
import { readdirSync, readFileSync } from 'node:fs';
import { type BufferGeometry, Color, Line3, type Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { Flora, pagesOf, step, understorey } from '../src/scene/flora';
import { BARK, Body, V } from '../src/scene/flora/body';
import { EVEN, LOOKS, type LookName, NAMES, pageOf } from '../src/scene/flora/grow';
import { dress } from '../src/scene/flora/kinds';
import { originAt, tileSize } from '../src/shared/geo';
import { type Region, regionFor } from '../src/shared/region';
import { speciesOf } from '../src/shared/species';
import { TREE } from '../src/shared/types';
import { Ground, LAWN, Mask, WOOD } from '../src/worker/geom';
import { kindOf, treesOf } from '../src/worker/grove';
import { plant } from '../src/worker/streets';
import { unpack } from '../src/worker/survey';

const honolulu = regionFor(21.31, -157.85, 'us'), singapore = regionFor(1.29, 103.85, 'sg'), miami = regionFor(25.8, -80.2, 'us'), dubai = regionFor(25.2, 55.27, 'ae');
const seattle = regionFor(47.61, -122.33, 'us'), paris = regionFor(48.86, 2.35, 'fr'), rome = regionFor(41.9, 12.5, 'it');
function tree(region: Region, turn = 0, size = 1.8, y = 0, kind = TREE.leaf, species?: string, high = 0, wide = 0, room?: () => number) {
  const d = { look: -1, high: 0, wide: 0, tint: new Color(), moss: 0 };
  expect(dress(d, region, kind, size, 0, 0, turn, species, high, wide, y, room)).toBe(true);
  return { ...d, name: NAMES[d.look] };
}

it('fades on both sides of the tropics', () => {
  for (const sign of [-1, 1]) {
    expect(regionFor(sign * 23.5, 105).tropic).toBe(1);
    expect(regionFor(sign * 25.25, 105).tropic).toBeCloseTo(0.5);
    expect(regionFor(sign * 27, 105).tropic).toBe(0);
  }
  for (const r of [honolulu, singapore, miami]) {
    expect(tree(r).name).toBe('monkeypod');
    expect(tree(r, 0, 1).name).toBe('ficus');
  }
  expect(tree(miami, 0.006).name).toBe('airy');
  expect(tree({ ...singapore, fall: 1 }, 0.004).tint).toEqual(tree(singapore, 0.004).tint);
});

it('favours rain trees on lawns and mangoes near houses, with some other trees in each grove', () => {
  for (const [room, favourite] of [[36, 'monkeypod'], [16, 'mango'], [5, 'ficus']] as const) {
    const grove = Array.from({ length: 300 }, (_, i) => tree(honolulu, i * 2.39996 % 6.28, 1.8, 20, TREE.leaf, undefined, 0, 0, () => room).name);
    const most = grove.filter((n) => n === favourite).length;
    expect(most).toBeGreaterThan(170);
    expect(most).toBeLessThan(250);
    expect(grove).not.toContain('madrona');
    expect(new Set(grove).size).toBeGreaterThan(2);
  }
});

it('changes only guessed northern conifers, in the lowlands only', () => {
  const bogota = regionFor(4.65, -74.08, 'co');
  const size = 120, mask = new Mask(size, 128);
  mask.fill([[0, 0, size, 0, size, size, 0, size]], WOOD);
  const wood = (region: Region, y: number) => {
    const out: number[] = [];
    plant(new Ground(2, size, new Float32Array(9).fill(y)), mask, region, out, 0, 0, 7);
    return out;
  };
  const low = wood(honolulu, 10), high = wood(honolulu, 1600), kinds = (l: number[]) => l.filter((_, i) => i % 6 === 4);
  expect(kinds(low).every((k) => k !== TREE.fir && k !== TREE.tall)).toBe(true);
  for (const list of [high, wood(bogota, 2640), wood(seattle, 10)]) expect(kinds(list).some((k) => k === TREE.fir || k === TREE.tall)).toBe(true);
  expect(low.filter((_, i) => i % 3 !== 1)).toEqual(high.filter((_, i) => i % 3 !== 1));
  for (const k of [TREE.fir, TREE.tall]) {
    expect(tree(honolulu, 0, 1.8, 10, k).name).toBe('monkeypod');
    expect(tree(bogota, 0, 1.8, 2640, k).name).toBe(tree(seattle, 0, 1.8, 10, k).name);
  }
  for (const name of ['madrona', 'holly']) expect(tree(honolulu, 0, 2, 10, TREE.leaf, name, 14, 6).name).toBe('madrona');
  expect(tree(honolulu, 0, 2, 10, TREE.fir, 'hemlock', 14, 6).name).toBe('hemlock');
});

function park(region: Region, seen = true) {
  const size = 120, mask = new Mask(size, 128), out: number[] = [];
  mask.fill([[0, 0, size, 0, size, size, 0, size]], LAWN);
  plant(new Ground(2, size, new Float32Array(9).fill(10)), mask, region, out, 400, -600, 7, seen ? { wooded: () => 0.83, shade: () => 55 } : null);
  return out;
}

it('leaves lawn between the largest tropical crowns and keeps smaller trunks clear', () => {
  const a = park(honolulu), trees = Array.from({ length: a.length / 6 }, (_, i) => a.slice(i * 6, i * 6 + 6));
  const big = (t: number[]) => t[4] === TREE.leaf && t[3] >= 1.4;
  expect(trees.filter(big).length).toBeGreaterThan(30);
  expect(trees.some((t) => t[4] === TREE.palm)).toBe(true);
  for (const t of trees.filter(big)) for (const u of trees) if (t !== u) {
    expect(Math.hypot(t[0] - u[0], t[2] - u[2])).toBeGreaterThanOrEqual(big(u) ? 13 : 7);
  }
  expect(park(honolulu)).toEqual(a);
});

it('keeps Seattle planting byte for byte with and without a photo', () => {
  const checksum = (seen: boolean) => new Uint8Array(new Float32Array(park(seattle, seen)).buffer).reduce((h, b) => Math.imul(h ^ b, 16777619) >>> 0, 2166136261);
  expect(checksum(true)).toBe(445578454);
  expect(checksum(false)).toBe(4086106482);
});

// Recover the length of the uncut square from each edge. Three squares across the page.
function sprayLengths(g: BufferGeometry) {
  const { position, uv } = g.attributes, index = g.index!;
  let shortest = Infinity, longest = 0;
  for (let i = 0; i < g.groups[0].count; i++) {
    const a = index.getX(i), b = index.getX(i % 3 === 2 ? i - 2 : i + 1);
    const d = Math.hypot(position.getX(a) - position.getX(b), position.getY(a) - position.getY(b), position.getZ(a) - position.getZ(b));
    const length = d / Math.hypot(3 * (uv.getX(a) - uv.getX(b)), uv.getY(a) - uv.getY(b));
    shortest = Math.min(shortest, length); longest = Math.max(longest, length);
  }
  return { shortest, longest };
}

it('keeps the mango broad and low with short sprays at each distance', () => {
  for (const level of [0, 1, 2] as const) {
    const body = LOOKS.mango.grow(level), g = body.done(), { position, leaf } = g.attributes;
    expect(body.tris).toBeLessThanOrEqual([26000, 9500, 3200][level]);
    expect(sprayLengths(g).longest).toBeLessThanOrEqual([1.1, 1.45, 1.95][level]);
    let low = Infinity, high = 0, wide = 0, left = Infinity, right = -Infinity;
    for (let i = 0; i < position.count; i++) if (!leaf.getW(i)) {
      low = Math.min(low, position.getY(i)); high = Math.max(high, position.getY(i));
      wide = Math.max(wide, Math.hypot(position.getX(i), position.getZ(i)));
      left = Math.min(left, position.getX(i)); right = Math.max(right, position.getX(i));
    }
    expect(low).toBeCloseTo(3, 0);
    expect(high).toBeCloseTo(15, 0);
    expect(wide).toBeCloseTo(8.5, 0);
    expect(right - left).toBeGreaterThan(high * 0.98);
  }
});

it('keeps the ficus crown on short, well-lit sprays at each distance', () => {
  expect(pageOf('ficus')).toBe('ficus');
  for (const level of [0, 1, 2] as const) {
    const body = LOOKS.ficus.grow(level), g = body.done(), { position, leaf } = g.attributes;
    let low = Infinity, high = 0, wide = 0, shade = 1;
    for (let i = 0; i < position.count; i++) if (!leaf.getW(i)) {
      low = Math.min(low, position.getY(i)); high = Math.max(high, position.getY(i));
      wide = Math.max(wide, Math.hypot(position.getX(i), position.getZ(i)));
      shade = Math.min(shade, leaf.getX(i));
    }
    expect(body.tris).toBeLessThanOrEqual([16000, 6000, 2200][level]);
    expect(sprayLengths(g).longest).toBeLessThanOrEqual([0.85, 1.25, 1.7][level]);
    expect(shade).toBeGreaterThanOrEqual(0.45);
    expect(low).toBeCloseTo(2.6, 0);
    expect(high).toBeCloseTo(11, 0);
    expect(wide).toBeCloseTo(4.7, 0);
  }
});

it('never makes a surveyed tree yield to one the game thought up', () => {
  const flora = Object.assign(Object.create(Flora.prototype), { region: honolulu, coats: new WeakMap(), rows: new WeakMap() }), names = ['broadleaf', 'monkeypod'];
  const row = (x: number, form: number, h: number, r: number) => flora.coat(Float32Array.of(x, 0, 0, 2, 0, 0.2, form, h, r, 0), 10, false, names) as Float32Array;
  const real = row(0, 1, 9, 6), near = row(5, 1, 9, 6), guess = new Float32Array(18);
  guess.set([8, 0, 0, 0, 1, 1, NAMES.indexOf('mango'), 0, 0, 0, 0, 0.5, 15]);
  understorey([guess, near, real]);
  expect([real, near, guess].map((d) => NAMES[d[6]])).toEqual(['monkeypod', 'monkeypod', 'slip']);
});

it('keeps palms out of a broad crown in the next block in either order', () => {
  const block = (name: keyof typeof LOOKS, x: number) => {
    const a = new Float32Array(18);
    a.set([x, 1, 0, 0, 1, 1, NAMES.indexOf(name)]);
    return a;
  };
  for (const name of ['mango', 'monkeypod', 'banyan'] as const) for (const reverse of [false, true]) {
    const tree = block(name, 130), near = block('royal', 124), far = block('royal', 115), row = [tree, near, far];
    understorey(reverse ? row.reverse() : row);
    expect(NAMES[near[6]]).toBe('slip');
    expect(NAMES[far[6]]).toBe('royal');
    const closer = block(name, 121);
    understorey([...row, closer]);
    expect(NAMES[near[6]]).toBe('royal');
    understorey([closer, ...row]);
    expect(NAMES[near[6]]).toBe('royal');
  }
});

it('gives broad crowns room, keeps the fullest whichever block comes first, and gives a tree back when its neighbour goes', () => {
  const at = (x: number, wide: number, name: LookName = 'mango') => { const d = new Float32Array(18); d.set([x, 0, 0, 0, 1, wide, NAMES.indexOf(name), 0.1, 0.2, 0.3, 0, 0.5, 15, 0, 0, 0, 0, 1.4]); return d; };
  for (const reverse of [false, true]) {
    const small = at(100, 0.7), large = at(106, 1), free = at(118, 0.9), row = [small, large, free];
    understorey(reverse ? [...row].reverse() : row);
    expect(row.map((d) => NAMES[d[6]])).toEqual(['slip', 'mango', 'mango']);
    understorey([small, free]);
    expect(NAMES[small[6]]).toBe('mango');
    expect(small[5]).toBeCloseTo(0.7); expect(small[17]).toBeCloseTo(1.4);
  }
  const pod = at(100, 0.8, 'monkeypod'), full = at(108, 0.95);
  understorey([pod, full]);
  expect([pod, full].map((d) => [NAMES[d[6]], d[17] > 0])).toEqual([['slip', false], ['mango', true]]);
  const maples = [at(100, 1, 'maple'), at(102, 1, 'maple'), at(130, 1)];
  understorey(maples);
  expect(maples.map((d) => NAMES[d[6]])).toEqual(['maple', 'maple', 'mango']);
});

it('keeps the rain tree canopy shallow and the low forks open at each distance', () => {
  for (const level of [0, 1, 2] as const) {
    const body = LOOKS.monkeypod.grow(level), g = body.done(), { position, leaf } = g.attributes;
    expect(body.tris).toBeLessThanOrEqual([24000, 9000, 3000][level]);
    let low = Infinity, high = 0, wide = 0;
    for (let i = 0; i < position.count; i++) if (!leaf.getW(i)) {
      low = Math.min(low, position.getY(i)); high = Math.max(high, position.getY(i));
      wide = Math.max(wide, Math.hypot(position.getX(i), position.getZ(i)));
    }
    const { shortest, longest } = sprayLengths(g);
    expect(shortest).toBeGreaterThanOrEqual(0.7);
    expect(longest).toBeLessThanOrEqual([1.1, 1.4, 1.9][level]);
    expect(low).toBeGreaterThan(7.5);
    expect(high).toBeCloseTo(14, 0);
    expect(wide).toBeCloseTo(11, 0);
    expect((high - low) / (wide * 2)).toBeCloseTo(0.25, 1);
  }
});

it('chooses tropical broad trees by apparent crown width without moving the other steps', () => {
  const d = new Float32Array(18);
  d[5] = 1; d[6] = NAMES.indexOf('monkeypod'); d[12] = 16.5;
  const steps = () => [0, 1, 2].map((k) => Math.round(step(k, d, 0, 1)));
  expect(steps()).toEqual([55, 114, 176]);
  d[5] = 0.5;
  expect(steps()).toEqual([28, 57, 88]);
  d[6] = NAMES.indexOf('mango');
  expect(steps()).toEqual([22, 43, 68]);
  d[5] = 1;
  expect(steps()).toEqual([44, 85, 136]);
  d[6] = NAMES.indexOf('ficus');
  expect(steps()).toEqual([21, 40, 75]);
  // Thick woods and phones bring every plant's steps closer.
  expect(step(0, d, 0, 0.6)).toBeCloseTo(step(0, d, 0, 1) * 0.6);
  d[6] = NAMES.indexOf('round'); d[12] = 12;
  expect(steps()).toEqual([25, 53, 84]);
  d[12] = 44;
  expect(steps()).toEqual([28, 85, 200]);
});

it('keeps the geometry, cards and shading of all other looks byte for byte', () => {
  for (const level of [0, 1, 2] as const) {
    let h = 2166136261;
    for (const name of NAMES) if (name !== 'banyan') {
      const look = JSON.stringify([name, LOOKS[name], EVEN[name], pageOf(name)]);
      for (const byte of new TextEncoder().encode(look)) h = Math.imul(h ^ byte, 16777619) >>> 0;
      const g = LOOKS[name].grow(level).done();
      for (const a of [...Object.values(g.attributes), g.index!]) {
        for (const byte of new Uint8Array(a.array.buffer)) h = Math.imul(h ^ byte, 16777619) >>> 0;
      }
    }
    expect(h).toBe([3340651035, 651912172, 3118753500][level]);
  }
});

it('keeps the shorter surveyed banyans as ficus', async () => {
  const size = tileSize(originAt(21.345, -157.85));
  let big = 0, small = 0;
  for (const file of readdirSync('public/honolulu')) if (file.startsWith('s-trees-')) {
    const sheet = await unpack(new Uint8Array(readFileSync(`public/honolulu/${file}`)).buffer);
    for (const t of treesOf(sheet, size, true)) if (t.s === speciesOf('banyan')) {
      const d = tree(honolulu, 0, 1, 0, TREE.leaf, 'banyan', t.h, t.r);
      expect(d.name).toBe(t.h >= 10 ? 'banyan' : 'ficus');
      if (d.name === 'banyan') big++; else small++;
    }
  }
  expect([big, small]).toEqual([188, 292]);
});

it('gives a few of the largest open lawn sites to banyans only in wet tropical lowlands', () => {
  const d = { look: -1, high: 0, wide: 0, tint: new Color(), moss: 0 };
  const row = (region: Region, wall = 36, size = 1.8, y = 10, lawn = true) => Array.from({ length: 4096 }, (_, i) => {
    dress(d, region, TREE.leaf, size, 0, 0, i * 2.39996 % 6.28, undefined, 0, 0, y, () => wall, lawn);
    return NAMES[d.look];
  });
  for (const region of [honolulu, singapore]) {
    const stand = row(region), share = stand.filter(n => n === 'banyan').length / stand.length;
    expect(share).toBeGreaterThan(0.05);
    expect(share).toBeLessThanOrEqual(1 / 12);
    expect(stand.filter(n => n === 'monkeypod').length).toBeGreaterThan(stand.length / 2);
    expect(row(region, 36, 1.8, 10, false)).toEqual(stand.map(n => n === 'banyan' ? 'monkeypod' : n));
    expect(tree(region, 0, 1, 0, TREE.leaf, 'banyan', 10, 6.4)).toMatchObject({ name: 'banyan', high: 10, wide: 6.4 });
    expect(tree(region, 0, 1, 0, TREE.leaf, 'banyan', 9.99, 6.4).name).toBe('ficus');
  }
  for (const trees of [row(honolulu, 17.99), row(singapore, 36, 1.6), row(singapore, 36, 2, 1500), row(dubai), row(seattle), row(rome)]) {
    expect(trees).not.toContain('banyan');
  }
});

it('keeps the banyan wide, open below and on small fig sprays', () => {
  expect(pageOf('banyan')).toBe('ficus');
  for (const level of [0, 1, 2] as const) {
    const body = LOOKS.banyan.grow(level), g = body.done(), { position, leaf } = g.attributes;
    let low = Infinity, high = 0, wide = 0, shade = 1;
    for (let i = 0; i < position.count; i++) {
      shade = Math.min(shade, leaf.getX(i));
      if (leaf.getW(i)) continue;
      low = Math.min(low, position.getY(i)); high = Math.max(high, position.getY(i));
      wide = Math.max(wide, Math.hypot(position.getX(i), position.getZ(i)));
    }
    expect(body.tris).toBeLessThanOrEqual([30000, 10000, 3400][level]);
    expect(sprayLengths(g).longest).toBeLessThanOrEqual([0.95, 1.35, 1.9][level]);
    expect(shade).toBeGreaterThanOrEqual(0.45);
    expect(low).toBeCloseTo(5, 0);
    expect(high).toBeCloseTo(17, 0);
    expect(wide).toBeCloseTo(14, 0);
  }
});

it('joins every aerial root to the wood and sinks the same pillars into the ground at each distance', ({ onTestFinished }) => {
  const tube = vi.spyOn(Body.prototype, 'tube');
  onTestFinished(() => { tube.mockRestore(); });
  const feet = [];
  for (const level of [0, 1, 2] as const) {
    tube.mockClear();
    const { position, leaf, uv } = LOOKS.banyan.grow(level).done().attributes;
    const paths = tube.mock.calls.map(([path]) => path);
    const reach = (p: Vector3) => Math.hypot(p.x, p.z);
    const arms = paths.filter(p => p[0].y < 1 && reach(p.at(-1)!) > 9);
    const limbs = arms.flatMap(p => p.slice(1).map((q, i) => new Line3(p[i], q)));
    const attached = (p: Vector3) => limbs.some(l => l.closestPointToPoint(p, true, V()).distanceTo(p) < 0.001);
    const pillars = paths.filter(p => p[0].y < 2 && reach(p[0]) >= 3 && p.at(-1)!.y - p[0].y > 3 && reach(p.at(-1)!.clone().sub(p[0])) < 1);
    const bases = new Set(pillars.map(p => p[0]));
    expect(bases.size).toBeGreaterThanOrEqual(7);
    expect(bases.size).toBeLessThanOrEqual(12);
    for (const p of pillars) {
      expect(attached(p.at(-1)!)).toBe(true);
      expect(p[0].y).toBeLessThanOrEqual(0);
      expect(reach(p[0])).toBeLessThanOrEqual(10);
    }
    feet.push([...bases]);
    let roots = 0, top = 0, width = 0;
    for (let j = 0; j < position.count; j++) if (Math.round(leaf.getW(j) * 8) === BARK.root) {
      const left = V().fromBufferAttribute(position, j), right = V().fromBufferAttribute(position, j + 1);
      if (uv.getY(j) === 0) {
        top = left.y; width = left.distanceTo(right);
        expect(attached(left.lerp(right, 0.5))).toBe(true);
      } else if (uv.getY(j) === 1) {
        expect(left.y).toBeGreaterThan(0);
        expect(top - left.y).toBeGreaterThanOrEqual(0.5);
        expect(top - left.y).toBeLessThanOrEqual(5.001);
        expect(left.distanceTo(right)).toBeLessThan(width * 0.2);
        roots++;
      }
      j++;
    }
    expect(roots).toBeGreaterThan(40);
  }
  expect(feet[1]).toEqual(feet[0]);
  expect(feet[2]).toEqual(feet[0]);
});

it('checks two full banyan radii across grid cells and collides only with the surviving mass', async ({ onTestFinished }) => {
  vi.stubGlobal('document', { createElement: () => ({}) }); vi.stubGlobal('matchMedia', () => ({ matches: false }));
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const { World, Cells } = await import('../src/world');
  const trees = [15.75, 32.25].map(x => {
    const a = new Float32Array(18);
    a.set([x, 0, 0, 0, 1, 1, NAMES.indexOf('banyan')]);
    return a;
  });
  const trunks = new Map<string, number>(), posts = new Cells(16);
  for (const [i, d] of trees.entries()) posts.add(i * 4, d[0], 0, d[0], 0, 2.5);
  const tile = { posts, walls: new Cells(24), data: { posts: Float32Array.of(15.75, 0, 0.2, 9, 32.25, 0, 0.2, 9) } };
  const world = Object.assign(Object.create(World.prototype), { trunks, around: () => [tile], still: new Cells(24), bystanders: [] });
  const hit = (x: number) => world.push({ x: x + 1.2, z: 0 }, 0.4);
  understorey(trees, trunks);
  expect(trees.map(t => NAMES[t[6]])).toEqual(['banyan', 'slip']);
  expect(hit(15.75)).toBeCloseTo(0.56);
  expect(hit(32.25)).toBe(0);
  understorey([trees[1]], trunks);
  expect(hit(15.75)).toBe(0);
  expect(hit(32.25)).toBeCloseTo(0.56);
});

it('keeps rain trees out of the mountains, desert and narrow gaps', () => {
  const bogota = regionFor(4.65, -74.08, 'co');
  expect(tree(bogota, 0, 1.8, 2640).name).toBe('maple');
  expect(tree(singapore, 0, 1.8, 1501).name).toBe('maple');
  expect(tree(dubai).name).toBe('ficus');
  expect(tree(honolulu, 0, 2, 0, TREE.leaf, 'broadleaf', 14, 3).name).toBe('ficus');
  expect(tree(honolulu, 0, 2, 0, TREE.leaf, 'plane', 14, 11).name).toBe('plane');
});

it('checks the pavement and walls in the next cell before spreading a crown', async ({ onTestFinished }) => {
  vi.stubGlobal('document', { createElement: () => ({}) }); vi.stubGlobal('matchMedia', () => ({ matches: false }));
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const { World, Cells } = await import('../src/world');
  const walls = new Cells(24), solid = [30, 0, 30, 30];
  walls.add(0, 30, 0, 30, 30, 2);
  const world = Object.assign(Object.create(World.prototype), { surface: () => 'open', around: () => [{ walls, data: { firm: 4, solid } }], still: new Cells(24), bodies: [] });
  const at = (x: number) => tree(honolulu, 0, 2, 0, TREE.leaf, undefined, 0, 0, () => world.roomForTree(x, 15)).name;
  expect(at(24)).toBe('ficus');
  expect(at(20)).toBe('mango');
  expect(at(-5)).toBe('monkeypod');
  world.surface = () => 'walk';
  expect(at(15)).toBe('ficus');
});

it('replaces all three simple palms with local crowns', () => {
  for (const [r, kind, name] of [[honolulu, TREE.coco, 'coconut'], [singapore, TREE.palm, 'royal'], [miami, TREE.palm, 'royal'], [dubai, TREE.palm, 'date'], [regionFor(41.9, 12.5, 'it'), TREE.palm, 'date'], [regionFor(34.05, -118.3, 'us'), TREE.fan, 'fan']] as const) {
    expect(Flora.prototype.covers(kind)).toBe(true);
    expect(tree(r, 0, 1, 0, kind).name).toBe(name);
  }
});

it('dresses the surveyed palms, flowering crowns and slender evergreens of Honolulu', () => {
  const mask = new Mask(120, 128);
  for (const [species, look, kind] of [
    ['coconut', 'coconut', TREE.coco], ['feather palm', 'royal', TREE.palm], ['fan palm', 'fan', TREE.fan],
    ['monkeypod', 'monkeypod'], ['mango', 'mango'], ['banyan', 'ficus'], ['tropical evergreen', 'round'],
    ['ironwood', 'airy'], ['cook pine', 'upright'], ['shower tree', 'cherry'], ['poinciana', 'monkeypod'], ['pink tecoma', 'round'], ['white tecoma', 'cherry'],
  ] as const) for (const h of [6, 20]) {
    const r = h * (species === 'cook pine' ? .14 : species === 'ironwood' ? .24 : .5);
    const k = kindOf({ s: speciesOf(species), h, r, x: 50, z: 50, known: true, pit: false, trunk: .3 }, mask);
    expect(k).toBe(kind ?? TREE.leaf);
    expect(Flora.prototype.covers(k, true)).toBe(true);
    expect(tree(honolulu, 0, 1, 0, k, species, h, r).name).toBe(species === 'banyan' && h >= 10 ? 'banyan' : look);
  }
});

it('fetches the plants of the tropics only where they grow', () => {
  expect(pagesOf(seattle)).toEqual(['leaves']);
  expect(pagesOf(miami)).toContain('palms');
  expect(pagesOf(honolulu)).toEqual(['leaves', 'palms', 'monkeypod', 'ficus', 'mango']);
});

it('keeps the same eight broadleaf choices in Seattle and Paris', () => {
  const row = (r: Region) => [0, 0.0015, 0.003, 0.004, 0.006, 0.1, 0.101, 0.102].map((t) => tree(r, t).name);
  expect(row(seattle)).toEqual(['bigleaf', 'airy', 'bigleaf', 'maple', 'round', 'bigleaf', 'airy', 'cherry']);
  expect(row(paris)).toEqual(['maple', 'round', 'round', 'upright', 'airy', 'plane', 'bigleaf', 'cherry']);
});
