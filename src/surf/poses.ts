import * as THREE from 'three';
import { clamp, hash, mix, smooth } from '../shared/geo';
import type { Lines } from './board';
import type { Frame } from './frame';
import type { Place } from './place';
import { type Reach, Rig, type Skeleton, type Step } from './rig';
import type { Moment, Spot, Surfer, Wave } from './types';

// How the surfer holds himself. A posture is a row of some sixty numbers: where the hips are, how back and shoulders are turned, where
// each hand and each foot belongs. Every moment asks for one, mixed from a few that were written down by hand, and a spring on each
// number brings the body there, so that nothing ever jumps. All of it is in the space of the board as it lies on the wave: x to the
// right, y out of the deck, -z to the nose. He rides with the left foot in front and so looks over the right edge: on a right he sees
// the wave, on a left he has it in his back. Nothing is mirrored for that, only what he does is chosen by the side the wave is on.

const D = Math.PI / 180, G = 9.81;
type T3 = readonly [number, number, number];
/** Angles in degrees: yaw to the right from the nose, pitch forwards, roll to his own right. at, pole and palm of an arm are seen from the chest, which looks along -z. */
interface Arm { at?: T3; pole?: T3; palm?: T3; curl?: number; shrug?: number }
interface Leg { at?: T3; yaw?: number; pitch?: number; roll?: number; pole?: T3 }
interface Look { /** From the deck between the feet. */ hips?: T3; pelvis?: T3; chest?: T3; /** How far the board moves out of its place: metres, then yaw, nose up and the right edge down. */ board?: readonly [number, number, number, number, number, number]; right?: Arm; left?: Arm; back?: Leg; front?: Leg; /** Legs hang from the hips, not from the board: 1. */ loose?: number }

const HIPS = 0, PELVIS = 3, CHEST = 6, LEAN = 9, BOARD = 11, RIGHT = 17, LEFT = 28, BACK = 39, FRONT = 48, LOOSE = 57, N = 58;
const ARM = { at: 0, pole: 3, palm: 6, curl: 9, shrug: 10 }, LEG = { at: 0, yaw: 3, pitch: 4, roll: 5, pole: 6 };
/** How quickly each number gets where it should be. */
const QUICK = new Float64Array(N).fill(13); for (let i = 0; i < 3; i++) { QUICK[HIPS + i] = 12; QUICK[CHEST + i] = 11; QUICK[PELVIS + i] = 12; } for (let i = BOARD; i < RIGHT; i++) QUICK[i] = 15; for (let i = BACK; i < LOOSE; i++) QUICK[i] = 19; QUICK[LEAN] = QUICK[LEAN + 1] = 10; for (let i = RIGHT; i < BACK; i++) QUICK[i] = 10;

/** As numbers; what it does not speak of stays open. */
function write(l: Look): Float64Array {
  const p = new Float64Array(N).fill(NaN), put = (at: number, v?: readonly number[], k = 1) => v?.forEach((x, i) => { p[at + i] = x * k; });
  put(HIPS, l.hips); put(PELVIS, l.pelvis, D); put(CHEST, l.chest, D); if (l.board) { put(BOARD, l.board.slice(0, 3)); put(BOARD + 3, l.board.slice(3), D); }
  for (const [at, a] of [[RIGHT, l.right], [LEFT, l.left]] as const) if (a) { put(at, a.at); put(at + ARM.pole, a.pole); put(at + ARM.palm, a.palm); if (a.curl !== undefined) p[at + ARM.curl] = a.curl; if (a.shrug !== undefined) p[at + ARM.shrug] = a.shrug; }
  for (const [at, a] of [[BACK, l.back], [FRONT, l.front]] as const) if (a) { put(at, a.at); put(at + LEG.pole, a.pole); if (a.yaw !== undefined) p[at + LEG.yaw] = a.yaw * D; if (a.pitch !== undefined) p[at + LEG.pitch] = a.pitch * D; if (a.roll !== undefined) p[at + LEG.roll] = a.roll * D; }
  if (l.loose !== undefined) p[LOOSE] = l.loose;
  return p;
}
const arms = { right: { pole: [0.5, -0.8, 0.45], palm: [-0.1, -1, 0.15], curl: 0.16, shrug: 0 }, left: { pole: [-0.5, -0.8, 0.45], palm: [0.1, -1, 0.15], curl: 0.16, shrug: 0 } } as const;
const P = {
  /** Running along the face, ready for anything. */
  ride: write({ hips: [-0.13, 0.625, 0.03], pelvis: [60, 24, 0], chest: [42, 31, 0], board: [0, 0, 0, 0, 0, 0], loose: 0, right: { ...arms.right, at: [0.4, -0.16, -0.19] }, left: { ...arms.left, at: [-0.27, -0.19, -0.35] } }),
  low: write({ hips: [-0.19, 0.44, 0.04], pelvis: [56, 38, 0], chest: [40, 52, 0], right: { at: [0.42, -0.04, -0.16] }, left: { at: [-0.25, -0.2, -0.38] } }),
  tall: write({ hips: [-0.05, 0.735, 0.0], pelvis: [64, 12, 0], chest: [46, 15, 0], right: { at: [0.33, -0.34, -0.1] }, left: { at: [-0.27, -0.33, -0.27] } }),
  /** Turning towards the toes: the chest opens over the front knee and the front hand shows the way. */
  toes: write({ hips: [-0.06, 0.53, 0.0], pelvis: [70, 0, 2], chest: [56, -8, 4], right: { at: [0.43, -0.2, -0.06], pole: [0.3, -0.2, 0.9] }, left: { at: [-0.1, 0.06, -0.47], pole: [-0.8, -0.5, 0.2] } }),
  /** Turning towards the heels: he sits back into it, the front shoulder leads and the back arm comes across. */
  heels: write({ hips: [-0.16, 0.51, 0.02], pelvis: [40, 36, 0], chest: [8, 42, 6], right: { at: [0.16, 0.02, -0.46], pole: [0.8, -0.6, 0.1] }, left: { at: [-0.45, -0.17, -0.02], pole: [-0.2, -0.5, 0.9] } }),
  /** The same two at the lip, with the back leg stretched out to push the tail through. */
  snapHeels: write({ hips: [-0.2, 0.56, -0.13], pelvis: [26, 26, -4], chest: [-22, 34, -10], right: { at: [0.22, 0.14, -0.4], pole: [0.9, -0.4, 0.2] }, left: { at: [-0.49, 0.0, 0.13], pole: [-0.2, -0.7, 0.6] } }),
  snapToes: write({ hips: [0.0, 0.55, -0.1], pelvis: [80, 4, 6], chest: [102, 0, 10], right: { at: [0.46, 0.02, 0.16], pole: [0.2, -0.7, 0.6] }, left: { at: [0.0, 0.1, -0.46], pole: [-0.9, -0.4, 0.2] } }),
  slide: write({ hips: [-0.14, 0.5, -0.14], pelvis: [44, 30, 0], chest: [18, 38, 0], right: { at: [0.44, 0.16, -0.06] }, left: { at: [-0.45, 0.1, -0.16] } }),
  /** Right down at the foot of the wave and hard round, towards the toes: knees and hips go in over the edge, the chest follows them, and the front arm shows the way up. */
  digToes: write({ hips: [0.05, 0.5, -0.03], pelvis: [62, 26, 0], chest: [44, 42, 0], right: { at: [0.34, -0.3, -0.08], pole: [0.6, -0.5, 0.6] }, left: { at: [-0.24, 0.2, -0.42], pole: [-0.8, -0.5, 0.2] } }),
  /** The same towards the heels: the hips go out over the edge, the chest comes round to the wave, and the back arm swings across. */
  digHeels: write({ hips: [-0.15, 0.65, -0.03], pelvis: [40, 26, 0], chest: [8, 38, 4], right: { at: [0.1, 0.03, -0.46], pole: [0.7, -0.7, 0.1] }, left: { at: [-0.36, -0.34, -0.12], pole: [-0.6, -0.4, 0.7] } }),
  /** Under the roof, facing the wave: knees well bent, the chest low over the front one, the front arm ahead to the way out and the back hand in the wall. */
  tube: write({ hips: [-0.1, 0.55, -0.04], pelvis: [56, 32, 0], chest: [36, 52, 0], right: { at: [0.42, -0.02, 0.06], palm: [0.5, -0.5, -0.6], curl: 0.08 }, left: { at: [-0.28, 0.16, -0.4], pole: [-0.8, -0.5, 0.2], curl: 0.1 }, back: { pole: [0.45, 0.25, -0.95] } }),
  /** With the wave in the back: the same, only that the front hand feels the wall and the back arm comes forward over the knee. */
  tubeBack: write({ hips: [-0.09, 0.55, -0.04], pelvis: [44, 32, 0], chest: [20, 50, 2], right: { at: [-0.02, 0.1, -0.46], pole: [0.8, -0.6, 0.1], curl: 0.1 }, left: { at: [-0.45, 0.06, -0.12], palm: [-0.6, -0.5, -0.3], curl: 0.08 }, back: { pole: [0.45, 0.25, -0.95] } }),
  float: write({ hips: [-0.06, 0.7, -0.02], pelvis: [60, 15, 0], chest: [36, 17, 0], right: { at: [0.45, 0.04, -0.14] }, left: { at: [-0.42, 0.02, -0.26] } }),
  air: write({ hips: [-0.1, 0.44, 0.0], pelvis: [56, 36, 0], chest: [38, 42, 0], right: { at: [0.47, 0.08, -0.02] }, left: { at: [-0.44, 0.05, -0.22] } }),
  reach: write({ hips: [-0.08, 0.68, 0.0], pelvis: [58, 18, 0], chest: [40, 24, 0], right: { at: [0.45, 0.02, -0.12] }, left: { at: [-0.4, -0.02, -0.28] } }),
  indy: write({ hips: [-0.13, 0.35, 0.02], pelvis: [64, 50, 2], chest: [60, 80, 10], right: { curl: 0.85 }, left: { at: [-0.4, 0.26, 0.12], pole: [-0.3, -0.9, 0.2] }, board: [0, 0, 0, 0, 4, -12] }),
  mute: write({ hips: [-0.13, 0.35, -0.02], pelvis: [66, 50, -2], chest: [72, 80, -10], left: { curl: 0.85 }, right: { at: [0.42, 0.2, 0.12], pole: [0.3, -0.9, 0.2] }, board: [0, 0, 0, 0, 8, -12] }),
  method: write({ hips: [0.1, 0.3, 0.0], pelvis: [70, 8, -10], chest: [44, 2, -26], left: { curl: 0.85, pole: [-0.3, 0.2, 0.9] }, right: { at: [0.33, 0.36, -0.16], pole: [0.7, -0.6, 0.2] }, back: { pole: [0.95, -0.25, -0.25] }, front: { pole: [0.9, -0.25, -0.45] }, board: [0, 0.03, 0, 0, 8, 38] }),
  stalefish: write({ hips: [-0.06, 0.4, 0.0], pelvis: [46, 36, 12], chest: [18, 44, 40], front: { pole: [0.8, 0.3, -0.9] }, right: { curl: 0.85, pole: [0.5, 0.2, 0.9] }, left: { at: [-0.36, 0.22, -0.3], pole: [-0.6, -0.7, 0.2] }, board: [0, 0.02, 0, 0, 4, 32] }),
  /** Flying on the jet: long and leaning into it, arms out like wings, the board hanging from the feet. */
  jet: write({ hips: [-0.03, 0.68, -0.05], pelvis: [54, 22, 0], chest: [28, 34, 0], right: { at: [0.53, 0.1, 0.12], pole: [0.3, -0.5, 0.8], palm: [0, -1, 0.1], curl: 0.05 }, left: { at: [-0.54, 0.1, -0.02], pole: [-0.3, -0.5, 0.8], palm: [0, -1, 0.1], curl: 0.05 }, board: [0, 0, 0, 0, 7, 0] }),
  /** The same on the wave: it pushes from behind, so the weight goes forwards, one hand ahead and one behind. */
  boost: write({ hips: [-0.17, 0.49, -0.13], pelvis: [46, 36, 0], chest: [22, 50, 0], right: { at: [0.42, -0.06, 0.22], pole: [0.5, -0.3, 0.8], curl: 0.1 }, left: { at: [-0.16, -0.02, -0.5], curl: 0.1 } }),
  /** That was a good one: both fists up. */
  claim: write({ hips: [-0.03, 0.7, 0.02], pelvis: [62, 6, 0], chest: [46, -8, 0], right: { at: [0.3, 0.5, -0.06], pole: [0.95, -0.2, 0.1], palm: [-0.4, 0, -1], curl: 1, shrug: 0.1 }, left: { at: [-0.27, 0.51, -0.16], pole: [-0.95, -0.2, 0.1], palm: [0.4, 0, -1], curl: 1, shrug: 0.1 } }),
  /** Arms stretched against the pull of the rope, weight on the back leg. */
  tow: write({ hips: [-0.1, 0.57, 0.14], pelvis: [36, 16, 0], chest: [10, 10, 0], right: { curl: 1 }, left: { curl: 1 } }),
  /** Astride the board with the legs in the water. */
  sit: write({ hips: [0, 0.105, 0.16], pelvis: [0, 2, 0], chest: [0, 12, 0], board: [0, -0.15, 0, 0, 13, 0], loose: 0, right: { at: [0.1, -0.42, -0.25], pole: [0.8, -0.3, 0.6], palm: [0, -1, 0], curl: 0.1, shrug: 0 }, left: { at: [-0.1, -0.42, -0.25], pole: [-0.8, -0.3, 0.6], palm: [0, -1, 0], curl: 0.1, shrug: 0 }, back: { pole: [0.55, 0.5, -1] }, front: { pole: [-0.55, 0.5, -1] } }),
  /** Flat on the belly, chest up. */
  prone: write({ hips: [0, 0.112, 0], pelvis: [0, 83, 0], chest: [0, 50, 0], board: [0, -0.03, 0, 0, 1, 0], loose: 0, right: { curl: 0.1, pole: [0.8, 0.4, 0.5] }, left: { curl: 0.1, pole: [-0.8, 0.4, 0.5] }, back: { yaw: 6, pitch: 152, roll: 0, pole: [0.1, -1, -0.1] }, front: { yaw: -6, pitch: 152, roll: 0, pole: [-0.1, -1, -0.1] } }),
  press: write({ hips: [-0.03, 0.38, 0.16], pelvis: [10, 62, 0], chest: [6, 44, 0], board: [0, 0, 0, 0, 2, 0] }),
  gather: write({ hips: [-0.1, 0.44, 0.06], pelvis: [44, 46, 0], chest: [26, 54, 0], board: [0, 0, 0, 0, 0, 0] }),
  /** Treading water. */
  swim: write({ pelvis: [0, 8, 0], chest: [0, 6, 0], loose: 1, right: { at: [0.44, -0.1, -0.2], pole: [0.5, -0.9, 0.3], palm: [0, -1, 0], curl: 0.15, shrug: 0 }, left: { at: [-0.44, -0.1, -0.2], pole: [-0.5, -0.9, 0.3], palm: [0, -1, 0], curl: 0.15, shrug: 0 }, back: { at: [0.19, -0.62, -0.1], yaw: 12, pitch: 35, roll: 0, pole: [0.5, 0.2, -1] }, front: { at: [-0.19, -0.62, -0.1], yaw: -12, pitch: 35, roll: 0, pole: [-0.5, 0.2, -1] } }),
  thrown: write({ pelvis: [40, 10, 0], chest: [10, -6, 0], loose: 1, right: { at: [0.38, 0.3, 0.05], pole: [0.5, -0.7, 0.6], curl: 0.3 }, left: { at: [-0.4, 0.24, 0.02], pole: [-0.5, -0.7, 0.6], curl: 0.3 }, back: { at: [0.3, -0.58, 0.16], yaw: 20, pitch: 45, roll: 0, pole: [0.5, 0.1, -1] }, front: { at: [-0.28, -0.5, -0.24], yaw: -20, pitch: 45, roll: 0, pole: [-0.4, 0.1, -1] } }),
};
/** Back foot and front foot: how far they point away from the nose, where the knee goes, and how far from the middle. */
const STAND = [[80, 0.72, 0.42, -0.72, 0], [52, 0.72, 0.38, -0.6, 0.012]] as const;
/** Which hand reaches for which edge, and where: from the middle of the stance, ahead below zero. */
const GRAB = { indy: [0, 1, 0.08], mute: [1, 1, -0.16], method: [1, -1, -0.16], stalefish: [0, -1, 0.1] } as const;
/** Goes a share of the way to a posture. */
function toward(to: Float64Array, p: Float64Array, k: number) { if (k > 0.001) for (let i = 0; i < N; i++) { const v = p[i]; if (v === v) to[i] += (v - to[i]) * Math.min(k, 1); } }

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), still = new THREE.Quaternion();
const q = new THREE.Quaternion(), q1 = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), b = new THREE.Vector3(), sum = new THREE.Vector3(), m4 = new THREE.Matrix4();
const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: 1, ty: 0 };
const turned = (yaw: number, pitch: number, roll: number, out: THREE.Quaternion) => out.setFromAxisAngle(Y, -yaw).multiply(q1.setFromAxisAngle(X, -pitch)).multiply(q1.setFromAxisAngle(Z, -roll));
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
/** Something a hand holds on to, in the space of the board. */
interface Hold { at: THREE.Vector3; palm: THREE.Vector3; way: THREE.Vector3; /** How much it does, and how much it should. */ w: number; to: number; aim: THREE.Vector3; aimPalm: THREE.Vector3; aimWay: THREE.Vector3; fast: number }
const hold = (): Hold => ({ at: new THREE.Vector3(), palm: new THREE.Vector3(0, -1, 0), way: new THREE.Vector3(0, 0, -1), w: 0, to: 0, aim: new THREE.Vector3(), aimPalm: new THREE.Vector3(0, -1, 0), aimWay: new THREE.Vector3(0, 0, -1), fast: 16 });

/** Moves the bones. Ask group, board and the hands afterwards. */
export class Poses {
  readonly rig: Rig;
  /** Where all of it stands in the world: the place of the board, without the jolts from one kind of movement to the next. */ readonly at = new THREE.Vector3(); readonly turn = new THREE.Quaternion();
  /** The board, seen from there. */ readonly board = new THREE.Vector3(); readonly tilt = new THREE.Quaternion();
  /** How much the rope is in the hands, and its handle. */ rope = 0; readonly bar = new THREE.Vector3();
  /** He has fallen off and is in the water. */ overboard = false;
  private x = new Float64Array(N); private speed = new Float64Array(N); private to = new Float64Array(N);
  private fresh = true; private jolt = new THREE.Quaternion(); private was = new THREE.Quaternion(); private lastAt = new THREE.Vector3(); private mode = ''; private kind = 0;
  private gaze = new THREE.Quaternion(); private back = new THREE.Quaternion();
  private turning = 0; private rise = 0; private dip = 0; private dipping = 0; private highWas = 0; private climb = 0; private spinWas = 0; private whirl = 0; private tumble = 0; private stroke = 0; private sunk = 0;
  private holds: [Hold, Hold] = [hold(), hold()];
  private arms: [Reach, Reach] = [reach(), reach()]; private steps: [Step, Step] = [step(), step()];
  private hips = new THREE.Vector3(); private pelvis = new THREE.Quaternion(); private chest = new THREE.Quaternion(); private lean = new THREE.Quaternion(); private root = new THREE.Quaternion(); private sink = new THREE.Vector3(); private up = new THREE.Vector3();
  constructor(s: Skeleton) { this.rig = new Rig(s); }
  /** Nothing of what was before counts: he is somewhere else now. */
  cut() { this.fresh = true; }

  step(m: Moment, f: Frame, place: Place, lines: Lines) {
    const { surfer: s, calm } = m, { to, x } = this, dt = Math.min(m.dt, 0.1), t = m.time;
    if (this.at.distanceToSquared(place.at) > 36) this.fresh = true;
    if (s.mode === 'fall' && this.mode !== 'fall') this.kind = Math.floor(hash(Math.round(s.u * 7), 3) * 3);
    if (s.mode === 'fall') { if (!this.overboard) { this.overboard = true; this.wet = 0; } }
    if (s.mode !== 'fall' && s.mode !== 'out') { if (this.overboard) { this.overboard = false; for (let i = BOARD + 3; i < BOARD + 6; i++) x[i] -= Math.round(x[i] / (2 * Math.PI)) * 2 * Math.PI; } }
    this.seat(m, f, place, lines, dt); this.stand(s, f, place, dt);
    if (this.overboard) { this.wet += dt; if (this.wet < 0.2) { const u = this.kind ? (this.kind > 1 ? 0.1 : -0.3) : 0.35; v.set(f.nx + u * f.ux, 0, f.nz + u * f.uz).applyQuaternion(q.copy(this.turn).invert()); this.away.copy(v).setY(0).normalize(); } }

    // What he does now.
    const zb = lines.stand(true), zf = lines.stand(false), z0 = (zb + zf) / 2, y0 = lines.deck(0, z0); this.z0 = z0; this.lines = lines; this.hand = f.hand;
    this.push += (clamp(s.fuel === undefined ? 0 : (s.jet ?? 0), 0, 1) - this.push) * (this.fresh ? 1 : ease(dt, 9)); const up = this.joy(s, dt);
    to.set(P.ride); to[LEAN] = to[LEAN + 1] = 0; for (const h of this.holds) { h.to = 0; h.fast = 16; }
    this.soles(lines, zb, zf); this.rope += ((s.mode === 'paddle' && m.break.wave.tow ? 1 : 0) - this.rope) * ease(dt, 20); this.sunk += ((this.overboard ? 1 : 0) - this.sunk) * ease(dt, 9);
    let look = 0, lift = 0, upright = 1, quick = 1;
    const wave = f.hand, line = -s.heading * wave;
    if (s.mode === 'wait' || (s.mode === 'out' && !this.overboard)) {
      toward(to, P.sit, 1); this.astride(lines, t, calm); upright = 0;
      // Most of the time he looks out for the next one, and now and then to the shore.
      const out = s.mode === 'out' ? 0.15 : smooth(-0.75, -0.55, Math.sin(t * 0.42)); look = this.angle(f, place, 0, -1) * out; look = clamp(look, -2.5, 2.5);
      to[CHEST] += clamp(look * 0.42, -0.95, 0.95); to[PELVIS] += clamp(look * 0.1, -0.2, 0.2); lift = 0.05; to[CHEST + 1] -= 0.06 * out;
      for (let i = 0; i < 2; i++) { const h = this.holds[i], k = this.rig.knee(i as 0 | 1), g = this.rig.hip(i as 0 | 1); h.to = 0.95; h.fast = 9; h.aim.lerpVectors(g, k, 0.62).add(v.set((i ? 1 : -1) * 0.01, 0.075, 0)); h.aimPalm.set((i ? 1 : -1) * 0.1, -1, 0.1); h.aimWay.set((i ? 1 : -1) * 0.25, -0.25, -1); }
      const e = look > 0 ? 0 : 1; if (Math.abs(look) > 1) { // one hand behind him on the deck
        const h = this.holds[e], z = z0 + 0.42; h.to = out * 0.999; h.aim.set((e ? -1 : 1) * 0.13, lines.deck(0.13, z) + 0.06, z); this.onBoard(h.aim); h.aimPalm.set(0, -1, 0); h.aimWay.set(e ? -0.6 : 0.6, -0.1, 0.5); h.fast = 9; }
    } else if (s.mode === 'paddle' && !m.break.wave.tow) { this.lie(lines, s, dt); upright = 0; quick = mix(0.5, 1, smooth(0.5, 1, s.since)); lift = 0.06; look = Math.sin(t * 1.3) * 0.16 + line * 0.15; }
    else if (s.mode === 'paddle') this.towed(z0, y0, t);
    else if (s.mode === 'popup' && !m.break.wave.tow) { quick = 1.9; upright = this.getUp(lines, s); look = line * 0.6; }
    else if (s.mode === 'ride' || s.mode === 'popup') { look = this.surf(m, f, place, line, up); lift = 0.34 * Math.max(0, clamp(s.rate / 2.4, 0, 1)) * smooth(0.6, 0.25, s.s) - 0.06; }
    else if (s.mode === 'air') look = this.fly(s, line, dt);
    else { upright = 0; this.swim(t); }
    if (s.mode !== 'air') { this.climb = 0; this.highWas = s.high; this.spinWas = s.spin; this.whirl *= 1 - ease(dt, 6); }

    // Somebody who stands still stands upright in the world, and leans in with the speed of a turn, whatever the board does below him.
    if (upright) {
      const air = s.mode === 'air', pull = air ? 0 : clamp(s.speed * s.rate * wave, -22, 22) * (1 - 0.9 * this.roof), steep = smooth(0.7, 0.35, w.set(0, 1, 0).applyQuaternion(this.turn).y), most = air ? 0.16 : 0.5 + 0.35 * steep;
      v.copy(Y).multiplyScalar(G).addScaledVector(place.right, pull); q.copy(this.turn).invert(); v.applyQuaternion(q); if (v.y < 5.5) v.y = 5.5; v.normalize().lerp(Y, air ? 0.75 : mix(0.45, mix(0.15, 0.6, smooth(-0.1, 0.35, this.out)), this.roof));
      // Flat on the water there is no way back up.
      if (!air) { v.normalize().applyQuaternion(this.turn); if (v.y < 0.62) { const k = Math.sqrt((1 - 0.62 * 0.62) / Math.max(1 - v.y * v.y, 1e-4)); v.set(v.x * k, 0.62, v.z * k); } v.applyQuaternion(q); }
      to[LEAN] = clamp(Math.atan2(v.x, Math.max(v.y, 0.3)), -most, most) * upright; to[LEAN + 1] = clamp(Math.atan2(-v.z, Math.max(v.y, 0.3)), -0.36, 0.3) * upright;
    }
    // Nobody ever stands quite still.
    if (!this.overboard) { const a = calm ? 0.4 : 1, k = upright * a; to[HIPS + 1] += Math.sin(t * 2.1) * 0.008 * a; to[RIGHT + 1] += Math.sin(t * 1.7 + 1) * 0.03 * k; to[LEFT + 1] += Math.sin(t * 2.3) * 0.028 * k; to[RIGHT + 2] += Math.sin(t * 1.3) * 0.02 * k; to[CHEST + 1] += Math.sin(t * 1.9 + 2) * 0.016 * k; to[CHEST + 2] += Math.sin(t * 1.1) * 0.02 * k; }
    if (this.roof < 0.99 || s.mode !== 'ride') this.squeeze *= 1 - ease(dt, 4 * (1 - this.roof)); to[LEAN] -= this.squeeze * wave * upright;
    this.springs(dt, quick);
    this.build(s, look, lift, y0, dt);
    this.fresh = false; this.mode = s.mode;
  }

  /** The face of a wave is hollow and a board is straight: with its middle on the water its nose and its tail would be deep inside the wave. So it lies on the back third, and the nose just comes out. How much higher the middle is for that, and how far the nose points up. */
  private seat(m: Moment, f: Frame, place: Place, lines: Lines, dt: number) {
    const { surfer: s, wave } = m, L = lines.board.long; let high = 0, nose = 0;
    if (wave && (s.mode === 'ride' || s.mode === 'popup')) {
      const t = clamp(s.s, -1, 1.96), span = Math.max(wave.cut(s.u).span, 0.5); wave.at(s.u, t, spot); const { ahead, up, at } = place, along = ahead.x * f.ux + ahead.z * f.uz, rise = (ahead.x * f.nx + ahead.z * f.nz) * spot.tn + ahead.y * spot.ty;
      const water = (x: number) => { wave.at(s.u + along * x, clamp(t + (rise * x) / span, -1, 1.96), spot); const n = wave.n + spot.n, u = s.u + along * x; return (f.x + u * f.ux + n * f.nx - at.x) * up.x + (f.sea + spot.y - at.y) * up.y + (f.z + u * f.uz + n * f.nz - at.z) * up.z; };
      const front = water(L / 2) + 0.01 - lines.bottom(1), back = water(-L * 0.33) - 0.045 - lines.bottom(0.17), k = smooth(1.5, 5, s.speed); nose = clamp((front - back) / (0.83 * L), 0.03, 0.12) * k; high = clamp(back + 0.33 * L * nose, -0.02, 0.1) * k;
    }
    const k = this.fresh ? 1 : ease(dt, 9); this.trim += (nose - this.trim) * k; this.raised += (high - this.raised) * k;
  }
  private trim = 0; private raised = 0; /** How far the lip is over him, 0 to 1. */ private roof = 0; /** How far he has to lean away from the wall, so that neither hips nor head are in it. */ private squeeze = 0; /** Whether the deck looks to the shore, above zero, or to the wave. */ private out = 0; /** How far the board comes out of the water when it lies on its edge. */ private edge = 0;
  /** The place of the group. When a jump begins or ends, the board would snap to another angle: what is missing fades away. */
  private stand(s: Surfer, f: Frame, place: Place, dt: number) {
    if (this.fresh) this.squeeze = this.dug = 0; if (s.mode !== 'ride') this.dug *= 1 - ease(dt, 9); this.roof += ((s.mode === 'ride' ? smooth(0.02, 0.25, s.tube) : 0) - this.roof) * (this.fresh ? 1 : ease(dt, 6));
    q.copy(place.turn).premultiply(q1.setFromAxisAngle(place.right, this.trim));
    if (this.overboard) { // in the foam everything is counted from level ground
      const a = Math.atan2(-place.ahead.x, -place.ahead.z); if (Math.abs(place.ahead.y) < 0.95 || this.fresh) this.tumble = a; q.setFromAxisAngle(Y, this.tumble);
    }
    // Under a lip the water hangs over, and a turn tips the board further still. Nobody rides upside down: the deck never looks below the horizon.
    else if (s.mode !== 'air' && s.mode !== 'wait' && s.mode !== 'out') {
      const low = mix(0.27, 0.8, this.roof), soft = mix(0.28, 0.2, this.roof); v.set(0, 1, 0).applyQuaternion(q); if (v.y < low + soft) { const y = low + soft * Math.exp((v.y - low - soft) / soft), k = Math.max(0, -v.y); w.set(v.x + f.nx * k, 0, v.z + f.nz * k).normalize().multiplyScalar(Math.sqrt(1 - y * y)).setY(y); q.premultiply(q1.setFromUnitVectors(v, w)); }
    }
    v.set(0, 1, 0).applyQuaternion(q); this.out = v.x * f.nx + v.z * f.nz; const c = v.dot(place.up), rest = s.mode === 'ride' ? Math.sqrt(Math.max(0, 1 - c * c)) * mix(0.06, 0.17, this.roof) : 0; this.edge += (rest - this.edge) * (this.fresh ? 1 : ease(dt, 9));
    if (this.fresh) { this.jolt.identity(); this.dip = this.dipping = this.rise = 0; }
    else if (s.mode !== this.mode) this.jolt.copy(this.was).multiply(q1.copy(q).invert());
    else this.jolt.slerp(still, ease(dt, s.mode === 'fall' ? 7 : 11));
    this.was.copy(q.premultiply(this.jolt)); this.turn.copy(this.was); this.at.copy(place.at).addScaledVector(place.up, this.raised + this.edge);
    // Legs are springs: what the water does to the board arrives late at the hips.
    if (dt > 1e-4 && !this.fresh) {
      const rise = clamp(v.subVectors(this.at, this.lastAt).dot(this.up.set(0, 1, 0).applyQuaternion(this.turn)) / dt, -9, 9), push = clamp((rise - this.rise) / dt, -45, 45); this.rise += (rise - this.rise) * ease(dt, 25);
      this.dipping += (-this.dip * 110 - this.dipping * 13 - push * 0.34) * dt; this.dip = clamp(this.dip + this.dipping * dt, -0.17, 0.07);
    }
    this.lastAt.copy(this.at);
  }
  /** Both soles flat on the deck: the back knee falls inwards, as with everybody who surfs. */
  private soles(lines: Lines, zb: number, zf: number) {
    const { to } = this; for (let e = 0; e < 2; e++) {
      const at = e ? FRONT : BACK, z = e ? zf : zb, [yaw, px, py, pz, x] = STAND[e], slope = (lines.deck(0, z - 0.06) - lines.deck(0, z + 0.06)) / 0.12, a = yaw * D; to[at] = x; to[at + 1] = lines.deck(0.05, z) + (at === BACK && lines.plan.pad ? 0.008 : 0.001); to[at + 2] = z; to[at + LEG.yaw] = a; to[at + LEG.pitch] = -slope * Math.cos(a); to[at + LEG.roll] = slope * Math.sin(a); to[at + LEG.pole] = px; to[at + LEG.pole + 1] = py; to[at + LEG.pole + 2] = pz;
    }
  }
  /** The angle from the nose to a direction of the break, to the right above zero. */
  private angle(f: Frame, place: Place, u: number, n: number) { v.set(u * f.ux + n * f.nx, 0, u * f.uz + n * f.nz); return Math.atan2(v.dot(place.right), v.dot(place.ahead)); }
  private onBoard(p: THREE.Vector3) { return p.applyQuaternion(this.tilt).add(this.board); }

  private astride(lines: Lines, t: number, calm: boolean) {
    const { to } = this, zb = lines.stand(true), zf = lines.stand(false), z0 = (zb + zf) / 2, z = lines.board.long * 0.09, a = calm ? 0.03 : 0.07; to[HIPS + 2] = z - z0; to[HIPS + 1] += lines.deck(0, z) - lines.deck(0, z0);
    for (let e = 1; e > -2; e -= 2) { const at = e > 0 ? BACK : FRONT, w = Math.sin(t * 1.5 + e); to[at] = e * (0.35 + 0.04 * Math.sin(t * 0.9)); to[at + 1] = -0.46 + 0.02 * w; to[at + 2] = z - 0.2 + a * w; to[at + LEG.yaw] = e * 0.2; to[at + LEG.pitch] = 0.45 - 0.15 * w; to[at + LEG.roll] = 0; }
  }
  private lie(lines: Lines, s: Surfer, dt: number) {
    const { to } = this, L = lines.board.long, z0 = (lines.stand(true) + lines.stand(false)) / 2, z = 1.17 - L / 2 + (L - 1.85) * 0.25, tail = L / 2; toward(to, P.prone, 1);
    to[HIPS + 2] = z - z0; to[HIPS + 1] += lines.deck(0, z) - lines.deck(0, z0);
    this.stroke += dt * (4.6 + 2.6 * smooth(1, 5, s.speed)); const swing = Math.sin(this.stroke); to[CHEST + 2] += swing * 0.13; to[PELVIS + 2] += swing * 0.05; to[CHEST] += swing * 0.05;
    for (let e = 1; e > -2; e -= 2) { const at = e > 0 ? BACK : FRONT, end = z + 0.84, over = smooth(tail - 0.15, tail + 0.1, end), kick = Math.sin(this.stroke * 1.5 + e); to[at] = e * 0.075; to[at + 1] = mix(lines.deck(0.07, end), 0.06, over) + 0.06 + 0.025 * (1 + kick); to[at + 2] = end; }
    for (let i = 0; i < 2; i++) { // in front of him into the water, down along the edge, and back over it
      const h = this.holds[i], e = i ? -1 : 1, a = this.stroke + (i ? Math.PI : 0), c = Math.cos(a), y = Math.sin(a), pull = y > 0; h.to = 1; h.fast = 22;
      h.aim.set(e * (pull ? 0.33 : 0.33 - 0.1 * y), 0.06 + (pull ? -0.34 : -0.2) * y, z - 0.46 - 0.47 * c); h.aimWay.set(-e * 0.12, pull ? -0.4 - 0.6 * y : -0.55, pull ? -c - 0.15 : -0.75); h.aimPalm.set(0, -0.35 - 0.4 * Math.max(0, c), 0.9);
    }
  }
  private towed(z0: number, y0: number, t: number) {
    toward(this.to, P.tow, 1); const sway = Math.sin(t * 1.1) * 0.02;
    for (let i = 0; i < 2; i++) { const h = this.holds[i]; h.to = 1; h.fast = 14; h.aim.set(i ? -0.105 : 0.065, y0 + 0.8 + sway, z0 - 0.5); h.aimPalm.set(0, -0.9, 0.35); h.aimWay.set(0, -0.35, -1); }
  }
  /** Hands on the deck, hips up, both feet under the body at once, and there he stands. */
  private getUp(lines: Lines, s: Surfer) {
    const { to } = this, t = s.since, press = smooth(0, 0.14, t), jump = smooth(0.13, 0.3, t), done = smooth(0.28, 0.5, t), L = lines.board.long, z = 1.17 - L / 2 + (L - 1.85) * 0.25;
    old.set(to); this.lie(lines, s, 0);
    for (let i = BACK; i < LOOSE; i++) to[i] = mix(to[i], old[i], jump); to[BACK + 1] += 0.1 * Math.sin(jump * Math.PI); to[FRONT + 1] += 0.13 * Math.sin(jump * Math.PI);
    toward(to, P.press, press); toward(to, P.gather, jump); toward(to, P.low, done * 0.75); toward(to, P.ride, done * 0.25); if (done > 0) for (let i = RIGHT; i < BACK; i++) if (done > 0.5) to[i] = P.ride[i];
    for (let i = 0; i < 2; i++) { const h = this.holds[i], e = i ? -1 : 1; h.to = 1 - smooth(0.24, 0.34, t); h.fast = 15; h.aim.set(e * 0.2, lines.deck(0.19, z - 0.42) + 0.02, z - 0.42); h.aimPalm.set(0, -1, 0); h.aimWay.set(-e * 0.15, -0.25, -1); }
    return done;
  }
  /** Standing on the wave. Hands back where he looks, from the nose. */
  private surf(m: Moment, f: Frame, place: Place, line: number, up: number) {
    const { to } = this, s = m.surfer, wave = f.hand, dt = Math.min(m.dt, 0.1), rate = s.rate * wave, c = clamp(s.crouch, 0, 1), e = wave > 0 ? 0 : 1;
    const want = clamp(s.lean * wave * 0.5 + clamp(rate / 2.4, -1, 1) * 0.65, -1, 1); this.turning += (want - this.turning) * ease(dt, 12); const k = this.turning;
    toward(to, P.tall, (1 - c) * (1 - smooth(5, 13, s.speed)) * 0.55); toward(to, P.low, c * 0.9);
    toward(to, P.toes, Math.max(0, k)); toward(to, P.heels, Math.max(0, -k));
    const over = smooth(0.2, 0.75, s.heading) * smooth(0.6, 2.2, -s.rate) * smooth(0.4, 0.7, s.s), top = smooth(0.9, 0.99, s.s) * (1 - smooth(0.4, 0.9, Math.abs(s.heading))) * (1 - over);
    toward(to, P.slide, s.slide * 0.8); toward(to, wave > 0 ? P.snapHeels : P.snapToes, over); toward(to, P.float, top);
    const deep = smooth(0.02, 0.25, s.tube), dig = smooth(0.25, 0.7, s.lean) * smooth(0.6, 0.35, s.s) * (1 - deep); toward(to, wave > 0 ? P.digToes : P.digHeels, dig); this.dug += (dig - this.dug) * ease(dt, 12); toward(to, wave > 0 ? P.tube : P.tubeBack, deep);
    toward(to, P.boost, this.push * 0.85 * (1 - deep) * (1 - 0.7 * Math.abs(k)) * (1 - over)); toward(to, P.claim, up); for (const i of [RIGHT, LEFT]) to[i + 1] += 0.035 * Math.sin(this.glad * 15) * up;
    const h = this.holds[e], low = smooth(0.3, 0.75, s.lean) * smooth(0.6, 0.35, s.s) * (1 - deep) * (1 - up);
    if (deep > 0.01 && m.wave) { // the hand on that side feels the wall
      const close = this.wall(m, f, h.aim, h.aimPalm); this.squeeze = clamp(this.squeeze + (close > 0 ? 7 * close : 2.5 * Math.min(0, close + 0.1)) * dt, 0, 0.6); w.set(0, 1, 0).applyQuaternion(q.copy(this.turn).invert()); h.to = deep * 0.97 * this.near(e, h.aim) * smooth(-0.8, -0.6, b.copy(h.aim).sub(this.rig.shoulder(e, sum)).dot(w)); h.aimWay.set(wave * 0.35, 0.5, wave > 0 ? 0.25 : -0.7); h.fast = 11; // where the wall is, and not the floor
    } else if (low > 0.01) { // in a hard turn at the foot of the wave the water is right there
      v.copy(place.up).applyQuaternion(q.copy(this.turn).invert()); const z = this.z0 + (e ? -0.02 : 0.2), x = wave * 0.6; h.aim.set(x, -(v.x * x + v.z * z + this.raised) / Math.max(v.y, 0.2), z); this.skim(m, f, h.aim, v); h.aim.addScaledVector(v, 0.012); h.aimPalm.copy(v).negate(); h.aimWay.set(wave * 0.35, 0.1, 1); h.to = low * this.near(e, h.aim); h.fast = 9;
    }
    return clamp(mix(line * 0.85 + rate * 0.2, line, deep), -1.9, 1.5);
  }
  private z0 = 0; /** How hard he turns at the foot of the wave, 0 to 1. */ private dug = 0;
  /** One where the arm gets there without giving up the stance, none where the water is too far away. */
  private near(e: 0 | 1, p: THREE.Vector3) { return smooth(0.95, 0.72, this.rig.shoulder(e, w).distanceTo(p)); }
  /** Brings p to the skin of the water, and says which way is out of it. At the foot of a wave the water bends up, and a hand that kept to the plane under the board would go in to the elbow. */
  private skim(m: Moment, f: Frame, p: THREE.Vector3, out: THREE.Vector3) {
    if (!m.wave) return; b.copy(p).applyQuaternion(this.turn).add(this.at); below(m.wave, f, m.surfer.s, b, p); q.copy(this.turn).invert(); p.sub(this.at).applyQuaternion(q); out.set(spot.nu * f.ux + spot.nn * f.nx, spot.ny, spot.nu * f.uz + spot.nn * f.nz).applyQuaternion(q);
  }
  /** The point of the face that is easiest to touch, and the way into it. */
  private wall(m: Moment, f: Frame, out: THREE.Vector3, palm: THREE.Vector3) {
    const s = m.surfer, wave = m.wave!, span = Math.max(wave.cut(s.u).span, 0.5), e = f.hand > 0 ? 0 : 1; let all = 0; sum.set(0, 0, 0); palm.set(0, 0, 0); q.copy(this.turn).invert(); this.rig.shoulder(e, w);
    const du = f.hand > 0 ? -0.44 : 0.36; v.set(0, 1, 0).applyQuaternion(q);
    const { at } = this.rig.s; near.fill(9);
    for (let i = 0; i < 8; i++) {
      wave.at(s.u + du, clamp(s.s + (0.25 + i * 0.22) / span, -1, 1), spot); const u = s.u + du, n = wave.n + spot.n; b.set(f.x + u * f.ux + n * f.nx, f.sea + spot.y, f.z + u * f.uz + n * f.nz).sub(this.at).applyQuaternion(q); const k = Math.exp(-((b.distanceTo(w) - 0.5) ** 2) / 0.02 - 5 * Math.max(0, skin.copy(b).sub(w).dot(v) + 0.1)) + 1e-6; sum.addScaledVector(b, k); all += k;
      skin.copy(b); b.set(spot.nu * f.ux + spot.nn * f.nx, spot.ny, spot.nu * f.uz + spot.nn * f.nz).applyQuaternion(q); palm.addScaledVector(b, -k);
      for (let j = 0; j < 3; j++) { const d = at[BODY[j]].distanceTo(skin); if (d < near[j]) { near[j] = d; room[j] = (at[BODY[j]].x - skin.x) * b.x + (at[BODY[j]].y - skin.y) * b.y + (at[BODY[j]].z - skin.z) * b.z; } }
    }
    out.copy(sum).divideScalar(all); palm.normalize(); let most = -1; for (let j = 0; j < 3; j++) most = Math.max(most, ROOM[j] - room[j]); return most;
  }
  /** A hand around the edge of the board. side: 1 the right one; z: from the middle of the stance, ahead below zero. */
  private grip(h: Hold, side: number, z: number, k: number) {
    const lines = this.lines!; lines.rail(side, this.z0 + z, h.aim); this.onBoard(h.aim); h.aimPalm.set(-side, -0.1, 0).applyQuaternion(this.tilt); h.aimWay.set(-side * 0.25, -1, -0.15).applyQuaternion(this.tilt); h.to = k; h.fast = 10;
  }
  private lines: Lines | null = null;
  private fly(s: Surfer, line: number, dt: number) {
    const { to } = this; if (dt > 1e-4 && !this.fresh) { this.climb += (clamp((s.high - this.highWas) / dt, -12, 12) - this.climb) * ease(dt, 14); this.whirl += (clamp(((s.spin - this.spinWas) * D) / dt, -12, 12) * this.hand - this.whirl) * ease(dt, 12); } this.highWas = s.high; this.spinWas = s.spin;
    const ready = smooth(0.5, -2.5, this.climb) * smooth(2, 0.3, s.high), keep = 1 - ready; toward(to, P.air, 1); toward(to, P.low, clamp(s.crouch, 0, 1) * 0.5);
    // Burning, or so high that there is time: he spreads his arms and rides the air.
    toward(to, P.jet, Math.max(this.push, 0.75 * smooth(2.6, 4.6, s.high)) * keep * (1 - 0.5 * smooth(2, 6, Math.abs(this.whirl))));
    to[CHEST] += clamp(this.whirl * 0.11, -0.7, 0.7); to[RIGHT + 2] -= clamp(this.whirl, -3, 3) * 0.04; to[LEFT + 2] += clamp(this.whirl, -3, 3) * 0.05;
    if (s.grab !== 'none') {
      toward(to, P[s.grab], keep); const [e, side, z] = GRAB[s.grab]; this.grip(this.holds[e], side, z, keep);
    }
    toward(to, P.reach, ready * 0.85);
    return clamp(line * 0.6 + this.whirl * 0.22, -1.7, 1.5);
  }
  private hand = 1;
  /** How hard the jet pushes, as the body feels it. */ private push = 0;
  // What there is to be glad about: how long he was in there, how high and how far round he went, and seconds since it was done.
  private inside = 0; private outside = 9; private high = 0; private round = 0; private glad = 9;
  /** Watches for a great tube or a great landing, and says how far up the arms are, 0 to 1. Whoever turns hard or is back under the lip needs them for something else. */
  private joy(s: Surfer, dt: number) {
    if (this.fresh) { this.inside = this.high = this.round = 0; this.outside = this.glad = 9; } this.glad += dt;
    if (s.mode === 'ride' && s.tube > 0.05) { this.inside += dt; this.outside = 0; if (this.inside > 0.3) this.glad = 9; } else if ((this.outside += dt) > 0.25 && this.inside) { if (s.mode === 'ride' && this.inside > 1.6) this.glad = 0; this.inside = 0; }
    if (s.mode === 'air') { this.high = Math.max(this.high, s.high); this.round = Math.max(this.round, Math.abs(s.spin), Math.abs(s.flip)); this.glad = 9; }
    else { if (this.mode === 'air' && s.mode === 'ride' && (this.round > 320 || this.high > 3.4)) this.glad = -0.4; this.high = this.round = 0; }
    return s.mode === 'ride' ? smooth(0, 0.2, this.glad) * smooth(1.35, 0.95, this.glad) * smooth(2.2, 1.1, Math.abs(s.rate)) * smooth(0.12, 0.03, s.tube) * smooth(0.6, 0.25, s.slide) : 0;
  }
  /** Thrown off, under water, and up again with an arm over the board. */
  private swim(t: number) {
    const { to } = this, a = this.wet, calm = smooth(1.5, 2.4, a), wild = smooth(0, 0.2, a) * (1 - calm), dir = this.away, rest = smooth(2.6, 3.6, a); toward(to, P.thrown, 1); toward(to, P.swim, calm);
    for (let i = 0; i < 3; i++) { to[RIGHT + i] += Math.sin(t * (7.1 + i) + i * 2) * 0.13 * wild; to[LEFT + i] += Math.sin(t * (6.3 + i) + i) * 0.13 * wild; to[BACK + i] += Math.sin(t * (5.7 + i) + i) * 0.13 * wild; to[FRONT + i] += Math.sin(t * (6.9 + i) + 2 * i) * 0.13 * wild; to[CHEST + i] += Math.sin(t * (4.3 + i) + i) * 0.25 * wild; }
    const kick = Math.sin(t * 4.4) * calm; to[BACK] += 0.07 * kick; to[BACK + 2] += 0.12 * Math.cos(t * 4.4) * calm; to[FRONT] += 0.07 * kick; to[FRONT + 2] -= 0.12 * Math.cos(t * 4.4) * calm; to[RIGHT + 2] += Math.sin(t * 2.9) * 0.1 * calm; to[LEFT + 2] -= Math.sin(t * 2.9) * 0.1 * calm;
    // He goes one way, the board the other, as far as the leash lets it.
    const far = 1.25 * (1 - Math.exp(-a * 2.4)), y = mix(Math.max(0.64 + 1.7 * a - 5.2 * a * a, -0.95), -0.69 + Math.sin(t * 1.9) * 0.03, calm); this.sink.set(dir.x * far, y, dir.z * far);
    const turn = 2 * Math.PI * smooth(0.0, 1.9, a) * (this.kind === 2 ? -1 : 1); this.root.setFromAxisAngle(this.kind === 1 ? v.set(-dir.x, 0, -dir.z) : v.set(dir.z, 0, -dir.x), turn);
    const apart = mix(-0.55, 0.62, rest), px = -dir.z, pz = dir.x, e = this.kind === 1 ? -1 : 1;
    to[BOARD] = mix(dir.x * apart + px * 0.9 * e, dir.x * far + px * 0.5 * e, rest); to[BOARD + 2] = mix(dir.z * apart + pz * 0.9 * e, dir.z * far + pz * 0.5 * e, rest); to[BOARD + 1] = 0.6 * Math.sin(Math.PI * smooth(0.22, 1.25, a)) + 0.015 * Math.sin(t * 1.7);
    to[BOARD + 3] = e * 1.9 * smooth(0, 1.2, a); to[BOARD + 4] = 0.9 * Math.sin(Math.PI * smooth(0, 1.2, a)) + 0.04 * Math.sin(t * 1.4); to[BOARD + 5] = e * 2 * Math.PI * smooth(0.1, 1.6, a);
    if (rest > 0) { const h = this.holds[this.board.x > this.sink.x ? 0 : 1]; h.to = rest; h.fast = 6; v.copy(this.board).sub(this.sink).setY(0); h.aim.copy(this.sink).addScaledVector(v, 0.95).setY(0.085); h.aimPalm.set(0, -1, 0); h.aimWay.copy(v).setY(-0.05); }
  }
  /** Seconds since he fell, and which way he went. */
  private wet = 0; private away = new THREE.Vector3(0, 0, -1);

  private springs(dt: number, quick: number) {
    const { x, to, speed } = this; if (this.fresh) { x.set(to); speed.fill(0); for (const h of this.holds) { h.w = h.to; } return; }
    for (let i = 0; i < N; i++) { const k = QUICK[i] * quick, d = x[i] - to[i], n = (speed[i] + k * d) * dt, e = Math.exp(-k * dt); speed[i] = (speed[i] - k * n) * e; x[i] = to[i] + (d + n) * e; }
  }
  private build(s: Surfer, look: number, lift: number, y0: number, dt: number) {
    const { x, rig, hips, pelvis, chest, lean, steps, arms } = this, loose = clamp(x[LOOSE], 0, 1), { sunk } = this;
    this.board.set(x[BOARD], x[BOARD + 1], x[BOARD + 2]); turned(x[BOARD + 3], -x[BOARD + 4], x[BOARD + 5], this.tilt);
    lean.setFromUnitVectors(Y, v.set(Math.tan(x[LEAN]), 1, -Math.tan(x[LEAN + 1])).normalize());
    hips.set(x[HIPS], x[HIPS + 1] + this.dip * (1 - sunk) * (1 - 0.5 * this.dug), x[HIPS + 2]).applyQuaternion(lean); hips.y += y0; hips.z += this.z0; turned(x[PELVIS], x[PELVIS + 1], x[PELVIS + 2], pelvis).premultiply(lean); turned(x[CHEST], x[CHEST + 1] - this.dip * 1.2, x[CHEST + 2], chest).premultiply(lean);
    // Where the deck stands like a wall the legs go out from it, but the back stays above the hips.
    this.straight += ((s.mode === 'ride' ? 1 : s.mode === 'popup' ? smooth(0.25, 0.5, s.since) : 0) - this.straight) * (this.fresh ? 1 : ease(dt, 8));
    if (this.straight > 0.01) { w.set(0, 1, 0).applyQuaternion(q.copy(this.turn).invert()); this.raise(chest, w, mix(0.64, 0.5, this.dug), dt, this.tips[0]); this.raise(pelvis, w, mix(0.42, 0.34, this.dug), dt, this.tips[1]); }
    if (sunk > 0.001) { q.copy(still).slerp(this.root, 1); hips.lerp(this.sink, sunk); pelvis.premultiply(q); chest.premultiply(q); }
    for (let e = 0; e < 2; e++) {
      const at = e ? FRONT : BACK, p = steps[e]; p.to.set(x[at], x[at + 1], x[at + 2]); p.pole.set(x[at + LEG.pole], x[at + LEG.pole + 1], x[at + LEG.pole + 2]); turned(x[at + LEG.yaw], x[at + LEG.pitch], x[at + LEG.roll], p.turn);
      v.copy(p.to).applyQuaternion(this.tilt).add(this.board); w.copy(p.to).applyQuaternion(pelvis).add(hips); p.to.lerpVectors(v, w, loose);
      q.copy(this.tilt).multiply(p.turn); p.turn.premultiply(pelvis); p.turn.copy(q.slerp(p.turn, loose)); p.heel = this.heels[e] * (1 - loose); v.copy(p.pole).applyQuaternion(lean); p.pole.applyQuaternion(pelvis); p.pole.lerpVectors(v, w.copy(p.pole), loose);
    }
    this.see(s, look, lift, dt); rig.swing = this.fresh ? 9 : 15 * dt; const start = this.start.copy(hips), pull = b.set(0, 0, 0);
    for (let round = 0; round < 3; round++) {
      if (loose < 0.5) rig.settle(hips, pelvis, steps); rig.trunk(hips, pelvis, chest, this.gaze); let pulled = 0;
      for (let e = 0; e < 2; e++) { // whoever wants to touch his board has to bend down to it
        const h = this.holds[e as 0 | 1]; if (!round) { if (h.w < 0.02) { h.at.copy(h.aim); h.palm.copy(h.aimPalm); h.way.copy(h.aimWay); } const g = this.fresh ? 1 : ease(dt, h.fast * 1.7), far = h.at.distanceTo(h.aim) * g; h.at.lerp(h.aim, this.fresh || far <= 8 * dt ? g : (g * 8 * dt) / far); h.palm.lerp(h.aimPalm, g); h.way.lerp(h.aimWay, g); h.w += (h.to - h.w) * (this.fresh ? 1 : ease(dt, h.fast)); }
        this.contact(h, v); rig.shoulder(e as 0 | 1, w); const over = v.distanceTo(w) - 0.545, k = smooth(0.2, 0.9, h.w) * (1 - 0.7 * this.roof); if (over > 0 && k > 0) { hips.addScaledVector(v.sub(w).normalize(), Math.min(over, 0.12) * k * 0.9); pull.addScaledVector(v, Math.min(over, 0.12) * k * 0.9); pulled += over * k; }
      }
      if (pulled < 0.005) break;
    }
    // That he bends down takes its time, too.
    this.drag.lerp(pull, this.fresh ? 1 : ease(dt, 18)); hips.copy(start).add(this.drag); if (loose < 0.5) rig.settle(hips, pelvis, steps); rig.trunk(hips, pelvis, chest, this.gaze);
    for (let e = 0; e < 2; e++) {
      const at = e ? LEFT : RIGHT, r = arms[e], h = this.holds[e]; rig.shoulder(e as 0 | 1, w); r.to.set(x[at], x[at + 1], x[at + 2]).applyQuaternion(chest).add(w); r.pole.set(x[at + ARM.pole], x[at + ARM.pole + 1], x[at + ARM.pole + 2]).applyQuaternion(chest); r.palm.set(x[at + ARM.palm], x[at + ARM.palm + 1], x[at + ARM.palm + 2]).applyQuaternion(chest); r.curl = x[at + ARM.curl]; r.shrug = x[at + ARM.shrug];
      r.to.lerp(this.contact(h, v), h.w); r.palm.normalize().lerp(w.copy(h.palm).normalize(), h.w); r.way.copy(h.way); r.free = 1 - h.w; rig.arm(e as 0 | 1, r);
    }
    for (let e = 0; e < 2; e++) {
      const p = steps[e]; w.set(0, 1, 0).applyQuaternion(this.tilt);
      for (let k = 0; k < 5; k++) { // no knee goes through the board
        rig.leg(e as 0 | 1, p); if (loose > 0.5 || s.mode === 'paddle' || s.mode === 'wait') break; const low = y0 + 0.07 - v.copy(rig.knee(e as 0 | 1)).sub(this.board).dot(w); if (low < 0.004) break; p.pole.normalize().addScaledVector(w, low * 3.5);
      }
      // An ankle bends some forty degrees; after that the heel comes off.
      v.subVectors(rig.knee(e as 0 | 1), rig.foot(e as 0 | 1)).normalize().applyQuaternion(q.copy(p.turn).invert()); const bent = Math.atan2(-v.z, Math.max(v.y, 0.05)); this.heels[e] += (clamp((bent - 0.72) * 1.1, 0, 0.6) * (s.mode === 'ride' || s.mode === 'air' || s.mode === 'popup' || this.rope > 0.5 ? 1 : 0) - this.heels[e]) * (this.fresh ? 1 : ease(dt, 12));
    }
    rig.done();
    if (this.rope > 0.01) { this.bar.set(0, 0, 0); for (let e = 0; e < 2; e++) this.bar.addScaledVector(rig.wrist(e as 0 | 1), 0.5).addScaledVector(w.copy(arms[e].way).normalize(), 0.039).addScaledVector(w.copy(arms[e].palm).normalize(), 0.017); }
  }
  private readonly heels = [0, 0]; private straight = 0; private readonly start = new THREE.Vector3(); private readonly drag = new THREE.Vector3();
  private readonly tips = [new THREE.Quaternion(), new THREE.Quaternion()];
  /** Turns a part of the back the shortest way until it leans no further from up than that. */
  private raise(part: THREE.Quaternion, up: THREE.Vector3, least: number, dt: number, tip: THREE.Quaternion) {
    b.set(0, 1, 0).applyQuaternion(part); const c = b.dot(up), soft = 0.2; q1.identity();
    if (c < least + soft) { const to = least + soft * Math.exp((c - least - soft) / soft); sum.crossVectors(b, up); if (sum.lengthSq() > 1e-6) q1.setFromAxisAngle(sum.normalize(), (Math.acos(clamp(c, -1, 1)) - Math.acos(to)) * this.straight); }
    part.premultiply(tip.slerp(q1, this.fresh ? 1 : ease(dt, 15)));
  }
  /** Where the wrist is when the palm lies on what it holds. */
  private contact(h: Hold, out: THREE.Vector3) { return out.copy(h.at).addScaledVector(sum.copy(h.way).normalize(), -0.078).addScaledVector(sum.copy(h.palm).normalize(), -0.03); }
  /** Turns the head where he looks, as far as a neck goes, with the eyes level. */
  private see(s: Surfer, look: number, lift: number, dt: number) {
    if (this.overboard) { q.copy(this.chest).multiply(q1.setFromAxisAngle(X, 0.12)); this.gaze.slerp(q, this.fresh ? 1 : ease(dt, 14)); return; }
    v.set(Math.sin(look), 0, -Math.cos(look)).applyQuaternion(this.turn); v.y = clamp(v.y * 0.5, -0.5, 0.5) + lift; w.set(0, 1, 0).applyQuaternion(this.turn).lerp(Y, s.mode === 'air' ? 0.2 : 0.6); q.copy(this.turn).invert(); v.applyQuaternion(q); w.applyQuaternion(q);
    q.setFromRotationMatrix(m4.lookAt(sum.set(0, 0, 0), v, w)); q1.copy(this.chest).invert().multiply(q); const a = 2 * Math.acos(Math.min(1, Math.abs(q1.w))), most = 1.22; if (a > most) { this.back.identity().slerp(q1, most / a); q.copy(this.chest).multiply(this.back); }
    this.gaze.slerp(q, this.fresh ? 1 : ease(dt, 10));
  }
}
/** Hips, chest and head, and how much room each needs next to the wall. */
const BODY = [0, 3, 5], ROOM = [0.24, 0.24, 0.2], near = new Float64Array(3), room = new Float64Array(3), skin = new THREE.Vector3();
/** The point of the wave next to p, near s, and in spot how it lies there. How many metres there are to one s is not the same everywhere, so it is measured on the way. */
export function below(wave: Wave, f: Frame, s: number, p: THREE.Vector3, out: THREE.Vector3, at: Spot = spot) {
  const x = p.x - f.x, z = p.z - f.z, u = x * f.ux + z * f.uz, n = x * f.nx + z * f.nz - wave.n, y = p.y - f.sea; let k = clamp(s, -1, 1.9), was = k - 0.03; wave.at(u, was, at); let wn = at.n, wy = at.y; wave.at(u, k, at);
  for (let i = 0; i < 4; i++) { const long = ((at.n - wn) * at.tn + (at.y - wy) * at.ty) / (k - was), d = clamp(((n - at.n) * at.tn + (y - at.y) * at.ty) / Math.max(Math.abs(long), 0.5), -0.3, 0.3); if (Math.abs(d) < 1e-4) break; wn = at.n; wy = at.y; was = k; k = clamp(k + d, -1, 1.9); if (k === was) break; wave.at(u, k, at); }
  return out.set(f.x + u * f.ux + (wave.n + at.n) * f.nx, f.sea + at.y, f.z + u * f.uz + (wave.n + at.n) * f.nz);
}
const old = new Float64Array(N);
function reach(): Reach { return { to: new THREE.Vector3(), pole: new THREE.Vector3(), palm: new THREE.Vector3(), way: new THREE.Vector3(), free: 1, curl: 0.2, shrug: 0 }; }
function step(): Step { return { to: new THREE.Vector3(), turn: new THREE.Quaternion(), pole: new THREE.Vector3(), heel: 0 }; }
