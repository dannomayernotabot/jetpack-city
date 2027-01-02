import * as THREE from 'three';
import { clamp, mix, smooth } from '../shared/geo';
import { patch } from '../scene/materials';
import { lights, READABLE } from '../scene/readable';
import type { Board, BoardId } from './types';
import { DAMP, WET } from './wet';

// A surfboard: an outline, a curve along the bottom and a thickness, drawn out into one skin. The nose looks to -z, the deck up, and the
// origin is the middle of the board at the water line. Whoever stands on it asks deck() where the soles go and rail() where a hand can hold on.

type Pair = readonly [number, number];
interface Plan {
  /** Half the width from the tail, 0, to the nose, 1, as a share of the widest place. */ outline: Pair[];
  /** How much the nose and the tail turn up, in metres, and how thick it is in the middle. */ nose: number; tail: number; thick: number;
  /** How deep the tail is cut in, and how round its corners are, in metres. */ notch: number; corner: number;
  /** Fins: how far from the middle as a share of the half width, metres from the tail, height, length at the root, how far they lean out. */ fins: [number, number, number, number, number][];
  /** Where the soles stand, in metres from the tail: back and front. */ back: number; front: number; pad: boolean;
}
const SHAPES: Record<BoardId, Plan> = {
  shortboard: { outline: [[0, 0.37], [0.03, 0.47], [0.1, 0.68], [0.25, 0.9], [0.44, 1], [0.6, 0.975], [0.75, 0.84], [0.87, 0.59], [0.95, 0.32], [1, 0]], nose: 0.125, tail: 0.055, thick: 0.061, notch: 0, corner: 0.02, fins: [[0.62, 0.3, 0.115, 0.115, 0.1], [-0.62, 0.3, 0.115, 0.115, 0.1], [0, 0.1, 0.113, 0.112, 0]], back: 0.25, front: 1.02, pad: true },
  fish: { outline: [[0, 0.56], [0.04, 0.66], [0.12, 0.8], [0.28, 0.95], [0.46, 1], [0.62, 0.985], [0.76, 0.87], [0.88, 0.64], [0.955, 0.38], [1, 0]], nose: 0.085, tail: 0.035, thick: 0.064, notch: 0.13, corner: 0.012, fins: [[0.56, 0.19, 0.13, 0.19, 0.08], [-0.56, 0.19, 0.13, 0.19, 0.08]], back: 0.29, front: 1.02, pad: true },
  longboard: { outline: [[0, 0.33], [0.015, 0.46], [0.06, 0.65], [0.18, 0.86], [0.42, 1], [0.64, 0.985], [0.8, 0.88], [0.9, 0.71], [0.965, 0.46], [1, 0]], nose: 0.12, tail: 0.06, thick: 0.075, notch: 0, corner: 0.02, fins: [[0, 0.17, 0.23, 0.19, 0]], back: 0.72, front: 1.5, pad: false },
  stepup: { outline: [[0, 0], [0.02, 0.2], [0.09, 0.5], [0.24, 0.83], [0.44, 1], [0.6, 0.965], [0.75, 0.81], [0.87, 0.55], [0.95, 0.3], [1, 0]], nose: 0.14, tail: 0.06, thick: 0.065, notch: 0, corner: 0, fins: [[0.6, 0.33, 0.117, 0.117, 0.1], [-0.6, 0.33, 0.117, 0.117, 0.1], [0, 0.13, 0.115, 0.113, 0]], back: 0.3, front: 1.1, pad: true },
  gun: { outline: [[0, 0], [0.015, 0.12], [0.1, 0.42], [0.28, 0.79], [0.5, 1], [0.66, 0.93], [0.8, 0.71], [0.9, 0.46], [0.965, 0.24], [1, 0]], nose: 0.2, tail: 0.07, thick: 0.078, notch: 0, corner: 0, fins: [[0.58, 0.44, 0.13, 0.13, 0.09], [-0.58, 0.44, 0.13, 0.13, 0.09], [0, 0.2, 0.135, 0.135, 0]], back: 0.5, front: 1.36, pad: true },
};
const KINDS: BoardId[] = ['shortboard', 'fish', 'longboard', 'stepup', 'gun'];
/** How deep the middle of it lies in the water. */
const DRAFT = 0.014;

/** A curve through points that never swings past them. */
function curve(p: Pair[]) {
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => (i === 0 ? d[0] : i === p.length - 1 ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x: number) => { let i = 0; while (i < p.length - 2 && x > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = clamp((x - p[i][0]) / h, 0, 1), s = 1 - t; return p[i][1] * (1 + 2 * t) * s * s + m[i] * h * t * s * s + p[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * s; };
}
/** Half a slice through the board, from the middle of the deck over the rail to the middle of the bottom: how far out, and how high in shares of the thickness. */
const SLICE: Pair[] = [[0, 1], [0.16, 0.995], [0.34, 0.975], [0.52, 0.93], [0.7, 0.855], [0.84, 0.76], [0.93, 0.65], [0.985, 0.5], [1, 0.36], [0.985, 0.2], [0.945, 0.07], [0.88, 0.0], [0.6, 0.05], [0.3, 0.075], [0, 0.08]];
const domed = curve(SLICE.slice(0, 7).map(([x, y]) => [x, y] as Pair));

/** The measures of a board, without anything to draw. */
export class Lines {
  readonly plan: Plan; private half: (t: number) => number;
  constructor(readonly board: Board) { this.plan = SHAPES[board.id]; const c = curve(this.plan.outline.map(([t, w]) => [t, w * w] as Pair)); this.half = (t) => Math.sqrt(Math.max(0, c(t))); }
  /** From the tail, 0, to the nose, 1. */ share(z: number) { return clamp((this.board.long / 2 - z) / this.board.long, 0, 1); }
  /** Half as wide as it is at z. */ wide(z: number) { return (this.half(this.share(z)) * this.board.wide) / 2; }
  bottom(t: number) { return this.plan.nose * Math.max(0, (t - 0.42) / 0.58) ** 2.5 + this.plan.tail * Math.max(0, (0.42 - t) / 0.42) ** 2 - DRAFT; }
  thick(t: number) { return this.plan.thick * Math.min(1, 0.3 + 0.7 * smooth(-0.06, 0.34, t) * (1 - 0.78 * smooth(0.55, 1.06, t))); }
  /** How high the deck is. */ deck(x: number, z: number) { const t = this.share(z); return this.bottom(t) + this.thick(t) * domed(Math.min(0.93, Math.abs(x) / Math.max(this.wide(z), 0.02))); }
  /** The sole of a foot, in metres from the tail. */ stand(back: boolean) { return this.board.long / 2 - (back ? this.plan.back : this.plan.front); }
  /** Where the hand goes around the edge, to the right or to the left. */ rail(side: number, z: number, out: THREE.Vector3) { const t = this.share(z); return out.set(side * this.wide(z), this.bottom(t) + this.thick(t) * 0.42, z); }
  /** Where the leash is tied on. */ plug(out: THREE.Vector3) { const z = this.board.long / 2 - 0.055 - this.plan.notch; return out.set(0, this.deck(0, z) + 0.004, z); }
}

interface Part { at: number[]; spot: number[]; index: number[]; finish: number }
/** finish: 0 the glass over the foam, 1 fins, 2 the pad, 3 hard black plastic. */
function pieces(l: Lines): THREE.BufferGeometry {
  const { plan, board } = l, L = board.long, parts: Part[] = [];
  { // The skin. Towards both ends the slices stand closer, since that is where it curves.
    const n = 44, ring = [...SLICE, ...SLICE.slice(1, -1).reverse().map(([x, y]) => [-x, y] as Pair)], p: Part = { at: [], spot: [], index: [], finish: 0 }, m = ring.length;
    const put = (to: Part, t: number, [x, y]: Pair, high = y) => {
      const w = l.wide(L / 2 - t * L), near = 1 - smooth(0, 0.15, t), cut = plan.notch * Math.max(0, 1 - Math.abs(x) / 0.7) + plan.corner * Math.abs(x) ** 7;
      to.at.push(x * w, l.bottom(t) + l.thick(t) * high, L / 2 - t * L - cut * near); to.spot.push(x, t);
    };
    for (let i = 0; i <= n; i++) { const t = 0.5 - 0.5 * Math.cos((i / n) * Math.PI); for (const q of ring) put(p, t, q); }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); p.index.push(a, b, a + m, b, b + m, a + m); }
    parts.push(p);
    if (plan.outline[0][1] > 0) { // the flat end of a tail that is not pointed
      const cap: Part = { at: [], spot: [], index: [], finish: 0 }; for (const q of ring) { put(cap, 0, q); put(cap, 0, q, 0.45); }
      for (let j = 0; j < m; j++) { const a = j * 2, b = ((j + 1) % m) * 2; cap.index.push(a, a + 1, b, b, a + 1, b + 1); } parts.push(cap);
    }
  }
  for (const [x, back, high, long, lean] of plan.fins) {
    const z = L / 2 - back, t = l.share(z), at = x * l.wide(z), p: Part = { at: [], spot: [], index: [], finish: 1 }, rows = 10, chord = [0, 0.06, 0.18, 0.4, 0.7, 1, 0.7, 0.4, 0.18, 0.06], side = Math.sign(x);
    for (let i = 0; i <= rows; i++) {
      const u = i / rows, front = -long * (1 - 0.95 * u ** 2.1), rear = long * (0.06 * Math.sin(u * Math.PI) * -1.6 + 0.42 * u ** 1.5), back_ = Math.max(rear, front + 0.004);
      chord.forEach((c, j) => { const thick = 0.0045 * (1 - 0.75 * u) * Math.sin(Math.PI * Math.min(1, c * 1.0) ** 0.6) * (j > 5 ? -1 : 1) * (j === 0 || j === 5 ? 0 : 1), y = -high * u; p.at.push(at + thick + side * (u * high * lean * 2 + 0.02 * mix(front, back_, c)), l.bottom(t) + 0.006 + y, z + mix(front, back_, c)); p.spot.push(c, u); });
    }
    const m = chord.length; for (let i = 0; i < rows; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); p.index.push(a, a + m, b, b, a + m, b + m); } parts.push(p);
    // The plug it is screwed into, level with the bottom.
    const c: Part = { at: [at, l.bottom(t) + 0.0005, z - long * 0.5], spot: [0, 0], index: [], finish: 3 }, n = 20; for (const [w, y] of [[1, 0.0005], [1.08, 0.006]]) for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2, e = Math.sin(a); c.at.push(at + Math.cos(a) * 0.0075 * w, l.bottom(l.share(z - long * 0.5 + e * long * 0.56)) + 0.002 - 0.003 + y, z - long * 0.5 + Math.sign(e) * Math.abs(e) ** 0.5 * (long * 0.54 + 0.004 * (w - 1))); c.spot.push(w, 0); }
    for (let j = 0; j < n; j++) { const a = 1 + j, b = 1 + ((j + 1) % n); c.index.push(0, a, b, a, a + n, b, b, a + n, b + n); } parts.push(c);
  }
  if (plan.pad) {
    // Three pieces of grooved foam with a wedge at the end, for the back foot to push against.
    const end = L / 2 - 0.045 - plan.notch * 0.55, long = 0.31, us = [0, 0.014, ...Array.from({ length: 12 }, (_, i) => 0.05 + i * 0.082), 0.986, 1], vs = [0, 0.045, 0.2, 0.4, 0.6, 0.8, 0.955, 1], nz = us.length - 1, nx = vs.length - 1;
    for (const s of [-1, 0, 1]) {
      const p: Part = { at: [], spot: [], index: [], finish: 2 };
      for (let i = 0; i <= nz; i++) for (let j = 0; j <= nx; j++) {
        const u = us[i], v = vs[j], z = end - u * long, w = Math.min(l.wide(z) * 0.86, 0.17), gap = 0.004, x = s === 0 ? mix(-0.03, 0.03, v) : s * mix(0.03 + gap, w, v), rim = i === 0 || i === nz || j === 0 || j === nx ? 0 : 1;
        const kick = 0.026 * smooth(0.17, 0.0, u) * (1 - 0.35 * (x / 0.17) ** 2), arch = s === 0 ? 0.004 * smooth(0.1, 0.4, u) : 0;
        p.at.push(x, l.deck(x, z) + (rim ? 0.0055 + kick + arch : -0.002), z); p.spot.push(x, u);
      }
      const m = nx + 1; for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) { const a = i * m + j, [b, c] = s < 0 ? [a + m, a + 1] : [a + 1, a + m]; p.index.push(a, b, c, b, a + m + 1, c); } parts.push(p);
    }
  }
  { // The cup for the leash.
    const c = l.plug(new THREE.Vector3()), p: Part = { at: [c.x, c.y, c.z], spot: [0, 0], index: [], finish: 3 }, m = 12;
    for (const [r, y] of [[0.011, 0], [0.015, 0.0015], [0.016, -0.004]]) for (let j = 0; j < m; j++) { const a = (j / m) * Math.PI * 2; p.at.push(c.x + Math.sin(a) * r, c.y + y, c.z + Math.cos(a) * r); p.spot.push(r, 0); }
    for (let j = 0; j < m; j++) { const a = 1 + j, b = 1 + ((j + 1) % m); p.index.push(0, a, b, a, a + m, b, b, a + m, b + m, a + m, a + 2 * m, b + m, b + m, a + 2 * m, b + 2 * m); } parts.push(p);
  }
  return weld(parts);
}
function weld(parts: Part[]) {
  const at: number[] = [], out: number[] = [], spot: number[] = [], finish: number[] = [], index: number[] = [];
  for (const p of parts) {
    const g = new THREE.BufferGeometry(), base = at.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(p.at, 3)); g.setIndex(p.index); g.computeVertexNormals();
    at.push(...p.at); out.push(...g.attributes.normal.array); spot.push(...p.spot); for (let i = 0; i < p.at.length / 3; i++) finish.push(p.finish); for (const i of p.index) index.push(base + i);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3)); g.setAttribute('spot', new THREE.Float32BufferAttribute(spot, 2)); g.setAttribute('finish', new THREE.Float32BufferAttribute(finish, 1)); g.setIndex(index); return g;
}

const PAINT = /* glsl */ `
uniform vec3 uDye[3]; uniform vec3 uBoard; varying float vFinish, vTop; varying vec2 vSpot; varying vec3 vAt;
/** One where d is below zero, with a soft edge of a pixel. */
float in_(float d) { float e = fwidth(d) + 1e-5; return smoothstep(e, -e, d); }
/** Plain shapes, in metres across and in shares of the length. */
vec3 design_(float x, float t, float edge, bool top) {
  vec3 a = uDye[0], b = uDye[1], c = uDye[2]; float z = t * uBoard.y, k = uBoard.x, half_ = uBoard.z * .5;
  if (k < .5) { float d = z - .64 * uBoard.y - x * 1.15; a = mix(a, b, in_(-d)); a = mix(a, c, in_(abs(d + .055) - .018)); if (!top) a = mix(a, c, in_(abs(d + .12) - .008)); }
  else if (k < 1.5) { float rim = (1. - edge) * half_ - .045 - .05 * smoothstep(.35, 0., t); a = mix(a, b, in_(rim)); a = mix(a, c, in_(abs(rim - .012) - .0035)); float d = abs(z - .58 * uBoard.y) - .05; a = mix(a, c, in_(max(d, .012 - rim)) * (top ? 1. : 0.)); }
  else if (k < 2.5) { float d = abs(z - .66 * uBoard.y); a = mix(a, b, in_(d - .1)); a = mix(a, c, in_(abs(d - .135) - .013)); float rim = (1. - edge) * half_ - .022; a = mix(a, b, in_(rim)); }
  else if (k < 3.5) { float d = z - .56 * uBoard.y + abs(x) * 1.25; a = mix(a, b, in_(-d) * in_(d - .34)); a = mix(a, c, in_(-(d - .39)) * in_(d - .43)); a = mix(a, c, in_(-(d + .09)) * in_(d + .05)); }
  else { float w = .085 * sin(3.1416 * clamp((t - .1) / .84, 0., 1.)), d = abs(x) - w; a = mix(a, b, in_(d)); a = mix(a, c, in_(abs(d - .012) - .0045) * step(.1, t) * step(t, .94)); float n = .93 * uBoard.y - z; a = mix(a, c, in_(n)); }
  return a;
}`;
/** Glass over foam that has just come out of the water. */
export function glass() {
  const dye = { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] }, size = { value: new THREE.Vector3() }, feet = { value: new THREE.Vector2(0.5, -0.3) };
  const m = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.4 }), 'surfboard', ['attribute float finish; attribute vec2 spot; varying float vFinish, vTop; varying vec2 vSpot; varying vec3 vAt;', 'vTop = normal.y; vFinish = finish; vSpot = spot; vAt = position;'],
    [`${WET} ${PAINT}
uniform vec2 uFeet;
/** The mark of a foot that stood here, toes to the right: ball, arch and heel in metres. */
float print_(vec2 p, float turn) { p = vec2(p.x + p.y * turn, p.y - p.x * turn); vec2 a = (p - vec2(.07, .0)) / vec2(.062, .047), b = (p + vec2(.085, .004)) / vec2(.04, .033), c = (p - vec2(-.02, .012)) / vec2(.075, .024); float e = min(min(dot(a, a), dot(b, b)), dot(c, c)); return smoothstep(1.25, .7, e); }
/** Slopes of a pattern on the deck, seen from above: metres for one picture, how high. */
float lumps_(vec2 q, vec2 qx, vec2 qy, float size, float high, inout vec2 d) { vec4 a = textureGrad(uLace, q / size, qx / size, qy / size); vec2 s = (a.ba - .5) * 98. * high / size; d += vec2(dot(s, qx), dot(s, qy)); return a.g; }`, /* glsl */ `
    float sRough = .09, sMetal = 0., film = 1., away = length(vViewPosition), px = min(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), near_ = 1. - smoothstep(.0006, .002, px); vec3 sGlow = vec3(0.), c; vec2 q = vAt.xz, qx = dFdx(q), qy = dFdy(q), slope_ = vec2(0.);
    if (vFinish < .5) {
      bool top = vTop > 0.; float edge = abs(vSpot.x), rim = abs(vAt.x) * (1. - edge) / max(edge, .04), k = uBoard.x;
      c = design_(vAt.x, vSpot.y, edge, top);
      // A thin line along the edge, drawn by hand, and one of wood down the middle.
      if (top && (k < .5 || k > 2.5)) c = mix(c, uDye[2], in_(abs(rim - .021 - .0006 * sin(vAt.z * 23.)) - .0019) * min(1., .004 / max(fwidth(rim), 1e-4)) * .9);
      c = mix(c, vec3(.3, .17, .075) * (.7 + .5 * vnoise(vec2(q.x * 900., q.y * 9.))), in_(abs(vAt.x) - .0026) * min(1., .0075 / max(fwidth(vAt.x), 1e-4)) * .9);
      // Nobody can sand that perfectly flat, and where he stands his heels have pressed dents into it: the sky in it is never quite straight.
      float worn = top ? smoothstep(.9, .5, edge) * (exp(-pow((vAt.z - uFeet.x) * 3.2, 2.)) + exp(-pow((vAt.z - uFeet.y) * 3.2, 2.))) : 0.; c *= .955 + .06 * lumps_(q, qx, qy, 1.3, .0006 + .0016 * worn, slope_);
      c *= 1. + near_ * .05 * (sin(q.x * 4200.) * sin(q.y * 4200.)) * .5;
      if (top) { // Wax where one stands, rubbed on in circles: small lumps, whiter than the board, grey where feet have been.
        vec2 d_ = vec2(0.); float lump = lumps_(q, qx, qy, .125, .0011, d_), area = smoothstep(.1, .2, vSpot.y) * smoothstep(.79, .66, vSpot.y) * smoothstep(.93, .72, edge + .16 * (vnoise(q * 7.) - .5)) * (.35 + .65 * smoothstep(.25, .6, vnoise(q * 11. + 3.) + .5 * worn)), wax = area * smoothstep(.34, .62, lump + .1 * area),
          step_ = max(max(print_(q - vec2(.01, uFeet.y + .15), .22), .8 * print_(q - vec2(-.015, uFeet.y - .17), -.1)), max(.7 * print_(q - vec2(.02, uFeet.y), .1), .9 * print_(q - vec2(.0, uFeet.x - .2), -.16))) * area; wax *= 1. - .75 * step_;
        slope_ += d_ * area; c = mix(c, c * .62 + vec3(.235, .235, .225), wax * .62); c *= 1. - area * (.1 + .13 * worn) * (1. - .7 * wax); c *= 1. - .2 * step_; sRough = mix(sRough, .36, area * (.3 + .7 * wax) * (1. - .6 * step_)); film = mix(1., .7, area * wax);
        // It has just been under water, and that still runs off it in sheets: between the lumps of wax it is as smooth as the glass.
        vec2 f_ = vec2(q.x * 15. + .9 * sin(q.y * 4.) + .4 * sin(q.y * 11.), q.y * 1.7 - uTime * 1.3); float wet_ = smoothstep(.38, .68, .6 * vnoise(f_) + .4 * vnoise(f_ * vec2(2.9, 4.1) + 5.)); slope_ += vec2(dFdx(wet_), dFdy(wet_)) * .0006; sRough = mix(sRough, .055, wet_ * .9); film = mix(film, 1., wet_); c *= 1. - .13 * wet_ * area; }
      // Water stands on it in drops and runs to the tail in threads.
      vec2 run = vec2(q.x * 3.1, q.y * .42 - uTime * .55); float thread = smoothstep(.66, .84, textureGrad(uFold, run, vec2(qx.x * 3.1, qx.y * .42), vec2(qy.x * 3.1, qy.y * .42)).a) * (top ? 1. : .4); slope_ += vec2(dFdx(thread), dFdy(thread)) * .0011; sRough = mix(sRough, .05, thread); film = max(film, thread);
      float bead = drops_(q, qx, qy, 62., .5, slope_); sRough = mix(sRough, .05, bead); film = max(film, bead); c *= 1. - .1 * bead;
    }
    else if (vFinish < 1.5) { // fins of smoked glass: fibres in them, and thin enough towards the tip that light gets in
      c = mix(vec3(.02), uDye[2], .6 * smoothstep(.02, .1, vSpot.y)) * (.85 + .3 * vnoise(vAt.yz * vec2(240., 900.))); c += uDye[2] * .25 * smoothstep(.3, 1., vSpot.y) + .05 * smoothstep(.06, .0, vSpot.x); sRough = .1; film = .9; }
    else if (vFinish < 2.5) { // foam rubber, cut into small squares
      vec2 g = abs(fract(vec2(vAt.x, vAt.z) * 78.) - .5), e = vec2(fwidth(vAt.x), fwidth(vAt.z)) * 78.; float cut = max(smoothstep(.34, .44, g.x) * (1. - smoothstep(.3, .9, e.x)), smoothstep(.34, .44, g.y) * (1. - smoothstep(.3, .9, e.y)));
      c = mix(vec3(.024, .027, .031), uDye[1] * .75, in_(abs(vSpot.y - .52) - .035)); c *= 1. - .62 * cut; c *= .8 + .4 * lumps_(q, qx, qy, .03, .00006 * near_, slope_); slope_ -= vec2(dFdx(cut), dFdy(cut)) * .0012; sRough = .5; film = .22 * (1. - cut);
      float bead = drops_(q, qx, qy, 90., .35, slope_); sRough = mix(sRough, .06, bead); film = max(film, bead); }
    else { c = vec3(.014); sRough = .25; film = .6; }
    diffuseColor = vec4(c, 1.);`, /* glsl */ `
    if (!gl_FrontFacing) normal = -normal;
    normal = bent_(normal, -vViewPosition, slope_);
    { vec3 vw = normalize(vViewPosition), nw = (vec4(normal, 0.) * viewMatrix).xyz, rw = normalize((vec4(reflect(-vw, normal), 0.) * viewMatrix).xyz); sGlow += shine_(rw, .6 + sRough * 5.) * film * (.022 + 1.7 * film_(max(dot(vw, normal), 0.))) + diffuseColor.rgb * sea_() * max(.3 - .6 * dot(nw, uLevel), 0.); }`],
    (s) => lights(s).replace('#include <opaque_fragment>', 'outgoingLight *= mix(vec3(1.), uShelter, .7);\n#include <opaque_fragment>'), { uDye: dye, uBoard: size, uFeet: feet, ...READABLE, ...DAMP });
  return { material: m, dye, size, feet };
}

/** The board itself. */
export class Surfboard {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; lines: Lines; private paint = glass();
  constructor(board: Board) { this.lines = new Lines(board); this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.paint.material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.take(board, true); }
  take(board: Board, first = false) {
    if (!first && board === this.lines.board) return;
    this.lines = new Lines(board); this.mesh.geometry.dispose(); this.mesh.geometry = pieces(this.lines);
    board.colours.forEach((c, i) => this.paint.dye.value[i].set(c)); this.paint.size.value.set(KINDS.indexOf(board.id), board.long, board.wide); this.paint.feet.value.set(this.lines.stand(true), this.lines.stand(false));
  }
  dispose() { this.mesh.geometry.dispose(); this.paint.material.dispose(); }
}

/** A cord between two points that bends the way its two handles say: the leash, and the rope behind the jet ski. */
export class Cord {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; private at: THREE.BufferAttribute; private out: THREE.BufferAttribute;
  /** form: how wide and how thick it is along the way, in shares of r. */
  constructor(private r: number, colour: number, private n = 18, private m = 5, private form?: (t: number) => readonly [number, number]) {
    const g = new THREE.BufferGeometry(), index: number[] = []; this.at = new THREE.BufferAttribute(new Float32Array((n + 1) * m * 3), 3).setUsage(THREE.DynamicDrawUsage); this.out = new THREE.BufferAttribute(new Float32Array((n + 1) * m * 3), 3).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); index.push(a, a + m, b, b, a + m, b + m); }
    g.setAttribute('position', this.at); g.setAttribute('normal', this.out); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.35, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    // From some way off it is thinner than a point of the picture, and would fall apart into dashes. So it never gets thinner than that.
    const { material } = this.mesh; material.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * max(0., length(cameraPosition - (modelMatrix * vec4(transformed, 1.)).xyz) * .00095 - ${r.toFixed(5)});`); }; material.customProgramCacheKey = () => `cord ${r}`;
  }
  lay(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
    for (let i = 0; i <= this.n; i++) {
      const t = i / this.n, s = 1 - t; p.set(0, 0, 0).addScaledVector(a, s * s * s).addScaledVector(b, 3 * s * s * t).addScaledVector(c, 3 * s * t * t).addScaledVector(d, t * t * t);
      go.set(0, 0, 0).addScaledVector(a, -s * s).addScaledVector(b, s * s - 2 * s * t).addScaledVector(c, 2 * s * t - t * t).addScaledVector(d, t * t); if (go.lengthSq() < 1e-9) go.subVectors(d, a); this.ring(i, t);
    }
    this.at.needsUpdate = this.out.needsUpdate = true;
  }
  /** Through a row of points, three numbers each, in a soft line. */
  through(row: Float64Array) {
    const last = row.length / 3 - 1;
    for (let i = 0; i <= this.n; i++) {
      const t = i / this.n, e = t * last, j = Math.min(Math.floor(e), last - 1), x = e - j;
      for (let k = 0; k < 3; k++) { const b = row[j * 3 + k], c = row[j * 3 + 3 + k], a = j ? row[j * 3 - 3 + k] : 2 * b - c, d = j < last - 1 ? row[j * 3 + 6 + k] : 2 * c - b; p.setComponent(k, b + 0.5 * x * (c - a + x * (2 * a - 5 * b + 4 * c - d + x * (3 * (b - c) + d - a)))); go.setComponent(k, 0.5 * (c - a + x * (2 * (2 * a - 5 * b + 4 * c - d) + 3 * x * (3 * (b - c) + d - a)))); }
      this.ring(i, t);
    }
    this.at.needsUpdate = this.out.needsUpdate = true;
  }
  /** One slice of it, at p, the way go shows. */
  private ring(i: number, t: number) {
    const { m, r, at, out, form } = this; if (go.lengthSq() < 1e-12) go.set(0, 0, 1); go.normalize(); side.set(go.z, 0.0001, -go.x).normalize(); up.crossVectors(go, side).normalize(); const [wide, thick] = form ? form(t) : ROUND;
    for (let j = 0; j < m; j++) { const w = (j / m) * Math.PI * 2, x = Math.cos(w), y = Math.sin(w), k = i * m + j; out.setXYZ(k, side.x * x + up.x * y, side.y * x + up.y * y, side.z * x + up.z * y); const g = x * wide * r, h = y * thick * r; at.setXYZ(k, p.x + side.x * g + up.x * h, p.y + side.y * g + up.y * h, p.z + side.z * g + up.z * h); }
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
const ROUND = [1, 1] as const;
/** A leash: round, a joint that turns at the ankle, and a flat strap where it lies over the edge of the board. */
export const leash = () => new Cord(0.0043, 0x15181b, 34, 7, (t) => { const k = smooth(0.84, 0.86, t), j = Math.max(Math.exp(-(((t - 0.84) / 0.012) ** 2)), smooth(0.045, 0.035, t)); return [1 + 1.9 * k + 0.9 * j * (1 - k), 1 - 0.45 * k + 0.9 * j * (1 - k)]; });
/** What the leash does between its two ends: a row of weights on a cord. It sags, swings after him and lies on the deck; water holds it back, so that while he rides it trails behind the tail. Everything in the world. */
export class Swing {
  private readonly was: Float64Array; private fresh = true; private readonly from = new THREE.Vector3(); private readonly now = new THREE.Vector3();
  constructor(/** Three numbers for each weight. */ readonly row: Float64Array, private readonly long: number) { this.was = new Float64Array(row.length); }
  cut() { this.fresh = true; }
  /** a, b: its ends. at, turn: the board. wet: a point on the water; out: the way out of it. */
  step(dt: number, a: THREE.Vector3, b: THREE.Vector3, at: THREE.Vector3, turn: THREE.Quaternion, lines: Lines, wet: THREE.Vector3, out: THREE.Vector3) {
    const { row, was } = this, last = row.length / 3 - 1, each = Math.max(this.long, 1.06 * a.distanceTo(b)) / last; q.copy(turn).invert(); // far from the board it is a longer one, or it would be a rod
    if (this.fresh || (row[0] - a.x) ** 2 + (row[1] - a.y) ** 2 + (row[2] - a.z) ** 2 > 9) { // from nothing: a loop that hangs behind the tail
      this.fresh = false; side.set(0, 0, 1).applyQuaternion(turn); for (let i = 0; i <= last; i++) { const t = i / last, k = Math.sin(t * Math.PI) * this.long * 0.4; p.lerpVectors(a, b, t).addScaledVector(side, k); row[i * 3] = p.x; row[i * 3 + 1] = p.y - k * 0.2; row[i * 3 + 2] = p.z; } was.set(row); this.from.copy(at);
    }
    const { from, now } = this, n = Math.min(6, Math.ceil(dt * 120)), h = n ? dt / n : 0, ax = row[0], ay = row[1], az = row[2], bx = row[last * 3], by = row[last * 3 + 1], bz = row[last * 3 + 2];
    for (let s = 1; s <= n; s++) {
      const t = s / n; now.lerpVectors(from, at, t);
      for (let i = 1; i < last; i++) {
        const o = i * 3, under = (wet.x - row[o]) * out.x + (wet.y - row[o + 1]) * out.y + (wet.z - row[o + 2]) * out.z, keep = Math.exp(-h * (under > 0 ? 14 : 1.1)), fall = under > 0 ? 1.5 : -9.81; // in the water it floats a little
        for (let k = 0; k < 3; k++) { const x = row[o + k], v = (x - was[o + k]) * keep; was[o + k] = x; row[o + k] = x + v + (k === 1 ? fall * h * h : 0); }
      }
      row[0] = mix(ax, a.x, t); row[1] = mix(ay, a.y, t); row[2] = mix(az, a.z, t); row[last * 3] = mix(bx, b.x, t); row[last * 3 + 1] = mix(by, b.y, t); row[last * 3 + 2] = mix(bz, b.z, t);
      for (let pass = 0; pass < 10; pass++) for (let e = 0; e < last; e++) {
        const i = pass & 1 ? last - 1 - e : e, o = i * 3, dx = row[o + 3] - row[o], dy = row[o + 4] - row[o + 1], dz = row[o + 5] - row[o + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, near = i === 0 ? 0 : i === last - 1 ? 1 : 0.5, far = (l - each) / l; if (far < 0 && l > each * 0.6) continue; // it can be pushed together, but not pulled apart
        row[o] += dx * far * near; row[o + 1] += dy * far * near; row[o + 2] += dz * far * near; row[o + 3] -= dx * far * (1 - near); row[o + 4] -= dy * far * (1 - near); row[o + 5] -= dz * far * (1 - near);
      }
      for (let i = 1; i < last; i++) { // not through the board
        const o = i * 3; p.set(row[o], row[o + 1], row[o + 2]).sub(now).applyQuaternion(q); const L = lines.board.long / 2; if (p.z > L || p.z < -L || Math.abs(p.x) > lines.wide(p.z)) continue; const top = lines.deck(p.x, p.z) + 0.005, low = lines.bottom(lines.share(p.z)); if (p.y > top || p.y < low - 0.02) continue;
        p.y = p.y > (top + low) / 2 - 0.02 ? top : low - 0.02; p.applyQuaternion(turn).add(now); row[o] = p.x; row[o + 1] = p.y; row[o + 2] = p.z;
      }
    }
    from.copy(at);
  }
}
/** The padded strap around the ankle, closed at the side, with a small block the leash hangs on. Its middle is where it is, up is along the leg, the block looks to +z. */
export function cuff(): THREE.BufferGeometry {
  const ring: Part = { at: [], spot: [], index: [], finish: 3 }, n = 24, form: Pair[] = [[0.036, -0.024], [0.0408, -0.0255], [0.0432, -0.0225], [0.0438, -0.012], [0.0424, -0.0105], [0.0427, 0.0105], [0.0441, 0.012], [0.0438, 0.0225], [0.0414, 0.0255], [0.036, 0.024]], m = form.length;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, flap = smooth(0.9, 1, i / n) * 0.0018; for (const [r, y] of form) { const q = r + (r > 0.04 ? flap : 0) + y * 0.05; ring.at.push(Math.sin(a + 1.2) * q, y, Math.cos(a + 1.2) * q); ring.spot.push(0, 0); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = ((i + 1) % n) * m + j; ring.index.push(a, b, a + 1, b, b + 1, a + 1); }
  const parts = [ring]; // six faces of their own, or the edges would look soft
  for (const [x, y, z0, z1] of [[0.0085, 0.0105, 0.04, 0.0505], [0.0045, 0.0045, 0.05, 0.062]]) for (const [o, a, b] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]]) {
    const f: Part = { at: [], spot: [], index: [0, 1, 2, 2, 1, 3], finish: 3 }, half = [x, y, (z1 - z0) / 2]; for (const [s, t] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { f.at.push(...half.map((h, k) => h * (o[k] + a[k] * s + b[k] * t) + (k === 2 ? (z0 + z1) / 2 : 0))); f.spot.push(0, 0); } parts.push(f);
  }
  return weld(parts);
}
const q = new THREE.Quaternion(), p = new THREE.Vector3(), go = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
