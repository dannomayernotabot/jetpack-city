import * as THREE from 'three';
import { clamp, hash, mix, smooth } from '../shared/geo';
import { patch } from '../scene/materials';
import { lights, READABLE } from '../scene/readable';
import { small } from '../scene/pack';
import type { pedestrian } from '../scene/cyclist';
import { DAMP, soak, WET } from './wet';

// The person from the bicycle has a jacket, a helmet and shoes on. Only the face and the hands are any good in the water, so the
// body below them is modelled here, once, in the pose the skeleton rests in: muscles as soft blobs that flow into each other, and a skin drawn over them.

export type Person = Awaited<ReturnType<typeof pedestrian>>['figure'];
type V3 = readonly [number, number, number];
/** What a point belongs to. Face, hair and hands keep the numbers of cloth.ts. */
const SKIN = 3, HAND = 5, BODY = 20, SHORTS = 21, FOOT = 22, LOCK = 23;

// ---- the shape

/** A muscle: from a to b, r thick at one end and q at the other; or, without b, an egg with three half axes. */
export interface Blob { a: V3; b?: V3; r: number | V3; q?: number; /** How softly it goes over into the rest. */ k: number }
export const bone = (a: V3, b: V3, r: number, q: number, k = 0.03): Blob => ({ a, b, r, q, k }), egg = (a: V3, r: V3, k = 0.04): Blob => ({ a, r, k });

// Measured from the skeleton of the scan: only the right half, the left one is its mirror image.
const SHOULDER: V3 = [0.21, 1.428, 0.025], ELBOW: V3 = [0.416, 1.23, 0.019], WRIST: V3 = [0.5876, 1.0456, -0.081], HIP: V3 = [0.088, 0.895, 0], KNEE: V3 = [0.1095, 0.497, -0.016], ANKLE: V3 = [0.117, 0.1016, 0.0145];
const along = (a: V3, b: V3, t: number, off: V3 = [0, 0, 0]): V3 => [mix(a[0], b[0], t) + off[0], mix(a[1], b[1], t) + off[1], mix(a[2], b[2], t) + off[2]];
const TORSO: Blob[] = [
  egg([0, 1.31, 0.004], [0.147, 0.19, 0.104], 0.05), egg([0, 1.11, 0.0], [0.126, 0.17, 0.086], 0.06), egg([0, 0.945, 0.006], [0.146, 0.105, 0.096], 0.05),
  egg([0.068, 1.372, -0.055], [0.092, 0.062, 0.042], 0.06), egg([0.108, 1.26, 0.042], [0.058, 0.14, 0.058], 0.05), egg([0.072, 1.39, 0.07], [0.078, 0.1, 0.042], 0.045),
  bone([0.026, 1.538, 0.034], [0.165, 1.452, 0.026], 0.046, 0.046, 0.05), bone([0, 1.44, 0.016], [0, 1.6, -0.002], 0.068, 0.048, 0.04),
  egg([0.034, 1.1, -0.058], [0.036, 0.14, 0.028], 0.05), egg([0.098, 1.05, 0.0], [0.042, 0.08, 0.06], 0.04), bone([0.034, 0.98, 0.056], [0.036, 1.25, 0.07], 0.03, 0.026, 0.07),
  egg([0.07, 0.885, 0.062], [0.078, 0.088, 0.07], 0.035),
];
const ARM: Blob[] = [
  egg([0.212, 1.415, 0.022], [0.056, 0.07, 0.06], 0.045), bone(along(SHOULDER, ELBOW, 0.05), along(SHOULDER, ELBOW, 0.95), 0.045, 0.031, 0.035),
  bone(along(SHOULDER, ELBOW, 0.36, [0, 0, -0.024]), along(SHOULDER, ELBOW, 0.78, [0, 0, -0.019]), 0.033, 0.024, 0.024), bone(along(SHOULDER, ELBOW, 0.2, [0.008, 0.008, 0.022]), along(SHOULDER, ELBOW, 0.6, [0.006, 0.006, 0.02]), 0.033, 0.027, 0.024), bone(along(SHOULDER, ELBOW, 0.55, [0, 0, 0.022]), along(SHOULDER, ELBOW, 0.96, [0, 0, 0.017]), 0.024, 0.016, 0.022),
  egg([0.416, 1.229, 0.014], [0.0275, 0.029, 0.029], 0.03), egg([0.4165, 1.229, 0.0455], [0.0145, 0.016, 0.0115], 0.022), egg([0.397, 1.214, 0.021], [0.0115, 0.0125, 0.0125], 0.018),
  bone(along(ELBOW, WRIST, 0.04, [0.002, 0, 0.014]), along(ELBOW, WRIST, 1.2, [0.002, -0.006, 0.0135]), 0.029, 0.0178, 0.022), bone(along(ELBOW, WRIST, 0.04, [0, 0, -0.012]), along(ELBOW, WRIST, 1.2, [0, 0.005, -0.0135]), 0.029, 0.0178, 0.022),
  bone(along(ELBOW, WRIST, -0.08, [0.014, 0.013, -0.012]), along(ELBOW, WRIST, 0.42, [0.008, 0.008, -0.013]), 0.025, 0.019, 0.024), bone(along(ELBOW, WRIST, 0.14, [-0.012, -0.01, 0.0]), along(ELBOW, WRIST, 0.5, [-0.006, -0.006, 0.0]), 0.029, 0.019, 0.028),
  egg(along(ELBOW, WRIST, 0.965, [0.004, 0.006, 0.019]), [0.0095, 0.0095, 0.0085], 0.014),
];
const LEG: Blob[] = [
  bone([0.103, 0.86, 0.002], along(HIP, KNEE, 0.95), 0.085, 0.052, 0.045), bone(along(HIP, KNEE, 0.22, [0.006, 0, -0.03]), along(HIP, KNEE, 0.82, [0.002, 0, -0.016]), 0.06, 0.044, 0.04),
  bone(along(HIP, KNEE, 0.3, [0.002, 0, 0.028]), along(HIP, KNEE, 0.85, [0, 0, 0.018]), 0.052, 0.036, 0.04), bone(along(HIP, KNEE, 0.5, [0.03, 0, -0.008]), along(HIP, KNEE, 0.86, [0.022, 0, -0.012]), 0.04, 0.026, 0.035),
  egg([0.11, 0.503, -0.02], [0.041, 0.046, 0.034], 0.03), egg([0.1105, 0.508, -0.0485], [0.0225, 0.026, 0.0115], 0.022), bone([0.111, 0.475, -0.046], [0.1115, 0.44, -0.0395], 0.011, 0.0115, 0.02), bone(along(KNEE, ANKLE, 0.0), along(KNEE, ANKLE, 0.95), 0.042, 0.028, 0.03),
  bone(along(KNEE, ANKLE, 0.13, [-0.02, 0, 0.026]), along(KNEE, ANKLE, 0.42, [-0.0165, 0, 0.025]), 0.037, 0.03, 0.028), bone(along(KNEE, ANKLE, 0.13, [0.021, 0, 0.022]), along(KNEE, ANKLE, 0.36, [0.0185, 0, 0.021]), 0.034, 0.028, 0.028), bone(along(KNEE, ANKLE, 0.42, [0, 0, 0.018]), along(KNEE, ANKLE, 0.66, [0, 0, 0.02]), 0.036, 0.019, 0.035),
  bone(along(KNEE, ANKLE, 0.12, [0.014, 0, -0.018]), along(KNEE, ANKLE, 0.6, [0.006, 0, -0.012]), 0.026, 0.017, 0.022), bone(along(KNEE, ANKLE, 0.55, [0, 0, 0.022]), [0.117, 0.05, 0.05], 0.016, 0.0115, 0.022),
];
/** The foot points a little outwards, so it has its own axes: to the outer side, up, and towards the toes. */
const SPLAY = 0.2495, foot = (o: number, y: number, f: number): V3 => [0.117 + o * Math.cos(SPLAY) + f * Math.sin(SPLAY), y, 0.0145 + o * Math.sin(SPLAY) - f * Math.cos(SPLAY)];
const FEET: Blob[] = [
  bone(foot(0, 0.16, -0.002), foot(0, 0.07, 0.002), 0.031, 0.034, 0.03), bone(foot(0, 0.04, -0.034), foot(0, 0.03, -0.022), 0.03, 0.03, 0.025),
  egg(foot(0.03, 0.094, -0.004), [0.013, 0.017, 0.014], 0.02), egg(foot(-0.03, 0.101, 0.002), [0.013, 0.018, 0.015], 0.02),
  bone(foot(-0.004, 0.062, 0.03), foot(-0.008, 0.026, 0.128), 0.033, 0.02, 0.03), bone(foot(0.016, 0.02, -0.02), foot(0.029, 0.014, 0.112), 0.022, 0.0145, 0.025), bone(foot(0.012, 0.045, 0.03), foot(0.014, 0.018, 0.13), 0.026, 0.015, 0.025),
  egg(foot(-0.028, 0.019, 0.136), [0.02, 0.0185, 0.022], 0.02),
  bone(foot(-0.031, 0.015, 0.15), foot(-0.03, 0.012, 0.19), 0.0135, 0.0115, 0.007), bone(foot(-0.011, 0.016, 0.148), foot(-0.0095, 0.009, 0.193), 0.0095, 0.0078, 0.006), bone(foot(0.006, 0.015, 0.145), foot(0.008, 0.0085, 0.185), 0.0088, 0.0073, 0.006),
  bone(foot(0.021, 0.013, 0.138), foot(0.0235, 0.008, 0.173), 0.0082, 0.0069, 0.006), bone(foot(0.034, 0.0115, 0.125), foot(0.037, 0.0075, 0.157), 0.0078, 0.0067, 0.006),
];

/** How far p is from a blob, below zero inside it. */
function near(o: Blob, x: number, y: number, z: number) {
  const [ax, ay, az] = o.a; x -= ax; y -= ay; z -= az;
  if (!o.b) { const r = o.r as V3, a = Math.hypot(x / r[0], y / r[1], z / r[2]), b = Math.hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2); return b < 1e-6 ? -Math.min(...r) : (a * (a - 1)) / b; }
  const r = o.r as number, q = o.q!, bx = o.b[0] - ax, by = o.b[1] - ay, bz = o.b[2] - az, l2 = bx * bx + by * by + bz * bz, rr = r - q, a2 = l2 - rr * rr, il2 = 1 / l2;
  const u = x * bx + y * by + z * bz, v = u - l2, cx = x * l2 - bx * u, cy = y * l2 - by * u, cz = z * l2 - bz * u, x2 = cx * cx + cy * cy + cz * cz, y2 = u * u * l2, z2 = v * v * l2, k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(v) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - q;
  if (Math.sign(u) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r;
  return (Math.sqrt(x2 * a2 * il2) + u * rr) * il2 - r;
}
export const melt = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const all = (l: Blob[], x: number, y: number, z: number) => { let d = 9; for (const o of l) d = melt(d, near(o, x, y, z), o.k); return d; };
export type Shape = (x: number, y: number, z: number) => number;
const ofFoot: Shape = (x, y, z) => { const d = all(FEET, Math.abs(x), y, z), low = 0.001 - y, h = Math.max(0.006 - Math.abs(d - low), 0) / 0.006; return Math.max(d, low) + h * h * 0.0015; };
const ofTorso: Shape = (x, y, z) => all(TORSO, Math.abs(x), y, z), ofArm: Shape = (x, y, z) => (y < 0.95 ? 9 : all(ARM, Math.abs(x), y, z)), ofLeg: Shape = (x, y, z) => (y > 1.1 ? 9 : melt(all(LEG, Math.abs(x), y, z), y < 0.3 ? ofFoot(x, y, z) : 9, 0.025));
/** All of the body at rest. */
export const body: Shape = (x, y, z) => melt(melt(ofTorso(x, y, z), ofArm(x, y, z), 0.045), ofLeg(x, y, z), 0.05);
/** Shorts to the knee: they hang from the hips and stand off the thigh. */
const LEGS_OF_SHORTS: Blob[] = [bone([0.1, 0.87, 0.006], [0.117, 0.5, 0.0], 0.096, 0.088, 0.05)];
const shorts: Shape = (x, y, z) => melt(y < 0.74 ? 9 : ofTorso(x, y, z) - 0.009, all(LEGS_OF_SHORTS, Math.abs(x), y, z), 0.05) + 0.0035 * Math.sin(Math.atan2(z, Math.abs(x) - 0.11) * 5 + y * 9) * smooth(0.86, 0.6, y);

/** An open edge: how far a point is beyond it, and the way back. */
interface Cut { over: (x: number, y: number, z: number) => number; n: V3 }
const below = (at: number): Cut => ({ over: (_, y) => at - y, n: [0, 1, 0] }), above = (at: number): Cut => ({ over: (_, y) => y - at, n: [0, -1, 0] }), NAPE: Cut = { over: (x, y, z) => (y - 1.522 - 0.53 * z - 1.2 * Math.max(0, Math.hypot(x, z) - 0.074)) * 0.8836, n: [0, -0.8836, 0.4683] };
const CUFF: Cut = (() => { const d = WRIST.map((v, i) => v - ELBOW[i]), l = Math.hypot(...d), n = d.map((v) => -v / l) as unknown as V3; return { over: (x, y, z) => (x > 0.5 ? -(x - WRIST[0]) * n[0] - (y - WRIST[1]) * n[1] - (z - WRIST[2]) * n[2] - 0.02 : -1), n }; })();
/** The same on a bare arm: there the skin goes on into the hand, and nothing may stand over. */
const BARE: Cut = { over: (x, y, z) => CUFF.over(x, y, z) + 0.001, n: CUFF.n };
interface Net { at: number[]; out: number[]; index: number[] }
/** Draws a skin over a shape: one point in each small cube the surface goes through, pulled onto it, and a square wherever an edge crosses it. Only the half with x above zero; twin() makes the other. */
export async function skin(d: Shape, lo: V3, hi: V3, h: number, keep: (x: number, y: number, z: number) => boolean = () => true, cuts: Cut[] = []): Promise<Net> {
  let since = performance.now(); const rest = async () => { if (performance.now() - since > 7) { await pause(); since = performance.now(); } };
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, f = new Float32Array(nx * ny * nz), id = new Int32Array(f.length).fill(-1);
  const at = (i: number, j: number, k: number) => (i * ny + j) * nz + k, net: Net = { at: [], out: [], index: [] };
  // Far from the surface most of the cubes can be left out.
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++, j & 15 || await rest()) for (let k = 0; k < nz; k++) { const v = d(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h); f[at(i, j, k)] = v; for (let skip = Math.floor((Math.abs(v) * 0.55) / h) - 1; skip > 0 && k + 1 < nz; skip--) f[at(i, j, ++k)] = v; }
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++, j & 15 || await rest()) for (let k = 0; k < nz - 1; k++) {
    let x = 0, y = 0, z = 0, n = 0;
    for (let e = 0; e < 12; e++) {
      const a = e >> 2, p = e & 1, q = (e >> 1) & 1, c = [0, 0, 0]; c[(a + 1) % 3] = p; c[(a + 2) % 3] = q;
      const u = f[at(i + c[0], j + c[1], k + c[2])]; c[a] = 1; const v = f[at(i + c[0], j + c[1], k + c[2])]; if (u < 0 === v < 0) continue;
      c[a] = u / (u - v); x += c[0]; y += c[1]; z += c[2]; n++;
    }
    if (!n) continue;
    const p: [number, number, number] = [lo[0] + (i + x / n) * h, lo[1] + (j + y / n) * h, lo[2] + (k + z / n) * h], g = slope(d, p), under = (b: number, c: number) => f[at(0, j + b, k + c)] < 0, flat = !i && lo[0] <= 0 && (under(0, 0) !== under(0, 1) || under(0, 0) !== under(1, 0) || under(0, 0) !== under(1, 1)); // where both halves meet
    for (let s = 0; s < 2; s++) { const v = d(p[0], p[1], p[2]); for (let a = flat ? 1 : 0; a < 3; a++) p[a] -= clamp(v, -h, h) * g[a]; }
    if (flat) p[0] = 0;
    id[at(i, j, k)] = net.at.length / 3; net.at.push(...p); net.out.push(...slope(d, p, flat));
  }
  for (let i = 0; i < nx - 1; i++, await rest()) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    const s = f[at(i, j, k)] < 0;
    for (let a = 0; a < 3; a++) {
      const e = [i, j, k]; e[a]++; if (f[at(e[0], e[1], e[2])] < 0 === s) continue;
      const b = (a + 1) % 3, c = (a + 2) % 3, q = [i, j, k]; if (!q[b] || !q[c]) continue;
      const v = [0, 1, 2, 3].map((t) => { const r = [...q]; if (t === 1 || t === 2) r[b]--; if (t > 1) r[c]--; return id[at(r[0], r[1], r[2])]; }); if (v.some((t) => t < 0)) continue;
      let [x, y, z] = [0, 0, 0]; for (const t of v) { x += net.at[t * 3] / 4; y += net.at[t * 3 + 1] / 4; z += net.at[t * 3 + 2] / 4; }
      if (!keep(x, y, z)) continue;
      if (cuts.some((c) => v.every((t) => c.over(net.at[t * 3], net.at[t * 3 + 1], net.at[t * 3 + 2]) > 0))) continue;
      const [m, n, o, p] = s ? v : [v[3], v[2], v[1], v[0]]; net.index.push(m, n, o, m, o, p);
    }
  }
  for (const c of cuts) for (let i = 0; i < net.at.length; i += 3) { const o = c.over(net.at[i], net.at[i + 1], net.at[i + 2]); if (o > 0) for (let a = 0; a < 3; a++) net.at[i + a] += c.n[a] * o; }
  return net;
}
function slope(d: Shape, [x, y, z]: readonly number[], flat = false): [number, number, number] {
  const e = 0.0015, a = flat ? 0 : d(x + e, y, z) - d(x - e, y, z), b = d(x, y + e, z) - d(x, y - e, z), c = d(x, y, z + e) - d(x, y, z - e), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l];
}

// ---- which bone moves it

type Weights = Map<string, number>;
const ramp = (w: Weights, y: number, steps: [string, number][], share: number) => { // one bone hands over to the next
  for (let i = 0; i < steps.length; i++) { const [name, at] = steps[i], up = i ? smooth(steps[i - 1][1], at, y) : 1, down = i < steps.length - 1 ? 1 - smooth(at, steps[i + 1][1], y) : 1, k = Math.min(up, down) * share; if (k > 0.004) w.set(name, (w.get(name) ?? 0) + k); }
};
const part = (p: readonly number[], a: V3, b: V3) => { let s = 0, l = 0; for (let i = 0; i < 3; i++) { const d = b[i] - a[i]; s += (p[i] - a[i]) * d; l += d * d; } return s / l; };
function weigh(x: number, y: number, z: number, side: 'R_' | 'L_'): Weights {
  const w: Weights = new Map(), p = [x, y, z], t = ofTorso(x, y, z), arm = smooth(-0.045, 0.06, t - ofArm(x, y, z)) * smooth(0.11, 0.19, x), leg = smooth(-0.05, 0.05, t - ofLeg(x, y, z)) * smooth(0.99, 0.83, y) * smooth(-0.012, 0.03, x + smooth(0.84, 0.78, y));
  const core = (1 - arm) * (1 - leg);
  // Half-way bones keep shoulders and hips round.
  const shoulder = 1 - Math.abs(arm * 2 - 1), hip = 1 - Math.abs(leg * 2 - 1), upper = Math.max(0, arm * 2 - 1), thigh = Math.max(0, leg * 2 - 1);
  const trunk = Math.max(0, 1 - arm * 2) * Math.max(0, 1 - leg * 2), near = core + 1e-9; void near;
  const blade = smooth(0.06, 0.16, x) * smooth(1.33, 1.43, y) * 0.75 * trunk; if (blade > 0.004) w.set(side + 'Clavicle', blade);
  ramp(w, y, [['Pelvis', 0.96], ['Spine', 1.06], ['Spine1', 1.2], ['Spine2', 1.36], ['Neck', 1.56]], trunk - blade);
  if (shoulder > 0.004) w.set(side + 'Shoulder', shoulder * (leg > 0 ? 0 : 1)); if (hip > 0.004) w.set(side + 'Hip', hip);
  if (upper > 0) { const a = part(p, SHOULDER, ELBOW), b = part(p, ELBOW, WRIST), bend = smooth(-0.105, 0.105, (a - 1) * 0.29 + Math.max(0, b) * 0.27); limb(w, upper, bend, side + 'UpperArm', side + 'Elbow', side + 'Forearm', smooth(0.25, 0.9, b), side + 'Twist'); }
  if (thigh > 0) {
    const bend = smooth(0.565, 0.432, y), f = smooth(0.135, 0.07, y); limb(w, thigh * (1 - f), bend, side + 'Thigh', side + 'Knee', side + 'Calf', 0, '');
    if (f > 0.004) { const [, , ahead] = inFoot(x, y, z), toe = smooth(0.122, 0.152, ahead); w.set(side + 'Foot', thigh * f * (1 - toe)); if (toe > 0.004) w.set(side + 'Toe0', thigh * f * toe); }
  }
  return w;
}
const inFoot = (x: number, y: number, z: number): V3 => { const a = x - 0.117, b = z - 0.0145; return [a * Math.cos(SPLAY) + b * Math.sin(SPLAY), y, a * Math.sin(SPLAY) - b * Math.cos(SPLAY)]; };
function limb(w: Weights, share: number, bend: number, a: string, half: string, b: string, turn: number, twist: string) {
  const mid = 1 - Math.abs(bend * 2 - 1), far = Math.max(0, bend * 2 - 1);
  w.set(a, Math.max(0, 1 - bend * 2) * share); w.set(half, mid * share); w.set(b, far * (1 - turn) * share); if (turn > 0) w.set(twist, far * turn * share);
}

// ---- all of it in one skin

/** Everything the card gets, one point after the other. */
class Hide {
  at: number[] = []; out: number[] = []; pic: number[] = []; joint: number[] = []; weight: number[] = []; part: number[] = []; index: number[] = [];
  constructor(private id: Map<string, number>) {}
  get count() { return this.part.length; }
  point(p: ArrayLike<number>, n: ArrayLike<number>, w: Weights, part: number, u = 0, v = 0) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1; this.at.push(p[0], p[1], p[2]); this.out.push(n[0] / l, n[1] / l, n[2] / l); this.pic.push(u, v); this.part.push(part);
    const top = [...w].filter(([, k]) => k > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, [, k]) => s + k, 0) || 1;
    for (let i = 0; i < 4; i++) { this.joint.push(top[i] ? this.id.get(top[i][0])! : 0); this.weight.push(top[i] ? top[i][1] / sum : 0); }
  }
  /** Both halves of a net. */
  twin(net: Net, part: number) {
    for (const side of [1, -1] as const) {
      const base = this.count, [a, b] = side > 0 ? [1, 2] : [2, 1];
      for (let i = 0; i < net.at.length; i += 3) { const [x, y, z] = [net.at[i], net.at[i + 1], net.at[i + 2]], w = weigh(x, y, z, side > 0 ? 'R_' : 'L_'); if (x === 0) for (const [k, v] of [...w]) if (/^[RL]_/.test(k)) { w.set(k, v / 2); w.set((k[0] === 'R' ? 'L' : 'R') + k.slice(1), v / 2); } this.point([x * side, y, z], [net.out[i] * side, net.out[i + 1], net.out[i + 2]], w, part); }
      for (let i = 0; i < net.index.length; i += 3) this.index.push(base + net.index[i], base + net.index[i + a], base + net.index[i + b]);
    }
  }
  /** A grid of points, n to a row. */
  rows(points: { p: V3; n: V3; w: Weights; u?: number; v?: number }[], n: number, part: number) {
    const base = this.count, [a, b, c] = [points[0].p, points[1].p, points[n].p], u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), N = points[0].n;
    for (const q of points) this.point(q.p, q.n, q.w, part, q.u, q.v);
    // Whichever way the rows were laid, the front looks out.
    const out = (u[1] * v[2] - u[2] * v[1]) * N[0] + (u[2] * v[0] - u[0] * v[2]) * N[1] + (u[0] * v[1] - u[1] * v[0]) * N[2] > 0, x = out ? 1 : n, y = out ? n : 1;
    for (let i = 0; i + n < points.length; i++) if ((i + 1) % n) this.index.push(base + i, base + i + x, base + i + y, base + i + x, base + i + n + 1, base + i + y);
  }
  done() {
    // Points nobody draws are not worth sending.
    const to = new Int32Array(this.count).fill(-1), from: number[] = []; for (const i of this.index) if (to[i] < 0) { to[i] = from.length; from.push(i); }
    const pick = (a: number[], n: number) => { const r = new Float32Array(from.length * n); from.forEach((f, i) => { for (let k = 0; k < n; k++) r[i * n + k] = a[f * n + k]; }); return r; }, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pick(this.at, 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(pick(this.out, 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(pick(this.pic, 2), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(Uint8Array.from(pick(this.joint, 4)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(pick(this.weight, 4), 4)); g.setAttribute('part', new THREE.BufferAttribute(pick(this.part, 1), 1));
    g.setIndex(this.index.map((i) => to[i])); return g;
  }
}
const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));

/** Undresses the scan and puts a surfer's body under its head. */
export async function dress(person: Person, map: THREE.Texture, warm: boolean) {
  const old = person.mesh.geometry, names = [...person['id'].keys()], hide = new Hide(person['id']), P = old.attributes.position, N = old.attributes.normal, U = old.attributes.uv, J = old.attributes.skinIndex, W = old.attributes.skinWeight, K = old.attributes.part, moved = new Map<number, number>();
  for (let t = 0; t < old.index!.count; t += 3) {
    const k = K.getX(old.index!.getX(t)); if (k !== SKIN && k !== HAND) continue;
    for (let c = 0; c < 3; c++) {
      const i = old.index!.getX(t + c); let to = moved.get(i);
      if (to === undefined) {
        const w: Weights = new Map(); for (let b = 0; b < 4; b++) { const s = W.getComponent(i, b); if (s > 0) w.set(names[J.getComponent(i, b)], s); }
        let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        // The helmet had pressed the hair flat; what stuck out below its rim goes back to the head.
        if (k === SKIN && y > 1.665) { const a = Math.abs(x); if (a > 0.083 && z > -0.055) x = Math.sign(x) * (0.083 + (a - 0.083) * 0.3); if (z > 0.075) z = 0.075 + (z - 0.075) * 0.5; }
        const n: [number, number, number] = [N.getX(i), N.getY(i), N.getZ(i)];
        if (k === HAND) { // the wrist of the scan is not quite as thick as the arm: its edge is laid onto the arm, or in under the cuff, and moves with it
          const sg = Math.sign(x), e = warm ? smooth(0.022, -0.012, CUFF.over(x * sg, y, z)) : smooth(0.032, 0.005, CUFF.over(x * sg, y, z)); if (e > 0) { const p = [x * sg, y, z], g = slope(body, p), d = clamp(body(p[0], p[1], p[2]), -0.02, 0.02) + (warm ? -0.0004 : 0.0012); x -= sg * g[0] * d * e; y -= g[1] * d * e; z -= g[2] * d * e; n[0] += (g[0] * sg - n[0]) * e; n[1] += (g[1] - n[1]) * e; n[2] += (g[2] - n[2]) * e; for (const [b, s] of w) w.set(b, s * (1 - e)); for (const [b, s] of weigh(p[0], p[1], p[2], sg > 0 ? 'R_' : 'L_')) w.set(b, (w.get(b) ?? 0) + s * e); }
        }
        to = hide.count; moved.set(i, to); hide.point([x, y, z], n, w, k, U.getX(i), U.getY(i));
      }
      hide.index.push(to);
    }
  }
  await pause();
  // Under the shorts there is nothing to see, and nothing that could come through them.
  // The top hangs loosely over the shorts, and a bare arm ends a little below the skin of the hand that goes on from there.
  const thick: Shape = (x, y, z) => body(x, y, z) - (!warm ? 0.0025 : x > 0.4 ? -0.0016 * smooth(-0.012, 0.006, BARE.over(x, y, z)) : 0.019 * smooth(1.07, 0.975, y) * smooth(0.78, 0.84, y)), h = small() ? 0.0175 : 0.0125, hem: Cut = { over: (x, y) => (x < 0.3 && y > 0.75 ? 0.915 - y : -1), n: [0, 1, 0] };
  hide.twin(await skin(thick, [0, 0.07, -0.16], [0.63, 1.575, 0.17], h, (x, y) => !(warm && x < 0.3 && y > 0.6 && y < 0.88), [...(warm ? [BARE, hem] : [CUFF]), NAPE, below(warm ? 0.09 : 0.104)]), BODY); await pause();
  hide.twin(await skin(body, [0.03, -0.006, -0.2], [0.21, 0.12, 0.09], 0.0072), FOOT); await pause();
  if (warm) { hide.twin(await skin(shorts, [0, 0.49, -0.16], [0.26, 1.03, 0.17], h, undefined, [below(0.512), above(1.0)]), SHORTS); await pause(); }
  collar(hide); locks(hide); await soak(pause); const g = hide.done(); old.dispose();
  (person.mesh.material as THREE.Material).dispose(); person.mesh.geometry = g; person.mesh.material = suit(map, warm);
  return g;
}
/** The edge at the neck covers where the head ends. */
function collar(hide: Hide) {
  const n = 37, points: { p: V3; n: V3; w: Weights }[] = [];
  // At the sides it has to climb over the muscle between neck and shoulder.
  const over = Array.from({ length: n }, (_, i) => { const a = (i / (n - 1)) * Math.PI * 2, x = Math.sin(a) * 0.0895, z = -Math.cos(a) * 0.0735, y0 = 1.512 + 0.53 * z; let y = 1.6; while (y > y0 && body(x, y, z) > 0) y -= 0.002; return Math.max(0, y - y0) + 0.002; });
  for (let k = 0; k < 4; k++) { const was = [...over]; for (let i = 0; i < n; i++) over[i] = Math.max(was[i], (was[(i + n - 2) % (n - 1)] + was[i] * 2 + was[(i + 1) % (n - 1)]) / 4); }
  // Below it moves like the cloth it sits on, above with the neck.
  for (const [h, x, z, lean, up] of [[-0.03, 0.108, 0.088, 0.4, 0], [-0.012, 0.0975, 0.08, 0.5, 0], [0.002, 0.0885, 0.073, 0.6, 0.1], [0.013, 0.083, 0.069, 0.8, 0.2], [0.022, 0.078, 0.066, 0.95, 0.3], [0.0245, 0.0755, 0.0635, 0, 0.3], [0.02, 0.0725, 0.0605, -1, 0.3]]) for (let i = 0; i < n; i++) {
    const a = (i / (n - 1)) * Math.PI * 2, px = Math.sin(a) * x, pz = -Math.cos(a) * z * (Math.cos(a) > 0 ? 1.05 : 1), y = 1.512 + 0.53 * pz + h + over[i], w: Weights = new Map(); for (const [k, v] of weigh(Math.abs(px), y - 0.01, pz, px > 0 ? 'R_' : 'L_')) w.set(k, v * (1 - up)); w.set('Neck', (w.get('Neck') ?? 0) + up);
    points.push({ p: [px, y, pz], n: [Math.sin(a) * (lean || 0.1), lean ? 0.25 : 1, -Math.cos(a) * (lean || 0.1)], w });
  }
  hide.rows(points, n, BODY);
}
/** Wet hair: tufts that lie back over the painted ones, some that hang down the neck, and a few that have fallen over the forehead. */
function locks(hide: Hide) {
  const w: Weights = new Map([['Head', 1]]), c: V3 = [0, 1.725, -0.02];
  const lie = small() ? 110 : 230, nape = lie + (small() ? 18 : 34), most = nape + (small() ? 8 : 13);
  for (let j = 0; j < most; j++) {
    const neck = j >= lie && j < nape, brow = j >= nape, a = neck ? Math.PI * (1 + 0.5 * (hash(j, 3) * 2 - 1)) : brow ? (hash(j, 3) * 2 - 1) * 0.75 + 0.12 : (hash(j, 3) * 2 - 1) * Math.PI, e = neck ? -0.05 + 0.45 * hash(j, 5) : brow ? 0.72 + 0.25 * hash(j, 5) : 0.02 + 1.35 * hash(j, 5) ** 0.8 * (Math.cos(a) > 0.4 ? 0.8 : 1), long = brow ? 0.05 + 0.032 * hash(j, 7) : 0.045 + 0.04 * hash(j, 7), wide = brow ? 0.0035 + 0.0035 * hash(j, 9) : 0.0045 + 0.0065 * hash(j, 9), rows: { p: V3; n: V3; w: Weights; u: number; v: number }[] = [], turn = (hash(j, 11) - 0.5) * 0.7, grain = hash(j, 17);
    let x = Math.sin(a) * Math.cos(e), y = Math.sin(e), z = -Math.cos(a) * Math.cos(e); if (!neck && y < 0.3 && z < -0.35) continue;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5, r = 1 / Math.hypot(x / 0.089, y / 0.1, z / (z > 0 ? 0.113 : 0.117)), lift = neck ? 0.005 - 0.004 * t + 0.008 * t * hash(j, 15) : brow ? 0.008 * (1 - t) + 0.0025 + 0.004 * Math.sin(t * 3) * hash(j, 13) : 0.004 + 0.011 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.6) * (0.6 + 0.7 * hash(j, 13)) + 0.006 * t * hash(j, 15);
      // It runs back and, at the sides, down.
      const fx = neck ? turn * 0.5 - x * 0.2 : brow ? turn * 1.6 + 0.35 : turn * 0.6 + x * 0.25, fy = neck ? -1 : brow ? -0.9 : -0.15 - 0.5 * Math.max(0, z), fz = neck ? 0.1 : brow ? -0.7 : 1 - 0.9 * Math.max(0, z), dot = fx * x + fy * y + fz * z, l = Math.hypot(fx - dot * x, fy - dot * y, fz - dot * z) || 1, d: V3 = [(fx - dot * x) / l, (fy - dot * y) / l, (fz - dot * z) / l];
      const s: V3 = [d[1] * z - d[2] * y, d[2] * x - d[0] * z, d[0] * y - d[1] * x], half = wide * (1 - t ** 3) * (0.55 + 0.45 * Math.min(1, t * 4));
      for (const [o, up] of [[1, -0.5], [0.45, 0.6], [-0.45, 0.6], [-1, -0.5]]) { const q = r + lift + up * 0.0042 * (1 - t); rows.push({ p: [c[0] + x * q + s[0] * half * o, c[1] + y * q + s[1] * half * o, c[2] + z * q + s[2] * half * o], n: [x + s[0] * o * 0.7, y + s[1] * o * 0.7, z + s[2] * o * 0.7], w, u: grain + o * wide * 2.4, v: grain * 7 + t * long * 3.2 }); }
      const go = long / 5 / r; x += d[0] * go; y += d[1] * go; z += d[2] * go; const n = Math.hypot(x, y, z); x /= n; y /= n; z /= n;
    }
    hide.rows(rows, 4, LOCK);
  }
}

// ---- what it looks like

const PARTS = /* glsl */ `
const vec3 A_ = vec3(.21, 1.428, .025), E_ = vec3(.416, 1.23, .019), W_ = vec3(.5876, 1.0456, -.081);
/** How far along the upper arm and then, from 1 to 2, along the forearm. */
float arm_(vec3 p) { p.x = abs(p.x); vec3 u = E_ - A_, f = W_ - E_; float a = dot(p - A_, u) / dot(u, u), b = dot(p - E_, f) / dot(f, f); return b > 0. ? 1. + b : min(a, 1.); }
/** Cloth and rubber gather where the body bends. Across the back and the belly, and in the armpits. */
vec2 gather_(vec3 p, float ax, float arm, bool limb) {
  if (limb) return vec2(.25 + exp(-pow((arm - 1.) * 4., 2.)) + .8 * smoothstep(.35, .05, arm), 0.);
  float waist = smoothstep(1.3, 1.08, p.y) * (1. + .5 * smoothstep(1.03, .95, p.y)), pit = exp(-pow((ax - .15) * 11., 2.) - pow((p.y - 1.31) * 8., 2.)); return vec2(.16 + .22 * smoothstep(1.2, 1.3, p.y) * smoothstep(1.52, 1.4, p.y) + .75 * waist + .5 * exp(-pow((p.y - .5) * 12., 2.)) + .5 * exp(-pow((p.y - .89) * 11., 2.)) + .5 * exp(-pow((p.y - .13) * 22., 2.)), smoothstep(.02, .1, ax) * (.2 * smoothstep(1.05, 1.25, p.y) + pit));
}
/** On the foot: to the outer side and to the toes. */
vec2 foot_(vec3 p) { vec2 d = vec2(abs(p.x) - .117, p.z - .0145); return vec2(d.x * .969 + d.y * .247, d.x * .247 - d.y * .969); }
const vec3 TOES[5] = vec3[5](vec3(-.03, .19, .0115), vec3(-.0095, .193, .0078), vec3(.008, .185, .0073), vec3(.0235, .173, .0069), vec3(.037, .157, .0067));`;
/** Skin and hair of the scan, neoprene or a thin top with shorts. All of it has just been under water. */
type Ink = [number, number, number];
/** What he wears if nobody says anything, in light and not as on a screen. Wetsuit: body, yoke, stripe down the side. Top: body, sleeves, band across the chest, and then the shorts: cloth, band, wedge. */
const COLD: Ink[] = [[0.0125, 0.014, 0.0165], [0.02, 0.07, 0.088], [0.052, 0.06, 0.068], [0, 0, 0], [0, 0, 0], [0, 0, 0]], WARM: Ink[] = [[0.56, 0.55, 0.5], [0.018, 0.06, 0.085], [0.62, 0.145, 0.035], [0.02, 0.038, 0.07], [0.5, 0.47, 0.4], [0.55, 0.125, 0.03]];
const ink = new THREE.Color(), light = (c: number) => { ink.set(c); return 0.3 * ink.r + 0.59 * ink.g + 0.11 * ink.b; };
/** Other colours: of the suit or top, the shoulders or sleeves, and the stripe; null is what he came in. Only numbers change, so nothing has to be made ready. */
export function wear(person: Person, colours: readonly [number, number, number] | null) {
  const { inks, warm } = (person.mesh.material as THREE.Material).userData as { inks: { uWear: { value: THREE.Vector3[] } }; warm: boolean }, to = inks.uWear.value; if (!colours) { (warm ? WARM : COLD).forEach((c, i) => to[i].set(...c)); return; }
  // The shorts go with the top: the darkest of the three is the cloth, the lightest the band.
  const [dark, mid, pale] = [...colours].sort((a, b) => light(a) - light(b)); [...colours, dark, pale, mid].forEach((c, i) => { ink.set(c); to[i].set(ink.r, ink.g, ink.b); });
}
/** How hard the jet on his back burns, for its light on the legs. */
export function warmed(person: Person, power: number) { const { inks } = (person.mesh.material as THREE.Material).userData; if (inks) inks.uBurn.value = power; }

function suit(map: THREE.Texture, warm: boolean) {
  const inks = { uWear: { value: (warm ? WARM : COLD).map((c) => new THREE.Vector3(...c)) }, uBurn: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, envMapIntensity: 0.5 }); m.userData = { inks, warm };
  const cold = /* glsl */ `
      // Neoprene: black, with the yoke in one colour and a wedge down each side in another. The seams are glued, flat and a little lighter.
      float yoke = limb ? -.05 : 1.318 + .1 * smoothstep(.0, .2, ax) - p.y, side = limb ? 1. : max(abs(p.z + .004 - .02 * sin(p.y * 7.)) - .021 - .05 * smoothstep(1.02, 1.3, p.y) * step(.9, p.y) - .012 * smoothstep(.95, .6, p.y), max(p.y - 1.36, .14 - p.y)); side = max(side, .088 - ax);
      if (limb) yoke = arm - 1.52; float cut = min(min(abs(yoke) * (limb ? .27 : 1.), abs(side)), 9.), e = fwidth(yoke) + 1e-5, f = fwidth(side) + 1e-5;
      c = uWear[0]; c = mix(c, uWear[2], smoothstep(f, -f, side)); c = mix(c, uWear[1], smoothstep(e, -e, yoke));
      float zip = max(ax - .0035, abs(p.y - 1.27) - .21); if (p.z > 0. && !limb) { float g = fwidth(ax) + 1e-5; c = mix(c, vec3(.05) * (.6 + .6 * step(.5, fract(p.y * 260.))), smoothstep(g, -g, zip) * fine); cut = min(cut, abs(ax - .016) + step(1.48, p.y) + step(p.y, 1.06)); }
      float s = fwidth(cut) + 1e-5; seam = smoothstep(.0022 + s, .0022, cut) * min(1., .004 / s); c = mix(c, c * 1.6 + .012, seam * .8); slope_ += vec2(dFdx(seam), dFdy(seam)) * .0005;
      vec2 much = gather_(p, ax, arm, limb); float high = crease_(s_, TURN_(1., 0.), .27, .0042 * much.x, slope_) * much.x; if (much.y > .02) high += crease_(s_, TURN_(.82, .57 * sg), .3, .004 * much.y, slope_) * much.y;
      c *= .8 + .35 * min(high, 1.); if (near_ > 0.) grain_(s_, .03, .00005 * near_, slope_); sRough = .3; film = .9; rubber = 1.;`;
  const hot = /* glsl */ `
      // A thin top with short sleeves, and below it bare skin.
      float hem = limb ? (arm - .6) * .28 : .0 - 1.; if (hem > 0. || p.y < .7) { bare = true; c = TAN * (1. - .5 * exp(-max(hem, 0.) * 170.) * step(0., hem)); }
      else {
        float band = limb ? -1. : abs(p.y - 1.235 - .22 * ax) - .034, g = fwidth(p.y) + 1e-5, sleeve = limb ? -1. : .165 - ax + (p.y - 1.42) * (p.y > 1.42 ? .32 : -.3); if (p.y < 1.2) sleeve = 1.;
        c = uWear[0]; c = mix(c, uWear[2], smoothstep(g, -g, band)); c = mix(c, uWear[1], smoothstep(g, -g, sleeve));
        // Two rows of thread along each seam, and a hem that is folded over once.
        float cut = min(abs(sleeve), limb ? min(abs(hem + .014), abs(hem + .003)) : min(min(abs(p.y - .929), abs(p.y - .935)), p.z > -.02 ? min(abs(p.y - 1.437 + .3 * ax), ax > .05 ? abs(p.z - .03 + .1 * (p.y - 1.2)) + step(1.3, p.y) : 9.) : 9.)), s = fwidth(cut) + 1e-5; seam = smoothstep(.0014 + s, .0014, cut) * min(1., .003 / s); slope_ -= vec2(dFdx(seam), dFdy(seam)) * .0008 * (1. - smoothstep(.0004, .0011, s));
        vec2 much = gather_(p, ax, arm, limb); float high = crease_(s_, TURN_(1., 0.), .31, .0062 * much.x, slope_) * much.x; if (much.y > .02) high += crease_(s_, TURN_(.77, .64 * sg), .34, .0062 * much.y, slope_) * much.y; high = min(high, 1.);
        // It clings, and where it does the skin shows through. In the creases there is air and water below it.
        float cling = grain_(s_, .62, 0., slope_); c = mix(c, c * mix(TAN, vec3(grey(TAN)), .25) * 3., (.2 + .42 * smoothstep(.42, .7, cling)) * (1. - smoothstep(.04, .4, high))); c *= (1. - .35 * seam) * (.8 + .28 * smoothstep(0., .6, high)); if (near_ > 0.) grain_(s_, .022, .00004 * near_, slope_); sRough = .36; film = .55;
      }`;
  return patch(m, 'surfer' + (warm ? ' warm' : ''), ['attribute float part; varying float vPart; varying vec3 vAt, vOut; varying vec2 vPic;', 'vPart = part; vAt = position; vOut = normal; vPic = uv;'],
    [`varying float vPart; varying vec3 vAt, vOut; varying vec2 vPic; uniform sampler2D uPic; uniform vec3 uWear[6]; uniform float uBurn;
    const vec3 TAN = vec3(.3, .132, .062); ${WET} ${PARTS}`, /* glsl */ `
    float part = floor(vPart + .5), sRough = .5, sMetal = 0., film = 0., bump = 0., seam = 0., eye = 0., rubber = 0., hair_ = 0., away = length(vViewPosition), px = min(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), fine = 1. - smoothstep(2., 9., away), near_ = 1. - smoothstep(.0006, .002, px), arm = arm_(vAt), ax = abs(vAt.x), sg = sign(vAt.x);
    vec3 sGlow = vec3(0.), c, p = vAt; bool bare = false, limb = part == 20. && p.y > .96 && ax > .17 && arm > .03 && (arm >= 1. || length(vec3(ax, p.yz) - mix(A_, E_, arm)) < .088); vec2 slope_ = vec2(0.), dx = dFdx(vPic), dy = dFdy(vPic);
    Sides s_ = sides_(p, normalize(vOut), limb ? vec3(.693 * sg, .721, 0.) : vec3(1., 0., 0.), limb ? vec3(.721 * sg, -.693, 0.) : vec3(0., 1., 0.), vec3(0., 0., 1.));
    float whose = part > 6. ? 1. : part == 5. ? 1. - smoothstep(2.03, 2.19, arm) : 0.; // the hand begins in the colour of the arm
    if (part < 6.) { c = mix(texture2D(uPic, vPic).rgb, TAN, whose); bare = true; if (part == 3. && (p.y > 1.65 && grey(c) < .035 || p.z > .035 && p.y > 1.64 && grey(c) < .09)) { bare = false; c *= .8; sRough = .34; film = .3; float a = textureGrad(uFold, s_.a * vec2(5.3, 1.1), s_.ax * vec2(5.3, 1.1), s_.ay * vec2(5.3, 1.1)).a, b = textureGrad(uFold, s_.b * vec2(5.3, 1.1), s_.bx * vec2(5.3, 1.1), s_.by * vec2(5.3, 1.1)).a; a = a * s_.wa + b * s_.wb; slope_ += vec2(dFdx(a), dFdy(a)) * .0014; c *= .35 + .95 * a; }
      // In the scan the eyes are pale, with lamps painted into them. Here they are drawn: dark, in the shade of the lid, and wet.
      if (part == 3. && p.z < -.05) {
        vec2 q = vec2(ax - .0336, p.y - 1.685); float r = length(q), e = max(fwidth(r), 1e-4), lid = .0047 * (1. - q.x * q.x / 1.5e-4) - abs(q.y); eye = smoothstep(-e, e, lid);
        vec3 ball = mix(vec3(.3, .255, .23), vec3(.3, .17, .14), smoothstep(.006, .0125, abs(q.x)) * .6), iris = vec3(.085, .036, .014) * (.55 + .75 * smoothstep(.003, -.005, q.y)) * (1. - .7 * smoothstep(.0045, .0062, r));
        ball = mix(ball, mix(vec3(.004), iris, smoothstep(-e, e, r - .0024)), smoothstep(e, -e, r - .0063)) * (.35 + .65 * smoothstep(.0045, .0005, q.y)); c = mix(c, ball, eye); } }
    else if (part == 22.) {
      c = TAN; bare = true; vec2 f = foot_(p); float sole = smoothstep(.012, .002, p.y); c = mix(c, vec3(.44, .22, .135), sole * .8);
      if (f.y > .12) for (int i = 0; i < 5; i++) { vec2 d = f - TOES[i].xy; float r = TOES[i].z, e = length((d + vec2(0., .001)) / vec2(.74, .82) / r) - 1., w = fwidth(e) + 1e-4;
        if (vOut.y > .25) { float nail = smoothstep(w, -w, e); c = mix(c, vec3(.47, .27, .19), nail * .8); c *= 1. - .3 * smoothstep(w + .16, 0., abs(e)) * smoothstep(.02, .0, px); }
        if (i < 4) c *= 1. - .5 * smoothstep(.0022, .0004, abs(f.x - .5 * (TOES[i].x + TOES[i].z + TOES[i + 1].x - TOES[i + 1].z))) * smoothstep(.13, .15, f.y); }
    }
    else if (part == 23.) {
      float a = texture(uFold, vPic).a, b = texture(uFold, vPic + vec2(.006, 0.)).a; slope_ += (b - a) / .006 * vec2(dx.x, dy.x) * .0015;
      c = mix(vec3(.011, .0068, .0042), vec3(.1, .05, .02), smoothstep(.45, .95, a) * smoothstep(1.7, 1.83, p.y) * .4) * (.45 + .8 * a); sRough = .3; film = .45 * smoothstep(.3, .75, a); hair_ = .35 + a; }
    else if (part == 21.) {
      float angle = atan(p.z, ax - .11), band = abs(p.y - .6 - .03 * p.z) - .028, g = fwidth(p.y) + 1e-5, wedge = abs(p.z + .01) - .03 - (1. - p.y) * .05; wedge = max(wedge, .118 - ax); float e = fwidth(wedge) + 1e-5;
      c = uWear[3]; c = mix(c, uWear[4], smoothstep(g, -g, band)); c = mix(c, uWear[5], smoothstep(e, -e, max(wedge, -band - .0)));
      float cut = min(min(abs(p.y - .53), abs(p.y - .523)), min(abs(p.y - .965), abs(wedge))), s = fwidth(cut) + 1e-5; seam = smoothstep(.0013 + s, .0013, cut) * min(1., .003 / s); slope_ -= vec2(dFdx(seam), dFdy(seam)) * .0009 * (1. - smoothstep(.0004, .0011, s));
      float hip = exp(-pow((p.y - .87) * 10., 2.)), high = crease_(s_, TURN_(.64, .77 * sg), .3, .0085 * (.45 + .6 * hip), slope_) + .5 * crease_(s_, TURN_(.94, -.34 * sg), .19, .0035, slope_);
      c *= (1. - .35 * seam) * (.66 + .5 * smoothstep(0., .8, high)); if (near_ > 0.) grain_(s_, .02, .00005 * near_, slope_); sRough = .42; film = .4; }
    else { ${warm ? hot : cold} }
    if (bare) {
      // Skin: redder where there is a joint right below it, never of one colour, and with a film of water on it that runs off in threads.
      float tone = grain_(s_, .24, 0., slope_), joint = limb ? exp(-pow((arm - 1.02) * 7., 2.)) * step(0., p.z) : part == 20. ? exp(-pow((p.y - .495) * 17., 2.)) * step(p.z, 0.) : 0.; c *= mix(.94 + .12 * tone, .82 + .32 * tone, whose); if (part > 6.) { c *= mix(vec3(1.), vec3(1.14, .88, .84), joint); float hair = textureGrad(uFold, s_.a * vec2(7., 2.3), s_.ax * vec2(7., 2.3), s_.ay * vec2(7., 2.3)).a; c *= 1. - .22 * smoothstep(.55, .8, hair) * (limb ? smoothstep(1.05, 1.3, arm) : smoothstep(.14, .2, p.y)); crease_(s_, TURN_(0., 1.), .44, .0017, slope_); }
      float thread = textureGrad(uFold, s_.a * vec2(2.3, .5) + vec2(0., uTime * .21), s_.ax * vec2(2.3, .5), s_.ay * vec2(2.3, .5)).a; thread = smoothstep(.7, .8, thread) * step(6., part) * step(part, 21.); if (near_ > 0.) grain_(s_, .055, .00016 * near_, slope_);
      slope_ += vec2(dFdx(thread), dFdy(thread)) * .0007 * (1. - smoothstep(.0003, .0009, px)); sRough = mix(.24 + .2 * tone, .12, thread); film = .5 + .4 * thread; bump = part > 6. ? 0. : .0012 * (1. - eye); if (eye > 0.) { slope_ *= 1. - eye; sRough = mix(sRough, .1, eye); film = mix(film, 1., eye); } }
    // Drops that still stand on it.
    { bool front = s_.wa > .5; float bead = part == 23. || eye > 0. ? 0. : drops_(front ? s_.a : s_.b + 3.1, front ? s_.ax : s_.bx, front ? s_.ay : s_.by, 105., bare ? .4 : .3, slope_); sRough = mix(sRough, .08, bead); film = max(film, bead); c *= 1. - .12 * bead; }
    // Below the chin and on the neck there is no sky to be seen, only himself.
    if (part < 5.) { float under = max(smoothstep(1.645, 1.59, p.y) * smoothstep(.2, -.15, vOut.y), smoothstep(1.565, 1.52, p.y)); film *= 1. - .95 * under; sRough = mix(sRough, .75, under); }
    diffuseColor = vec4(c, 1.);`, /* glsl */ `
    if (!gl_FrontFacing) { normal = -normal; diffuseColor.rgb *= .35; film = 0.; }
    if (bump > 0. && away < 14.) { float h = sqrt(grey(texture2D(uPic, vPic).rgb)); slope_ += vec2(sqrt(grey(texture2D(uPic, vPic + dx).rgb)) - h, sqrt(grey(texture2D(uPic, vPic + dy).rgb)) - h) * bump * (1. - smoothstep(6., 14., away)); }
    normal = bent_(normal, -vViewPosition, slope_);
    { vec3 vw = normalize(vViewPosition), nw = (vec4(normal, 0.) * viewMatrix).xyz, rw = normalize((vec4(reflect(-vw, normal), 0.) * viewMatrix).xyz); float nv = max(dot(vw, normal), 0.);
      // The sky and the water in the film of water on him, and the light that comes up from the sea. Black rubber throws back next to nothing of its own colour, but it has a dull shine to all sides: cool from above, green from below.
      if (hair_ > 0.) { // Wet hair shines like a bundle of wires: a band across the strands where they lie right between the sun and the eye, broken up by each of them.
        vec3 run = normalize(dFdx(vViewPosition) * dy.x - dFdy(vViewPosition) * dx.x + 1e-9), sun = (viewMatrix * vec4(uSun, 0.)).xyz, h = normalize(vw + sun); run = normalize(run + normal * (hair_ - .85) * .5); float k = dot(run, h); k = 1. - k * k;
        sGlow += uSunColour * (.05 * pow(k, 40.) + .012 * pow(k, 8.)) * hair_ * smoothstep(-.1, .45, dot(normal, sun)) * smoothstep(.0, .06, uSun.y) * smoothstep(.6, 1., uShelter.g); }
      if (rubber > 0.) sGlow += rubber * mix(sea_() * 1.6, uTop, smoothstep(-.35, .7, dot(nw, uLevel))) * (.012 + .07 * pow(1. - nv, 3.));
      sGlow += shine_(rw, 1. + sRough * 5.) * film * film_(nv) + diffuseColor.rgb * sea_() * (max(.3 - .6 * dot(nw, uLevel), 0.) + 2.4 * (1. - uShelter.g)); } // and in the tube it comes from all sides
    // The light of the jet on the back of the legs.
    if (uBurn > .01) sGlow += diffuseColor.rgb * vec3(1., .62, .36) * uBurn * mix(2.2, .8, uNight) * smoothstep(1.16, .95, vAt.y) * smoothstep(-.1, .75, vAt.y) * smoothstep(-.05, .07, vAt.z);`],
    (s) => lights(s).replace('#include <opaque_fragment>', `if (bare) outgoingLight += diffuseColor.rgb * vec3(.055, .012, .006) * max(0., 1. - abs(dot(normal, normalize(vViewPosition)))) * grey(outgoingLight) * 6.;\n    outgoingLight *= mix(vec3(1.), uShelter, .7); // under the lip there is less light, and it is green\n#include <opaque_fragment>`),
    { uPic: { value: map }, ...READABLE, ...inks, ...DAMP });
}
