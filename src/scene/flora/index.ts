import * as THREE from 'three';
import { plan } from '../../machine';
import { turn } from '../../shared/ask';
import type { Region } from '../../shared/region';
import { FORM } from '../../shared/species';
import { PALMS, PLOT, TREE } from '../../shared/types';
import { LIT, lit } from '../light';
import { place } from '../many';
import { world as shared } from '../materials';
import { once, small } from '../pack';
import { Far } from './far';
import { EVEN, type Level, type LookName, LOOKS, NAMES, type PageName, pageOf } from './grow';
import { type Dress, dress } from './kinds';
import { barkSkin, FOLIAGE, leafSkin, pageFor, type Pictures, pictures, shadeOf } from './skin';

// Plants made of scanned leaves, needles and bark. They come after the first ride has begun and take the place of the simple trees in trees.ts.
// Each has four versions: every leaf, half of them, a few large cards, and a picture of itself.

interface Stock { p: Pictures; /** Empty for looks whose page has not been fetched. */ shapes: THREE.BufferGeometry[][]; far: Far; /** The shaders for the distant pictures are there. */ set: boolean; /** Looks whose distant picture is taken. */ drawn: Set<number>; /** For each of LOOKS: leaves, bark. */ skins: THREE.Material[][]; shade: THREE.Material[]; warm?: Promise<unknown>; ready: boolean }
const breath = () => new Promise<void>((ok) => setTimeout(ok, 8));
/** All looks of one page. Grown a little at a time, so that no picture has to wait for them. */
async function fill(s: Stock, name: PageName, page: Pictures['leaves']) {
  const leaves = leafSkin(page), shade = shadeOf(page), grown: [number, THREE.BufferGeometry[]][] = [];
  for (const [k, n] of NAMES.entries()) {
    if (pageOf(n) !== name) continue;
    const l: THREE.BufferGeometry[] = [];
    for (const level of [0, 1, 2] as Level[]) { l.push(LOOKS[n].grow(level).done()); await breath(); }
    grown.push([k, l]);
  }
  // All at once: another city may be drawing its distant pictures meanwhile.
  s.p[name] = page;
  for (const [k, l] of grown) { s.skins[k] = [leaves, barkSkin(s.p, LOOKS[NAMES[k]])]; s.shade[k] = shade; s.shapes[k] = l; }
}
/** What every city needs. */
const stock = once<Stock>(async () => {
  const p = await pictures(), s: Stock = { p, shapes: NAMES.map(() => []), far: new Far(p), set: false, drawn: new Set(), skins: [], shade: [], ready: false };
  await fill(s, 'leaves', p.leaves);
  return s;
}, plan.trees);
/** Palms and the broad trees of the tropics come only where they grow. Elsewhere a palm keeps its simple shape. */
export const pagesOf = (r: Region): PageName[] => ['leaves', ...(r.palm > 0 || r.tropic > 0 ? ['palms'] as const : []), ...(r.tropic > 0 ? ['monkeypod', 'ficus', 'mango'] as const : [])];
const coming = new Map<PageName, Promise<void>>();
function bring(s: Stock, name: PageName) {
  let p = coming.get(name);
  if (!p) coming.set(name, p = turn(async () => fill(s, name, await pageFor(name))).catch((e) => { coming.delete(name); throw e; }));
  return p;
}
/** The next look whose distant picture is still to be taken, or -1. */
const undrawn = (s: Stock) => s.shapes.findIndex((l, k) => l.length > 0 && !s.drawn.has(k));

/** The same shape for many plants. Only what is new goes to the graphics card. */
class Herd {
  readonly mesh: THREE.InstancedMesh; n = 0; readonly own: THREE.InstancedBufferAttribute;
  /** For shadows only: how many of them reach the first shadow map, the first two, all. */ readonly upTo = [0, 0, 0];
  constructor(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], readonly max: number, shade?: THREE.Material) {
    const own = new THREE.BufferGeometry();
    for (const k in g.attributes) own.setAttribute(k, g.attributes[k]);
    for (const q of g.groups) own.addGroup(q.start, q.count, q.materialIndex);
    own.setIndex(g.index); own.setAttribute('own', this.own = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4));
    this.mesh = new THREE.InstancedMesh(own, m, max); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    for (const a of [this.own, this.mesh.instanceMatrix, this.mesh.instanceColor]) a.setUsage(THREE.DynamicDrawUsage);
    Object.assign(this.mesh, { count: 0, visible: false, frustumCulled: false, castShadow: !!shade, receiveShadow: true });
    if (!shade) return;
    this.mesh.customDepthMaterial = shade as THREE.MeshDepthMaterial;
    this.mesh.onBeforeShadow = (_r, _o, _c, s) => { const half = (s as THREE.OrthographicCamera).right; this.mesh.count = this.upTo[half < 20 ? 0 : half < 100 ? 1 : 2]; };
    this.mesh.onAfterShadow = () => { this.mesh.count = 0; };
  }
  get full() { return this.n >= this.max; }
  /** d, i: where it stands in a list of dressed plants. Cards use the trunk thickness slot for their range. */
  add(d: Float32Array, i: number, swap: number, second: number, version = 0, end = 0) {
    const same = SAME[d[i + 6]], even = same.bright[version], o = this.n * 3, q = this.n++ * 4, c = this.mesh.instanceColor!.array as Float32Array, w = this.own.array as Float32Array;
    place(this.mesh.instanceMatrix.array as Float32Array, this.n - 1, d[i], d[i + 1], d[i + 2], d[i + 3], 0, d[i + 5], 0, d[i + 4] / d[i + 5]);
    c[o] = d[i + 7] * even; c[o + 1] = d[i + 8] * even; c[o + 2] = d[i + 9] * even; w[q] = swap; w[q + 1] = second; w[q + 2] = d[i + 11] * 0.99 + Math.round((1 - same.thin[version]) * 32); w[q + 3] = version === 3 ? end : d[i + 17];
    // The distant picture has no separate boughs. Give it their average colour.
    if (version === 3 && d[i + 10] < 0) for (let j = 0; j < 3; j++) c[o + j] += (FOLIAGE[j] * even - c[o + j]) * (1 + d[i + 10]);
  }
  done() {
    this.mesh.visible = this.n > 0;
    if (!this.mesh.castShadow) this.mesh.count = this.n;
    if (this.n) for (const a of [this.own, this.mesh.instanceMatrix, this.mesh.instanceColor!]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
  close() { this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

/** Numbers of a dressed plant: x, y, z, turn, how much higher and wider than its model, which look, red, green, blue, moss (negative: share in flower), a number of its own, and its size in metres. Then what frame() remembers:
 * the version you see, the one that takes its place, how far that has come (0 none), and in which picture it was last seen. Last how much thicker its trunk is than that of the model. */
const N = 18;
const mango = NAMES.indexOf('mango'), ficus = NAMES.indexOf('ficus'), rain = NAMES.indexOf('monkeypod'), banyan = NAMES.indexOf('banyan'), slip = NAMES.indexOf('slip'), round = NAMES.indexOf('round'), royal = NAMES.indexOf('royal');
/** Names that say little about the tree. */
const VAGUE = new Set(['palm', 'broadleaf', 'conifer']);
const replaced = new WeakMap<Float32Array, Map<number, Float32Array>>();
/** Which plants of a block really stand there and are of a known species. They make no room for the ones the game thought up. */
const surveyed = new WeakMap<Float32Array, Set<number>>();

/** Two broad crowns whose trunks are nearer than this share of their radii together have no room for each other. The one nearer its full width stays, whatever its kind, and the other is a young tree below it. */
export const ROOM = 0.62;
/** Index the whole stand before checking crowns and palms, including those in the next block or tile.
 * A small tree underneath keeps the trunk the rider can bump into. */
export function understorey(blocks: Float32Array[], trunks?: Map<string, number>) {
  let cell = 16;
  const crowns = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / cell) * 65536 + Math.floor(z / cell);
  trunks?.clear();
  // A nearer trunk may have arrived on a neighbouring tile since the last sort.
  for (const d of blocks) {
    const saved = replaced.get(d);
    if (!saved) continue;
    for (const [i, was] of saved) { d.set(was.subarray(0, 9), i + 4); d[i + 17] = was[9]; d[i + 15] = d[i + 16] = 0; }
    saved.clear();
  }
  const young = (d: Float32Array, i: number) => {
    let saved = replaced.get(d);
    if (!saved) replaced.set(d, saved = new Map());
    saved.set(i, Float32Array.of(...d.subarray(i + 4, i + 13), d[i + 17]));
    d[i + 6] = slip; d[i + 4] = d[i + 5] = 0.5 + 0.22 * d[i + 11]; d[i + 12] = d[i + 4] * LOOKS.slip.high; d[i + 17] = 0;
    d[i + 15] = d[i + 16] = 0;
  };
  const broad: [d: Float32Array, i: number, r: number, real: boolean][] = [];
  for (const d of blocks) for (let i = 0; i < d.length; i += N) {
    const k = d[i + 6];
    if (k === rain || k === mango || k === ficus || k === banyan) {
      const r = d[i + 5] * LOOKS[NAMES[k]].wide;
      cell = Math.max(cell, Math.ceil(2 * ROOM * r));
      broad.push([d, i, r, !!surveyed.get(d)?.has(i)]);
    }
  }
  // Then by place, so that the same trees stay whichever tile arrives first.
  broad.sort(([a, i, , real], [b, j, , too]) => +too - +real || b[j + 5] - a[i + 5] || a[i] - b[j] || a[i + 2] - b[j + 2]);
  const crowded = (x: number, z: number, r: number) => {
    for (let a = -cell; a <= cell; a += cell) for (let b = -cell; b <= cell; b += cell) {
      const c = crowns.get(key(x + a, z + b));
      if (c) for (let i = 0; i < c.length; i += 3) if ((c[i] - x) ** 2 + (c[i + 1] - z) ** 2 < (ROOM * (r + c[i + 2])) ** 2) return true;
    }
    return false;
  };
  for (const [d, i, r, real] of broad) {
    const x = d[i], z = d[i + 2], id = key(x, z), list = crowns.get(id);
    if (!real && crowded(x, z, r)) { young(d, i); continue; }
    if (list) list.push(x, z, r); else crowns.set(id, [x, z, r]);
    if (d[i + 6] === banyan) trunks?.set(`${x},${z}`, d[i + 5] * LOOKS.banyan.girth!);
  }
  if (!crowns.size) return;
  const inside = (x: number, z: number, trunk: boolean) => {
    let shade = false;
    for (let a = -cell; a <= cell; a += cell) for (let b = -cell; b <= cell; b += cell) {
      const c = crowns.get(key(x + a, z + b));
      if (c) for (let i = 0; i < c.length; i += 3) {
        const d = (c[i] - x) ** 2 + (c[i + 1] - z) ** 2;
        if (trunk && d < 16) return -1;
        if (d < (0.75 * c[i + 2]) ** 2) shade = true;
      }
    }
    return shade ? 1 : 0;
  };
  for (const d of blocks) for (let i = 0; i < d.length; i += N) {
    const name = NAMES[d[i + 6]];
    if (!LOOKS[name].palm || d[i + 1] + 0.06 >= 1500 || surveyed.get(d)?.has(i)) continue;
    const x = d[i], z = d[i + 2], lean = PALMS[TREE.coco].lean * d[i + 5];
    const shade = inside(x, z, true);
    if (shade < 0 || (!shade && (name !== 'coconut' || !inside(x + lean * Math.cos(d[i + 3]), z + lean * Math.sin(d[i + 3]), false)))) continue;
    young(d, i);
  }
}
/** From so many times its size on a plant is drawn with fewer leaves, with a few large cards, as a picture; but never closer or farther than so many metres. */
export const STEPS = [[7, 2.1, 28], [15, 4.4, 85], [30, 7, 200]] as const;
export function step(k: number, d: Float32Array, i: number, detail: number) {
  const look = LOOKS[NAMES[d[i + 6]]];
  if (look.steps) return look.steps[k] * 2 * look.wide * d[i + 5] * detail;
  const [near, scale, far] = STEPS[k];
  return Math.min(far, Math.max(near, scale * d[i + 12])) * detail;
}
const WALK = 12, AFAR = 420;
/** For each look: how bright the leaves of each version are, how much sun comes through them, and how much of its shadow is there. */
export const SAME = NAMES.map((n) => { const e = EVEN[n] ?? []; return { bright: [1, e[0] ?? 1, e[1] ?? 1, e[2] ?? 1], thin: [1, e[3] ?? 1, e[4] ?? 1, e[5] ?? 1], shadow: [e[8] ?? 1, e[6] ?? 1, 0, e[7] ?? 1] }; });

export class Flora {
  /** Leafless trees in winter. */ twigs?: import('../twigs').Twigs;
  private joined = false; private short = false; private sorted = false; private view = new THREE.Frustum(); private eye = new THREE.Vector3();
  readonly group = new THREE.Group();
  /** The simple trees are no longer needed. */ there = false;
  private s?: Stock; private stop: () => void; private cards!: Herd; private near!: Herd; /** Cards that throw the shadows of trees far off. */ private dark!: Herd; private levels: Herd[][] = []; private casters: Herd[][] = [];
  private coats = new WeakMap<Float32Array, Float32Array>();
  /** Where in its coat each tree of a list is, or -1. */ private rows = new WeakMap<Float32Array, Int32Array>();
  private edges = new WeakMap<Float32Array, number>();
  /** Plants that may change their version before the next update: the list each is in, and its place there. */ private lists: Float32Array[] = []; private spots: number[] = []; private some = 0;
  /** Less in thick woods, so that the number of leaves stays about the same. */ private detail = small() ? 0.6 : 1;
  /** How many pictures there have been. */ private now = 1;
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private ball = new THREE.Sphere();

  /** Looks whose leaves are not fetched for this place. */ private lacks?: Set<number>;
  private closed = false; private timer?: ReturnType<typeof setTimeout>;

  /** again: the trees have to be sorted anew. */
  constructor(private region: Region, private again: () => void, private room: (x: number, z: number) => number, private trunks?: Map<string, number>) {
    const pages = pagesOf(region);
    this.lacks = new Set(NAMES.flatMap((n, k) => pages.includes(pageOf(n)) ? [] : [k]));
    const join = (s: Stock, pause = 1500) => {
      const more = pages.filter((n) => !s.p[n]);
      if (!more.length) return this.enter(s);
      Promise.all(more.map((n) => bring(s, n))).then(() => { if (!this.closed) this.enter(s); }, (e) => {
        if (this.closed) return;
        console.warn('plants', e);
        this.timer = setTimeout(() => join(s, Math.min(30000, pause * 2)), pause);
      });
    };
    this.stop = stock((s) => join(s));
  }
  private enter(s: Stock) {
    const { region, lacks } = this;
    // New looks came after the pictures of the others were taken. Until theirs are there too, the simple trees stand in, as after a lost context.
    if (s.drawn.size && undrawn(s) >= 0) { s.set = s.ready = false; s.warm = undefined; shared.come.value = 0; }
    this.s = s;
    this.levels = s.shapes.map((l, k) => lacks!.has(k) ? [] : l.map((g, j) => new Herd(g, s.skins[k], [70, 420, 1500][j])));
    this.casters = s.shapes.map((l, k) => lacks!.has(k) ? [] : [1, 2].map((j) => new Herd(l[j], s.skins[k], j === 1 ? 160 : 400, s.shade[k])));
    const card = new THREE.PlaneGeometry(2, 2);
    this.cards = new Herd(card, region.alpine ? s.far.stand : s.far.material, small() ? 9000 : 22000); this.near = new Herd(card, s.far.material, 3000); this.dark = new Herd(card, s.far.material, 8000, s.far.shade);
    this.group.add(this.cards.mesh, this.near.mesh, this.dark.mesh, ...[...this.levels, ...this.casters].flat().map((h) => h.mesh));
    if (s.ready) { shared.come.value = 2; this.there = true; this.again(); }
  }
  get on() { return !!this.s?.ready; }
  /** Whether there is a scanned plant for this kind of TREE. surveyed: somebody has named its species. Then the slim ones are conifers of the north and not those of the Mediterranean. */
  covers(kind: number, surveyed = false) { return kind === TREE.leaf || kind === TREE.fir || kind === TREE.tall || kind === TREE.pine || (!!PALMS[kind] && !this.lacks?.has(royal)) || (surveyed && kind === TREE.cypress); }

  /** Only border blocks can have a wall or a crown on a square that came later. */
  border(a: Float32Array, version: number) {
    if (this.edges.get(a) === version) return;
    this.coats.delete(a); this.edges.set(a, version);
  }

  /** How everything in a list looks. It never changes, so it is worked out once. */
  private coat(a: Float32Array, wide: number, garden: boolean, species?: readonly string[]): Float32Array {
    const have = this.coats.get(a);
    if (have) return have;
    const out = new Float32Array((a.length / wide) * N), d: Dress = { look: 0, high: 0, wide: 0, tint: new THREE.Color(), moss: 0 }, rows = new Int32Array(garden ? 0 : a.length / wide).fill(-1);
    let o = 0, known: Set<number> | undefined;
    for (let i = 0; i < a.length; i += wide) {
      const x = a[i], z = a[i + 2], gx = wide > 10 ? a[i + 10] : x, gz = wide > 10 ? a[i + 11] : z; let turn = a[i + 5], thin;
      if (garden) {
        turn = a[i + 3];
        const kind = a[i + 6], seed = a[i + 7], own = (Math.abs(turn * 7.31) + seed) % 1;
        thin = seed;
        if (this.region.snow && kind !== PLOT.bush) continue;
        if (kind !== PLOT.bush && kind !== PLOT.bloom && kind !== PLOT.fern) continue;
        const name: LookName = kind === PLOT.fern ? 'fern' : (seed * 23) % 1 < 0.55 ? 'shrub' : 'bush', l = LOOKS[name], high = a[i + 5] * (name === 'fern' ? 1 : 1.12) * (0.85 + own * 0.35);
        d.look = NAMES.indexOf(name); d.high = high; d.wide = (l.wide * high) / l.high * (name === 'fern' ? 1 : 1.15); d.tint.set(l.tint[Math.floor(own * l.tint.length)]).multiplyScalar(0.85 + ((own * 13) % 1) * 0.3); d.moss = 0;
      } else {
        thin = (Math.abs(gx * 3.17 + gz * 5.71) + turn) % 1;
        // A tree that came late grows (sprout.ts), but is the same tree from the start.
        const known = wide > 6 && a[i + 6] >= 0, part = known ? Math.min(1, (a[i + 3] * FORM[a[i + 4]][0]) / a[i + 7]) : 1;
        if (!dress(d, this.region, a[i + 4], a[i + 3], gx, gz, turn, species && known ? species[a[i + 6]] : undefined, known ? a[i + 7] : 0, known ? a[i + 8] / part : 0, a[i + 1], () => this.room(x, z), wide > 6 && a[i + 6] === -2)) continue;
        if (part < 0.995) { d.high *= part; d.wide *= part; }
        if (this.lacks?.has(d.look)) { if (LOOKS[NAMES[d.look]].palm) continue; d.look = round; }
      }
      const l = LOOKS[NAMES[d.look]], own = !garden && d.look !== banyan && wide > 6 && a[i + 6] >= 0 && a[i + 9] > 0 && l.girth ? a[i + 9] / 2 / Math.sqrt(l.stems!) / (d.wide / l.wide) : 0;
      if (!garden && wide > 6 && a[i + 6] >= 0 && !VAGUE.has(species?.[a[i + 6]] ?? 'palm')) (known ??= new Set()).add(o);
      // Within reason: boughs and roots are made for the trunk of the model.
      const thicker = own ? Math.min(1.7, Math.max(0.6, own / l.girth!)) * l.girth! - l.girth! : 0;
      if (!garden) rows[i / wide] = o;
      out.set([x, a[i + 1] - (garden ? 0 : 0.06), z, turn, d.high / l.high, d.wide / l.wide, d.look, d.tint.r, d.tint.g, d.tint.b, d.bloom ? -d.bloom : d.moss, thin, Math.max(d.high, d.wide * 1.5), 0, 0, 0, 0, thicker], o); o += N;
    }
    const cut = out.slice(0, o);
    if (known) surveyed.set(cut, known);
    this.coats.set(a, cut); this.rows.set(a, rows);
    return cut;
  }

  /** Height and crown radius of the scanned broad tree that will take the place of tree i, in metres, so that the simple one there until then has the same. Nothing for palms and what is not known yet. */
  stand(a: Float32Array, i: number, wide: number): [high: number, wide: number] | undefined {
    const d = this.coats.get(a), o = this.rows.get(a)?.[i / wide] ?? -1;
    if (!d || o < 0) return;
    const l = LOOKS[NAMES[d[o + 6]]];
    return l.palm ? undefined : [d[o + 4] * l.high, d[o + 5] * l.wide];
  }

  /** Sorts all plants around p anew. trees, yard: blocks of them, the nearest first. wide: how many numbers a tree has there. */
  sort(p: THREE.Vector3, high: boolean, trees: [number, Float32Array][], yard: [number, Float32Array][], reach: number, wide = 6, species?: readonly string[]) {
    // Before the scanned plants are ready too: the simple ones take their shape from here.
    if (this.region.tropic && this.region.dry <= 0.6 && trees.some(([, a]) => !this.coats.has(a))) understorey(trees.map(([, a]) => this.coat(a, wide, false, species)), this.trunks);
    if (!this.on) return;
    const { cards, casters } = this, walk = high ? 60 : WALK, m = lit.all, R = LIT.right * 4, U = LIT.up * 4, S = LIT.sun * 4, throwers: number[][] = [[], [], []], from: Float32Array[][] = [[], [], []];
    const pa = p.x * m[R] + p.y * m[R + 1] + p.z * m[R + 2], pb = p.x * m[U] + p.y * m[U + 1] + p.z * m[U + 2], pd = p.x * m[S] + p.y * m[S + 1] + p.z * m[S + 2];
    let close = 0, far = 0;
    for (const [away, a] of trees) if (away < AFAR) close += a.length / wide; else far += a.length / wide;
    const share = Math.min(1, Math.max(0, cards.max - close) / Math.max(1, far));
    cards.n = 0; this.some = 0; this.short = reach < AFAR; this.sorted = true;
    for (const [blocks, garden] of [[trees, false], [yard, true]] as const) for (const [away, a] of blocks) {
      const d = this.coat(a, garden ? 8 : wide, garden, species);
      for (let i = 0; i < d.length; i += N) {
        const flat = Math.hypot(d[i] - p.x, d[i + 2] - p.z), size = d[i + 12];
        if (flat > reach || (away >= AFAR && flat >= AFAR && (d[i + 11] * 61) % 1 >= share)) continue;
        const dist = Math.hypot(flat, d[i + 1] + size * 0.5 - p.y);
        if (dist > step(2, d, i, this.detail) * 1.08 + walk) {
          // Let individual crowns give way to the continuous canopy at different distances.
          const end = this.short ? reach * (.68 + .32 * d[i + 11]) : 0;
          if (!cards.full && dist < Math.min(end || Infinity, LOOKS[NAMES[d[i + 6]]].end ?? Infinity) + walk) cards.add(d, i, 2, d[i + 6], 3, end);
        } else { this.lists[this.some] = d; this.spots[this.some++] = i; }
        // Which shadow maps does its shadow reach? They lie across the light. The rider moves on before this is worked out again, and the maps lie a little ahead.
        if (flat > 420 || (garden && flat > 60)) continue;
        const a0 = Math.abs(d[i] * m[R] + d[i + 1] * m[R + 1] + d[i + 2] * m[R + 2] - pa) - size * 0.4, b0 = d[i] * m[U] + d[i + 1] * m[U + 1] + d[i + 2] * m[U + 2] - pb, b1 = b0 + size * m[U + 1], gap = Math.max(a0, b0 > 0 ? b0 : b1 < 0 ? -b1 : 0) - walk;
        if (d[i] * m[S] + d[i + 1] * m[S + 1] + d[i + 2] * m[S + 2] - pd < -330) continue;
        const k = gap < 22 ? 0 : gap < 92 ? 1 : gap < 300 && !garden ? 2 : 3;
        if (k < 3) { throwers[k].push(i); from[k].push(d); }
      }
    }
    const { dark } = this, cards_: [Float32Array, number][] = [], leafy: [Float32Array, number][] = [];
    for (const l of casters) for (const h of l) h.n = 0;
    dark.n = 0;
    for (let k = 0; k < 3; k++) {
      throwers[k].forEach((i, j) => {
        const d = from[k][j], l = casters[d[i + 6]], away = Math.hypot(d[i] - p.x, d[i + 2] - p.z), near = step(1, d, i, this.detail);
        // Single leaves only where the finest map shows them. In the middle one a card will do from a little farther on.
        const h = k < 1 ? l[away < near * 0.65 && !l[0].full ? 0 : 1] : k < 2 && away < near * 1.2 ? l[1] : null;
        if (h && !h.full) { h.add(d, i, SAME[d[i + 6]].shadow[h === l[0] ? 0 : 1], 0); cards_.push([d, i]); if (h === l[0]) leafy.push([d, i]); } else if (k < 2) { if (!dark.full) dark.add(d, i, SAME[d[i + 6]].shadow[3], d[i + 6]); } else cards_.push([d, i]);
      });
      for (const l of casters) if (l.length) { l[0].upTo[k] = k ? 0 : l[0].n; l[1].upTo[k] = k < 2 ? l[1].n : 0; }
      // Those with every leaf in the finest map have fewer in the middle one.
      if (!k) for (const [d, i] of leafy) { const h = casters[d[i + 6]][1]; if (!h.full) h.add(d, i, SAME[d[i + 6]].shadow[1], 0); }
      if (k < 2) dark.upTo[k] = dark.n;
    }
    // The widest map gets a card for every tree: nothing in it is finer than a bough.
    for (const [d, i] of cards_) if (!dark.full) dark.add(d, i, SAME[d[i + 6]].shadow[3], d[i + 6]);
    dark.upTo[2] = dark.n;
    for (const l of casters) for (const h of l) h.done();
    dark.done();
    cards.done();
    const most = small() ? 900 : 2600, want = Math.min(small() ? 0.6 : 1, Math.max(0.3, this.detail * Math.sqrt(most / Math.max(1, this.some))));
    this.detail += Math.max(-0.04, Math.min(0.04, want - this.detail));
  }
  /** On a mountain put the bare winter silhouettes in the same draw as the firs.
   * Keep the crossed branches in the shadow maps. */
  winter(reach: number) {
    const { s, cards, twigs } = this;
    this.joined = false;
    if (!this.short || !s?.ready || !twigs || cards.max - cards.n < twigs.far.n) return;
    this.joined = true;
    const { far, rooms } = twigs, a = far.mesh.instanceMatrix.array, b = far.own!.array;
    s.far.bare.value = twigs.profile; s.far.frames.value = twigs.frames;
    for (let i = 0; i < far.n; i++) {
      const j = i * 16, k = b[i * 3], l = rooms[k], n = cards.n++;
      const wide = Math.hypot(a[j], a[j + 2]) * l.wide, high = a[j + 5] * l.high;
      place(cards.mesh.instanceMatrix.array as Float32Array, n, a[j + 12], a[j + 13], a[j + 14], 0, 0, wide, 0, high / wide);
      cards.own.setXYZW(n, b[i * 3 + 1], -1 - k, b[i * 3 + 2], reach);
      cards.mesh.instanceColor!.copyAt(n, far.mesh.instanceColor!, i);
    }
    cards.done(); far.mesh.count = 0;
  }

  /** With a short horizon the near blocks hold the whole wood. Put the
   * visible trees first, keeping all the rest for shadows and turns.
   * Leave the start of the winter list in place for the street shadow. */
  private face(h: Herd | import('../many').Many, eye: THREE.Vector3, first = 0, bare?: { high: number; wide: number }[]) {
    const { mesh } = h, a = mesh.instanceMatrix.array, own = h.own!, { ball } = this;
    let n = Math.min(first, h.n), changed = false;
    for (let i = n; i < h.n; i++) {
      const k = i * 16, kind = own.array[i * own.itemSize + 1], l = bare ? bare[own.array[i * 3]] : kind < 0 ? null : LOOKS[NAMES[kind]];
      const y = (l?.high ?? 1) * a[k + 5] * .5, w = (l?.wide ?? 1) * Math.sqrt(a[k] ** 2 + a[k + 2] ** 2);
      ball.center.set(a[k + 12], a[k + 13] + y, a[k + 14]);
      ball.radius = Math.max(y * 1.6, w * 2) + 1 + .005 * eye.distanceTo(ball.center);
      if (!this.frustum.intersectsSphere(ball)) continue;
      if (i !== n) {
        changed = true;
        for (const attr of [mesh.instanceMatrix, mesh.instanceColor!, own]) {
          const b = attr.array, size = attr.itemSize, from = i * size, to = n * size;
          for (let j = 0; j < size; j++) { const v = b[from+j]; b[from+j] = b[to+j]; b[to+j] = v; }
        }
      }
      n++;
    }
    if (changed) h.done();
    mesh.count = n;
  }

  /** Once for each picture: picks the version of every plant nearby. Those behind you are left out. */
  frame(r: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, dt: number) {
    const s = this.s;
    if (!s) return;
    // The cards are pictures drawn on the GPU. After context loss use the simple trees until they are drawn again.
    if (s.drawn.size && !r.properties.has(s.far.all)) {
      s.drawn.clear(); s.warm = undefined; s.set = s.ready = this.there = false;
      shared.come.value = 0; this.again();
    }
    this.group.visible = s.ready;
    if (!s.ready) return this.prepare(r, camera, s);
    if (shared.come.value < 2) { shared.come.value += dt / 1.4; if (shared.come.value >= 1) { shared.come.value = 2; this.there = true; this.again(); } }
    else if (!this.there) { this.there = true; this.again(); }
    const { levels, near, ball } = this, c = camera.matrixWorld.elements, cx = c[12], cy = c[13], cz = c[14];
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (this.short) {
      // A metre of travel and .005 radians of turn fit in the extra margin above.
      const { eye } = this;
      if (this.sorted || this.frustum.planes.some((p, i) => {
        const q = this.view.planes[i];
        return p.normal.distanceToSquared(q.normal) > .005 ** 2 || Math.abs(p.distanceToPoint(eye) - q.distanceToPoint(eye)) > 1;
      })) {
        this.sorted = false; this.view.copy(this.frustum); eye.set(cx, cy, cz);
        this.face(this.cards, eye);
        if (this.twigs && !this.joined) this.face(this.twigs.far, eye, this.twigs.street, this.twigs.rooms);
      }
    }
    for (const l of levels) for (const h of l) h.n = 0;
    near.n = 0; this.now++;
    for (let q = 0; q < this.some; q++) {
      const d = this.lists[q], i = this.spots[q], size = d[i + 12];
      ball.center.set(d[i], d[i + 1] + size * 0.5, d[i + 2]); ball.radius = size * 0.72;
      if (!this.frustum.intersectsSphere(ball)) continue;
      const dist = Math.hypot(d[i] - cx, d[i + 1] + size * 0.4 - cy, d[i + 2] - cz), k = d[i + 6], end = LOOKS[NAMES[k]].end;
      if (end && dist > end) continue;
      // The version changes in half a second, so that nothing stays half changed when you stop. What was out of sight changes at once, and nothing goes to and fro at the same place.
      const fresh = d[i + 16] !== this.now - 1, have = d[i + 13];
      let v = 0;
      for (; v < 3; v++) if (dist < step(v, d, i, this.detail) * (fresh ? 1 : have <= v ? 1.05 : 0.95)) break;
      d[i + 16] = this.now;
      if (fresh) { d[i + 13] = v; d[i + 15] = 0; }
      else if (d[i + 15] > 0) { d[i + 15] += dt * 2; if (d[i + 15] >= 1) { d[i + 13] = d[i + 14]; d[i + 15] = 0; } }
      else if (v !== have) { d[i + 14] = v; d[i + 15] = 0.01; }
      const t = d[i + 15];
      const put = (v: number, swap: number) => { while (v < 3 && levels[k][v].full) v++; const h = v < 3 ? levels[k][v] : near; if (!h.full) h.add(d, i, swap, v < 3 ? d[i + 10] : k, v); };
      if (t > 0) { put(d[i + 13], -t); put(d[i + 14], t); } else put(d[i + 13], 2);
    }
    for (const l of levels) for (const h of l) h.done();
    near.done();
  }
  /** Takes the pictures of all plants, one plant each time, and has the graphics card get everything ready before it is shown. */
  private prepare(r: THREE.WebGLRenderer, camera: THREE.Camera, s: Stock) {
    // The first tree may have to wait several frames for both shaders.
    if (!s.set) {
      s.warm ??= s.far.prepare(r, s.shapes[0][0]).catch(() => {}).then(() => { s.set = true; s.warm = undefined; });
      return;
    }
    // At picture scale the finer twigs would close the holes between bunches.
    const k = undrawn(s);
    if (k >= 0) { s.far.take(r, k, s.shapes[k][k === mango || k === ficus || k === banyan ? 2 : 0]); s.drawn.add(k); return; }
    if (s.warm) return;
    s.far.done();
    let top: THREE.Object3D = this.group;
    while (top.parent) top = top.parent;
    // Shaders depend on where the picture goes, so a picture like that of the game is named here.
    const was = r.getRenderTarget(), some = new THREE.Group(), to = new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType });
    for (const h of [this.levels[0][0], this.cards, ...(this.region.alpine ? [this.near] : [])]) some.add(new Herd(h.mesh.geometry, h.mesh.material, 1).mesh);
    for (const m of some.children) { m.visible = true; m.receiveShadow = true; }
    r.setRenderTarget(to);
    // A tree throws three kinds of shadow. Leaves and cards have holes, bark has none.
    const scene = top as THREE.Scene, fog = scene.fog;
    scene.fog = null;
    try {
      for (const [mesh, shade] of [[this.cards.mesh, s.far.shade], [this.levels[0][0].mesh, s.shade[0]]] as const) {
        const sample = new Herd(mesh.geometry, shade, 1).mesh;
        shade.alphaTest = .5; r.compile(sample, camera, scene);
        if (shade === s.shade[0]) { shade.alphaTest = 0; r.compile(sample, camera, scene); }
      }
    } finally { scene.fog = fog; }
    s.warm = r.compileAsync(some, camera, scene).catch(() => {}).then(() => { to.dispose(); s.warm = undefined; if (s.set && undrawn(s) < 0) { s.ready = true; this.again(); } });
    r.setRenderTarget(was);
  }
  close() { this.closed = true; clearTimeout(this.timer); this.stop(); for (const h of [...this.levels, ...this.casters].flat()) h.close(); if (this.s) { this.cards.close(); this.near.close(); this.dark.close(); } this.group.removeFromParent(); }
}
