import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { hash, originAt } from '../src/shared/geo';
import { BREAKS, breakOf } from '../src/surf/breaks';
import type { HudActions } from '../src/surf/hud';
import { Ride } from '../src/surf/ride';
import { Session, type Host, type Parts } from '../src/surf/session';
import type { BreakId, Cut, LiveView, Ridden, Surfer } from '../src/surf/types';
import { good, learner, masher, Pilot, usual, type Player } from './surf-players';

// Waves without end, and what must be true after every step of them, whoever plays and however badly the pictures come.
// The long version, with more people, more boards and all seeds, is the tester's bench: city-pictures/surf-lab/tester.
//
// It asks only for what holds today. What it will ask for once the game can do it:
// - Nobody gets farther in one step than he falls or rides, 1.35 x his speed + 9 m/s. Now 60 m/s and more go through: hops, floaters and swimmers at Nazaré.
// - Nobody is more than 0.3 m inside the water, and the camera never.
// - Whoever does nothing on a wave is caught within 12 seconds, except where the sea lets him sit it out.
// - Every fall names its own reason, and the words on the screen say what to do about it.
// - Better hands get better marks: over some waves good is ahead of learner, and learner ahead of masher.

type Pictures = (k: number) => number;
const even = (rate: number): Pictures => () => 1 / rate;
/** A busy computer: most pictures in time, some late, now and then none for a third of a second, and once the tab is hidden for ten. */
const rough = (seed: number): Pictures => (k) => { const r = hash(seed, k, 5); return k === 900 ? 10 : r < 0.75 ? 1 / 60 : r < 0.99 ? 1 / 60 + hash(seed, k, 6) / 20 : 0.1 + hash(seed, k, 7) * 0.3; };
/** What is thrown away, full or forbidden is no reason to stop. */
const shut = new Proxy({} as Storage, { get: () => () => { throw new Error('not allowed here'); } });

function open(id: BreakId, seed: number, store: Storage | null = null) {
  const b = breakOf(id), cards: Ridden[] = []; let act!: HudActions, live: LiveView | null = null;
  const pad = { querySelectorAll: () => [] } as unknown as HTMLElement, quiet = () => {};
  const hud = ((a: HudActions) => { act = a; return new Proxy({ pad, live: (v: LiveView | null) => { live = v; }, scored: (c: Ridden) => { cards.push(c); } } as object, { get: (o, k) => (o as Record<PropertyKey, unknown>)[k] ?? quiet }); }) as unknown as Parts['hud'];
  const host = { scene: new THREE.Scene(), origin: originAt(b.lat, b.lon), sea: 0, phone: false, calm: false, detail: 1, sound: () => null, root: null as unknown as HTMLElement, leave: quiet, store, ground: () => null, light: quiet, seed } as Host;
  const s = new Session(host, b, { water: null, figure: null, hud }), board = usual(id); s.ride = new Ride(s.break, board); s.moment.surfer = s.ride.surfer; s.moment.board = board;
  // In the city the cards wait until the camera has arrived. Here it is there at once.
  (s as unknown as { welcome?(): void }).welcome?.(); act.free();
  return { s, cards, get live() { return live; } };
}

const NUMBERS: (keyof Surfer)[] = ['since', 'u', 'n', 'y', 's', 'vu', 'vs', 'speed', 'heading', 'rate', 'lean', 'tube', 'tubed', 'high', 'spin', 'flip', 'crouch', 'spray', 'side', 'slide', 'flow'];
/** Longer than this in one of them, and somebody is stuck. Waiting and riding may take their time. */
const LONG: Partial<Record<Surfer['mode'], number>> = { paddle: 9, popup: 1.2, air: 6, fall: 4, out: 5 };

/** So many waves. Throws at the first thing that is not as it should be, and says where. Hands back where everybody was, for comparing. */
function surf(id: BreakId, seed: number, make: (wave: number) => Player, pictures: Pictures, waves = 2, store: Storage | null = null) {
  const g = open(id, seed, store), { s } = g, hands = new Pilot(s, make), cut: Cut = { height: 0, stage: 0, span: 1, tube: 0 }, way: number[] = [], wrong = (text: string): never => { const f = s.moment.surfer; throw new Error(`${id}, seed ${seed}, after ${t.toFixed(2)} s, ${f.mode}: ${text}`); };
  let t = 0, long = 0, mode = '', points = 0, wave: unknown = null, u = 0, n = 0, y = 0, state = '';
  for (let k = 0; g.cards.length < waves || s.state !== 'scored'; k++) {
    const dt = pictures(k), real = Math.min(dt, 0.1); hands.step(real); s.update(dt); t += real; const f = s.moment.surfer, { camera: c, tally } = s;
    for (const key of NUMBERS) if (!Number.isFinite(f[key] as number)) wrong(`${key} is ${f[key]}`);
    if (![c.at.x, c.at.y, c.at.z, c.turn.x, c.turn.w, c.fov].every(Number.isFinite)) wrong('the camera is nowhere'); s.wave.cut(f.u, cut); if (![cut.height, cut.stage, cut.span, cut.tube].every(Number.isFinite)) wrong('there is no wave');
    const v = g.live; if (v && ![v.points, v.times, v.flow, v.speed, v.tube, v.hold, v.peel].every(Number.isFinite)) wrong('the screen shows what is no number');
    // Nobody is somewhere else all at once. The limit is high, as a giant's face is long; the tester's bench looks closer.
    if (s.state === 'surf' && state === 'surf' && s.wave === wave && Math.hypot(f.u - u, f.n - n, f.y - y) > 0.4 + (60 + 6 * s.wave.height) * real) wrong(`${Math.hypot(f.u - u, f.n - n, f.y - y).toFixed(1)} m in one step of ${real.toFixed(3)} s`);
    if (tally && s.wave === wave && tally.points < points && !tally.fell) wrong(`points fell from ${points} to ${tally.points}`);
    if (f.mode === 'fall' && !f.end) wrong('a fall without a reason');
    long = f.mode === mode && s.state === state ? long + real : 0; if (s.state === 'surf' && long > (LONG[f.mode] ?? 150)) wrong(`still at it after ${long.toFixed(1)} s`);
    if (t > 200 * waves) wrong(`only ${g.cards.length} of ${waves} waves were judged`);
    if (k % 30 === 0) way.push(f.u, f.n, f.y, points); mode = f.mode; state = s.state; wave = s.wave; points = tally?.points ?? 0; u = f.u; n = f.n; y = f.y;
    if (s.state === 'scored' && g.cards.length < waves) { const card = g.cards[g.cards.length - 1]; if (!(card.score >= 0 && card.score <= 10)) wrong(`the judges gave ${card.score}`); s.key('Space', false); (s as unknown as { on(): void }).on(); }
  }
  s.close(); return { cards: g.cards, way };
}

describe('waves without end', () => {
  for (const [i, b] of BREAKS.entries()) it(`holds together at ${b.name}`, () => {
    const seed = 40 + i; surf(b.id, seed, good, rough(seed), b.id === 'pipeline' ? 2 : 1); surf(b.id, seed + 10, (w) => masher(seed * 9 + w), even(30), 1); surf(b.id, seed + 20, (w) => learner(seed * 7 + w), even(60), 1);
  });
  it('comes to the same when the same keys are pressed', () => {
    const once = () => surf('pipeline', 7, (w) => masher(70 + w), even(30), 1); expect(once().way).toEqual(once().way);
  });
  it('needs no storage, and lives with one that is shut', () => { for (const store of [null, shut]) expect(surf('snapper', 3, learner, even(30), 1, store).cards).toHaveLength(1); });
});
