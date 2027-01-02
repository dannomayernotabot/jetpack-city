import * as THREE from 'three';
import { clamp } from '../shared/geo';

// The bones of the scan, bent to fit a surfboard: hips, back and head are given, arms and legs reach for a point and the joint in the
// middle follows. Twice sixty times a second, so nothing in here makes anything new.

type V = THREE.Vector3; type Q = THREE.Quaternion;
export interface Skeleton { id: Map<string, number>; parent: number[]; /** At rest. */ rest: V[]; /** Now. */ at: V[]; turn: Q[] }
interface Limb { a: number; half0: number; b: number; half1: number; c: number; la: number; lb: number; rest0: Q; rest1: Q; axis: V; from: number }
interface Hand { limb: Limb; twist: number; fingers: number[][]; rest: Q; curl: V; way: V; palm: V }
interface Leg { limb: Limb; toe: number; /** The middle of the sole, its ball, and how far the foot points outwards. */ sole: V; ball: V; out: number }
/** What a hand is to do. */ export interface Reach { /** The wrist. */ to: V; pole: V; palm: V; /** Where the fingers point, or how far from there towards the line of the forearm: 1 all the way. */ way: V; free: number; /** 0 open, 1 a fist. */ curl: number; shrug: number }
/** What a foot is to do. */ export interface Step { /** The middle of the sole. */ to: V; turn: Q; pole: V; /** The heel comes up, in radians, and the toes stay. */ heel: number }

/** How much the three joints of a finger bend in a fist. */ const FIST = [0.95, 1.2, 0.7];
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const m = new THREE.Matrix4(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), n3 = new THREE.Vector3();
const d = new THREE.Vector3(), side = new THREE.Vector3(), mid = new THREE.Vector3(), end = new THREE.Vector3(), hinge = new THREE.Vector3(), u = new THREE.Vector3(), f = new THREE.Vector3(), fore = new THREE.Vector3(), goal = new THREE.Vector3();
const q = new THREE.Quaternion(), q1 = new THREE.Quaternion(), upper = new THREE.Quaternion(), lower = new THREE.Quaternion(), hand = new THREE.Quaternion(), rel = new THREE.Quaternion();
/** The turn that brings the x axis onto a, and y as near to b as it can be. */
export function basis(a: V, b: V, out: Q) { n1.copy(a).normalize(); n3.crossVectors(n1, b).normalize(); n2.crossVectors(n3, n1); return out.setFromRotationMatrix(m.makeBasis(n1, n2, n3)); }

export class Rig {
  readonly arms: [Hand, Hand]; readonly legs: [Leg, Leg];
  /** How far an elbow or a knee may swing around in this picture, in radians. They never snap from one side to the other. */ swing = 9;
  private was = [0, 1, 2, 3].map(() => new THREE.Vector3()); private now = [0, 1, 2, 3].map(() => new THREE.Vector3());
  constructor(readonly s: Skeleton) {
    const i = (n: string) => s.id.get(n)!, p = (n: string) => s.rest[i(n)];
    const limb = (from: string, half0: string, a: string, half1: string, b: string, c: string, axis?: V): Limb => { const u = p(b).clone().sub(p(a)), f = p(c).clone().sub(p(b)), n = axis ?? u.clone().cross(f).normalize(); return { from: i(from), half0: i(half0), a: i(a), half1: i(half1), b: i(b), c: i(c), la: u.length(), lb: f.length(), rest0: basis(u, n, new THREE.Quaternion()).invert(), rest1: basis(f, n, new THREE.Quaternion()).invert(), axis: f.clone().normalize() }; };
    this.arms = ([1, -1] as const).map((e): Hand => {
      const s = e > 0 ? 'R_' : 'L_', way = p(s + 'Finger2').clone().sub(p(s + 'Hand')).normalize(), over = p(s + 'Finger1').clone().sub(p(s + 'Finger4')).normalize(), palm = way.clone().cross(over).multiplyScalar(-e).normalize();
      return { limb: limb(s + 'Clavicle', s + 'Shoulder', s + 'UpperArm', s + 'Elbow', s + 'Forearm', s + 'Hand'), twist: i(s + 'Twist'), fingers: [0, 1, 2, 3, 4].map((k) => ['', '1', '2'].map((l) => i(`${s}Finger${k}${l}`))), rest: basis(way, palm, new THREE.Quaternion()).invert(), curl: way.clone().cross(palm).normalize(), way, palm };
    }) as [Hand, Hand];
    this.legs = ([1, -1] as const).map((e): Leg => {
      const s = e > 0 ? 'R_' : 'L_', toe = p(s + 'Toe0'), ankle = p(s + 'Foot'), out = Math.atan2(toe.x - ankle.x, ankle.z - toe.z), ball = new THREE.Vector3(toe.x, 0, toe.z);
      return { limb: limb('Pelvis', s + 'Hip', s + 'Thigh', s + 'Knee', s + 'Calf', s + 'Foot', new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, -out * 0.35)), toe: i(s + 'Toe0'), sole: new THREE.Vector3(ankle.x + Math.sin(out) * 0.062, 0, ankle.z - Math.cos(out) * 0.062), ball, out };
    }) as [Leg, Leg];
  }
  /** Turns a bone and puts it at the end of its parent. */
  place(i: number, turn: Q) { const { s } = this; s.turn[i].copy(turn); const p = s.parent[i]; if (p >= 0) s.at[i].copy(s.rest[i]).sub(s.rest[p]).applyQuaternion(s.turn[p]).add(s.at[p]); }
  /** Hips, back, neck and head. */
  trunk(hips: V, pelvis: Q, chest: Q, head: Q) {
    const { s } = this; s.at[0].copy(hips); s.turn[0].copy(pelvis);
    this.place(1, q.copy(pelvis).slerp(chest, 0.34)); this.place(2, q.copy(pelvis).slerp(chest, 0.7)); this.place(3, chest); this.place(4, q.copy(chest).slerp(head, 0.45)); this.place(5, head);
  }
  /** Where the shoulder of this arm sits, before the collarbone moves. */
  shoulder(e: 0 | 1, out: V) { const { s } = this, l = this.arms[e].limb; return out.copy(s.rest[l.a]).sub(s.rest[3]).applyQuaternion(s.turn[3]).add(s.at[3]); }
  /** The elbow, or the knee, goes to the side of pole. Leaves the two halves in u and f, and the hinge. */
  private bend(l: Limb, to: V, pole: V, n: number) {
    const a = this.s.at[l.a]; d.subVectors(to, a); const far = clamp(d.length(), Math.abs(l.la - l.lb) + 0.16, (l.la + l.lb) * 0.9985); d.normalize();
    const along = (l.la * l.la - l.lb * l.lb + far * far) / (2 * far), up = Math.sqrt(Math.max(0, l.la * l.la - along * along));
    side.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    if (this.swing < 3) { const old = n2.copy(this.was[n]); old.addScaledVector(d, -old.dot(d)); if (old.lengthSq() > 0.01) { old.normalize(); const a = Math.atan2(n3.crossVectors(old, side).dot(d), old.dot(side)); if (Math.abs(a) > this.swing) side.copy(old.applyAxisAngle(d, clamp(a, -this.swing, this.swing))); } }
    this.now[n].copy(side); mid.copy(a).addScaledVector(d, along).addScaledVector(side, up); end.copy(a).addScaledVector(d, far);
    u.subVectors(mid, a); f.subVectors(end, mid); hinge.crossVectors(side, d).normalize();
  }
  arm(e: 0 | 1, r: Reach) {
    const { s } = this, h = this.arms[e], l = h.limb, out = e === 0 ? 1 : -1;
    // The collarbone goes along when the arm goes up or to the front.
    q.copy(s.turn[3]); this.shoulder(e, n1); d.subVectors(r.to, n1).applyQuaternion(rel.copy(s.turn[3]).invert()).normalize();
    this.place(l.from, q.multiply(q1.setFromAxisAngle(Y, out * (0.06 + 0.3 * Math.max(0, -d.z) * (1 - 0.4 * Math.abs(d.y))))).multiply(q1.setFromAxisAngle(Z, out * (r.shrug + 0.34 * Math.max(0, d.y + 0.35)))));
    this.place(l.a, s.turn[l.from]); this.bend(l, r.to, r.pole, e);
    basis(u, hinge, upper).multiply(l.rest0); basis(f, hinge, lower).multiply(l.rest1);
    this.place(l.half0, q.copy(s.turn[l.from]).slerp(upper, 0.5)); this.place(l.a, upper); this.place(l.half1, q.copy(upper).slerp(lower, 0.5)); this.place(l.b, lower);
    fore.copy(f).normalize(); goal.copy(r.way).normalize().lerp(fore, r.free).normalize(); if (fore.dot(goal) < 0.25) goal.addScaledVector(fore, 0.5).normalize(); // a wrist only bends so far
    basis(goal, r.palm, hand).multiply(h.rest);
    // The part of the hand's turn that goes around the forearm is taken along by the skin.
    rel.copy(lower).invert().multiply(hand); const k = rel.x * l.axis.x + rel.y * l.axis.y + rel.z * l.axis.z, spin = 2 * Math.atan2(k, rel.w), round = Math.atan2(Math.sin(spin), Math.cos(spin));
    this.place(h.twist, q.copy(lower).multiply(q1.setFromAxisAngle(l.axis, round * 0.8))); this.place(l.c, hand);
    for (let n = 0; n < 5; n++) {
      const g = h.fingers[n]; q.copy(hand);
      if (!n) { const c = 0.25 + 0.75 * r.curl; q.multiply(q1.setFromAxisAngle(h.way, out * 0.6 * c)).multiply(q1.setFromAxisAngle(h.curl, 0.08)); this.place(g[0], q); q.multiply(q1.setFromAxisAngle(h.curl, 0.3 * c)).multiply(q1.setFromAxisAngle(h.palm, out * 0.3 * c)); this.place(g[1], q); q.multiply(q1.setFromAxisAngle(h.palm, out * 0.4 * c)); this.place(g[2], q); continue; }
      for (let j = 0; j < 3; j++) { q.multiply(q1.setFromAxisAngle(h.curl, FIST[j] * r.curl + 0.03 * (n - 2) * (1 - r.curl) + 0.05)); this.place(g[j], q); }
    }
  }
  /** Where the ankle is when the sole is where it should be. */
  private ankle(g: Leg, r: Step, out: V, sit: Q) {
    const ankle = this.s.rest[g.limb.c]; sit.copy(r.turn).multiply(q1.setFromAxisAngle(Y, g.out)); // pointing straight ahead first
    if (r.heel) { n1.copy(g.ball).sub(g.sole).applyQuaternion(sit).add(r.to); sit.multiply(q1.setFromAxisAngle(n2.set(Math.cos(g.out), 0, Math.sin(g.out)), -r.heel)); return out.copy(ankle).sub(g.ball).applyQuaternion(sit).add(n1); }
    return out.copy(ankle).sub(g.sole).applyQuaternion(sit).add(r.to);
  }
  /** This picture is done. */ done() { for (let i = 0; i < 4; i++) this.was[i].copy(this.now[i]); }
  /** Brings the hips down, or nearer, until both feet can be where they should. Returns how far they went. */
  settle(hips: V, pelvis: Q, steps: [Step, Step]) {
    let moved = 0;
    for (let k = 0; k < 4; k++) for (let e = 0; e < 2; e++) {
      const g = this.legs[e], l = g.limb; this.ankle(g, steps[e], end, q); mid.copy(this.s.rest[l.a]).sub(this.s.rest[0]).applyQuaternion(pelvis).add(hips); d.subVectors(end, mid); const over = d.length() - (l.la + l.lb) * 0.985;
      if (over > 0) { hips.addScaledVector(d.normalize(), over); moved += over; }
    }
    return moved;
  }
  leg(e: 0 | 1, r: Step) {
    const g = this.legs[e], l = g.limb; this.place(l.a, this.s.turn[l.from]); this.ankle(g, r, goal, hand); this.bend(l, goal, r.pole, 2 + e); hinge.negate();
    basis(u, hinge, upper).multiply(l.rest0); basis(f, hinge, lower).multiply(l.rest1);
    this.place(l.half0, q.copy(this.s.turn[l.from]).slerp(upper, 0.5)); this.place(l.a, upper); this.place(l.half1, q.copy(upper).slerp(lower, 0.5)); this.place(l.b, lower); this.place(l.c, hand);
    this.place(g.toe, q.copy(hand).multiply(q1.setFromAxisAngle(n2.set(Math.cos(g.out), 0, Math.sin(g.out)), r.heel * 0.9)));
  }
  /** For the leash. */ heel(e: 0 | 1, out: V) { return out.copy(this.s.at[this.legs[e].limb.c]); }
  knee(e: 0 | 1) { return this.s.at[this.legs[e].limb.b]; } foot(e: 0 | 1) { return this.s.at[this.legs[e].limb.c]; } hip(e: 0 | 1) { return this.s.at[this.legs[e].limb.a]; }
  wrist(e: 0 | 1) { return this.s.at[this.arms[e].limb.c]; }
}
