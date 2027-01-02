import * as THREE from 'three';
import type { Frame } from './frame';
import type { Spot, Surfer, Wave } from './types';

// Where the board is in the world and how it lies there. The figure, the camera, the spray and the sound all ask here,
// so that none of them has to know about lefts and rights.

export interface Place {
  /** The middle of the board on the water. */ at: THREE.Vector3;
  /** Out of the water, where the nose points, and to the right of it, all of length 1. */ up: THREE.Vector3; ahead: THREE.Vector3; right: THREE.Vector3;
  /** All of it as a turn, for a model that looks along -z with y up. Lean is in it. */ turn: THREE.Quaternion;
}
export const somewhere = (): Place => ({ at: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), ahead: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0), turn: new THREE.Quaternion() });

const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 }, along = new THREE.Vector3(), rise = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), back = new THREE.Vector3();
/** A direction in the break frame as one in the world. */
export const turned = (f: Frame, u: number, n: number, y: number, out: THREE.Vector3) => out.set(u * f.ux + n * f.nx, y, u * f.uz + n * f.nz);

/** How far the board tips at full lean, in radians. */
const TIP = 0.95;
export function placeOf(s: Surfer, wave: Wave | null, f: Frame, out: Place): Place {
  const [x, z] = f.world(s.u, s.n); out.at.set(x, f.sea + s.y, z);
  if (wave && s.mode !== 'out') wave.at(s.u, Math.min(Math.max(s.s, -1), 2), spot); else Object.assign(spot, { nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 });
  turned(f, spot.nu, spot.nn, spot.ny, out.up).normalize(); turned(f, 0, spot.tn, spot.ty, rise); turned(f, 1, 0, 0, along);
  if (s.mode === 'air') out.up.lerp(Y, 0.55).normalize();
  // Sitting and lying on the water one faces the shore; standing, where the heading says.
  out.ahead.copy(along).multiplyScalar(Math.cos(s.heading)).addScaledVector(rise, Math.sin(s.heading));
  out.ahead.addScaledVector(out.up, -out.ahead.dot(out.up)).normalize();
  if (s.mode === 'air') out.ahead.applyQuaternion(q.setFromAxisAngle(out.up, THREE.MathUtils.degToRad(s.spin) * f.hand * -1));
  out.right.crossVectors(out.ahead, out.up).normalize();
  // Turning up the face is a turn to the right on a right, to the left on a left.
  out.turn.setFromAxisAngle(out.ahead, s.lean * TIP * f.hand); if (s.mode === 'air' && s.flip) out.turn.premultiply(q.setFromAxisAngle(out.right, THREE.MathUtils.degToRad(s.flip)));
  m.makeBasis(out.right, out.up, back.copy(out.ahead).negate()); out.turn.multiply(q.setFromRotationMatrix(m));
  return out;
}
