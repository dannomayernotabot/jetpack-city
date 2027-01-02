import * as THREE from 'three';
import { pedestrian } from '../scene/cyclist';
import { Body } from '../scene/film/marks';
import { readable } from '../scene/readable';
import { dress, type Person, warmed, wear } from './body';
import { cuff, leash, Surfboard, Swing } from './board';
import type { Frame } from './frame';
import { placeOf, somewhere } from './place';
import { Poses } from './poses';
import { Ski } from './ski';
import { Touch } from './touch';
import type { Board, Moment } from './types';

// The surfer and the board under him. What the body does is in poses.ts, how it is built in body.ts.

/** Fetches the person, and makes a surfer of him bit by bit. */
export async function surferFigure(warm: boolean): Promise<SurferFigure> {
  const { figure, map } = await pedestrian(); await dress(figure, map, warm); return new SurferFigure(figure);
}
const START: Board = { id: 'shortboard', name: '', about: '', long: 1.85, wide: 0.48, speed: 0.5, turn: 0.5, air: 0.5, hold: 0.5, paddle: 0.5, stars: 0, colours: [0xe9e4d6, 0xe2572b, 0x17344a] };
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), at = new THREE.Matrix4();

export class SurferFigure {
  /** In the world; add it to the scene once. */ readonly group = new THREE.Group();
  readonly board = new Surfboard(START); private leash = leash(); private cuff: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** What pulls him in where nobody can paddle. It has its own place in the world. */ private ski: Ski | null = null;
  /** Tells the film which way each part of him goes. Without that it would take him for something that stands in the water, and smear him. */ private trace = new Body();
  /** Foam, shadow and drops where he meets the water. */ private touch = new Touch();
  private place = somewhere(); readonly poses: Poses;
  constructor(private person: Person) {
    this.poses = new Poses({ id: person['id'], parent: person['parent'], rest: person['rest'], at: person['at'], turn: person['turn'] });
    this.cuff = new THREE.Mesh(cuff(), new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.38, side: THREE.DoubleSide })); this.cuff.castShadow = true;
    this.group.add(person.mesh, this.board.mesh, this.leash.mesh, this.cuff, this.touch.group); this.group.name = 'surfer'; this.follow();
  }
  /** Before he is dressed there are bones, but nothing hangs on them. */
  private follow() { if (this.person.mesh.skeleton) this.trace.update(this.group); }
  take(board: Board) { this.board.take(board); this.poses.cut(); this.swing.cut(); }
  /** The colours of the suit: suit or top, shoulders or sleeves, stripe. null: what he came in. */
  wear(colours: readonly [number, number, number] | null) { wear(this.person, colours); }
  /** How hard the jet burns that he carries. */ burn(power: number) { warmed(this.person, power); }
  /** Where his back is: brings what is built around the standing body, as body.ts has it, to where the chest is now in the world. */
  back(out: THREE.Matrix4) { const { s } = this.poses.rig; return out.compose(a.copy(s.rest[3]).negate().applyQuaternion(s.turn[3]).add(s.at[3]), s.turn[3], ONE).premultiply(this.group.matrixWorld); }
  /** After a jump to somewhere else. */
  cut() { this.poses.cut(); this.touch.cut(); this.swing.cut(); }
  update(m: Moment, frame: Frame) {
    if (m.board !== this.board.lines.board) this.take(m.board);
    const { poses, group, board } = this; placeOf(m.surfer, m.wave, frame, this.place); poses.step(m, frame, this.place, board.lines); this.person.settle();
    group.position.copy(poses.at); group.quaternion.copy(poses.turn); board.mesh.position.copy(poses.board); board.mesh.quaternion.copy(poses.tilt); group.updateMatrixWorld(); readable(group.matrixWorld, 0);
    this.tie(Math.min(m.dt, 0.1), m.surfer.high);
    if (m.break.wave.tow) { if (!this.ski) { this.ski = new Ski(); this.ski.group.matrixAutoUpdate = false; group.add(this.ski.group); } this.ski.group.matrix.copy(group.matrixWorld).invert(); this.ski.group.matrixWorldNeedsUpdate = true; this.ski.update(m, frame, poses.at, this.place.ahead, poses.turn, a.copy(poses.bar).applyMatrix4(group.matrixWorld), poses.rope); } else if (this.ski) this.ski.group.visible = false;
    this.meet(m, frame); group.updateMatrixWorld(); this.follow();
  }
  /** The water around the board. A ghost has none: whoever can be seen through does not get wet. */
  private meet(m: Moment, frame: Frame) {
    const { touch, group, board } = this, there = !(this.person.mesh.material as THREE.Material).alphaToCoverage; touch.group.visible = there; if (!there) return; if (this.home !== m.break) { this.home = m.break; Touch.tint(m); }
    touch.update(m, frame, this.place, this.poses, board.lines, at.multiplyMatrices(group.matrixWorld, board.mesh.matrix.compose(board.mesh.position, board.mesh.quaternion, ONE))); touch.group.matrix.copy(group.matrixWorld).invert(); touch.group.matrixWorldNeedsUpdate = true;
  }
  private home: Moment['break'] | null = null;
  /** From the back ankle to the tail: one cord that sags, swings after him and trails in the water. */
  private readonly swing = new Swing(new Float64Array(17 * 3), 1.3); private readonly cord = new Float64Array(17 * 3);
  private tie(dt: number, high: number) {
    const { poses, board } = this, { rig } = poses, ankle = rig.foot(0), knee = rig.knee(0); a.subVectors(knee, ankle).normalize(); this.cuff.position.copy(ankle).addScaledVector(a, 0.035); this.cuff.quaternion.setFromUnitVectors(d.set(0, 1, 0), a);
    const { matrixWorld } = this.group; a.copy(this.cuff.position).addScaledVector(d.set(0, 0, 1).applyQuaternion(this.cuff.quaternion), 0.06); board.lines.plug(d).applyQuaternion(poses.tilt).add(poses.board);
    const { row } = this.swing; this.swing.step(dt, a.applyMatrix4(matrixWorld), d.applyMatrix4(matrixWorld), b.copy(poses.board).applyMatrix4(matrixWorld), q.copy(poses.turn).multiply(poses.tilt), board.lines, c.copy(this.place.at).addScaledVector(this.place.up, -high), this.place.up);
    at.copy(matrixWorld).invert(); for (let i = 0; i < row.length; i += 3) { a.set(row[i], row[i + 1], row[i + 2]).applyMatrix4(at); this.cord[i] = a.x; this.cord[i + 1] = a.y; this.cord[i + 2] = a.z; } this.leash.through(this.cord);
  }
  dispose() { this.ski?.dispose(); this.touch.dispose(); this.group.removeFromParent(); this.person.mesh.geometry.dispose(); (this.person.mesh.material as THREE.Material).dispose(); this.person.mesh.skeleton.dispose(); this.board.dispose(); this.leash.dispose(); this.cuff.geometry.dispose(); this.cuff.material.dispose(); }
}
