import { expect, it } from 'vitest';
import * as THREE from 'three';
import { originAt } from '../src/shared/geo';
import { Frame } from '../src/surf/frame';
import { placeOf, somewhere } from '../src/surf/place';
import type { Spot, Surfer, Wave } from '../src/surf/types';

const origin = originAt(0, 0), frame = (side: 'left' | 'right') => new Frame({ lat: 0, lon: 0, bearing: 0, side }, origin);
// A plain slope of 45 degrees that climbs away from the shore.
const slope = { at: (_: number, __: number, out: Spot) => Object.assign(out, { n: 0, y: 1, nu: 0, nn: Math.SQRT1_2, ny: Math.SQRT1_2, tn: -Math.SQRT1_2, ty: Math.SQRT1_2 }) } as unknown as Wave;
const surfer = (o: Partial<Surfer>) => ({ mode: 'ride', u: 5, n: 0, y: 1, s: 0.5, heading: 0, lean: 0, spin: 0, flip: 0, ...o }) as Surfer;

it('turns the break frame into the world and back, for both hands', () => {
  for (const side of ['left', 'right'] as const) {
    const f = frame(side), [x, z] = f.world(10, 3);
    expect(x).toBeCloseTo(side === 'right' ? 10 : -10); expect(z).toBeCloseTo(-3);
    const [u, n] = f.local(x, z); expect(u).toBeCloseTo(10); expect(n).toBeCloseTo(3);
    expect(f.yaw(0, 1)).toBeCloseTo(0); expect(f.yaw(1, 0)).toBeCloseTo(side === 'right' ? Math.PI / 2 : -Math.PI / 2);
  }
});

it('lays the board on the face, and a left is the mirror image of a right', () => {
  const r = placeOf(surfer({ heading: 0.4, lean: 0.5 }), slope, frame('right'), somewhere()), l = placeOf(surfer({ heading: 0.4, lean: 0.5 }), slope, frame('left'), somewhere());
  for (const [a, b] of [[r.at, l.at], [r.up, l.up], [r.ahead, l.ahead]]) { expect(a.x).toBeCloseTo(-b.x); expect(a.y).toBeCloseTo(b.y); expect(a.z).toBeCloseTo(b.z); }
  // The nose climbs, and the deck leans towards the wave: inland of it is the shore (north, -z), so the top tips south.
  expect(r.ahead.y).toBeGreaterThan(0.2);
  const plain = placeOf(surfer({ heading: 0.4 }), slope, frame('right'), somewhere()), top = (q: THREE.Quaternion) => new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  expect(top(r.turn).dot(plain.right)).toBeGreaterThan(0.3); expect(top(l.turn).x).toBeCloseTo(-top(r.turn).x); expect(top(l.turn).z).toBeCloseTo(top(r.turn).z);
  expect(new THREE.Vector3(0, 0, -1).applyQuaternion(r.turn).dot(r.ahead)).toBeCloseTo(1);
});
