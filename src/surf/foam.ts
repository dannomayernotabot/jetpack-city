import * as THREE from 'three';
import { clamp, hash, mix, smooth } from '../shared/geo';
import { LIT, lit } from '../scene/light';
import { back, moving } from '../scene/film/marks';
import { patch } from '../scene/materials';
import { BURST, drops, HAZE, LOOSE, SHEET } from './drops';
import type { Frame } from './frame';
import { lace } from './lace';
import { placeOf, somewhere } from './place';
import { colourOf, shelter, SHINE } from './sea';
import type { Break, Cut, Mode, Moment, Spot, Surfer, Wave } from './types';
import { SKIN } from './wave';

// Water in the air: what the lip throws up where it lands, what the wind blows off the crest, and the fans of the board. And the line that the board
// draws on the face. All of it is only to be looked at, so chance may have a hand in it.
// It comes in two ways. Cloud: pictures of splashes, each with hundreds of threads and drops in it, and of haze behind them; they are sorted, and shade each other from the sun.
// Rain: single drops by the thousand, that the graphics card moves by itself.

/** What the sheet of water knows about the wave one looks at: see Band in water.ts. */
export interface Scene { wave: Wave; cols: number; rows: number; crest: number; u: ArrayLike<number>; stage: ArrayLike<number>; high: ArrayLike<number>; clear: ArrayLike<number>; part: ArrayLike<number>; n: ArrayLike<number>; y: ArrayLike<number>; tipN: ArrayLike<number>; tipY: ArrayLike<number> }

/** How many splashes there are at most, how many drops, how much of everything comes, and how wide their picture is. */
const MANY = { 1: [260, 900, 0.3, 512], 2: [560, 2600, 0.6, 512], 3: [1150, 7000, 1, 1024] } as const;
const rnd = Math.random, spread = () => Math.random() + Math.random() - 1, spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 }, cut: Cut = { height: 0, stage: 0, span: 1, tube: 0 }, place = somewhere(), at = new THREE.Vector3(), v = new THREE.Vector3(), lift = new THREE.Vector3(0, 1, 0), aside = new THREE.Vector3();
/** How big a single drop is, as a radius in metres: most are fine, a few are not. */
const grain = () => Math.min(0.0022 * (rnd() + 2e-3) ** -0.45, 0.009);
/** How fast the air goes out to sea, in metres a second. */
const WIND = 5;
/** What a splash throws out: for each tongue of it how fast ahead, to the right and up. */
const TONGUES = 9, tongue = new Float64Array(TONGUES * 3);

/** How white water shines: by the light of the sky and by the sun, most of all with the sun behind it. */
const GLOW = /* glsl */ `
  vec3 sky = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(1e-3)) * uLxAll[${LIT.apart}].rgb, l = vec3(0., 1., 0.), beam = vec3(0.), eye_ = normalize(cameraPosition - vAt);
  #if NUM_DIR_LIGHTS > 0
    l = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix); beam = directionalLights[0].color * RECIPROCAL_PI;
  #endif
  float against = max(dot(-eye_, l), 0.); sky = mix(sky, vec3(dot(sky, vec3(.2, .6, .2))), .45);`;
const UP = 'normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);', FLAT = 'float sRough = 1., sMetal = 0.; vec3 sGlow = vec3(0.); diffuseColor = vec4(1.);';

/** What the wave does to the light in the air: it stands between the sun and whatever flies low in front of it. x, z: to the shore; ux, uz: along the crest; where that is and how high, every so many metres; on which side of it the sun is not, and how steep the sun stands. */
interface Shade { x: number; z: number; ux: number; uz: number; from: number; each: number; crest: Float32Array; top: Float32Array; side: number; slope: number; h: number; /** Seen from within the tube: where the curtain begins and how far out and down it goes. What is beyond it is not drawn, or it would be cut by it. */ tube: boolean; high: number; root: number; out: number; down: number }
const PLACES = 64;
const fresh = (b: THREE.InstancedBufferAttribute, from: number, n: number) => { b.addUpdateRange(from * b.itemSize, n * b.itemSize); b.needsUpdate = true; };
/** A square, or with cut corners: a splash is round, and what is not drawn costs nothing. */
const corners = (cut: boolean) => { const g = new THREE.InstancedBufferGeometry(), t = Math.SQRT2 - 1, at = cut ? [-t, -1, t, -1, 1, -t, 1, t, t, 1, -t, 1, -1, t, -1, -t] : [-1, -1, 1, -1, 1, 1, -1, 1], n = at.length / 2, index: number[] = []; for (let i = 1; i < n - 1; i++) index.push(0, i, i + 1); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => i % 3 < 2 ? at[Math.floor(i / 3) * 2 + i % 3] : 0), 3)); g.setIndex(index); g.instanceCount = 0; return g; };
/** Numbers for the shaders of both: how far everything has been left behind since the last picture, and how long ago that was; the eye in the tube or not; whom one looks at, and whether what hangs in the air before him is to be thinner. */
const common = (b: Break, glow: { value: number }) => ({ ...back, uLxAll: { value: lit.all }, uShelter: shelter, uGlow: glow, uFoam: { value: colourOf(b.colours.foam, 1).lerp(new THREE.Color(0.95, 0.95, 0.95), 0.6) }, uSince: { value: new THREE.Vector4() }, uNear: { value: 1 }, /** As far forward as anything may be drawn, in metres, so that nothing shines through a curtain of water. */ uReach: { value: 0.5 }, uHim: { value: new THREE.Vector4() }, uOne: { value: 0.001 } });
type Common = ReturnType<typeof common>;
/** How wide a point of the picture is, a metre away. */
const measure = (r: THREE.WebGLRenderer, c: THREE.Camera, to: { value: number }) => { to.value = 2 / (c.projectionMatrix.elements[5] * Math.max(r.getCurrentViewport(view).w, 1)); }, view = new THREE.Vector4();
/** The light on white water. It is the same all over each of these small pictures, so it is worked out at their corners: nothing of the map reaches out here, only the sky and the sun. */
const LIGHT = /* glsl */ `
  uniform vec4 uLxAll[${lit.all.length / 4}], uSince, uHim; uniform vec3 uShelter; uniform float uNear, uOne, uReach; flat varying vec3 vSky, vBeam, vSun;
  void light_(float lit) {
    vec3 s = mix(uLxAll[${LIT.top}].rgb, uLxAll[${LIT.low}].rgb, .6) * uLxAll[${LIT.flat}].rgb * uLxAll[${LIT.apart}].rgb, in_ = mix(uShelter, vec3(1.), max(uNear, .3)); // with the eye in the tube all of this is in there
    vec3 p = uLxAll[${LIT.power}].rgb * ${(1 / Math.PI).toFixed(5)}; // the sun goes from drop to drop, and comes out of the white water all around: nothing white is ever black
    vSky = (mix(s, vec3(dot(s, vec3(.2, .6, .2))), .35) + .27 * mix(p, vec3(dot(p, vec3(.2, .5, .3))), .6) * smoothstep(-.05, .15, uLxAll[${LIT.sun}].y)) * in_; vBeam = p * lit * in_; vSun = uLxAll[${LIT.sun}].xyz;
  }
  /** What would hide the surfer is thin. */
  float clear_(vec3 eye, float r) { vec3 to = uHim.xyz - cameraPosition; float way = clamp(dot(-eye, to) / max(dot(to, to), .01), 0., 1.), off = length(-eye - to * way); return mix(1., .3 + .7 * smoothstep(.2 + .4 * r, .8 + 1.1 * r, off), uHim.w * (1. - smoothstep(.93, 1., way))); }`;
/** Thin water with the sun behind it is the brightest there is, so looking towards the sun every drop is a spark. */
const SPARK = 'float spark_(float against) { float a = max(against, 0.), b = a * a * a; return .16 + .5 * a * a + .3 * b + b * b * b * b; }';
const MARK = `#include <fog_fragment>\n gMark.w = smoothstep(.3, .6, gl_FragColor.a); // what one sees most of counts`;

/** What is kept of each: x, y, z, speed, size, how much it grows a second, age, life, which picture, strength, seed, how much the air holds it, how much sun gets to it, how high it began. */
const EACH = 16, GRID = 96, NEARBY = 256;
class Cloud {
  readonly mesh: THREE.Mesh; private readonly g = corners(true); private readonly list: THREE.InstancedBufferAttribute[]; private readonly out: Float32Array[]; private readonly all: Float32Array; private next = 0;
  /** From the sun: how much water each square of its light has come through so far. */ private readonly grid = new Float32Array(GRID * GRID); private readonly bins = new Uint16Array(NEARBY + 1); private readonly who: Uint16Array; private readonly turn: Uint16Array; private readonly key: Uint16Array;
  constructor(readonly max: number, size: number, foam: number, readonly on: Common) {
    const g = this.g; this.list = ['spot', 'go', 'look', 'low'].map((name, k) => { const n = k < 3 ? 4 : 2, a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; });
    this.out = this.list.map((t) => t.array as Float32Array); this.all = new Float32Array(max * EACH); this.who = new Uint16Array(max); this.turn = new Uint16Array(max); this.key = new Uint16Array(max);
    const m = moving(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { ...on, uDrops: { value: drops(size, foam) }, uLace: { value: lace(foam) }, uWide: { value: size } }, vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute vec4 spot, go, look; attribute vec2 low; varying vec2 vUv_; flat varying vec4 vLook; flat varying vec3 vRight, vUp; flat varying float vSize; varying vec3 vEye; varying float vOver; uniform float uWide; ${LIGHT}
      void main() {
        vec3 mid = (modelMatrix * vec4(spot.xyz, 1.)).xyz, eye = cameraPosition - mid; float r = spot.w, away = max(length(eye), .01), kind = floor(look.x * .25); eye /= away;
        vec3 at_ = mid;
        if (kind == ${SHEET}.) { // it falls as a whole, so it keeps the direction it was thrown in
          vec3 go_ = go.xyz + vec3(0., 9.81 * low.y, 0.), way = go_ - eye * dot(go_, eye); float l = length(way); vUp = l > .01 ? way / l : vec3(0., 1., 0.); vRight = cross(vUp, eye); vUp *= mix(.6, 1.15, clamp(l / max(length(go_), .01), 0., 1.)); }
        else { float t = look.w * 6.28 + look.y * (look.w - .5) * (kind == ${HAZE}. ? 1.2 : .7); vec3 x = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vRight = x * cos(t) + y * sin(t); vUp = (y * cos(t) - x * sin(t)) * (.75 + .5 * fract(look.w * 17.));
          // What the wind has got hold of is drawn out.
          vec3 way = go.xyz - eye * dot(go.xyz, eye); float l = length(way), k = min(l * (kind == ${HAZE}. ? .3 : .05), kind == ${HAZE}. ? 1.7 : .8) / max(l * l, 1e-3); vRight += way * dot(vRight, way) * k; vUp += way * dot(vUp, way) * k; }
        at_ += (vRight * position.x + vUp * position.y) * r; vUv_ = position.xy; vLook = look; vSize = r; vEye = cameraPosition - at_;
        // What flies into the lens is left out, and so is a splash that is enlarged so much that it would look cut from paper: the single drops are there instead.
        vLook.z *= (kind == ${HAZE}. ? smoothstep(.5 + .5 * r, 1.5 + 4.5 * r, away) : smoothstep(.6 + .5 * r, 1.8 + 2.4 * r, away) * smoothstep(.16, .42, away * uOne * uWide * .125 / r)) * clear_(eye * away, r);
        vOver = (at_.y - modelMatrix[3].y - low.x) / r; light_(go.w);
        vec4 mvPosition = viewMatrix * vec4(at_, 1.); gl_Position = projectionMatrix * mvPosition;
        // In depth it is as near as its front would be, or the water behind would cut it in two.
        vec4 front = projectionMatrix * vec4(mvPosition.xyz * (1. - uNear * min(.5, min((kind == ${HAZE}. ? 1.3 : .7) * r, uReach) / away)), 1.); gl_Position.z = front.z / front.w * gl_Position.w; if (vLook.z < .004) gl_Position = vec4(0., 0., 2., 1.);
        vec3 moved_ = go.xyz * uSince.w - uSince.xyz;
        #include <fog_vertex>
      }`, fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      varying vec2 vUv_; flat varying vec4 vLook; flat varying vec3 vRight, vUp, vSky, vBeam, vSun; flat varying float vSize; varying vec3 vEye; varying float vOver; uniform sampler2D uDrops, uLace; uniform float uWide, uGlow; uniform vec3 uFoam; ${SHINE} ${SPARK}
      void main() {
        float haze = step(${HAZE * 4 - 0.5}, vLook.x), old = vLook.y; vec2 tile = vec2(mod(vLook.x, 4.), floor(vLook.x * .25)), q = clamp(vUv_ * .5 + .5, .006, .994), at_ = (tile + q) * .25; vec4 t = texture(uDrops, at_);
        // Cut as an edge where there are points enough to see one. Where there are not, what counts is how much of it there is.
        vec2 dx = dFdx(at_), dy = dFdy(at_); float px = sqrt(max(dot(dx, dx), dot(dy, dy))) * uWide, much, grain = 0.;
        // So near that the picture has no more to show, it is made of foam again, as fine as that on the water.
        float close = (1. - haze) * (1. - smoothstep(1., 2.4, px)); vec3 l_ = vec3(0.); if (close > 0.) { l_ = (texture(uLace, vUv_ * vSize * 2.6 + vLook.w * 9.).rba - .5) * close; t.r += l_.x * 1.1 * smoothstep(0., .4, t.r); }
        if (haze < .5) { float c = mix(.1, .93, pow(old, .8)), far = smoothstep(1., 4., px); much = clamp((t.r - c * mix(1., .72, far)) / max(fwidth(t.r), mix(.04, .42, far)) + .5 * (1. - far), 0., 1.) * smoothstep(-.35, .1, vOver); }
        else {
          much = smoothstep(.3 * old, .3 * old + .7, t.r) * smoothstep(-.2, .7, vOver);
          // From close by one sees what it is made of.
          float more = clamp(vSize * 4.5, 1.5, 9.), seen = 1. - smoothstep(1., 2.4, px * more * .8); if (seen > 0.) { float d = textureGrad(uDrops, (vec2(tile.x, ${LOOSE}.) + fract(q * more + vLook.w * 7.)) * .25, dx * more, dy * more).r; grain = seen * clamp((d - .3 - .5 * old) / max(fwidth(d), .04) + .5, 0., 1.) * smoothstep(.02, .35, much); }
        }
        float a = much * vLook.z; a = max(a, grain * min(vLook.z * 2.2, .8)); if (a < .004) discard;
        vec3 eye = normalize(vEye), n = normalize(vRight * (vUv_.x * .5 - (t.b - .5) * 1.15) + vUp * (vUv_.y * .5 - (t.a - .5) * 1.15) + (vRight * l_.y + vUp * l_.z) * -1.4 + eye * .5); float thick = t.g * mix(1.5, .8, haze) * vLook.z, thin = exp(-2.4 * thick), to = dot(-eye, vSun);
        vec3 c = vSky * (.66 + .32 * n.y + .22 * l_.x) * mix(.74, 1.05, thin) + vBeam * (.95 * max(dot(n, vSun) * .78 + .22, 0.) * (1. - .4 * thin) + spark_(to) * thin); c *= uFoam;
        if (uGlow > 0.) { c += uGlow * shine_((haze > .5 ? .22 : .25 + .6 * t.g) * (1. - .75 * old)); }
        gl_FragColor = vec4(c, a);
        ${MARK}
      }` }));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false; this.mesh.onBeforeRender = (r, _, c) => measure(r, c, on.uOne);
  }
  add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, much: number, drag: number) {
    const a = this.all, i = this.next * EACH; this.next = (this.next + 1) % this.max; a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = vx; a[i + 4] = vy; a[i + 5] = vz; a[i + 6] = size; a[i + 7] = grow; a[i + 8] = 0; a[i + 9] = life; a[i + 10] = kind * 4 + Math.floor(rnd() * 4); a[i + 11] = much; a[i + 12] = rnd(); a[i + 13] = drag; a[i + 14] = -1; a[i + 15] = y;
  }
  /** Sorts the first n of turn by key, which goes up to NEARBY - 1, into who. */
  private sort(n: number) { const { bins, who, turn, key } = this; bins.fill(0); for (let i = 0; i < n; i++) bins[key[i] + 1]++; for (let i = 0; i < NEARBY; i++) bins[i + 1] += bins[i]; for (let i = 0; i < n; i++) who[bins[key[i]]++] = turn[i]; }
  /** wind: where the air goes, which carries the mist along. past: how far everything has been left behind since the last picture, by a wave that stays where it is. eye: in metres from the line-up. sun: towards it. */
  step(dt: number, wx: number, wz: number, w: Shade, pastX: number, pastZ: number, eye: THREE.Vector3, sun: THREE.Vector3) {
    const a = this.all, { turn, key, who, grid } = this, [spot, go, look, low] = this.out, behind = 3.2 * w.h + 6; let n = 0;
    for (let k = 0, i = 0; k < this.max; k++, i += EACH) {
      if (a[i + 8] >= a[i + 9]) continue; const d = Math.exp(-a[i + 13] * dt), mist = a[i + 10] >= HAZE * 4; a[i + 8] += dt; if (a[i + 8] >= a[i + 9]) continue;
      a[i + 3] = wx + (a[i + 3] - wx) * d; a[i + 5] = wz + (a[i + 5] - wz) * d; a[i + 4] = a[i + 4] * d - (mist ? 1.1 : 9.81) * dt; a[i] += a[i + 3] * dt - pastX; a[i + 1] += a[i + 4] * dt; a[i + 2] += a[i + 5] * dt - pastZ; a[i + 6] += a[i + 7] * dt; turn[n++] = k;
    }
    this.g.instanceCount = n; this.mesh.visible = n > 0; if (!n) return;
    // What the sun meets first takes some of its light from what lies behind. So a cloud of spray has a bright side, a dark one, and depth.
    const l = 1 / Math.hypot(sun.x, sun.z, 1e-6), ax = sun.z * l, az = -sun.x * l, bx = -sun.x * sun.y * l, by = 1 / l, bz = -sun.z * sun.y * l, cell = 0.11 * Math.max(w.h, 2), half = GRID / 2, far = 0.55 * GRID * cell; grid.fill(0);
    for (let k = 0; k < n; k++) { const i = turn[k] * EACH, d = (a[i] - eye.x) * sun.x + (a[i + 1] - eye.y) * sun.y + (a[i + 2] - eye.z) * sun.z; key[k] = clamp((1 - (d / far + 1) / 2) * NEARBY, 0, NEARBY - 1); } this.sort(n);
    for (let k = 0; k < n; k++) {
      const i = who[k] * EACH, x = a[i] - eye.x, y = a[i + 1] - eye.y, z = a[i + 2] - eye.z, p = (x * ax + z * az) / cell + half, q = (x * bx + y * by + z * bz) / cell + half, I = Math.floor(p), J = Math.floor(q); let sunny = 0.85;
      if (I > 1 && J > 1 && I < GRID - 3 && J < GRID - 3) {
        const f = p - I, g = q - J, o = J * GRID + I, t = a[i + 8] / a[i + 9], r = a[i + 6] / cell, much = a[i + 11] * (1 - t) * (a[i + 10] >= HAZE * 4 ? 0.9 : 1.5) * Math.min(r * r, 1.5); sunny = 0.15 + 0.85 * Math.exp(-0.34 * ((grid[o] * (1 - f) + grid[o + 1] * f) * (1 - g) + (grid[o + GRID] * (1 - f) + grid[o + GRID + 1] * f) * g));
        grid[o] += much * (1 - f) * (1 - g); grid[o + 1] += much * f * (1 - g); grid[o + GRID] += much * (1 - f) * g; grid[o + GRID + 1] += much * f * g; if (r > 1) { const m = much * 0.35; grid[o - 1] += m; grid[o + 2] += m; grid[o - GRID] += m; grid[o + 2 * GRID] += m; }
      }
      a[i + 14] = a[i + 14] < 0 ? sunny : a[i + 14] + (sunny - a[i + 14]) * Math.min(1, dt * 9);
    }
    // The farthest first.
    for (let k = 0; k < n; k++) { const i = turn[k] * EACH, d = Math.hypot(a[i] - eye.x, a[i + 1] - eye.y, a[i + 2] - eye.z); key[k] = clamp((1 - Math.log2(1 + d) / 8) * NEARBY, 0, NEARBY - 1); } this.sort(n);
    for (let k = 0; k < n; k++) {
      const i = who[k] * EACH, o = k * 4, t = a[i + 8] / a[i + 9], f = a[i] * w.x + a[i + 2] * w.z, c = clamp(Math.round((a[i] * w.ux + a[i + 2] * w.uz - w.from) / w.each), 0, PLACES - 1), ahead = f - w.crest[c], q = ahead * w.side, size = a[i + 6], down = clamp(1 + ahead / behind, 0, 1);
      spot[o] = a[i]; spot[o + 1] = a[i + 1]; spot[o + 2] = a[i + 2]; spot[o + 3] = size; go[o] = a[i + 3]; go[o + 1] = a[i + 4]; go[o + 2] = a[i + 5]; go[o + 3] = a[i + 14] * (q <= 0 || !w.h ? 1 : smooth(-0.12 * w.h, 0.1 * w.h, a[i + 1] + q * w.slope - w.top[c]));
      low[k * 2] = !w.h ? 0 : Math.min(ahead > 0 ? w.top[c] * Math.max(1 - ahead / (1.05 * w.h), 0) ** 3 - 0.05 * w.h : w.top[c] * down * down, a[i + 15] - 0.1 * size); low[k * 2 + 1] = a[i + 8]; look[o] = a[i + 10]; look[o + 1] = t; look[o + 3] = a[i + 12];
      look[o + 2] = a[i + 11] * (a[i + 10] >= HAZE * 4 ? smooth(0, 0.15, t) * (1 - smooth(0.4, 1, t)) : smooth(0, 0.05, t) * (1 - smooth(0.8, 1, t))) * (w.tube ? 1 - smooth((a[i + 10] >= HAZE * 4 ? -0.6 : -1.1) * size, (a[i + 10] >= HAZE * 4 ? 0 : -0.6) * size, f - w.root - w.out * Math.sqrt(clamp((w.high - a[i + 1]) / w.down, 0, 1))) : 1);
    }
    for (const t of this.list) { t.clearUpdateRanges(); fresh(t, 0, n); }
  }
  clear() { const a = this.all; for (let i = 0; i < a.length; i += EACH) a[i + 9] = 0; }
  dispose() { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}

/** Single drops. Only how each of them starts is written down; where it is by now the graphics card works out. */
class Rain {
  readonly mesh: THREE.Mesh; private readonly g = corners(false); private readonly list: THREE.InstancedBufferAttribute[]; private readonly out: Float32Array[]; private next = 0; /** From which one on they have not been handed to the graphics card, how many that are, and where the next ones will begin. */ private first = 0; private due = 0; private sent = 0; private full = false;
  /** How far all water has run past, along x and z, and the time, both since somebody last looked at a clock. */ private x = 0; private z = 0; private t = 0;
  private readonly now = { value: new THREE.Vector3() }; private readonly wind = { value: new THREE.Vector3() }; private readonly crest = { value: Array.from({ length: PLACES }, () => new THREE.Vector2()) }; private readonly shade = { value: new THREE.Vector4(0, 1, 1, 1) }; private readonly along = { value: new THREE.Vector4() }; private readonly tube = { value: new THREE.Vector4(0, 0, 0, 1) }; private readonly tall = { value: 0 };
  constructor(readonly max: number, readonly on: Common) {
    const g = this.g; this.list = ['start', 'go', 'what'].map((name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; });
    this.out = this.list.map((t) => t.array as Float32Array); this.list[0].onUpload(() => { this.first = this.sent; this.due = 0; });
    const m = moving(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms: { ...on, uNow: this.now, uWind: this.wind, uCrest: this.crest, uShade: this.shade, uAlong: this.along, uTube: this.tube, uTall: this.tall }, vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute vec4 start, go, what; varying vec2 vUv_; flat varying vec4 vDrop; flat varying float vTo; uniform vec3 uNow, uWind; uniform vec2 uCrest[${PLACES}]; uniform vec4 uShade, uAlong, uTube; uniform float uTall; ${LIGHT}
      /** Whether the wave stands between it and the sun: see Shade. */
      float lit_(vec3 p) { if (uTall <= 0.) return 1.; float k = clamp((dot(p.xz, uAlong.xy) - uShade.x) / uShade.y, 0., ${(PLACES - 1).toFixed(1)}); int i = int(k); vec2 c = mix(uCrest[i], uCrest[min(i + 1, ${PLACES - 1})], fract(k)); float q = (dot(p.xz, uAlong.zw) - c.x) * uShade.z; return q <= 0. ? 1. : smoothstep(-.12 * uTall, .1 * uTall, p.y + q * uShade.w - c.y); }
      void main() {
        float t = uNow.z - start.w; vUv_ = position.xy; gl_Position = vec4(0., 0., 2., 1.); vDrop = vec4(0.); vTo = 0.; vSky = vBeam = vSun = vNow = vThen = vec3(0.); if (t < 0. || t >= go.w) return;
        // Held back by the air and pulled down.
        float k = max(what.z, .02), e = exp(-k * t), s = (1. - e) / k, f = 9.81 / k; vec3 p = start.xyz + go.xyz * s + uWind * (t - s), v = mix(uWind, go.xyz, e); p.y -= f * (t - s); v.y -= f * (1. - e); p.xz -= uNow.xy;
        vec3 mid = (modelMatrix * vec4(p, 1.)).xyz, eye = cameraPosition - mid; float away = max(length(eye), .01), one = away * uOne, r = what.x, wide = max(r, one * .62), a = what.w * smoothstep(0., .04, t) * (1. - smoothstep(.75, 1., t / go.w)) * smoothstep(.5, 1.3, away) * clear_(eye, r);
        if (uNear < .5) a *= 1. - smoothstep(-.3, 0., dot(p.xz, uAlong.zw) - uTube.y - uTube.z * sqrt(clamp((uTube.x - p.y) / uTube.w, 0., 1.)));
        // No thinner than a point of the picture. What is thinner in truth grows pale instead.
        a *= pow(r / wide, 1.5); if (a < .01) return;
        vec3 x = cross(v, eye); float l = length(x), far = wide + min(length(v) * .0006, 1.5 * wide); x = l > 1e-4 ? x / l : vec3(1., 0., 0.); vec3 at_ = mid + x * position.x * wide + normalize(cross(eye, x)) * position.y * far;
        light_(lit_(p)); vTo = dot(-eye / away, vSun); vDrop = vec4(a, r / one, fract(what.y * 7.), t / go.w);
        vec4 mvPosition = viewMatrix * vec4(at_, 1.); gl_Position = projectionMatrix * mvPosition; vec3 moved_ = v * uSince.w - uSince.xyz;
        #include <fog_vertex>
      }`, fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      varying vec2 vUv_; flat varying vec4 vDrop; flat varying float vTo; flat varying vec3 vSky, vBeam, vSun; uniform vec3 uFoam; uniform float uGlow; ${SHINE} ${SPARK}
      void main() {
        float d = dot(vUv_, vUv_), a = vDrop.x * (1. - smoothstep(vDrop.y > 2. ? .7 : .3, 1., d)); if (a < .01) discard;
        // So small it is a spark. From close by it is a lens, that shows the sky upside down, with the sun in it.
        vec3 c = (vSky * .85 + vBeam * (.3 + (.5 + vDrop.z) * spark_(vTo))) * uFoam; float lens = smoothstep(1.2, 3.2, vDrop.y);
        if (lens > 0.) { vec2 q = vUv_ - vec2(.3, .35); c = mix(c, vSky * mix(.95, .35, smoothstep(-.7, .6, vUv_.y)) + vBeam * (.9 * exp(-dot(q, q) * 26.) + .35 * smoothstep(.45, .9, d) * max(vTo, 0.)), lens); a *= mix(1., .34 + .5 * smoothstep(.15, .85, d) + .5 * exp(-dot(q, q) * 26.), lens); }
        if (uGlow > 0.) { float young = 1. - vDrop.w; c += uGlow * shine_(.9 * young * young); }
        gl_FragColor = vec4(c, a);
        ${MARK}
      }` }));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false; this.mesh.onBeforeRender = (r, _, c) => measure(r, c, on.uOne);
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, much: number, drag: number) {
    const o = this.next * 4, [p, g, w] = this.out; p[o] = x + this.x; p[o + 1] = y; p[o + 2] = z + this.z; p[o + 3] = this.t; g[o] = vx; g[o + 1] = vy; g[o + 2] = vz; g[o + 3] = life; w[o] = size; w[o + 1] = rnd(); w[o + 2] = drag; w[o + 3] = much; this.due++; if (++this.next === this.max) { this.next = 0; this.full = true; }
  }
  step(dt: number, wx: number, wz: number, w: Shade, pastX: number, pastZ: number) {
    this.t += dt; this.x += pastX; this.z += pastZ; if (this.t > 600 || Math.abs(this.x) + Math.abs(this.z) > 4000) { const p = this.list[0].array as Float32Array; for (let i = 0; i < p.length; i += 4) { p[i] -= this.x; p[i + 2] -= this.z; p[i + 3] -= this.t; } this.x = this.z = this.t = 0; this.due = this.max; }
    const all = this.full ? this.max : this.next, { first, next, max } = this; this.g.instanceCount = all; this.mesh.visible = all > 0; this.sent = next;
    if (this.due) for (const t of this.list) { t.clearUpdateRanges(); if (this.due >= max) fresh(t, 0, max); else if (next > first) fresh(t, first, next - first); else { fresh(t, first, max - first); if (next) fresh(t, 0, next); } }
    this.now.value.set(this.x, this.z, this.t); this.wind.value.set(wx, 0, wz); this.tall.value = w.h; this.along.value.set(w.ux, w.uz, w.x, w.z); this.shade.value.set(w.from, w.each, w.side, w.slope); this.tube.value.set(w.high, w.root, w.out, w.down); for (let i = 0; i < PLACES; i++) this.crest.value[i].set(w.crest[i], w.top[i]);
  }
  clear() { const g = this.list[1].array as Float32Array; for (let i = 3; i < g.length; i += 4) g[i] = 0; this.due = this.max; }
  dispose() { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}

const POINTS = 72, KEEP = 6;
/** The white line behind the board. It lies on the water, so it is carried up the face with it. */
class Track {
  readonly mesh: THREE.Mesh; private readonly g = new THREE.BufferGeometry(); private readonly pos = new Float32Array(POINTS * 6); private readonly nor = new Float32Array(POINTS * 6); private readonly tell = new Float32Array(POINTS * 8);
  /** u, s, age, width, metres from the first, metres of skin for 1 of s. */ private readonly all = new Float32Array(POINTS * KEEP); private n = 0; private wave: Wave | null = null; private far = 0;
  constructor(b: Break, size: number, glow: { value: number }) {
    const g = this.g, set = (name: string, a: Float32Array, k: number) => { const t = new THREE.BufferAttribute(a, k); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, t); }, index: number[] = []; set('position', this.pos, 3); set('normal', this.nor, 3); set('tell', this.tell, 4);
    for (let i = 0; i < POINTS - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(index);
    const m = patch(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 }), 'surf track', ['attribute vec4 tell; varying vec4 vTell; varying vec3 vAt, vN;', 'vTell = tell; vN = normal; vAt = (modelMatrix * vec4(transformed, 1.)).xyz;'],
    [`varying vec4 vTell; varying vec3 vAt, vN; uniform sampler2D uLace; uniform vec3 uFoam; uniform float uGlow; ${SHINE}`, /* glsl */ `
      ${FLAT} float x = abs(vTell.x), much = vTell.z, px = max(length(dFdx(vAt)), length(dFdy(vAt))), soft = mix(.3, 1.2, smoothstep(.01, .12, px)); vec2 w = vec2(vTell.x * vTell.w, vTell.y); vec4 a = texture(uLace, w * vec2(1.7, .8)), b = texture(uLace, w * vec2(4.3, 2.6) + .4), c = texture(uLace, w * .11 + .7);
      // White right behind the tail, then two lines of lace that come apart.
      float core = 1. - smoothstep(.1, .55, x), rim = exp(-pow((x - .62) * 4.5, 2.)), share = (mix(rim, core, smoothstep(.55, 1., much)) * .8 + .15 * (1. - smoothstep(.5, 1., x))) * much * (.6 + .8 * c.r);
      diffuseColor.a = clamp((a.r * .55 + b.r * .45 - 1. + share * (1. + soft)) / soft, 0., 1.) * .8 * (1. - smoothstep(.85, 1., x));
      // At night it is a trail of light in the water, wider than its foam.
      float foam_ = diffuseColor.a, trail = uGlow * much * much * (1. - smoothstep(.0, 1., x)) * (.35 + .65 * b.g); diffuseColor.a = max(foam_, min(trail, .8)); if (diffuseColor.a < .004) discard;`, UP],
    (s) => s.replace('#include <opaque_fragment>', `{ ${GLOW}\n outgoingLight = (sky * .9 + beam * (.25 + .6 * max(dot(normalize(vN), l), 0.) + .5 * against * against)) * mix(uFoam, vec3(.95), .6) * (foam_ / diffuseColor.a) + uGlow * shine_(trail * (.45 + .6 * foam_)); }\n#include <opaque_fragment>`), { uGlow: glow, uLace: { value: lace(size) }, uFoam: { value: colourOf(b.colours.foam, 1) } });
    m.forceSinglePass = true; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false;
  }
  /** past: see Cloud.step, here along the crest. long: how long the board is, under which there is nothing to be seen yet. */
  update(dt: number, s: Surfer, w: Wave | null, f: Frame, past: number, long: number) {
    const a = this.all; if (w !== this.wave) { this.n = 0; this.wave = w; this.far = 0; } if (!w) { this.mesh.visible = false; return; }
    for (let i = 0; i < this.n; i++) { const o = i * KEEP; a[o] -= past; a[o + 2] += dt; a[o + 1] += 0.4 * w.shape.flow * dt / a[o + 5] * smooth(-0.3, 0.3, a[o + 1]); a[o + 3] += dt * 0.16; }
    while (this.n && (a[2] > 2.7 || a[1] > 1.02)) { a.copyWithin(0, KEEP, this.n * KEEP); this.n--; }
    // The newest point is the board itself, until it is far enough from the one before.
    if (s.mode === 'ride' && s.speed > 1.5) {
      const l = (this.n - 2) * KEEP, step = l < 0 ? 9 : Math.hypot(s.u - a[l], (s.s - a[l + 1]) * a[l + 5]); if (step > 0.45) { if (this.n === POINTS) { a.copyWithin(0, KEEP); this.n--; } this.n++; this.far += Math.min(step, 2); }
      const o = (this.n - 1) * KEEP; a[o] = s.u; a[o + 1] = s.s; a[o + 2] = 0; a[o + 3] = 0.12 + 0.2 * s.spray; a[o + 4] = this.far; a[o + 5] ||= 1;
    }
    const { pos, nor, tell, n } = this; for (let i = 0; i < n; i++) {
      const o = i * KEEP, p = Math.max(i - 1, 0) * KEEP, q = Math.min(i + 1, n - 1) * KEEP, span = a[o + 5] = Math.max(w.cut(a[o], cut).span, 0.5);
      // Across the track, along the skin: a quarter turn from the way it goes.
      const covered = cut.tube ? smooth(1.6, 2.1, cut.stage) : smooth(0.95, 1.35, cut.stage); let du = a[q] - a[p], ds = (a[q + 1] - a[p + 1]) * span; const l = Math.sqrt(du * du + ds * ds) || 1; du /= l; ds /= l; w.at(a[o], a[o + 1], spot);
      const wide = a[o + 3], cu = -ds * wide, cn = du * spot.tn * wide, cy = du * spot.ty * wide, N = w.n + spot.n + spot.nn * 0.03, y = spot.y + spot.ny * 0.03, u = a[o] + spot.nu * 0.03, much = (1 - smooth(0.2, 2.6, a[o + 2])) * (i === 0 ? 0 : 1) * (1 - covered) * (s.mode === 'ride' ? smooth(0.2 * long, 0.45 * long, this.far - a[o + 4]) : 1);
      for (let k = 0; k < 2; k++) { const e = k ? 1 : -1, j = i * 2 + k, U = u + cu * e, M = N + cn * e; pos[j * 3] = U * f.ux + M * f.nx; pos[j * 3 + 1] = y + cy * e; pos[j * 3 + 2] = U * f.uz + M * f.nz; nor[j * 3] = spot.nu * f.ux + spot.nn * f.nx; nor[j * 3 + 1] = spot.ny; nor[j * 3 + 2] = spot.nu * f.uz + spot.nn * f.nz; tell[j * 4] = e; tell[j * 4 + 1] = a[o + 4]; tell[j * 4 + 2] = much * 0.75; tell[j * 4 + 3] = wide; }
    }
    this.mesh.visible = n > 2; if (n > 2) { this.g.setDrawRange(0, (n - 1) * 6); for (const k in this.g.attributes) this.g.attributes[k].needsUpdate = true; }
  }
  clear() { this.n = 0; this.mesh.visible = false; }
  dispose() { this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}

interface Hit { u: number; n: number; wide: number; much: number; most: number; age: number }

export class Spray {
  readonly group = new THREE.Group(); private readonly cloud: Cloud; private readonly rain: Rain; private readonly track: Track; private readonly on: Common; private readonly ease: number; /** Who wants it calm gets less of what flies. */ private less = 1; private due = new Float64Array(9); private mode: Mode = 'wait'; private readonly wall: Shade; private readonly glow = { value: 0 }; private readonly eye = new THREE.Vector3();
  /** Foam that lies where somebody has hit the water: metres along the crest and to the shore, how wide, how much of it, how old. */ readonly hits: Hit[] = [0, 1, 2].map(() => ({ u: 0, n: 0, wide: 1, much: 0, most: 0, age: 0 })); private hit = 0;
  /** How long a tube still spits, how long until one may again, and how long one has been inside. */ private blow = 0; private most = 1; private rest = 1; private inside = 0;
  /** How long the water still boils where somebody went under, and how hard he hit it. */ private wash = 0; private hard = 0; /** How fast the surfer goes along the crest, as the picture shows it. */ private goes = 0; private at = 0; private seen = false;
  constructor(b: Break, private readonly f: Frame, detail: 1 | 2 | 3) {
    const size = detail === 3 ? 512 : 256, [splashes, single, ease, wide] = MANY[detail]; this.on = common(b, this.glow); this.cloud = new Cloud(splashes, wide, size, this.on); this.rain = new Rain(single, this.on); this.track = new Track(b, size, this.glow); this.ease = ease;
    this.wall = { x: f.nx, z: f.nz, ux: f.ux, uz: f.uz, from: 0, each: 1, crest: new Float32Array(PLACES), top: new Float32Array(PLACES), side: 1, slope: 1, h: 0, tube: false, high: 0, root: 0, out: 0, down: 1 }; this.group.add(this.track.mesh, this.cloud.mesh, this.rain.mesh);
  }
  /** How many of something that comes so many times a second are due now. */
  private many(i: number, rate: number, dt: number) { const d = this.due[i] + rate * dt * this.ease * this.less, n = Math.min(Math.floor(d), 90); this.due[i] = Math.min(d - n, 1); return n; }

  /** pastU, pastN: how far the water has run past since the last picture. lies: where the water under the surfer lay before the wave lifted it, metres to the shore, for the foam that he leaves on it. */
  update(m: Moment, scene: Scene | null, eye: THREE.Vector3, sun: THREE.Vector3, pastU: number, pastN: number, lies: number, glow: number) {
    const { f, on, hits } = this, dt = clamp(m.dt, 0, 0.1), s = m.surfer, u0 = m.surfer.u; this.less = m.calm ? 0.4 : 1; this.glow.value = glow; this.wall.tube = !!scene && this.within(scene, eye); on.uNear.value = this.wall.tube ? 0 : 1; if (scene && dt) this.lip(scene, dt, eye);
    for (const h of hits) if (h.much > 0) { h.age += dt; h.u -= pastU; h.n -= pastN; h.wide += dt * (1.9 / (0.5 + h.age)); h.much = h.most * (1 - smooth(1.5, 6.5, h.age)); } if (dt) { this.board(m, scene, dt, lies); this.spit(m, scene, dt); }
    const up = s.mode === 'ride' || s.mode === 'air' || s.mode === 'popup', him = on.uHim.value; him.w = up ? 1 : 0; if (up) { placeOf(s, m.wave, f, place); him.set(place.at.x, place.at.y + 0.8, place.at.z, 1); }
    // The wind comes from the land, as it does on good days.
    const w = this.wall, out = sun.x * f.nx + sun.z * f.nz, wx = -WIND * f.nx, wz = -WIND * f.nz, px = pastU * f.ux + pastN * f.nx, pz = pastU * f.uz + pastN * f.nz; w.h = scene ? scene.wave.height : 0; on.uReach.value = Math.max(0.13 * w.h, 0.3); w.side = out < 0 ? 1 : -1; w.slope = Math.max(sun.y, 0.02) / Math.max(Math.abs(out), 0.05); on.uSince.value.set(px, 0, pz, dt);
    if (scene) { const { u, n, y, part, cols, rows, crest } = scene; w.each = 0.35 * w.h; w.from = scene.wave.peel - 0.55 * PLACES * w.each; for (let k = 0, i = 0; k < PLACES; k++) { while (i < cols - 2 && u[i + 1] < w.from + k * w.each) i++; w.crest[k] = n[i * rows + crest]; w.top[k] = part[i] * y[i * rows + crest]; } }
    this.eye.copy(eye).sub(this.group.parent?.position ?? this.group.position); this.cloud.step(dt, wx, wz, w, px, pz, this.eye, sun); this.rain.step(dt, wx, wz, w, px, pz); this.track.update(dt, s, m.wave, f, pastU, m.board.long); this.mode = s.mode; if (dt) { this.goes = this.seen ? clamp((u0 - this.at) / dt, -4, 30) : 0; this.at = u0; this.seen = true; }
  }
  /** Nothing of what was in the air or on the water belongs to the next picture. */
  clear() { this.cloud.clear(); this.rain.clear(); this.track.clear(); for (const h of this.hits) h.much = 0; this.blow = this.wash = 0; this.rest = 1; this.inside = 0; this.mode = 'wait'; this.seen = false; }
  private put(kind: number, u: number, n: number, y: number, vu: number, vn: number, vy: number, size: number, grow: number, life: number, much: number, drag: number) {
    // Close to the eye splashes are smaller: what is large there has to be made of many. And on a giant they are larger far away.
    const f = this.f, x = u * f.ux + n * f.nx, z = u * f.uz + n * f.nz, k = clamp(Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z) / 13, kind === HAZE ? 0.6 : 0.35, this.most); this.cloud.add(kind, x, y, z, vu * f.ux + vn * f.nx, vy, vu * f.uz + vn * f.nz, size * k, grow * k, life, much, drag);
  }
  /** Single drops that go with a splash, or ahead of it. wide: how far apart they start, loose: how different their ways are. */
  private drip(many: number, u: number, n: number, y: number, vu: number, vn: number, vy: number, wide: number, loose: number, life: number, drag = 0.25) {
    const f = this.f; for (let k = many * this.ease + rnd(); k >= 1; k--) { const e = 0.75 + 0.55 * rnd(), U = u + wide * spread(), N = n + wide * spread(), a = vu * e + loose * spread(), b = vn * e + loose * spread(); this.rain.add(U * f.ux + N * f.nx, y + wide * spread(), U * f.uz + N * f.nz, a * f.ux + b * f.nx, vy * e + loose * spread(), a * f.uz + b * f.nz, grain(), life * (0.6 + 0.6 * rnd()), 0.95, drag); }
  }

  /** Whether one is in the tube, and where its curtain hangs. */
  private within(c: Scene, eye: THREE.Vector3) {
    const f = this.f, w = this.wall, x = eye.x - f.x, z = eye.z - f.z, u = x * f.ux + z * f.uz, n = x * f.nx + z * f.nz; let i = 0, e = c.cols - 1; while (e - i > 1) { const k = (i + e) >> 1; if (c.u[k] <= u) i = k; else e = k; }
    const o = i * c.rows + c.crest; w.high = c.y[o]; w.root = c.n[o]; w.out = c.tipN[i] - w.root; w.down = Math.max(w.high - c.tipY[i], 0.1); return c.stage[i] > 0.9 && c.stage[i] < 2.95 && c.clear[i] > 0.3 && n < c.tipN[i] && n > w.root - c.wave.height && eye.y - f.sea < w.high;
  }
  /** Where the lip comes down, and where the wind gets hold of the crest. */
  private lip(c: Scene, dt: number, eye: THREE.Vector3) {
    const { wave: w, u, cols, rows, crest } = c, h = w.height, hit = Math.sqrt(9.81 * h), big = Math.sqrt(h / 3.6), f = this.f, eu = (eye.x - f.x) * f.ux + (eye.z - f.z) * f.uz, run = w.shape.peel, drift = w.shape.drift; let a = -1, z = -1, live = 0;
    for (let i = 0; i < cols; i++) if (c.stage[i] > 0.3 && c.stage[i] < 2.98 && c.high[i] > h * 0.25) { if (a < 0) a = i; z = i; live += c.stage[i] > 0.95 && c.stage[i] < 2 ? u[Math.min(i + 1, cols - 1)] - u[i] : 0; }
    if (a < 0) return; if (!(u[z] - u[a] > 0)) return;
    const pick = (x: number) => { let lo = a, hi = z; while (hi - lo > 1) { const k = (lo + hi) >> 1; if (u[k] <= x) lo = k; else hi = k; } return lo; };
    const near = (from: number, to: number) => { const x = from + (to - from) * rnd(); return Math.abs(x - eu) > 90 && rnd() < 0.5 ? eu + (x - eu) * 0.3 : x; };
    // On a giant a splash is not one drop enlarged: it has more of them, and from so far away most of it is haze.
    const huge = smooth(6, 14, h), size = mix(h, 7, huge), fine = 1 - 0.5 * huge; this.most = 1 + 0.6 * huge;
    /** How fast the front of the foam runs out ahead of the wave there. What is thrown from it has that speed already, or it would be rolled over at once. */
    const rush = (i: number) => { const j = Math.max(i - 1, 0), k = Math.min(i + 1, cols - 1); return c.stage[j] > 2.9 || c.stage[k] < 0.66 ? 0 : clamp(run * (c.tipN[j] - c.tipN[k]) / Math.max(u[k] - u[j], 0.05), 0, 1.3 * hit); };
    const dense = 1 + 1.2 * (1 - smooth(6, 16, Math.hypot(w.peel - 0.3 * big * run - eu, w.n - (eye.x - f.x) * f.nx - (eye.z - f.z) * f.nz)));
    // Where the lip lands the water jumps up again. It does not do so evenly but in fingers, each with a way and a height of its own.
    // A lip that only crumbles rolls down the face as an avalanche, and it throws from all along its front.
    const roll = 1 - c.clear[pick(w.peel - 0.3 * big * run)], slow = 1 + 2 * roll;
    for (let k = this.many(0, (300 + 300 * huge) * dense * Math.min(live / h, 1.4), dt); k > 0; k--) {
      const late = (rnd() < 0.62 - 0.4 * roll ? 0.14 : 0.55) * big * slow * -Math.log(1 - 0.98 * rnd()), x = w.peel - run * late; if (x < u[a] || x > u[z]) continue; const i = pick(x), st = c.stage[i], clear = c.clear[i]; if (st < 0.9 || c.part[i] < 0.3) continue;
      const finger = Math.floor(x / ((0.34 - 0.16 * huge) * h)), strong = mix(0.5 + 1.35 * hash(finger, 1) ** 2, 0.75 + 0.6 * hash(finger, 1), huge), lean = hash(finger, 2) * 2 - 1, young = Math.exp(-late / (0.5 * big * slow)), e = rnd(), up = hit * strong * (0.2 + 0.85 * e) * (0.4 + 0.6 * young) * mix(0.85 - 0.1 * huge, 1, clear), vn = drift + 0.9 * rush(i) + hit * (0.1 + 0.42 * rnd() * (1.2 - 0.6 * e)) * (0.5 + 0.5 * young), vu = hit * (0.16 * lean + 0.1 * spread()) + 0.12 * run;
      const N = c.tipN[i] + (mix(0.08, 0.16, clear) + 0.14 * spread()) * h, y = Math.max(c.tipY[i], -0.05 * h), r = rnd(), life = (2 * up / 9.81) * (0.8 + 0.35 * rnd()) + 0.18 * big;
      if (r < 0.1) this.put(HAZE, x, N + 0.05 * h, y + 0.04 * h, vu * 0.5, vn * 0.8, up * 0.4, size * (0.14 + 0.14 * rnd()), size * 0.1, (0.5 + 0.5 * rnd()) * big, 0.5 * (0.4 + 0.6 * young), 1);
      else if (r < 0.3) this.put(HAZE, x, N, y + 0.08 * h, vu * 0.6, vn * 0.7, up * 0.85, size * (0.13 + 0.17 * rnd()), size * 0.2 * fine, 0.9 * big + 1.1 * big * rnd(), 0.29 * (0.5 + 0.5 * young), 1.2);
      else if (r < 0.64) this.put(SHEET, x, N, y + 0.03 * h, vu, vn, up, size * fine * (0.07 + 0.11 * rnd()), size * 0.13, life, 0.95, 0.22);
      else if (r < 0.9) this.put(BURST, x, N, y + 0.03 * h, vu, vn, up * 0.85, size * fine * (0.06 + 0.12 * rnd() * rnd()), size * 0.15, life, 0.95, 0.3);
      else this.put(LOOSE, x, N, y + 0.05 * h, vu, vn, up * 1.1, size * (0.07 + 0.08 * rnd()), size * 0.18, life * 1.1, 0.9, 0.25);
      if (Math.abs(x - eu) < 14 * h) this.drip(7, x, N, y + 0.05 * h, vu, vn, up * 1.08, 0.05 * h, 0.22 * hit * strong, 1.9 * up / 9.81 + 0.2);
    }
    // Behind it the whole wave boils and jumps.
    const small = 1 - smooth(2, 4, h); for (let k = this.many(1, (230 + 110 * small + 70 * huge) * Math.sqrt(dense), dt); k > 0; k--) {
      const x = w.peel - 0.25 * big * run - 9 * run * rnd() ** 1.9, i = pick(x), st = c.stage[i]; if (x < u[a] || st < 1.3 || c.part[i] < 0.3) continue; const low = this.down(c, i), q = rnd() ** 1.5, o = i * rows + Math.round(mix(low, crest + 1, q)), calm = 1 - 0.45 * smooth(2, 3, st), jump = hash(Math.floor(x / (0.4 * h)), Math.floor(w.time * 1.7 / big)), up = hit * (0.16 + (0.55 + 0.35 * small) * jump * jump * rnd()) * calm, vn = drift * 0.92 + (0.7 * rush(i) + 0.25 * hit * rnd()) * (1 - q), vu = 0.12 * hit * spread(), r = rnd(), life = 2 * up / 9.81 + 0.25 * big;
      if (r < mix(0.42, 0.56, huge) - 0.1 * small) this.put(HAZE, x, c.n[o] + 0.05 * h, c.y[o] + 0.03 * h, vu, vn * 0.75, up * 0.7, size * (0.09 + 0.13 * rnd()), size * 0.15 * fine, (0.8 + 0.9 * rnd()) * big, (0.24 + 0.16 * huge) * calm, 1);
      else this.put(r < 0.76 ? BURST : r < 0.88 ? SHEET : LOOSE, x, c.n[o] + 0.04 * h, c.y[o] + 0.02 * h, vu, vn, up, size * (0.045 + 0.07 * rnd()), size * 0.09, life, 0.95, 0.3);
      if (Math.abs(x - eu) < 9 * h) this.drip(3, x, c.n[o], c.y[o], vu, vn, up * 1.2, 0.05 * h, 0.14 * hit, life);
    }
    // The wind blows the top off the crest, and holds it up.
    for (let k = this.many(2, 290 + 30 * huge, dt); k > 0; k--) {
      const x = near(w.peel - 1.2 * h, w.peel + 7 * h), i = pick(x), st = c.stage[i]; if (x > u[z] || st < 0.3 || c.part[i] < 0.3 || rnd() > smooth(0.3, 0.85, st)) continue; const o = i * rows + crest, gust = 0.55 + 0.7 * hash(Math.floor(x / (0.55 * h) + w.time * 0.7), 5), r = rnd(), up = (0.9 + 2.2 * rnd()) * big * gust, vn = -(0.5 + 3 * rnd()) * gust * big, n = c.n[o] - 0.03 * h, y = c.y[o] + 0.015 * h;
      if (r < 0.66) this.put(HAZE, x, n, y - 0.03 * h, 0.5 * spread(), vn, up * 0.8, size * (0.1 + 0.15 * rnd()), size * 0.2 * fine, (0.8 + 1.2 * rnd()) * big, (0.065 + 0.06 * huge) * gust, 1.1); else this.put(r < 0.85 ? SHEET : LOOSE, x, n, y, 0.6 * spread(), vn, up * 1.1, size * (0.03 + 0.06 * rnd()), size * 0.11, (0.4 + 0.4 * rnd()) * big, 0.5, 0.6);
      if (Math.abs(x - eu) < 9 * h) this.drip(5, x, n, y, 0, vn, up * 1.1, 0.04 * h, 1.1 * big, 1.1 * big, 0.7);
    }
    // The edge of the lip on its way down is drawn out into threads, and they let go of drops.
    for (let k = this.many(3, 320, dt); k > 0; k--) {
      const x = w.peel + (0.1 + 1.6 * rnd() ** 1.4) * 0.45 * big * run - 0.1 * run * big, i = pick(x), st = c.stage[i]; if (x < u[a] || x > u[z] || st < 0.66 || st > 1.03 || c.clear[i] < 0.3 || c.part[i] < 0.5 || !w.lip(x, 1, spot)) continue;
      const top = c.y[i * rows + crest], fall = Math.sqrt(2 * 9.81 * Math.max(top - spot.y, 0.02 * h)), l = Math.hypot(spot.tn, spot.ty) || 1, fast = Math.max(fall, 0.35 * hit), vn = drift + spot.tn / l * fast, vy = spot.ty / l * fast, n = w.n + spot.n, left = clamp((spot.y + 0.1 * h) / Math.max(-vy, 1), 0.08, 0.32);
      const e = rnd(), ahead = n + (0.02 + 0.03 * e) * h; if (e < 0.6) this.put(SHEET, x, ahead, spot.y, 0.3 * spread(), vn + 0.1 * hit * e, vy, size * fine * (0.018 + 0.03 * rnd()), size * 0.04, left, 0.85, 0.1); this.drip(5, x, ahead, spot.y, 0, vn + 0.06 * hit, vy, 0.04 * h, 0.14 * hit, left + 0.1, 0.1);
    }
  }
  /** The row at which the foam that rolls down the face begins: see lay in water.ts. */
  private down(c: Scene, i: number) { const s = 1 - 1.1 * smooth(0.62, 2.3, c.stage[i]); let r = c.crest; while (r > 1 && SKIN[r - 1] > Math.max(s, 0)) r--; return r; }

  /**
   * A tube breathes: when it falls in behind somebody the air in it has to get out, and there is only one way. It comes as a cloud that overtakes him and shoots out of the mouth.
   * So it does when one gets out just before that, or when it closes close behind.
   */
  private spit(m: Moment, c: Scene | null, dt: number) {
    const s = m.surfer, was = this.inside; this.inside = s.mode === 'ride' ? s.tubed : 0; this.rest -= dt; if (!c || m.wave !== c.wave) { this.blow = 0; return; } const h = c.wave.height, { u, cols, rows, crest } = c;
    if (this.rest < 0 && s.mode === 'ride' && was > 0.6) {
      let i = 0; while (i < cols - 2 && u[i + 1] < s.u - 2.1 * h) i++;
      if (!this.inside || was > 1.4 && c.stage[i] > 2.15) { this.blow = 0.6; this.rest = 4.5; }
    }
    if (this.blow <= 0) return; const fade = this.blow / 0.6; this.blow -= dt;
    for (let k = this.many(5, 640 * fade, dt); k > 0; k--) {
      const x = s.u - h * (0.3 + 1.6 * rnd()); let i = 0; while (i < cols - 2 && u[i + 1] < x) i++; if (c.stage[i] < 0.9) continue;
      // The middle of the hollow: half way from the wall to the curtain.
      const o = i * rows + crest, top = c.part[i] * c.y[o], N = mix(c.n[o], c.tipN[i], 0.42) + 0.17 * h * spread(), y = top * (0.42 + 0.26 * spread()), r = rnd(), v = this.goes + (7 + 14 * rnd()) * Math.sqrt(h / 3), vn = 0.85 * c.wave.shape.drift + 1.1 * spread(), up = 1.3 * spread() + 0.9, life = 0.7 + 0.8 * rnd();
      if (r < 0.56) this.put(HAZE, x, N, y, v, vn, up, h * (0.05 + 0.08 * rnd()), 0.3 * h, life, 0.2, 0.3); else this.put(r < 0.85 ? SHEET : LOOSE, x, N, y, v, vn, up, h * (0.035 + 0.05 * rnd()), 0.16 * h, life * 0.8, 0.6, 0.3);
      this.drip(6, x, N, y, v, vn, up, 0.1 * h, 1.6, 0.8);
    }
  }

  /** What a board and a body throw: kind, or below zero a few drops, from at with the speed v. */
  private fling(kind: number, size: number, grow: number, life: number, much: number, drag: number, drip = 0, loose = 0.8) {
    if (kind >= 0) this.cloud.add(kind, at.x, at.y, at.z, v.x, v.y, v.z, size, grow, life, much, drag);
    for (let k = drip * this.ease + rnd(); k >= 1; k--) { const e = 0.75 + 0.6 * rnd(); this.rain.add(at.x + 0.06 * spread(), at.y + 0.06 * spread(), at.z + 0.06 * spread(), v.x * e + loose * spread(), v.y * e + loose * spread(), v.z * e + loose * spread(), grain(), life * (0.7 + 0.6 * rnd()), 0.95, 0.25); }
  }
  /** The fan that the rail cuts out of the face, and the splash of whoever falls in or comes back from the air. */
  private board(m: Moment, c: Scene | null, dt: number, lies: number) {
    const s = m.surfer, { f } = this; this.wash -= dt; if (s.mode === 'wait' || s.mode === 'out') return; placeOf(s, m.wave, f, place); const g = place.at; g.x -= f.x; g.y -= f.sea; g.z -= f.z;
    // Whoever is on a wave comes ashore with it, and so does what he throws, or the wave would swallow it at once. It is a little slower, and so it goes over the top. Where it has broken the foam comes faster still.
    const carry = m.wave ? m.wave.shape.drift * mix(0.55 + 0.35 * clamp(s.s, 0, 1), 1.25, smooth(0.9, 1.4, m.wave.cut(s.u, cut).stage)) : 0, ashore = carry * f.nx, along = carry * f.nz;
    // And who goes down in the white water is seen by what bursts out of the front of it.
    if (c && s.mode === 'fall') {
      let i = 0; while (i < c.cols - 2 && c.u[i + 1] < s.u) i++; const o = i * c.rows + c.crest;
      if (c.stage[i] > 1.6 || c.stage[i] > 0.9 && c.clear[i] < 0.3) { const front = c.n[o] + (c.tipN[i] - c.n[o]) * Math.sqrt(clamp((c.y[o] - g.y) / Math.max(c.y[o] - c.tipY[i], 0.1), 0, 1)) + 0.1 - g.x * f.nx - g.z * f.nz; if (front > 0 && front < 1.5 * c.wave.height) { g.x += front * f.nx; g.z += front * f.nz; } }
    }
    const fell = s.mode === 'fall' && this.mode !== 'fall' && this.mode !== 'wait', down = this.mode === 'air' && s.mode === 'ride';
    if (fell || down) {
      const hard = this.hard = (fell ? 1 : 0.55) * clamp(0.75 + 0.045 * s.speed, 0.8, 1.6), one = this.hits[this.hit = (this.hit + 1) % this.hits.length]; one.u = s.u; one.n = lies; one.wide = 0.7 * hard; one.most = one.much = fell ? 0.85 : 0.65; one.age = 0; this.wash = fell ? 1.1 : 0.16;
      // On a wall it goes out as much as up.
      lift.copy(place.up).multiplyScalar(0.55); lift.y += 0.75; lift.normalize(); aside.crossVectors(place.ahead, lift).normalize();
      // It bursts open in tongues, each thrown its own way, most of them ahead: a skin where they start, and torn into drops towards their ends.
      for (let k = 0; k < TONGUES; k++) { const a = (k + 0.7 * rnd()) / TONGUES * 6.283, steep = k % 2 ? 0.95 + 0.4 * rnd() : 0.3 + 0.45 * rnd(), fast = hard * (3.2 + 6.4 * rnd() * rnd()) * (0.85 + 0.35 * Math.cos(a)) * (k % 2 ? 1.1 : 1); tongue[k * 3] = Math.cos(a) * Math.cos(steep) * fast + s.speed * 0.3; tongue[k * 3 + 1] = Math.sin(a) * Math.cos(steep) * fast; tongue[k * 3 + 2] = Math.sin(steep) * fast; }
      for (let k = Math.ceil((fell ? 150 : 70) * this.ease * this.less); k > 0; k--) {
        const j = Math.floor(rnd() * TONGUES) * 3, e = Math.sqrt(rnd()), r = rnd(), kind = r < 0.2 ? HAZE : r < 0.62 ? SHEET : r < 0.85 ? BURST : LOOSE, q = kind === HAZE ? 0.5 * e : e, loose = hard * (0.3 + 0.4 * (1 - e)) * (kind === HAZE ? 1.8 : 1), root = 0.35 * hard;
        const c = tongue[j] * q + loose * 2 * spread(), d = tongue[j + 1] * q + loose * 2 * spread(), up = tongue[j + 2] * q + loose * 1.6 * rnd();
        v.copy(lift).multiplyScalar(up).addScaledVector(place.ahead, c).addScaledVector(aside, d); v.x += ashore; v.z += along; at.copy(g).addScaledVector(place.ahead, root * spread() + 0.03 * c).addScaledVector(aside, root * spread() + 0.03 * d).addScaledVector(place.up, 0.15 * hard * rnd());
        if (kind === HAZE) this.fling(kind, hard * (0.25 + 0.3 * rnd()), 0.9, 0.8 + 0.6 * rnd(), 0.32, 1.2); else this.fling(kind, hard * (0.14 + 0.24 * rnd() * (1.2 - e)), 0.75, 0.5 + 0.55 * rnd(), 0.95, 0.3, 10, 1.3 * hard);
      }
    }
    // Then the hole in the water closes, and a column shoots up out of it; after that it boils for a while.
    if (this.wash > 0 && (s.mode === 'fall' || s.mode === 'ride')) {
      const t = s.mode === 'fall' ? 1.1 - this.wash : 0.2, jet = smooth(0.06, 0.14, t) * (1 - smooth(0.3, 0.5, t)), { hard } = this;
      for (let k = this.many(6, 330 * jet + 70 * smooth(0, 0.6, this.wash), dt); k > 0; k--) {
        const r = rnd(), kind = r < 0.2 ? HAZE : r < 0.58 ? SHEET : r < 0.84 ? BURST : LOOSE, rise = rnd() < jet ? hard * (3.5 + 5.5 * rnd()) : 1 + 2.4 * rnd(), a = rnd() * 6.283, tall = rise / (9 * hard), out = (0.25 + 1.5 * rnd() * (1 - tall)) * hard, near = (0.15 + 0.9 * rnd() * (1 - 0.7 * tall)) * hard;
        v.copy(lift).multiplyScalar(rise).addScaledVector(place.ahead, Math.cos(a) * out + 0.25 * s.speed).addScaledVector(place.right, Math.sin(a) * out); v.x += ashore; v.z += along; at.copy(g).addScaledVector(place.ahead, Math.cos(a) * near * 0.6).addScaledVector(place.right, Math.sin(a) * near * 0.6);
        if (kind === HAZE) this.fling(kind, 0.3 + 0.35 * rnd(), 1.1, 0.7 + 0.7 * rnd(), 0.34, 1); else this.fling(kind, 0.14 + 0.24 * rnd(), 0.7, 0.4 + 0.5 * rnd(), 0.95, 0.3, 8, 1.1);
      }
    }
    if (s.mode !== 'ride') return; const fast = clamp(s.speed / 12, 0.2, 1.8), long = m.board.long, lead = 0.5 * dt;
    // A thin curl from the nose-side rail, always; the fan from the tail, when it digs in.
    const quick = smooth(1.05, 1.8, fast);
    for (let k = this.many(4, 46 * fast * (1 + 2 * quick), dt); k > 0; k--) { const side = (s.lean * f.hand >= 0 ? 1 : -1) * (rnd() < 0.8 ? 1 : -1); at.copy(g).addScaledVector(place.ahead, long * (0.05 - 0.45 * rnd())).addScaledVector(place.right, side * 0.24); v.copy(place.ahead).multiplyScalar(s.speed * (0.25 + 0.3 * rnd())).addScaledVector(place.right, side * (0.6 + 1.3 * rnd()) * (1 + quick)).addScaledVector(place.up, (0.5 + 1.1 * rnd()) * (1 + 1.2 * quick)); v.x += ashore; v.z += along; const kind = rnd() < 0.4 + 0.3 * quick ? SHEET : rnd() < 0.3 * quick ? HAZE : -1; this.fling(kind, (0.05 + 0.06 * rnd()) * (1 + quick), 0.35 + 0.4 * quick, (0.25 + 0.25 * rnd()) * (1 + 0.6 * quick), kind === HAZE ? 0.16 : 0.85 - 0.3 * quick, 0.4, 5, 0.4); }
    if (s.spray < 0.04) return; const much = s.spray, one = clamp(s.side * 2, -1, 1) * f.hand;
    for (let k = this.many(7, 300 * much * (0.5 + 0.5 * fast), dt); k > 0; k--) {
      const r = rnd(), side = rnd() * 2 - 1 < one ? 1 : -1, t = rnd(), e = rnd(); at.copy(g).addScaledVector(place.ahead, -long * (0.12 + 0.34 * t)).addScaledVector(place.right, side * 0.2);
      // All of it leaves along one sheet: the farther back the steeper, so that it opens like a fan.
      const out = (1.6 + 5.2 * much * e) * (0.7 + 0.5 * fast), up = (1.1 + 4.6 * much * e * (0.55 + 0.45 * t)) * (0.7 + 0.4 * fast); v.copy(place.right).multiplyScalar(side * out).addScaledVector(place.up, up).addScaledVector(place.ahead, s.speed * mix(0.5, 0.12, e) * (0.7 + 0.2 * rnd())); v.x += ashore + 0.25 * spread(); v.y += 0.25 * spread(); v.z += along + 0.25 * spread(); at.addScaledVector(v, lead * rnd());
      const life = (0.4 + 0.5 * rnd()) * (0.7 + 0.5 * much); if (r < 0.2) this.fling(HAZE, 0.1 + 0.2 * rnd() * much, 0.7, life * 1.5, 0.24, 1.6, 4); else this.fling(r < 0.72 ? SHEET : r < 0.88 ? BURST : LOOSE, 0.09 + 0.16 * rnd() * (0.4 + much), 0.6, life, 0.95, 0.35, 9, 0.5 + 0.6 * e);
    }
  }
  dispose() { this.cloud.dispose(); this.rain.dispose(); this.track.dispose(); this.group.removeFromParent(); }
}
