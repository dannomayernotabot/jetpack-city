import * as THREE from 'three';
import { small } from '../scene/pack';
import { clamp, hash } from '../shared/geo';
import { lace } from './lace';
import { shelter } from './sea';

// What the surfer and his board have in common: both have just come out of the water. Wet cloth and rubber cling to the body and gather in creases: long
// soft ridges that bend, fork and run out. Wet hair lies in strands. Both are drawn once into one small picture that repeats without a seam, so that
// from far away they can be shown without a flicker. And all of it mirrors the sky and the sea around it, not a street.

/** Soft hills from -1 to 1 that repeat, across and along with as many of them. */
function hills(n: number, cx: number, cy: number, seed: number) {
  const out = new Float32Array(n * n), sx = cx / n, sy = cy / n, soft = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), at = (x: number, y: number) => hash((x % cx) + 1, (y % cy) + 1, seed) * 2 - 1;
  for (let j = 0, i = 0; j < n; j++) { const y = j * sy, b = Math.floor(y), g = soft(y - b); for (let k = 0; k < n; k++, i++) { const x = k * sx, a = Math.floor(x), f = soft(x - a), p = at(a, b), q = at(a, b + 1); out[i] = (p + (at(a + 1, b) - p) * f) * (1 - g) + (q + (at(a + 1, b + 1) - q) * f) * g; } }
  return out;
}
/** r, g: how the creases slope, 0.5 for none. They run across, from left to right. b: how high they stand. a: strands that run down. */
function* draw(n: number): Generator<void, Uint8Array> {
  const all = n * n, high = new Float32Array(all), read = (a: Float32Array, x: number, y: number) => { x = ((x % n) + n) % n; y = ((y % n) + n) % n; const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, p = (i + 1) % n, q = ((j + 1) % n) * n, o = j * n; return (a[o + i] * (1 - f) + a[o + p] * f) * (1 - g) + (a[q + i] * (1 - f) + a[q + p] * f) * g; };
  yield; const bend = hills(n, 3, 3, 1), lean = hills(n, 4, 5, 2), where = hills(n, 4, 6, 3);
  // A crease is where a hill goes through nought: a line that never ends suddenly.
  for (const [cx, cy, seed, wide, much, warp] of [[2, 7, 11, 0.34, 1, 0.07], [3, 11, 12, 0.3, 0.62, 0.06], [5, 19, 13, 0.34, 0.3, 0.04]]) {
    yield; const h = hills(n, cx, cy, seed), more = hills(n, cx + 2, cy >> 1, seed + 40);
    for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++, i++) { const x = k + bend[i] * warp * n, y = j + lean[i] * warp * n, v = read(h, x, y) / wide, e = clamp(0.55 + 0.8 * read(more, x, y), 0, 1); high[i] += much * e * Math.exp(-v * v) * (0.7 + 0.3 * where[i]); }
  }
  yield; let most = 0; for (let i = 0; i < all; i++) most = Math.max(most, high[i]);
  const s1 = hills(n, 61, 3, 21), s2 = hills(n, 118, 5, 22), s3 = hills(n, 27, 2, 23), out = new Uint8Array(all * 4), h = (x: number, y: number) => high[((y + n) % n) * n + ((x + n) % n)] / most, k = (n / 256) * 5.2;
  for (let j = 0, i = 0; j < n; j++) { if (!(j & 63)) yield; for (let x = 0; x < n; x++, i++) {
    const q = j * n + Math.floor((((x + bend[i] * 0.02 * n) % n) + n) % n), strand = 0.5 + 0.28 * s1[q] + 0.24 * s2[q] + 0.3 * s3[q];
    out[i * 4] = clamp(0.5 + (h(x + 1, j) - h(x - 1, j)) * k, 0, 1) * 255; out[i * 4 + 1] = clamp(0.5 + (h(x, j + 1) - h(x, j - 1)) * k, 0, 1) * 255; out[i * 4 + 2] = h(x, j) * 255; out[i * 4 + 3] = clamp(strand, 0, 1) * 255;
  } }
  return out;
}
export function foldData(n: number): Uint8Array { const g = draw(n); for (;;) { const s = g.next(); if (s.done) return s.value; } }

const SIZE = 256; let picture: THREE.DataTexture | undefined;
/** Draws it bit by bit while the game loads, so that nothing stutters. Otherwise it is drawn when it is first needed. */
export async function soak(rest: () => Promise<void>) { if (picture) return; const g = draw(SIZE); for (;;) { const s = g.next(); if (s.done) { if (!picture) folds(s.value); return; } await rest(); } }
function folds(data?: Uint8Array): THREE.DataTexture {
  if (picture) return picture; const n = SIZE, t = picture = new THREE.DataTexture((data ?? foldData(n)) as Uint8Array<ArrayBuffer>, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = small() ? 2 : 4; t.needsUpdate = true; return t;
}

/** The way out of the water where he is: below it a wet thing mirrors water. figure.ts sets it. */
export const level = { value: new THREE.Vector3(0, 1, 0) };
/** The colour of that water, half in the sun. */
export const sea = { value: new THREE.Color(0.02, 0.085, 0.1) };
/** The lace is the one the water has drawn already; it may be drawn again, finer, so it is asked for each time. */
export const DAMP: Record<string, THREE.IUniform> = { uFold: { get value() { return folds(); } } as THREE.IUniform, uLace: { get value() { return lace(256); } } as THREE.IUniform, uShelter: shelter, uLevel: level, uSeaTint: sea };

/** Needs the noise and the sky of patch(). Everything is measured in metres on the thing at rest. */
export const WET = /* glsl */ `
uniform sampler2D uFold, uLace; uniform vec3 uShelter, uLevel, uSeaTint;
/** The light that the water throws back. */
vec3 sea_() { return uSeaTint * (uTop * .7 + uLow * .5 + uSunColour * .3 * max(uSun.y, 0.)); }
/** What a wet skin mirrors: the sky, and below the slope of the wave the water. */
vec3 shine_(vec3 r, float blur) { float h = dot(r, uLevel); return mix(sea_() * (1. + .6 * vnoise(r.xz * 9. + r.y * 7.)), lxSkyAt(vec3(r.x, max(r.y, .02), r.z), blur), smoothstep(-.03, .12, h)); }
/** How much of it, by how far the eye looks along the skin. The film of water is never as smooth as glass, so at the very edge it does not become a mirror. */
float film_(float nv) { float k = 1. - nv, k2 = k * k; return .022 + .5 * k2 * k2 * k; }

// A pattern is looked at from two sides, from the front (a) and from the side (b), and each counts as much as the skin looks that way. So there is no seam.
struct Sides { vec2 a, b, ax, ay, bx, by; float wa, wb; };
Sides sides_(vec3 p, vec3 n, vec3 across, vec3 along, vec3 deep) {
  vec3 x = dFdx(p), y = dFdy(p); Sides s; s.a = vec2(dot(p, across), dot(p, along)); s.b = vec2(dot(p, deep), s.a.y); s.ax = vec2(dot(x, across), dot(x, along)); s.ay = vec2(dot(y, across), dot(y, along)); s.bx = vec2(dot(x, deep), s.ax.y); s.by = vec2(dot(y, deep), s.ay.y);
  float f = abs(dot(n, deep)), g = abs(dot(n, across)); f *= f; g *= g; f *= f; g *= g; s.wa = (f + 1e-4) / (f + g + 2e-4); s.wb = 1. - s.wa; return s;
}
/** Creases: which way they run, metres for one picture of them, how high they stand. Adds how that slopes on the screen to d, and says how high it is here, 0 to 1. */
float crease_(Sides s, mat2 turn, float size, float high, inout vec2 d) {
  mat2 m = turn * (1. / size); vec4 A = textureGrad(uFold, m * s.a, m * s.ax, m * s.ay), B = textureGrad(uFold, m * s.b + .37, m * s.bx, m * s.by); vec2 a = (A.rg - .5) * 24.6 * high * s.wa, b = (B.rg - .5) * 24.6 * high * s.wb;
  d += vec2(dot(a, m * s.ax) + dot(b, m * s.bx), dot(a, m * s.ay) + dot(b, m * s.by)); return A.b * s.wa + B.b * s.wb;
}
/** Grain: pores, wax. The same with the lumps of the foam. */
float grain_(Sides s, float size, float high, inout vec2 d) {
  float m = 1. / size; vec4 A = textureGrad(uLace, m * s.a, m * s.ax, m * s.ay), B = textureGrad(uLace, m * s.b + .37, m * s.bx, m * s.by); vec2 a = (A.ba - .5) * 98. * high * s.wa * m, b = (B.ba - .5) * 98. * high * s.wb * m;
  d += vec2(dot(a, s.ax) + dot(b, s.bx), dot(a, s.ay) + dot(b, s.by)); return A.g * s.wa + B.g * s.wb;
}
/** Drops that stand on it: so many to a metre, and the share of the places that has one. Returns how much of a drop is here. */
float drops_(vec2 p, vec2 px, vec2 py, float many, float share, inout vec2 d) {
  vec2 g = p * many, i = floor(g), o = .3 + .4 * vec2(h21(i), h21(i + 7.)); float r = mix(.09, .27, pow(h21(i + 3.), 2.)), seen = 1. - smoothstep(.12, .4, max(length(px), length(py)) * many / (r * 4.)); if (h21(i + 11.) > share || seen <= 0.) return 0.;
  vec2 e = (fract(g) - o) / r; float l = length(e), on = (1. - smoothstep(.75, 1., l)) * seen; e *= -1.3 * l * on; d = d * (1. - on) + vec2(dot(e, px), dot(e, py)); return on;
}
/** Turns the normal by how the pattern slopes. p: the place seen from the eye. */
vec3 bent_(vec3 n, vec3 p, vec2 d) { vec3 x = dFdx(p), y = dFdy(p), a = cross(y, n), b = cross(n, x); float k = dot(x, a); return normalize(abs(k) * n - sign(k) * (d.x * a + d.y * b)); }
#define TURN_(c, s) mat2(c, -(s), s, c)`;
