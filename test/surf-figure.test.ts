import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { clamp } from '../src/shared/geo';
import { dress } from '../src/surf/body';
import { Surfboard } from '../src/surf/board';
import { BOARDS } from '../src/surf/boards';
import { breakOf } from '../src/surf/breaks';
import { SurferFigure } from '../src/surf/figure';
import type { Board, Break, Grab, Moment, Spot, Surfer, Wave } from '../src/surf/types';
import { makeWave } from '../src/surf/wave';
import { DT, frameOf, head, hold, person, slope, surfer } from './surf-person';

const right = breakOf('snapper'), left = breakOf('pipeline');
const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: 1, ty: 0 };
let fig: SurferFigure;
beforeAll(() => { fig = new SurferFigure(person()); });

const act = (b: Break, board: Board, wave: Wave, at: (t: number) => Partial<Surfer>, seconds?: number, each?: () => void, dt?: number) => hold(fig, b, board, wave, at, seconds, each, dt);
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion();
/** How far the ball of a foot is above the deck, and how far off the middle, as a share of the board. */
function sole(e: 0 | 1) {
  const { rig, tilt, board } = fig.poses, { lines } = fig.board, leg = rig.legs[e], i = leg.limb.c; v.copy(leg.ball).sub(rig.s.rest[i]).applyQuaternion(rig.s.turn[i]).add(rig.s.at[i]).sub(board).applyQuaternion(q.copy(tilt).invert());
  return { high: v.y - lines.deck(v.x, v.z), side: Math.abs(v.x) / lines.wide(v.z), z: v.z };
}
const RIDING: [string, number, Partial<Surfer>][] = [
  ['running', 25, {}], ['tall', 10, { crouch: 0, speed: 5 }], ['low', 30, { crouch: 1 }], ['bottom turn', 13, { lean: 0.8, rate: 2, heading: -0.1, s: 0.25, crouch: 0.7 }], ['snap', 50, { lean: -0.8, rate: -2.6, heading: 1, s: 0.85 }],
  ['cutback', 30, { lean: -0.7, rate: -1.5, heading: -0.8, s: 0.6 }], ['floater', 10, { s: 1, heading: 0.05, crouch: 0.1 }], ['slide', 40, { slide: 1, heading: 0.3, lean: -0.4, rate: -1 }], ['tube', 45, { tube: 0.6, crouch: 0.8, s: 0.4 }],
  ...(['none', 'indy', 'mute', 'method', 'stalefish'] as Grab[]).map((grab): [string, number, Partial<Surfer>] => [`air, ${grab}`, 30, { mode: 'air', high: 1.5, grab, s: 0.9, heading: 0.4 }]),
];

describe('the surfer', () => {
  it('has both feet on the deck of every board, and knees that bend the right way', () => {
    for (const board of BOARDS) for (const b of [right, left]) for (const [name, deg, o] of RIDING) {
      const say = `${name}, ${board.id}, ${b.side}`; act(b, board, slope(deg), () => o); const { rig, tilt } = fig.poses, { lines } = fig.board;
      for (const e of [0, 1] as const) {
        const s = sole(e); expect(Math.abs(s.high), `sole ${e}: ${say}`).toBeLessThan(0.022); expect(s.side, say).toBeLessThan(0.97); expect(Math.abs(s.z), say).toBeLessThan(board.long / 2 - 0.1);
        // The knee is on the side the toes are on, and above the board.
        const leg = rig.legs[e], toes = v.copy(leg.ball).sub(rig.s.rest[leg.limb.c]).setY(0).normalize().applyQuaternion(rig.s.turn[leg.limb.c]), out = w.copy(rig.knee(e)).addScaledVector(rig.hip(e), -0.5).addScaledVector(rig.foot(e), -0.5);
        expect(out.dot(toes), `knee ${e}: ${say}`).toBeGreaterThan(-0.05);
        w.copy(rig.knee(e)).sub(fig.poses.board).applyQuaternion(q.copy(tilt).invert()); expect(w.y - lines.deck(0, 0), `knee ${e}: ${say}`).toBeGreaterThan(0.03);
      }
      expect(sole(0).z, say).toBeGreaterThan(sole(1).z + 0.5);
    }
  });

  it('reaches the edge with the hand that grabs it', () => {
    const which = { indy: [0, 1, 0.08], mute: [1, 1, -0.16], method: [1, -1, -0.16], stalefish: [0, -1, 0.1] } as const, rail = new THREE.Vector3();
    for (const board of BOARDS) for (const grab of ['indy', 'mute', 'method', 'stalefish'] as const) {
      act(right, board, slope(30), () => ({ mode: 'air', high: 1.5, grab, s: 0.9 })); const { rig, tilt, board: at } = fig.poses, { lines } = fig.board, [e, side, z] = which[grab];
      lines.rail(side, (lines.stand(true) + lines.stand(false)) / 2 + z, rail).applyQuaternion(tilt).add(at); let near = 9; for (const f of rig.arms[e].fingers.slice(1)) for (const i of f) near = Math.min(near, rig.s.at[i].distanceTo(rail));
      expect(near, `${grab}, ${board.id}`).toBeLessThan(0.05);
    }
  });

  it('looks where the ride goes, whichever way the wave breaks', () => {
    for (const b of [right, left]) for (const [name, deg, o] of RIDING.slice(0, 3)) {
      const f = act(b, BOARDS[0], slope(deg), () => o), { rig, turn } = fig.poses, face = v.set(0, 0, -1).applyQuaternion(rig.s.turn[5]).applyQuaternion(turn); expect(face.x * f.ux + face.z * f.uz, `${name}, ${b.side}`).toBeGreaterThan(0.8);
      // Regular foot: on a right he faces the wave, which comes from the sea; on a left it is behind him.
      const chest = w.set(0, 0, -1).applyQuaternion(rig.s.turn[0]).applyQuaternion(turn), shore = chest.x * f.nx + chest.z * f.nz; if (b.side === 'right') expect(shore).toBeLessThan(-0.3); else expect(shore).toBeGreaterThan(0.3);
    }
  });

  // At 60 degrees and more, as the wall of a tube is at the height of a shoulder. A flatter one behind his back is out of reach of a man who stands.
  it('stands in a tube, feels the wall on either side, and keeps out of it', () => {
    for (const deg of [60, 72]) for (const b of [right, left]) {
      act(b, BOARDS[0], slope(deg), () => ({ tube: 0.7, crouch: 0.8, s: 0.4 })); const { rig, turn, board } = fig.poses, { at } = rig.s, e = b.side === 'right' ? 0 : 1, f = frameOf(b), a = (deg * Math.PI) / 180, out = new THREE.Vector3(f.nx * Math.sin(a), Math.cos(a), f.nz * Math.sin(a)), off = (i: number) => v.copy(at[i]).applyQuaternion(turn).dot(out);
      expect(Math.abs(off(rig.arms[e].fingers[2][1])), `hand, ${b.side}, ${deg}`).toBeLessThan(0.2); expect(Math.min(off(0), off(3), off(5)), `body, ${b.side}, ${deg}`).toBeGreaterThan(0.12); expect(at[0].distanceTo(board), `hips, ${b.side}, ${deg}`).toBeGreaterThan(0.45);
    }
  });

  it('holds the handle of the rope in both hands', () => {
    const tow = breakOf('nazare'); act(tow, BOARDS[4], slope(15), () => ({ mode: 'paddle', speed: 12, heading: -0.3 })); const { rig, rope, bar } = fig.poses; expect(rope).toBeGreaterThan(0.95);
    for (const e of [0, 1] as const) { let near = 9; for (const g of rig.arms[e].fingers.slice(1)) near = Math.min(near, rig.s.at[g[0]].distanceTo(bar)); expect(near).toBeLessThan(0.15); expect(sole(e).high).toBeLessThan(0.022); }
  });

  it('never jumps and never turns upside down, from the line-up to the fall', () => {
    for (const b of [right, left]) {
      const wave = makeWave(b.wave, 4), f = frameOf(b), { rig } = fig.poses, was = rig.s.at.map(() => new THREE.Vector3()), shore = rig.s.at.map(() => new THREE.Vector3()), s = surfer({ u: 20, s: 0.85, heading: -Math.PI / 2, speed: 4, mode: 'paddle' }); wave.time = wave.until(20) - 2.6; fig.cut(); let top = 0, name = '', low = 9;
      // mode, until when, heading it turns to, how fast
      const plan: [Surfer['mode'], number, number, number][] = [['paddle', 1, -1.3, 2], ['popup', 1.5, -1.1, 2], ['ride', 2, -0.9, 2], ['ride', 2.8, 1.15, 2.8], ['ride', 3.2, 1.15, 1], ['ride', 3.9, -0.8, 4.5], ['ride', 4.5, 0.9, 3], ['air', 5.3, 0.9, 1], ['ride', 6, -0.3, 3], ['fall', 9, 0, 0], ['out', 10, 0, 0]];
      for (let i = 0; i < 600; i++) {
        const t = i * DT, [mode, , want, fast] = plan.find((p) => t < p[1])!; if (mode !== s.mode) { s.mode = mode; s.since = 0; } else s.since += DT;
        const rate = clamp((want - s.heading) * 9, -fast, fast); s.rate += (rate - s.rate) * 0.2; s.heading += s.rate * DT; s.lean += (clamp(s.rate / 2.6, -1, 1) - s.lean) * 0.2; s.speed = mode === 'fall' || mode === 'out' ? 1 : mode === 'paddle' ? 4 : 9;
        s.u += Math.cos(s.heading) * s.speed * DT; s.s = clamp(s.s + (Math.sin(s.heading) * s.speed * DT) / wave.cut(s.u).span, 0.02, 0.98); s.high = mode === 'air' ? Math.max(0, 4 * 1.5 * (s.since / 0.8) * (1 - s.since / 0.8)) : 0; s.spin = mode === 'air' ? 360 * Math.min(1, s.since / 0.8) : 0; s.grab = mode === 'air' && s.since > 0.15 && s.since < 0.6 ? 'indy' : 'none';
        wave.step(DT); wave.at(s.u, s.s, spot); s.n = wave.n + spot.n; s.y = spot.y + s.high; fig.update({ surfer: s, wave: mode === 'out' ? null : wave, next: [], break: b, board: BOARDS[0], dt: i ? DT : 0, time: t, calm: false }, f);
        if (mode === 'ride') low = Math.min(low, v.set(0, 1, 0).applyQuaternion(rig.s.turn[3]).applyQuaternion(fig.poses.turn).y);
        // Neither from the board nor from the shore does any part of the body move faster than an arm that is thrown.
        rig.s.at.forEach((p, k) => { expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); w.copy(p).applyQuaternion(fig.poses.turn); const fast = Math.min(p.distanceTo(was[k]), w.distanceTo(shore[k])) / DT; if (i && fast > top) { top = fast; name = `${[...rig.s.id.keys()][k]} at ${t.toFixed(2)}, ${mode}`; } was[k].copy(p); shore[k].copy(w); });
      }
      expect(top, `${b.side}: ${name}`).toBeLessThan(14); expect(low, b.side).toBeGreaterThan(-0.05);
    }
  });

  it('is still there after a picture in which no time has gone by', () => {
    const f = frameOf(right), wave = slope(25), s = surfer({ s: 0.5 }); wave.at(0, 0.5, spot); s.n = wave.n + spot.n; s.y = spot.y; fig.cut();
    for (const dt of [0, DT, DT, 0, DT, 0, 0, DT]) { fig.update({ surfer: s, wave, next: [], break: right, board: BOARDS[0], dt, time: 0, calm: false } as Moment, f); for (const p of fig.poses.rig.s.at) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); for (const t of fig.poses.rig.s.turn) expect(Number.isFinite(t.x + t.y + t.z + t.w)).toBe(true); }
  });
  it('comes to the same posture at thirty and at a hundred and twenty pictures a second', () => {
    const at = (t: number): Partial<Surfer> => ({ heading: Math.sin(t * 2), rate: 2 * Math.cos(t * 2), lean: Math.cos(t * 2) * 0.8, crouch: 0.5 }), { rig } = fig.poses;
    act(right, BOARDS[0], slope(25), at, 2, undefined, 1 / 30); const slow = rig.s.at.map((p) => p.clone()); act(right, BOARDS[0], slope(25), at, 2, undefined, 1 / 120); expect(Math.max(...rig.s.at.map((p, i) => p.distanceTo(slow[i])))).toBeLessThan(0.07);
  });

  it('comes up again after a fall, with his head above the water and a hand on the board', () => {
    for (let u = 0; u < 9; u++) {
      act(right, BOARDS[0], slope(15), (t) => (t < 0.5 ? { u } : t < 4 ? { mode: 'fall', u, since: t - 0.5, speed: 2 } : { mode: 'out', u, speed: 0 }), 7); const { rig, board } = fig.poses;
      expect(rig.s.at[5].y).toBeGreaterThan(-0.05); expect(Math.min(rig.wrist(0).distanceTo(board), rig.wrist(1).distanceTo(board))).toBeLessThan(0.6); expect(v.set(0, 1, 0).applyQuaternion(rig.s.turn[5]).y).toBeGreaterThan(0.8);
    }
  });

  it('spreads his arms on the jet, in the air and not when he grabs, and keeps both feet on the board', () => {
    const wide = () => { const { rig } = fig.poses, a = rig.wrist(0), b = rig.wrist(1); return Math.hypot(a.x - b.x, a.z - b.z); }, air = { mode: 'air' as const, high: 2, s: 0.9 };
    for (const b of [right, left]) for (const board of [BOARDS[0], BOARDS[BOARDS.length - 1]]) {
      act(b, board, slope(20), () => air); const plain = wide(); act(b, board, slope(20), () => ({ ...air, fuel: 0.8, jet: 1 })); expect(wide()).toBeGreaterThan(1.25); expect(wide()).toBeGreaterThan(plain + 0.1); for (const e of [0, 1] as const) expect(Math.abs(sole(e).high)).toBeLessThan(0.022);
      // The thrust counts only where somebody wears it, and one knows the hand that grabs.
      act(b, board, slope(20), () => ({ ...air, jet: 1 })); expect(wide()).toBeCloseTo(plain, 1); act(b, board, slope(20), () => ({ fuel: 0.8, jet: 1, speed: 14 })); for (const e of [0, 1] as const) expect(Math.abs(sole(e).high)).toBeLessThan(0.022);
    }
  });

  it('puts both fists up after a great tube or a great landing, for a moment only, and never while he has other things to do', () => {
    const up = () => { const { rig } = fig.poses, neck = rig.s.at[4].y; return Math.min(rig.wrist(0).y, rig.wrist(1).y) - neck; };
    const run = (at: (t: number) => Partial<Surfer>, seconds: number) => { const all: number[] = []; act(right, BOARDS[0], slope(20), at, seconds, () => all.push(up())); return all; }, when = (a: number[], t: number) => a[Math.round(t / DT)];
    const tube = (long: number, then: Partial<Surfer> = {}) => (t: number): Partial<Surfer> => (t < long ? { tube: 0.6, crouch: 0.7, s: 0.4 } : { ...then });
    let a = run(tube(2), 5); expect(when(a, 2.85)).toBeGreaterThan(0.1); expect(when(a, 1.9)).toBeLessThan(0); expect(when(a, 4.6)).toBeLessThan(0); a = run(tube(0.9), 4); expect(Math.max(...a)).toBeLessThan(0); a = run(tube(2, { rate: 2.6, lean: 0.8 }), 5); expect(Math.max(...a.slice(130))).toBeLessThan(0);
    const jump = (spin: number, high: number) => (t: number): Partial<Surfer> => (t < 0.5 || t > 1.7 ? {} : { mode: 'air', spin: (spin * (t - 0.5)) / 1.2, high: high * Math.sin((Math.PI * (t - 0.5)) / 1.2) });
    a = run(jump(360, 2), 4.5); expect(when(a, 2.9)).toBeGreaterThan(0.1); expect(when(a, 4.4)).toBeLessThan(0); a = run(jump(0, 5), 4.5); expect(when(a, 2.9)).toBeGreaterThan(0.1); a = run(jump(180, 2), 4.5); expect(Math.max(...a.slice(Math.round(1.9 / DT)))).toBeLessThan(0);
  });
});

describe('what he wears', () => {
  it('lies in the water and not on top of it, and brings the water with him', () => {
    const sheet = fig.group.getObjectByName('touch') as THREE.Mesh, { position, lie } = sheet.geometry.attributes, drops = (fig.group.getObjectByName('drops') as THREE.Mesh).geometry as THREE.InstancedBufferGeometry, peeled = () => { let most = 0; for (let i = 0; i < lie.count; i++) if (lie.getW(i) > 0) most = Math.max(most, v.fromBufferAttribute(position as THREE.BufferAttribute, i).sub(w.fromBufferAttribute(position as THREE.BufferAttribute, i - Math.round(lie.getW(i) * 4))).length()); return most; };
    for (const board of BOARDS) for (const b of [right, left]) {
      act(b, board, slope(25), () => ({ speed: 12 })); const { lines } = fig.board, up = fig['place'].up, at = fig['place'].at;
      // Every point of the net is on the water, which is a slope here, and the tail is deeper in than the nose.
      for (let i = 0; i < lie.count; i++) { for (const a of [position, lie]) for (let k = 0; k < a.itemSize; k++) expect(Number.isFinite(a.getComponent(i, k))).toBe(true); if (lie.getW(i) < 0) expect(Math.abs(v.fromBufferAttribute(position as THREE.BufferAttribute, i).sub(at).dot(up))).toBeLessThan(0.001); }
      const out = (t: number) => { const { board: o, tilt, turn, at: p } = fig.poses; return v.set(0, lines.bottom(t), board.long * (0.5 - t)).applyQuaternion(tilt).add(o).applyQuaternion(turn).add(p).sub(at).dot(up); };
      expect(out(1), board.id).toBeGreaterThan(0.06); expect(out(0.2), board.id).toBeLessThan(-0.01); expect(out(0.2), board.id).toBeGreaterThan(-0.14); expect(peeled()).toBeGreaterThan(0.05); expect(drops.instanceCount).toBeGreaterThan(5);
    }
    act(right, BOARDS[0], slope(0), () => ({ mode: 'wait', speed: 0 }), 4); expect(peeled()).toBeLessThan(0.09); const skin = fig['person'].mesh.material as THREE.Material; skin.alphaToCoverage = true; act(right, BOARDS[0], slope(25), () => ({})); expect(sheet.parent!.visible).toBe(false); skin.alphaToCoverage = false;
    act(right, BOARDS[0], slope(25), () => ({})); expect(sheet.parent!.visible).toBe(true); const m = { surfer: surfer({}), wave: slope(25), next: [], break: right, board: BOARDS[0], dt: DT, time: 1, calm: false } as Moment, f = frameOf(right), a = performance.now(); for (let i = 0; i < 200; i++) fig['touch'].update(m, f, fig['place'], fig.poses, fig.board.lines, fig.board.mesh.matrixWorld); const ms = (performance.now() - a) / 200; expect(ms).toBeLessThan(2); console.log(`the water around him: ${ms.toFixed(3)} ms a picture`);
  });
});

it('sews a skin that fits every bone and stays within the budget', async () => {
  let board = 0; for (const b of BOARDS) { const s = new Surfboard(b); board = Math.max(board, s.mesh.geometry.index!.count / 3); s.dispose(); }
  for (const warm of [false, true]) {
    const p = person(); await dress(p, new THREE.Texture(), warm); const g = p.mesh.geometry, { position, normal, skinIndex, skinWeight } = g.attributes, body = g.index!.count / 3; // Of all that is drawn he is the one everybody looks at. Phones get a coarser net: see small() in body.ts.
    expect(body + board + 1000).toBeLessThan(62000);
    for (let i = 0; i < position.count; i++) {
      let all = 0; for (let k = 0; k < 4; k++) { all += skinWeight.getComponent(i, k); expect(skinIndex.getComponent(i, k)).toBeLessThan(head.bones.length); }
      if (Math.abs(all - 1) > 0.02 || !(Math.abs(position.getX(i)) < 1) || !(v.fromBufferAttribute(normal as THREE.BufferAttribute, i).length() > 0.5)) throw new Error(`point ${i}: ${all}, ${position.getX(i)}, ${v.toArray()}`);
    }
  }
});
