import * as THREE from 'three';
import { mix, smooth } from '../../shared/geo';
import { datePalm, lowland, type Region } from '../../shared/region';
import { grove } from '../../shared/species';
import { PALMS, TREE } from '../../shared/types';
import { type LookName, LOOKS, NAMES } from './grow';

/** What one plant looks like: which of LOOKS, how high and wide in metres, and its colour. */
export interface Dress { look: number; high: number; wide: number; tint: THREE.Color; moss: number; bloom?: number }
const no = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<LookName, number>;
const colours = (l?: number[]) => l?.map((c) => new THREE.Color(c));
const GREEN = NAMES.map((n) => colours(LOOKS[n].tint)!), TURNED = NAMES.map((n) => colours(LOOKS[n].turned));

/**
 * How each surveyed species is drawn: the names are those of src/shared/species.ts. From small to large, each up to a height. The second list has colours of its own, summer and then autumn.
 */
type Way = [LookName, upTo?: number][];
const ROYAL = [0x304b24, 0x364e25, 0x2b4521];
const WAYS: Record<string, Way | [Way, number[], number[]?]> = {
  'douglas fir': [['youngFir', 15], ['slimFir', 25], ['tallFir', 35], ['oldFir']], conifer: [['youngFir', 13], ['cedar', 20], ['tallFir', 34], ['oldFir']], 'red cedar': [['cedar']], hemlock: [['hemlock']],
  pine: [['pine']], spruce: [[['youngFir', 18], ['slimFir']], [0x2c3b2f, 0x324236]], cedar: [[['cedar']], [0x34432f, 0x3a4a35]], cypress: [[['spire', 9], ['lawnCedar']], [0x2f3f22, 0x36472a]],
  'bigleaf maple': [['bigleaf']], maple: [['maple', 14], ['bigleaf']], 'red maple': [[['maple']], [0x3e5422, 0x384d1f], [0x6d3525, 0x7a3e29, 0x86502b]], 'japanese maple': [[['cherry']], [0x4a231c, 0x44501f], [0x5c2c21, 0x6b3524]],
  plane: [['plane']], cherry: [['cherry']], 'small blossom': [['cherry']], pear: [['upright']], oak: [['round', 12], ['bigleaf']], elm: [['round']], birch: [['airy']], ash: [['round']], linden: [['round']], hornbeam: [['upright']],
  sweetgum: [[['sweetgum']], [0x3e5422, 0x384d1f], [0x66342c, 0x7a3e29, 0x8a562c, 0x5a3334]], ginkgo: [[['airy']], [0x4b612c], [0xa88426, 0x9e7b22]], poplar: [['upright']], alder: [[['airy']], [0x3a5023, 0x415828], [0x465726, 0x525c28]],
  holly: [[['madrona', 99]], [0x22361b, 0x273c1f]], madrona: [['madrona']], willow: [[['airy']], [0x50632f, 0x586b35]], chestnut: [['bigleaf']], shrub: [[['shrub', 3], ['cherry']], [0x2e4321, 0x344a25, 0x283b1f]],
  coconut: [['coconut']], 'feather palm': [[['royal']], ROYAL], 'fan palm': [['fan']],
  monkeypod: [['monkeypod']], mango: [['mango']], banyan: [['ficus']], 'tropical evergreen': [[['round']], [0x344c20, 0x29451e, 0x3a5526]],
  ironwood: [[['airy']], [0x3e5140, 0x43593e, 0x384c39]], 'cook pine': [[['upright']], [0x263f28, 0x2d482b]],
  'shower tree': [[['cherry']], [0xb8a82a, 0xc4b87e, 0xc08a86, 0xb3a53a]],
  poinciana: [[['monkeypod']], [0xb02410, 0x9e1c12, 0xb8300f]],
  'pink tecoma': [[['round']], [0xb76469, 0xa3545c, 0xc7847b]],
  'white tecoma': [[['cherry']], [0xc2c2ae, 0xb6b8a2, 0xcac8b4]],
};
/** Broad trees with so slim a crown are young ones: up to which height, and its radius as a share of that. LOBED: species that have leaves with lobes. */
const YOUNG = [8.2, 0.33] as const, LOBED = new Set(['maple', 'red maple', 'bigleaf maple', 'plane', 'sweetgum', 'oak', 'broadleaf']);
const LEAFY = new Set<LookName>(['maple', 'plane', 'round', 'upright', 'airy', 'cherry', 'sweetgum', 'bigleaf']);
/** What stands by itself, not in a wood, keeps its lower boughs. */
const ALONE: Partial<Record<LookName, LookName>> = { slimFir: 'youngFir', cedar: 'lawnCedar' };
const EVER = new Set(['shrub', 'holly', 'madrona']);
const BLOOM = new Set(['shower tree', 'poinciana', 'pink tecoma', 'white tecoma']);

const one = new THREE.Color();
const pick = <T>(l: T[], q: number) => l[Math.floor(q * l.length) % l.length];

/** Two in three follow the grove: rain trees on open lawns, mangoes nearer houses, ficus in tight spots. Blend the edges. */
function tropical(size: number, x: number, z: number, turn: number, wall: number, high: number, wide: number, lawn: boolean): [LookName, number] {
  const u = smooth(0, 1, x / 95 - Math.floor(x / 95)), v = smooth(0, 1, z / 95 - Math.floor(z / 95));
  const row = (z: number) => mix(grove(x, z, 3), grove(x + 95, z, 3), u), park = wall > 22 + 12 * mix(row(z), row(z + 95), v);
  const same = (turn * 107) % 1 < 2 / 3, other = (turn * 97) % 1;
  if (size >= 1.5 && wall >= 13 && (park ? same : !same && other < 0.3) && (!high || (high >= 11 && wide >= Math.max(8, high * 0.65)))) {
    if (lawn && !high && size >= 1.75 && wall >= 18 && other >= 0.89) return ['banyan', LOOKS.banyan.high];
    return ['monkeypod', Math.min(14, 8.2 * size)];
  }
  const h = high || Math.min(18, Math.max(12, size * 8.7), wall * 1.5);
  if (h >= 12 && h <= 18 && (park ? !same && other < 0.3 : same) && (!high || (wide >= h * 0.54 && wall >= h / 1.5))) return ['mango', h];
  return [same ? 'ficus' : pick(['round', 'airy', 'ficus'], other), 7.4 * size];
}

/** Where nobody has measured the trees: what is likely. */
function guess(kind: number, size: number, sort: number, turn: number, region: Region, x: number, y: number, z: number, high: number, wide: number, lawn: boolean, room?: (x: number, z: number) => number): [LookName, number] | null {
  if (PALMS[kind]) {
    const name = kind === TREE.coco ? 'coconut' : kind === TREE.fan ? 'fan' : datePalm(region) ? 'date' : 'royal';
    return [name, LOOKS[name].high * size];
  }
  if ((kind === TREE.leaf || kind === TREE.fir || kind === TREE.tall) && lowland(region, y, turn)) {
    if (region.dry > 0.6 || size < 1.4) return [pick(['ficus', 'round', 'airy', 'ficus'], sort), 7.4 * size];
    return tropical(size, x, z, turn, room ? room(x, z) : Infinity, high, wide, lawn);
  }
  // Between the firs of the northwest it is bigleaf maples and alders that grow by themselves.
  if (kind === TREE.leaf && region.conifer > 0.3 && !region.europe) return [pick(['bigleaf', 'airy', 'bigleaf', 'maple', 'round', 'bigleaf', 'airy', 'cherry'], sort), 7.4 * size];
  if (kind === TREE.leaf) return [region.dry > 0.6 ? pick(['round', 'airy', 'cherry'], sort) : pick(['maple', 'round', 'round', 'upright', 'airy', 'plane', 'bigleaf', 'cherry'], sort), 7.4 * size];
  if (kind === TREE.fir) return [size < 1.05 ? 'youngFir' : pick(['slimFir', 'cedar', 'tallFir', 'hemlock', 'slimFir'], (turn * 97) % 1), 12 * size];
  if (kind === TREE.tall) return [pick(['tallFir', 'oldFir', 'cedar', 'hemlock', 'oldFir', 'slimFir'], (turn * 97) % 1), 12.6 * size];
  if (kind === TREE.pine) return ['pine', 10.5 * size];
  return null;
}
/** Fills in what a plant looks like. False: no model for it. high and wide: surveyed height and radius. y: metres above the sea. */
export function dress(out: Dress, region: Region, kind: number, size: number, x: number, z: number, turn: number, species?: string, high = 0, wide = 0, y = 0, room?: (x: number, z: number) => number, lawn = true): boolean {
  const lone = (turn * 31) % 1 < 0.22, sort = lone ? (turn * 97) % 1 : grove(x, z, 1), fall = lone ? (turn * 53) % 1 : grove(x, z, 2);
  if (region.snow && kind === TREE.leaf && !(species && EVER.has(species))) return false;
  const way = species ? WAYS[species] : undefined;
  let name: LookName, own: number[] | undefined, late: number[] | undefined;
  if (way) {
    const list = (Array.isArray(way[0]) && Array.isArray(way[0][0]) ? way[0] : way) as Way;
    if (list !== way) [, own, late] = way as [Way, number[], number[]?];
    name = (list.find(([, to]) => !to || high <= to) ?? list[list.length - 1])[0];
    if (species === 'banyan' && high >= 10 && region.dry <= 0.6 && lowland(region, y, turn)) name = 'banyan';
    else if (LEAFY.has(name) && high < YOUNG[0] && wide < high * YOUNG[1] && species !== 'ironwood' && species !== 'cook pine') name = LOBED.has(species!) ? 'young' : 'slip';
    // A slim conifer has boughs all the way down, whatever its species. A pine that slim would be a pole with a tuft.
    else if (kind === TREE.cypress) name = high < 14 ? 'spire' : 'lawnCedar';
    else if (kind !== TREE.tall && high < 22) name = ALONE[name] ?? name;
  } else {
    const g = guess(kind, size, sort, turn, region, x, y, z, high, wide, lawn, room);
    if (!g) return false;
    name = g[0]; if (!high) high = g[1];
    if (name === 'royal' && lowland(region, y, turn)) own = ROYAL;
  }
  const l = LOOKS[name], k = high / l.high;
  out.look = no[name]; out.high = high;
  // A crown was measured from above, where neighbours run into each other. So its width counts only within reason.
  out.wide = wide ? Math.min(1.5, Math.max(0.65, wide / l.wide / k)) * k * l.wide : l.wide * k * (0.88 + ((turn * 71) % 1) * 0.26);
  if (name === 'monkeypod') out.wide = Math.min(l.wide, wide || l.wide * k);
  if (name === 'mango') out.wide = Math.min(l.wide * k, wide || Infinity);
  if (name === 'banyan') out.wide = wide || l.wide * k;
  if (wide && way && (l.palm || species === 'cook pine')) out.wide = wide;
  // The simple coconut leans a fixed distance, whatever its height.
  if (l.palm && !wide) out.wide = l.wide * (name === 'coconut' ? 1 : 0.85 + 0.15 * size);
  const yellow = !l.palm && !region.tropic && fall < region.fall * (species ? 1.25 : 1) && !(species && EVER.has(species)), q = lone ? (turn * 100) % 1 : (sort * 41 + ((turn * 100) % 1) * 0.35) % 1;
  if (own) out.tint.set(pick(yellow && late ? late : own, q)); else out.tint.copy(pick((yellow && TURNED[out.look]) || GREEN[out.look], q));
  // The low sun is yellow itself, so leaves that are still green are a cool green, and turned ones not too bright.
  const dim = (0.86 + ((turn * 37) % 1) * 0.3) * (yellow ? 0.86 : 0.9); out.tint.r *= dim * (yellow ? 1 : 0.98); out.tint.g *= dim; out.tint.b *= dim * (yellow ? 1 : kind === TREE.leaf ? 1.9 : 1.6);
  // No two trees are of quite the same green.
  one.setRGB(0.94 + ((turn * 59) % 1) * 0.14, 1, 0.9 + ((turn * 83) % 1) * 0.2); out.tint.multiply(one);
  out.moss = (l.moss ?? 0.12) * (region.dry > 0.35 ? 0 : 0.5 + ((turn * 43) % 1) * 0.6);
  out.bloom = species && BLOOM.has(species) ? .08 + .3 * ((turn * 79) % 1) : 0;
  return true;
}
