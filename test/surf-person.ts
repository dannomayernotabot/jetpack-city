// @ts-expect-error the project does not carry the types of node
import { readFileSync } from 'node:fs';
// @ts-expect-error the same
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { originAt } from '../src/shared/geo';
import type { Person } from '../src/surf/body';
import type { SurferFigure } from '../src/surf/figure';
import { Frame } from '../src/surf/frame';
import type { Board, Break, Moment, Spot, Surfer, Wave } from '../src/surf/types';

// The scan as the game gets it, without a picture and without a screen.
const raw = gunzipSync(readFileSync(new URL('../src/assets/folk/rider.bin', import.meta.url))), size = raw.readUInt32LE(0);
export const head = JSON.parse(raw.subarray(4, 4 + size).toString());
const read = <T>(K: { new (b: ArrayBuffer): T; BYTES_PER_ELEMENT: number }, [at, n]: [number, number]) => new K(new Uint8Array(raw.subarray(4 + size + at, 4 + size + at + n * K.BYTES_PER_ELEMENT)).buffer);
interface Bone { name: string; parent: number; p: [number, number, number] }
export function person(): Person {
  const g = new THREE.BufferGeometry(), put = (name: string, a: Float32Array, n: number) => g.setAttribute(name, new THREE.BufferAttribute(a, n));
  put('position', Float32Array.from(read(Int16Array, head.pos), (x) => x / 8192), 3); put('normal', Float32Array.from(read(Int8Array, head.nor), (x) => x / 127), 3); put('uv', Float32Array.from(read(Uint16Array, head.uv), (x) => x / 65535), 2);
  put('skinIndex', Float32Array.from(read(Uint8Array, head.joint)), 4); put('skinWeight', Float32Array.from(read(Uint8Array, head.weight), (x) => x / 255), 4); put('part', Float32Array.from(read(Uint8Array, head.part)), 1); g.setIndex(new THREE.BufferAttribute(read(Uint16Array, head.index), 1));
  const bones: Bone[] = head.bones, rest = bones.map((b) => new THREE.Vector3(...b.p));
  return { mesh: new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial()), rest, at: rest.map((p) => p.clone()), turn: rest.map(() => new THREE.Quaternion()), parent: bones.map((b) => b.parent), id: new Map(bones.map((b, i) => [b.name, i])), settle() {} } as unknown as Person;
}

export const surfer = (o: Partial<Surfer>): Surfer => ({ mode: 'ride', since: 3, u: 0, n: 0, y: 0, s: 0.5, vu: 10, vs: 0, speed: 10, heading: 0, rate: 0, lean: 0, tube: 0, tubed: 0, high: 0, spin: 0, flip: 0, grab: 'none', crouch: 0.3, spray: 0, side: 1, slide: 0, flow: 0, ...o });
export const slope = (deg: number): Wave => { const a = (deg * Math.PI) / 180, span = 6; return { n: 0, cut: () => ({ height: 3, stage: 0, span, tube: 0 }), find: () => 0, at: (_: number, s: number, out: Spot) => Object.assign(out, { n: -s * span * Math.cos(a), y: s * span * Math.sin(a), nu: 0, nn: Math.sin(a), ny: Math.cos(a), tn: -Math.cos(a), ty: Math.sin(a) }) } as unknown as Wave; };
export const DT = 1 / 60, frameOf = (b: Break) => new Frame(b, originAt(b.lat, b.lon));
const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: 1, ty: 0 };
/** Holds one moment, or a changing one, for a while. */
export function hold(fig: SurferFigure, b: Break, board: Board, wave: Wave, at: (t: number) => Partial<Surfer>, seconds = 1.5, each?: () => void, dt = DT) {
  const f = frameOf(b); fig.cut();
  for (let i = 0; i <= Math.round(seconds / dt); i++) {
    const s = surfer(at(i * dt)), flat = s.mode === 'wait' || s.mode === 'out'; if (!flat) { wave.at(s.u, s.s, spot); s.n = wave.n + spot.n; s.y = spot.y + s.high; }
    fig.update({ surfer: s, wave: flat ? null : wave, next: [], break: b, board, dt: i ? dt : 0, time: i * dt, calm: false } as Moment, f); each?.();
  }
  return f;
}
