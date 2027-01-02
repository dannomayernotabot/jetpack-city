import * as THREE from 'three';
import { clamp, hash, mix, smooth } from '../shared/geo';
import { LIT } from '../scene/light';
import { back, moving } from '../scene/film/marks';
import { patch } from '../scene/materials';
import { small } from '../scene/pack';
import type { Lines } from './board';
import type { Frame } from './frame';
import type { Place } from './place';
import { below, type Poses } from './poses';
import { colourOf } from './sea';
import type { Moment, Spot, Surfer } from './types';
import { DAMP, level, sea, WET } from './wet';

// Where the board and the water meet. Without this he would stand on the picture of a wave and not in the water. Three things: a net that lies on the water
// around him and shows what falls on it, his shadow, the dark line under the board, and the foam that the board rubs off; two thin sheets that the
// edges of the board peel out of the water; and the drops that fly off them and run off his hands, his knees and his hair.
// What rides far behind the tail and the fans of a hard turn belong to foam.ts.

const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 }, M = new THREE.Matrix4(), I = new THREE.Matrix4(), v = new THREE.Vector3(), w = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), along = new THREE.Vector3(), rise = new THREE.Vector3(), hit = new THREE.Vector3(), up = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
/** The net: metres to the side, and metres ahead of the nose, along the board as shares of it, and metres behind the tail. Close where the board is. On a phone only as far as there is foam, and without his shadow: every point of it costs as much as one of the water. */
const FEW = small(), HALF = FEW ? [0.12, 0.23, 0.35, 0.65] : [0.11, 0.21, 0.3, 0.46, 0.8, 1.25, 1.8], SIDE = [...HALF.map((x) => -x).reverse(), 0, ...HALF], AHEAD = FEW ? [0.25] : [1.2, 0.6, 0.25], ON = FEW ? 9 : 11, BEHIND = FEW ? [0.15, 0.5, 1.15] : [0.15, 0.4, 0.8, 1.25, 1.8];
const ROWS = AHEAD.length + ON + BEHIND.length, COLS = SIDE.length, FLAT = ROWS * COLS;
/** The sheets at the edges: how many steps along the board, and how many rows out. */
const LONG = FEW ? 18 : 26, OUT = 5, EDGE = LONG * OUT, KNOTS = 17;

/** Light on white water, as in foam.ts. */
const GLOW = /* glsl */ `
  vec3 day_ = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(1e-3)) * uLxAll[${LIT.apart}].rgb, l = vec3(0., 1., 0.), beam = vec3(0.), eye_ = normalize(cameraPosition - vAt);
  #if NUM_DIR_LIGHTS > 0
    l = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix); beam = directionalLights[0].color * RECIPROCAL_PI;
  #endif
  float against = max(dot(-eye_, l), 0.); day_ = mix(day_, vec3(dot(day_, vec3(.2, .6, .2))), .4);`;

/** Drops: place and size, where they go and how much is left of each. */
const KEEP = 9;

export class Touch {
  /** In the world. */ readonly group = new THREE.Group();
  private readonly pos: Float32Array; private readonly nor: Float32Array; private readonly lie: Float32Array; private readonly g = new THREE.BufferGeometry(); private readonly sheet: THREE.Mesh;
  private readonly half = new Float32Array(KNOTS); private readonly keel = new Float32Array(KNOTS); private readonly deck = new Float32Array(KNOTS); private lines: Lines | null = null;
  private readonly on = { uHalf: { value: this.half }, uKeel: { value: this.keel }, uDeck: { value: this.deck }, uLong: { value: 1.8 }, /** How far the water has run past below the board. */ uRun: { value: 0 }, uFast: { value: 0 }, uShift: { value: new THREE.Vector3() }, uHurt: { value: 1 }, /** Hands in the water, on the board as it sees them: to the right, to the tail, how deep. */ uHands: { value: [new THREE.Vector3(), new THREE.Vector3()] } };
  private readonly drops: Float32Array; private readonly spot: THREE.InstancedBufferAttribute; private readonly go: THREE.InstancedBufferAttribute; private readonly cloud: THREE.Mesh; private readonly dg = new THREE.InstancedBufferGeometry(); private next = 0; private due = [0, 0]; private readonly many: number; private readonly step = { value: 0 };
  private readonly was = new THREE.Vector3(); private fresh = true; private run = 0; private wetness = 1; private dice = 0; /** Seconds since the board left the water. */ private aloft = 0;

  constructor() {
    const n = FLAT + 2 * EDGE, index: number[] = [], put = (a: number, b: number, c: number) => { index.push(a, b, c); }; this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.lie = new Float32Array(n * 4);
    for (let i = 0; i < ROWS - 1; i++) for (let j = 0; j < COLS - 1; j++) { const a = i * COLS + j, b = a + COLS; put(a, b, a + 1); put(a + 1, b, b + 1); }
    for (let s = 0; s < 2; s++) for (let i = 0; i < LONG - 1; i++) for (let j = 0; j < OUT - 1; j++) { const a = FLAT + s * EDGE + i * OUT + j, b = a + OUT; put(a, b, a + 1); put(a + 1, b, b + 1); }
    for (const [name, a, k] of [['position', this.pos, 3], ['normal', this.nor, 3], ['lie', this.lie, 4]] as const) this.g.setAttribute(name, new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage)); this.g.setIndex(index);
    this.sheet = new THREE.Mesh(this.g, this.skin()); this.sheet.frustumCulled = false; this.sheet.renderOrder = 4; this.sheet.name = 'touch';
    this.many = FEW ? 130 : 700; this.drops = new Float32Array(this.many * KEEP); const f = (name: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.many * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.dg.setAttribute(name, a); return a; }; this.spot = f('spot'); this.go = f('go');
    this.dg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.dg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); this.dg.setIndex([0, 1, 2, 0, 2, 3]); this.dg.instanceCount = 0;
    this.cloud = new THREE.Mesh(this.dg, this.wet()); this.cloud.frustumCulled = false; this.cloud.renderOrder = 6; this.cloud.visible = false; this.cloud.name = 'drops'; this.group.add(this.sheet, this.cloud); this.group.matrixAutoUpdate = false;
  }
  private skin() {
    const m = patch(moving(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -60 })), 'surf touch', ['attribute vec4 lie; varying vec4 vLie; varying vec3 vAt, vN; uniform vec3 uShift; uniform float uLong;', /* glsl */ `vLie = lie; vN = normal; vAt = transformed; vec3 moved_ = uShift;
      // The net is coarser than the water, and the two would show through each other. So it comes a little towards the eye, where it stays in the same place of the picture; next to the board hardly at all, or it would lie on it.
      if (lie.w < 0.) { vec3 eye_ = cameraPosition - transformed; transformed += eye_ / max(length(eye_), .1) * (.004 + .07 * smoothstep(.0, .45, max(abs(lie.x) - .27, abs(lie.z) - uLong * .5))); }`],
      [/* glsl */ `${WET}
      varying vec4 vLie; varying vec3 vAt, vN; uniform vec3 uHands[2]; uniform float uHalf[${KNOTS}], uKeel[${KNOTS}], uDeck[${KNOTS}], uLong, uRun, uFast, uHurt;
      float at_(float a[${KNOTS}], float t) { t = clamp(t, 0., 1.) * ${(KNOTS - 1).toFixed(1)}; int i = min(int(t), ${KNOTS - 2}); return mix(a[i], a[i + 1], t - float(i)); }`, /* glsl */ `
      float sRough = 1., sMetal = 0.; vec3 sGlow = vec3(0.); diffuseColor = vec4(1.); float px = max(length(dFdx(vAt)), length(dFdy(vAt))), soft = mix(.22, 1.1, smoothstep(.006, .06, px)), white_ = 0., dark_ = 0., thin_ = 0.;
      vec2 run_ = vec2(vLie.x, vLie.z - uRun); vec4 a = texture(uLace, run_ * vec2(2.1, 1.25)), b = texture(uLace, run_ * vec2(5.3, 3.4) + .4), e = texture(uLace, vec2(vLie.x, vLie.z - uRun * .6) * 1.1 + .7); float lace_ = a.r * .5 + b.r * .5; vec2 rx_ = dFdx(run_), ry_ = dFdy(run_), hill_ = (a.ba - .5) * 2.1 + (b.ba - .5) * 2.6, slope_ = vec2(dot(hill_, rx_), dot(hill_, ry_)) * (1. - smoothstep(.01, .05, px));
      if (vLie.w < 0.) {
        // On the water, as seen from the board: how far from its edge, and whether the board is in the water there at all.
        float t = .5 - vLie.z / uLong, wide = at_(uHalf, t), x = abs(vLie.x), past = max(-t, t - 1.) * uLong, side = x - wide, off = past > 0. ? length(vec2(max(x - wide * .8, 0.), past)) : side, gap = at_(uKeel, t) - vLie.y, deep = vLie.y - at_(uDeck, t), in_ = 1. - smoothstep(.0, .045, gap);
        float over = smoothstep(.0, .02, deep) * step(off, 0.); thin_ = (.1 + .32 * smoothstep(.0, .06, deep)) * over; // it washes over the deck
        dark_ = .5 * exp(-max(off, 0.) / .05) * (1. - smoothstep(.05, .3, gap)) + .25 * exp(-max(off, 0.) / .22) * (1. - smoothstep(.1, .5, gap)); dark_ *= 1. - over;
        float aft = clamp(1. - t, 0., 1.3), rim = (.018 + .13 * aft * aft) * (.35 + .65 * uFast), line = exp(-pow(max(off, 0.) / rim, 2.)) * in_ * uFast, tail = smoothstep(-.01, .05, -t * uLong) * (1. - smoothstep(.1, 1.15, -t * uLong)) * (1. - smoothstep(.5, 1.25, x / (wide + .05 - t * uLong * .22))) * uFast;
        float hands = 0.; for (int i = 0; i < 2; i++) if (uHands[i].z > 0.) { vec2 q = vLie.xz - uHands[i].xy; float aft = q.y + .02, a_ = max(aft, 0.), v = (abs(q.x) - .09 * sqrt(a_)) / (.014 + .12 * a_), wild = smoothstep(.3, .62, b.g * .6 + e.g * .5); hands = max(hands, (exp(-v * v) * .8 + .45 * exp(-dot(q, q) / .0016)) * smoothstep(-.03, .0, aft) * (1. - smoothstep(.05, .34, aft + .1 * (a.g - .5))) * wild * uHands[i].z); dark_ = max(dark_, .4 * exp(-dot(q, q) / .004) * uHands[i].z); }
        float share = max(max(line * (.55 + .6 * e.g), tail * (.35 + .75 * e.g)), over * (.14 + .36 * uFast * smoothstep(.0, .03, deep) * (1. - .6 * smoothstep(.03, .09, deep)))) * uHurt; share = min(max(share, hands), .7); white_ = clamp((lace_ - 1. + share * (1. + soft)) / soft, 0., 1.) * smoothstep(0., .25, share);
        white_ = max(white_, .5 * smoothstep(.012, .0, abs(off)) * in_ * (.25 + .75 * uFast)); // where the edge cuts the skin of the water it is bright
      } else {
        // A thin sheet: clear where it leaves the edge, white and torn where it ends.
        float k = vLie.w, much = vLie.y, share = min(much * (1.05 - .7 * k) * (.5 + .8 * e.g), .72); white_ = clamp((lace_ - 1. + share * (1. + soft)) / soft, 0., 1.) * smoothstep(0., .2, much) * (1. - smoothstep(.82, 1., k)); thin_ = .45 * much * (1. - smoothstep(.1, .75, k));
      }
      if (dark_ <= 0. && white_ + thin_ <= 0. && vLie.w >= 0.) discard;`, 'normal = bent_(normalize((viewMatrix * vec4(vN, 0.)).xyz), -vViewPosition, slope_);'],
      (s) => s.replace('#include <opaque_fragment>', /* glsl */ `{ ${GLOW}
        vec3 n_ = normalize((vec4(normal, 0.) * viewMatrix).xyz);
        // Whether the sun gets here is asked a hand above the water and with its smooth slope, or the net would shade itself.
        float face_ = max(dot(n_, l), 0.), flat_ = dot(normalize(vN), l), sun_ = ${FEW ? '1.' : 'flat_ > .04 ? lxShadow(vAt + l * .18, l) : 1.'}, lit_ = smoothstep(.05, .35, flat_) * smoothstep(.02, .1, dot(beam, vec3(1.)) / max(dot(day_, vec3(1.)), 1e-3));
        // His shadow lies on the water: faint where it is clear, for most of the light comes out of the depth.
        if (vLie.w < 0.) { vec2 far_ = vec2(vLie.x / 1.75, vLie.z > 0. ? (vLie.z - uLong * .5) / 1.75 : (-vLie.z - uLong * .5) / 1.15); dark_ = 1. - (1. - dark_) * (1. - .42 * (1. - sun_) * lit_ * (1. - smoothstep(.75, 1., max(abs(far_.x), far_.y)))); }
        vec3 foam_ = (day_ * (.12 + .4 * a.g + .34 * b.g + .2 * dot(n_, uLevel)) + beam * (sun_ * (.16 + .8 * face_) + .5 * against * against * against)) * vec3(.9, .96, .97) * uShelter, clear_ = (uSeaTint * 2.2 + .05) * (day_ + beam * (.3 + against)) * uShelter;
        float keep = (1. - white_) * (1. - thin_), all = 1. - keep * (1. - dark_); outgoingLight = (foam_ * white_ + clear_ * thin_ * (1. - white_)) / max(all, 1e-3); diffuseColor.a = all; if (all < .004) discard; }
      #include <opaque_fragment>`).replace('#include <fog_fragment>', '#include <fog_fragment>\n gMark.w = smoothstep(.15, .5, diffuseColor.a);'), { ...DAMP, ...back, ...this.on });
    m.forceSinglePass = true; return m;
  }
  private wet() {
    const m = patch(moving(new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0 })), 'surf drops', ['attribute vec4 spot, go; varying vec2 vQ; varying float vMuch; varying vec3 vAt, vUp; uniform float uStep; uniform vec3 uWith;', /* glsl */ `
      vec3 eye_ = cameraPosition - spot.xyz; float far_ = length(eye_), fast = length(go.xyz - uWith), least = far_ * .0011, size = max(spot.w, least); vec3 way = (go.xyz - uWith) / max(fast, 1e-3), side_ = cross(way, eye_); side_ /= max(length(side_), 1e-4);
      // A fast shutter, but not an endlessly fast one. What is smaller than a point of the picture is as large as that, and the fainter for it.
      transformed = spot.xyz + way * (size + fast * .0011) * position.y + side_ * size * position.x; vQ = position.xy; vMuch = go.w * min(1., spot.w * spot.w / (size * size) * 1.6) * smoothstep(.25, .8, far_); vAt = transformed; vUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec3 moved_ = go.xyz * uStep;`],
      ['varying vec2 vQ; varying float vMuch; varying vec3 vAt, vUp; uniform vec3 uShelter, uSeaTint;', 'float sRough = 1., sMetal = 0., r_ = dot(vQ, vQ); vec3 sGlow = vec3(0.); diffuseColor = vec4(1., 1., 1., (1. - smoothstep(.55, 1., r_)) * vMuch); if (diffuseColor.a < .01) discard;', 'normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);'],
      (s) => s.replace('#include <opaque_fragment>', /* glsl */ `{ ${GLOW}
        // A drop is a lens: the sky stands on its head in it, so it is bright below and dark above, with a spark of the sun.
        float low_ = smoothstep(.7, -.7, vQ.y * sign(vUp.y)); vec2 s_ = vQ - vec2(-.3, .35); float clear_ = smoothstep(.75, .1, dot(vQ, vQ)) * smoothstep(1.5, 5., 1. / max(max(fwidth(vQ.x), fwidth(vQ.y)), 1e-3) * .5), spark = exp(-dot(s_, s_) * 14.); outgoingLight = (mix(uSeaTint * 2. + .12, vec3(1.05), low_ * .75 + .25) * day_ + beam * (.5 + 2.2 * spark + 1.6 * against * against * against)) * uShelter; diffuseColor.a *= 1. - .78 * clear_ * (1. - spark); } // one can look through the middle of a large one
      #include <opaque_fragment>`).replace('#include <fog_fragment>', '#include <fog_fragment>\n gMark.w = diffuseColor.a;'), { ...DAMP, ...back, uStep: this.step, uWith: { value: this.with } });
    m.forceSinglePass = true; return m;
  }
  /** After a jump to somewhere else. */
  cut() { this.fresh = true; this.drops.fill(0); }
  private measure(l: Lines) {
    this.lines = l; const { half, keel, deck } = this, L = l.board.long; this.on.uLong.value = L;
    for (let i = 0; i < KNOTS; i++) { const t = i / (KNOTS - 1), z = L / 2 - t * L; half[i] = l.wide(z); keel[i] = l.bottom(t) + 0.2 * l.thick(t); deck[i] = l.bottom(t) + l.thick(t) * 0.9; }
  }
  private rnd() { return hash(this.dice++ & 65535, 71); }
  private drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number) { const a = this.drops, i = this.next * KEEP; this.next = (this.next + 1) % this.many; a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = vx; a[i + 4] = vy; a[i + 5] = vz; a[i + 6] = size; a[i + 7] = a[i + 8] = life; }

  /** How fast he goes: the camera goes along, and a drop is drawn as long as it seems from there. */ private readonly with = new THREE.Vector3(); private less = 1;
  /** model: the board in the world. */
  update(m: Moment, f: Frame, place: Place, poses: Poses, lines: Lines, model: THREE.Matrix4) {
    const { surfer: s, wave } = m, { on, pos, nor, lie } = this, dt = Math.min(m.dt, 0.1), flat = !wave || s.mode === 'wait' || s.mode === 'out', L = lines.board.long, swims = s.mode === 'fall' || s.mode === 'out'; if (this.lines !== lines) this.measure(lines);
    M.copy(model); I.copy(M).invert(); v.setFromMatrixPosition(M); if (this.fresh) { this.was.copy(v); this.wetness = 1; }
    // The skin of the water where he is, and which way the board points on it.
    const u0 = s.u, span = flat ? 1 : Math.max(wave.cut(u0).span, 0.5), s0 = clamp(s.s, -1, 1.96); if (!flat) wave.at(u0, s0, spot); else { spot.nu = spot.nn = spot.ty = 0; spot.ny = 1; spot.tn = -1; }
    along.set(f.ux, 0, f.uz); rise.set(spot.tn * f.nx, spot.ty, spot.tn * f.nz); up.set(spot.nu * f.ux + spot.nn * f.nx, spot.ny, spot.nu * f.uz + spot.nn * f.nz).normalize(); level.value.copy(up).lerp(Y, 0.25).normalize();
    ahead.set(0, 0, -1).transformDirection(M); ahead.addScaledVector(up, -ahead.dot(up)); if (ahead.lengthSq() < 0.02) ahead.copy(place.ahead); ahead.normalize(); right.crossVectors(ahead, up).normalize();
    // Where the middle of the board is on that skin, in metres along the crest and up the face.
    const c = w.copy(v).sub(place.at), du = c.dot(along), dr = c.dot(rise), rest = f.sea + (flat ? s.y : 0), high = flat ? 0 : s.high, near = clamp(1 - high * 2.2, 0, 1);
    const fast = smooth(1.2, 9, s.speed) * (swims ? 0.15 : s.mode === 'wait' ? 0 : 1); this.run = (this.run + dt * s.speed * 0.5) % 4096; on.uRun.value = this.run; on.uFast.value += (fast * near - on.uFast.value) * (this.fresh ? 1 : 1 - Math.exp(-dt * 12)); on.uHurt.value = 0.85 + 0.15 * s.spray;
    on.uShift.value.copy(v).sub(this.was).addScaledVector(ahead, -dt * s.speed * 0.5); const moved = this.fresh || dt < 1e-4 ? 0 : 1 / dt, gone = d.copy(v).sub(this.was).multiplyScalar(moved); if (gone.lengthSq() > 2500) gone.set(0, 0, 0); if (moved) this.with.copy(gone); this.less = m.calm ? 0.4 : 1; this.was.copy(v);
    const put = (i: number, x: number, z: number) => { // a point of the water at x to the right of the board and z behind its middle
      const pu = (flat ? 0 : du) + right.dot(along) * x - ahead.dot(along) * z, pr = (flat ? 0 : dr) + right.dot(rise) * x - ahead.dot(rise) * z, o = i * 3;
      if (flat) { pos[o] = v.x + right.x * x - ahead.x * z; pos[o + 1] = rest; pos[o + 2] = v.z + right.z * x - ahead.z * z; nor[o] = nor[o + 2] = 0; nor[o + 1] = 1; return; }
      wave.at(u0 + pu, clamp(s0 + pr / span, -2, 1.98), spot); const n = wave.n + spot.n, U = u0 + pu; pos[o] = f.x + U * f.ux + n * f.nx; pos[o + 1] = f.sea + spot.y; pos[o + 2] = f.z + U * f.uz + n * f.nz; nor[o] = spot.nu * f.ux + spot.nn * f.nx; nor[o + 1] = spot.ny; nor[o + 2] = spot.nu * f.uz + spot.nn * f.nz;
    };
    const seen = (i: number, k: number) => { w.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(I); lie[i * 4] = w.x; lie[i * 4 + 1] = w.y; lie[i * 4 + 2] = w.z; lie[i * 4 + 3] = k; };
    for (let r = 0, i = 0; r < ROWS; r++) { const z = r < AHEAD.length ? -L / 2 - AHEAD[r] : r < AHEAD.length + ON ? L * ((r - AHEAD.length) / (ON - 1) - 0.5) : L / 2 + BEHIND[r - AHEAD.length - ON]; for (let j = 0; j < COLS; j++, i++) { put(i, SIDE[j], z); seen(i, -1); } }

    for (let e = 0; e < 2; e++) { // what a hand does that trails in the water: only as long as its fingers are in and its elbow is not, and where the arm goes in
      const h = on.uHands.value[e], dry = this.depth(ELBOWS[e], poses, flat ? null : wave, f, s0, rest), qx = hit.x, qy = hit.y, qz = hit.z, deep = this.depth(HANDS[e], poses, flat ? null : wave, f, s0, rest), in_ = swims || dry > -0.02 ? 0 : smooth(0, 0.025, deep) * smooth(1, 6, s.speed), k = Math.max(0, deep) / Math.max(deep - dry, 0.05) * 0.8, px = mix(hit.x, qx, k), py = mix(hit.y, qy, k), pz = mix(hit.z, qz, k); w.set(px, py, pz).applyMatrix4(I); h.set(w.x, w.z, in_);
      if (dt > 0 && in_ > 0.1) for (let n = dt * 130 * in_ * this.less + this.rnd(); n >= 1; n--) { const a = this.rnd(), b = this.rnd() * 2 - 1; this.drop(px, py, pz, up.x * 2.2 * a + right.x * b * 0.9 + gone.x * (0.3 + 0.5 * a), up.y * 2.2 * a + 0.4 + right.y * b * 0.9 + gone.y * 0.5, up.z * 2.2 * a + right.z * b * 0.9 + gone.z * (0.3 + 0.5 * a), 0.0013 + 0.0045 * this.rnd() ** 4, 0.2 + 0.3 * this.rnd()); }
    }
    this.aloft = s.mode === 'air' ? this.aloft + dt : 0; if (this.aloft > 0) this.veil(lines, gone); else this.peel(s, lines, gone, near, swims, put, dt);
    for (const k of ['position', 'normal', 'lie']) this.g.attributes[k].needsUpdate = true;
    this.shed(s.mode === 'air' ? 3 : 1, dt, poses, lines, gone); this.fly(dt); this.fresh = false;
  }
  /** The sheets. Each edge peels out as much water as it pushes aside: the deeper it is in, the more. */
  private peel(s: Surfer, lines: Lines, gone: THREE.Vector3, near: number, swims: boolean, put: (i: number, x: number, z: number) => void, dt: number) {
    const { pos, nor, lie } = this, L = lines.board.long;
    const power = smooth(2.5, 11, s.speed) * near * (swims ? 0 : 1);
    for (let e = 0; e < 2; e++) {
      const side = e ? -1 : 1; let begun = 0;
      for (let k = 0; k < LONG; k++) {
        const t = 1 - k / (LONG - 1), z = L / 2 - t * L, i = FLAT + e * EDGE + k * OUT, wide = lines.wide(z); put(i, side * wide * 0.96, z); w.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(I);
        const under = w.y - (lines.bottom(t) + 0.3 * lines.thick(t)), push = smooth(-0.022, 0.05, under); begun += (push - begun) * 0.3;
        const swell = 0.72 + 0.5 * Math.sin(z * 11 + this.run * 5.1 + e * 2) * Math.sin(z * 4.3 + this.run * 3.3), ends = smooth(0, 0.08, t), tall = power * begun * swell * (0.028 + 0.1 * smooth(0, 0.1, under)) * (0.55 + 0.45 * ends), far = 0.05 + 1.7 * tall, nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2], bx = pos[i * 3], by = pos[i * 3 + 1], bz = pos[i * 3 + 2];
        for (let j = 0; j < OUT; j++) {
          const h = j / (OUT - 1), out = side * far * h, lift = tall * Math.sin(h * 2.1), aft = far * h * 0.9, o = (i + j) * 3, c = (i + j) * 4, bend = Math.cos(h * 2.1) * 1.2;
          pos[o] = bx + right.x * out - ahead.x * aft + nx * lift; pos[o + 1] = by + right.y * out - ahead.y * aft + ny * lift; pos[o + 2] = bz + right.z * out - ahead.z * aft + nz * lift;
          nor[o] = nx - right.x * side * bend; nor[o + 1] = ny - right.y * side * bend; nor[o + 2] = nz - right.z * side * bend; lie[c] = side * (wide + far * h); lie[c + 1] = power * begun * (0.5 + 0.5 * smooth(0, 0.06, under)) * (0.45 + 0.55 * ends); lie[c + 2] = z; lie[c + 3] = h;
        }
        if (dt > 0 && tall > 0.012 && this.rnd() < dt * tall * 420 * this.less) { const k = this.rnd(), h = 0.5 + 0.9 * this.rnd(); this.drop(bx + right.x * side * far * 0.6 + nx * tall, by + ny * tall, bz + right.z * side * far * 0.6 + nz * tall, right.x * side * h * 1.5 + nx * 1.7 * h + gone.x * (0.25 + 0.35 * k), right.y * side * h + ny * 1.9 * h + gone.y * 0.4, right.z * side * h * 1.5 + nz * 1.7 * h + gone.z * (0.25 + 0.35 * k), 0.0012 + 0.005 * this.rnd() ** 4, 0.25 + 0.3 * this.rnd()); }
      }
    }
  }
  /** In the air the same two sheets are the water that the board has pulled along: they hang from the back half of its edges the way he came, grow, tear and are gone after half a second. */
  private veil(lines: Lines, gone: THREE.Vector3) {
    const { pos, nor, lie } = this, L = lines.board.long, age = this.aloft, left = smooth(0, 0.05, age) * (1 - smooth(0.16, 0.5, age)), fast = gone.length(), far = Math.min(0.12 + age * 2.2, 0.75);
    for (let e = 0; e < 2; e++) for (let k = 0; k < LONG; k++) {
      const t = 0.62 * (1 - k / (LONG - 1)) ** 1.4, z = L / 2 - t * L, side = e ? -1 : 1, i = FLAT + e * EDGE + k * OUT, torn = 0.62 + 0.38 * Math.sin(z * 17 + e * 2.3) * Math.sin(z * 7.1 + e + 1), long = far * torn * (1 - 0.75 * (t / 0.62)), much = left * (1 - smooth(0.4, 0.62, t)) * (0.55 + 0.45 * torn); lines.rail(side, z, v).applyMatrix4(M);
      for (let j = 0; j < OUT; j++) {
        const h = j / (OUT - 1), o = (i + j) * 3, c = (i + j) * 4, back = -(long * h) / Math.max(fast, 1), flare = side * 0.1 * long * h; pos[o] = v.x + gone.x * back + right.x * flare; pos[o + 1] = v.y + gone.y * back - 0.3 * long * h * h; pos[o + 2] = v.z + gone.z * back + right.z * flare;
        nor[o] = right.x * side; nor[o + 1] = right.y * side + 0.5; nor[o + 2] = right.z * side; lie[c] = z * 1.3 + e * 3; lie[c + 1] = much; lie[c + 2] = long * h * 0.6; lie[c + 3] = h;
      }
    }
  }
  /** How far a bone is under the water, and in hit the point of the water next to it. */
  private depth(name: string, poses: Poses, wave: Moment['wave'], f: Frame, s: number, rest: number) {
    const { s: bones } = poses.rig; w.copy(bones.at[bones.id.get(name)!]).applyQuaternion(poses.turn).add(poses.at); if (!wave) return hit.set(w.x, rest, w.z).y - w.y;
    below(wave, f, s, w, hit, spot); return (hit.x - w.x) * (spot.nu * f.ux + spot.nn * f.nx) + (hit.y - w.y) * spot.ny + (hit.z - w.z) * (spot.nu * f.uz + spot.nn * f.nz);
  }
  /** What runs off him, and in the air off the board. The longer ago he stood up, the less. */
  private shed(more: number, dt: number, poses: Poses, lines: Lines, gone: THREE.Vector3) {
    this.wetness += (0.45 - this.wetness) * (1 - Math.exp(-dt / 5)); if (dt <= 0) return; const { s: bones } = poses.rig, d2 = this.due; d2[0] += dt * 34 * more * this.wetness * this.less; d2[1] += this.aloft > 0 ? dt * (FEW ? 0.2 : 1) * (1700 * Math.exp(-((this.aloft / 0.36) ** 2)) + 45) * this.less : 0;
    for (; d2[0] >= 1; d2[0]--) {
      const name = FROM[Math.floor(this.rnd() * FROM.length)], i = bones.id.get(name); if (i === undefined) continue; q.copy(poses.turn).multiply(bones.turn[i]); v.copy(bones.at[i]).applyQuaternion(poses.turn).add(poses.at); v.x += (this.rnd() - 0.5) * 0.06; v.y += name === 'Head' ? 0.08 : -0.035; v.z += (this.rnd() - 0.5) * 0.06;
      this.drop(v.x, v.y, v.z, gone.x * 0.86 + (this.rnd() - 0.5) * 0.7, gone.y * 0.9 + (this.rnd() - 0.6) * 0.6, gone.z * 0.86 + (this.rnd() - 0.5) * 0.7, 0.0011 + 0.0032 * this.rnd() ** 3, 0.4 + 0.4 * this.rnd());
    }
    // Off the board: when it has just left the water it pulls a veil after it, in threads from the tail and the back half of its edges that break up. After half a second only single drops are left.
    for (; d2[1] >= 1; d2[1]--) {
      const j = Math.floor(this.rnd() * 18), veil = this.aloft < 0.55, k = veil ? (j >> 1) / 9 : this.rnd(), lag = veil ? 0.016 * this.rnd() : 0, side = j & 1 ? 1 : -1, wild = veil ? 0.3 + 0.5 * this.rnd() ** 2 : 0.9; lines.rail(side, lines.board.long * (0.5 - 0.6 * k * k), v); if (k < 0.3) v.x *= 0.15 + 0.85 * hash(j, 3); v.applyMatrix4(M);
      const slow = veil ? 0.84 + 0.13 * hash(j, 5) : 0.9, big = this.rnd(); this.drop(v.x - gone.x * slow * lag, v.y - gone.y * slow * lag, v.z - gone.z * slow * lag, gone.x * slow + (this.rnd() - 0.5) * wild, gone.y * slow - 0.5 - 0.6 * hash(j, 7) + (this.rnd() - 0.5) * wild, gone.z * slow + (this.rnd() - 0.5) * wild, (veil ? 0.0028 : 0.002) + 0.0052 * big * big * big, 0.3 + 0.4 * this.rnd());
    }
  }
  private fly(dt: number) {
    const a = this.drops, p = this.spot.array as Float32Array, g = this.go.array as Float32Array; let n = 0; this.step.value = dt;
    for (let i = 0; i < a.length; i += KEEP) {
      if (a[i + 7] <= 0) continue; a[i + 7] -= dt; a[i + 4] -= 9.81 * dt; a[i] += a[i + 3] * dt; a[i + 1] += a[i + 4] * dt; a[i + 2] += a[i + 5] * dt; if (a[i + 7] <= 0) continue; const o = n++ * 4, t = a[i + 7] / a[i + 8];
      p[o] = a[i]; p[o + 1] = a[i + 1]; p[o + 2] = a[i + 2]; p[o + 3] = a[i + 6]; g[o] = a[i + 3]; g[o + 1] = a[i + 4]; g[o + 2] = a[i + 5]; g[o + 3] = mix(0, 0.9, smooth(0, 0.3, t));
    }
    this.dg.instanceCount = n; this.cloud.visible = n > 0; if (n) for (const b of [this.spot, this.go]) { b.clearUpdateRanges(); b.addUpdateRange(0, n * 4); b.needsUpdate = true; }
  }
  /** The colours of the water of this break. */
  static tint(m: Moment) { const c = colourOf(m.break.colours.deep, 0.8), l = colourOf(m.break.colours.lip, 0.14); sea.value.copy(c).add(l); }
  dispose() { this.g.dispose(); this.dg.dispose(); for (const o of [this.sheet, this.cloud]) (o.material as THREE.Material).dispose(); this.group.removeFromParent(); }
}
/** What trails in the water. */
const HANDS = ['R_Finger21', 'L_Finger21'], ELBOWS = ['R_Forearm', 'L_Forearm'];
/** Where it drips from. */
const FROM = ['R_Hand', 'L_Hand', 'R_Finger21', 'L_Finger21', 'R_Forearm', 'L_Forearm', 'R_Calf', 'L_Calf', 'Pelvis', 'Head', 'Head'];
