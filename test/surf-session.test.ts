import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { originAt } from '../src/shared/geo';
import { findBreak } from '../src/surf/anywhere';
import { BREAKS, breakOf } from '../src/surf/breaks';
import type { Heat } from '../src/surf/contest';
import type { HudActions } from '../src/surf/hud';
import { nextStop } from '../src/surf/hudwords';
import { Keys } from '../src/surf/keys';
import { placeOf, somewhere } from '../src/surf/place';
import { Ride } from '../src/surf/ride';
import { Session, type Host, type Parts } from '../src/surf/session';
import type { Break, BreakId, LiveView, Podium, Ridden } from '../src/surf/types';
import { BEHIND, type Breaker } from '../src/surf/wave';
import { good, idle, learner, masher, Pilot, usual, type Player } from './surf-players';

// The whole game, played through its keys by scripts, without a picture of it. A screen of paper notes down what it is told.

const DT = 1 / 60;
class Kept { private all = new Map<string, string>(); get length() { return this.all.size; } clear() { this.all.clear(); } key() { return null; } getItem(k: string) { return this.all.get(k) ?? null; } setItem(k: string, v: string) { this.all.set(k, v); } removeItem(k: string) { this.all.delete(k); } }
interface Asked extends Partial<Host> { store?: Kept | null; /** Still on the way down from the sky. */ late?: boolean }
function open(id: BreakId | Break, { late, ...asked }: Asked = {}) {
  const b = typeof id === 'string' ? breakOf(id) : id, told: string[] = [], cards: Ridden[] = [], podiums: Podium[] = [], pads: boolean[] = [], host: Host = { scene: new THREE.Scene(), origin: originAt(b.lat, b.lon), sea: 0, phone: false, calm: false, detail: 1, sound: () => null, root: null as unknown as HTMLElement, leave: () => told.push('leave'), store: null, ground: () => null, light: () => {}, seed: 7, ...asked };
  let act!: HudActions, live: LiveView | null = null; const pad = { querySelectorAll: () => [] } as unknown as HTMLElement, put = (what: string) => () => { told.push(what); };
  const hud: Parts['hud'] = (a) => { act = a; return { pad, menu: put('menu'), live: (v) => { live = v; }, heat: () => {}, trick: (m) => { told.push(m.name); }, scored: (c) => { told.push('scored'); cards.push(c); }, podium: (p) => { told.push('podium'); if (p) podiums.push(p); }, say: (t) => { told.push(t); }, close: () => {}, dispose: put('dispose'), pads: (_, left) => { pads.push(!!left); } }; };
  const s = new Session(host, b, { water: null, figure: null, hud }); if (!late) s.welcome(); return { s, b, told, cards, podiums, pads, host, act, get live() { return live; } };
}
/** Plays until something is so. Hands back the seconds it took. */
function until(s: Session, so: () => boolean, most = 90, each?: () => void) { let t = 0; for (; !so(); t += DT) { if (t > most) throw new Error(`still ${s.state}, ${s.moment.surfer.mode} after ${most} s`); each?.(); s.update(DT); } return t; }
const pilot = (s: Session, make: (wave: number) => Player, lag = 0.12) => { const p = new Pilot(s, make, lag); return () => p.step(DT); };
/** With the board one would take there. */
const suited = (s: Session) => { const k = usual(s.break.id); s.ride = new Ride(s.break, k); s.moment.surfer = s.ride.surfer; s.moment.board = k; };

describe('from one thing to the next', () => {
  it('goes from the card to a wave, to the judges and on to the next wave', () => {
    const g = open('snapper'), { s } = g, hands = pilot(s, learner); expect(s.state).toBe('menu'); expect(g.told).toEqual(['menu']); expect(s.camera.menu).toBe(true);
    for (let i = 0; i < 120; i++) s.update(DT); expect(s.state).toBe('menu'); expect(s.key('KeyW', true)).toBe(false); // the card takes the keys itself
    g.act.free(); expect(s.state).toBe('surf'); expect(s.moment.surfer.mode).toBe('wait');
    until(s, () => s.moment.surfer.mode === 'ride', 12, hands); expect(s.tally).not.toBeNull(); expect(g.live!.ahead.length).toBeGreaterThan(2);
    until(s, () => s.state === 'scored', 90, hands); expect(g.cards).toHaveLength(1); expect(s.career.rides).toBe(1);
    for (let i = 0; i < 200; i++) s.update(DT); expect(s.state).toBe('scored'); // it waits for whoever reads
    expect(s.key('Space', true)).toBe(true); s.key('Space', false); expect(s.state).toBe('surf'); expect(s.tally).toBeNull(); expect(s.moment.surfer.mode).toBe('wait');
  });
  it('never makes one wait long for a wave', () => {
    for (const b of BREAKS) {
      const { s, act } = open(b.id), hands = pilot(s, idle); act.free();
      for (let i = 0; i < 3; i++) { expect(until(s, () => s.moment.surfer.mode === 'popup', 20, hands), b.id).toBeLessThan(6); until(s, () => s.state === 'scored', 90, hands); s.on(); }
    }
  });
  it('gives the next wave sooner to who asks for it, and lets one go by that nobody wants', () => {
    // The first one comes at once. Who lets that go by can wait for the one behind it, or ask.
    const second = (hurry: boolean) => { const { s, act } = open('jeffreys'); act.free(); const first = s.wave; expect(until(s, () => s.wave !== first)).toBeLessThan(6); expect(s.moment.surfer.mode).toBe('wait'); if (hurry) { s.key('KeyR', true); s.key('KeyR', false); } return until(s, () => s.wave.until(0) < 2); };
    const slow = second(false), fast = second(true); expect(fast).toBeLessThan(slow * 0.7); expect(slow).toBeLessThan(14);
  });
  it('can be left at any moment', () => {
    const modes = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const g = open(BREAKS[i % BREAKS.length].id, { seed: i }), { s } = g, hands = pilot(s, i % 2 ? masher : good); if (i % 3) g.act.free(); else g.act.contest(); for (let t = 0; t < 1 + i * 1.7; t += DT) { hands(); s.update(DT); if (s.state === 'scored') break; }
      modes.add(s.state === 'surf' ? s.moment.surfer.mode : s.state); s.key('Escape', true); expect(s.state).toBe('menu'); expect(s.contest).toBeNull(); expect(s.tally).toBeNull(); expect(s.key('Escape', true)).toBe(false);
      for (let t = 0; t < 20; t++) s.update(DT); g.act.free(); until(s, () => s.moment.surfer.mode === 'wait', 2); g.act.leave(); expect(g.told.at(-1)).toBe('leave'); s.close(); s.close(); s.update(DT); expect(g.told.filter((x) => x === 'dispose')).toHaveLength(1);
    }
    for (const m of ['paddle', 'ride', 'scored']) expect(modes).toContain(m);
  });
  it('surfs a whole contest: heats against the clock, the cards after them, and back to the line-up', () => {
    const store = new Kept(); let rounds = 0, won = 0;
    for (let seed = 1; seed <= 2; seed++) {
      const g = open('snapper', { store: store as unknown as Storage & Kept, seed }), { s } = g, hands = pilot(s, good, 0.1); suited(s); g.act.contest(); let waves = 0;
      for (;;) {
        until(s, () => s.state === 'scored' || s.state === 'podium', 120, hands);
        if (s.state === 'scored') { waves++; expect(s.contest!.heat.waves).toBe(6 - waves); s.on(); continue; }
        rounds++; expect(waves).toBeGreaterThan(1); waves = 0; const { done, place } = s.contest!; s.on(); if (!done) { expect(s.state).toBe('surf'); expect(s.contest!.heat.left).toBeGreaterThan(150); continue; }
        expect(s.state).toBe('menu'); expect(place).toBeGreaterThanOrEqual(1); expect(place).toBeLessThanOrEqual(16); if (place === 1) won++; break;
      }
      s.close();
    }
    expect(open('snapper', { store: store as unknown as Storage & Kept }).s.career.rides).toBeGreaterThan(4);
    expect(rounds).toBeGreaterThan(1); expect(won).toBeLessThan(3);
  }, 90000);
});

describe('a heat that is decided', () => {
  /** The last card of a heat in which the others got nothing, or oneself. */
  const last = (won: boolean, rounds: number, more: Asked = {}) => {
    const store = new Kept() as unknown as Storage & Kept, g = open('snapper', { store, seed: 5, ...more }), { s } = g, mark = (h: Heat) => { while (h.waves > 1) h.add(won ? 9.9 : 0.1); }; g.act.contest();
    for (let i = 0; ; i++) { mark(s.contest!.heat); until(s, () => s.state === 'scored', 90, pilot(s, idle)); expect(s.contest!.heat.waves).toBe(0); if (i >= rounds) break; s.on(); expect(s.state).toBe('podium'); s.on(); } return { ...g, store, again: () => open('snapper', { store }).s.career };
  };
  const star = (c: { menu: Session['career']['menu'] }) => c.menu(breakOf('snapper')).goals.at(-1)!.done;
  it('counts for who leaves its last card with Escape, and shows him how it ended first', () => {
    const g = last(true, 2), { s } = g; expect(s.contest!.round).toBe(2); expect(s.key('Escape', true)).toBe(true); expect(s.state).toBe('podium'); expect(g.podiums.at(-1)).toMatchObject({ outcome: 'won', place: 1 });
    s.key('Escape', true); expect(s.state).toBe('menu'); expect(s.contest).toBeNull(); const c = g.again(); expect(star(c)).toBe(true); expect(c.tour.view().stop).toBe(1);
  }, 20000);
  it('counts for who goes back to the beach over it, and a lost one is lost', () => {
    const g = last(true, 2); g.s.close(); expect(star(g.again())).toBe(true); expect(g.again().tour.view().stop).toBe(1);
    const h = last(false, 0); h.s.key('Escape', true); expect(h.podiums.at(-1)!.outcome).toBe('out'); expect(h.again().tour.view().stop).toBe(1); h.act.contest(); expect(h.s.contest!.heat.waves).toBe(6);
  }, 20000);
  it('is given up before that, and may be begun again', () => {
    const g = open('snapper', { seed: 5, store: new Kept() as unknown as Storage & Kept }), { s } = g; g.act.contest(); until(s, () => s.state === 'scored', 90, pilot(s, idle)); s.key('Escape', true); expect(s.state).toBe('menu'); expect(g.podiums).toHaveLength(0); expect(s.career.tour.view().stop).toBe(0);
  });
  it('waits with the podium for a wave that has hold of somebody, and for no other', () => {
    for (const [id, left, stands] of [['pipeline', 0.2, true], ['pipeline', 0.2, false]] as const) {
      const g = open(id, { seed: 7 }), { s } = g; g.act.contest(); s.key('KeyW', true); until(s, () => s.ride.carried, 20); const { heat } = s.contest!; heat.step(heat.left - left); if (!stands) s.ride.waves = 99;
      until(s, () => s.state !== 'surf', 90); const t = s.contest!.heat; if (stands) { expect(s.state).toBe('scored'); expect(heat.waves).toBe(5); s.on(); expect(s.state).toBe('podium'); } else expect(s.state).toBe('podium');
      for (let i = 0; i < 300; i++) s.update(DT); expect(s.state).toBe('podium'); expect(s.contest!.heat.riding).toBe(false); expect(t).toBe(stands ? heat : s.contest!.heat);
    }
  }, 20000);
});

describe('at a beach that is none of the five', () => {
  const somewhere = findBreak({ x: 0, z: 0 }, { version: 0, tile: () => 1, wet: (_, z) => z < -20 }, originAt(-22.98, -43.2), { cc: 'br', name: 'Somewhere' })!;
  it('the judges speak after a wave, a contest has its end, and the best ones are kept', () => {
    const store = new Kept() as unknown as Storage & Kept, g = open(somewhere, { store }), { s } = g; g.act.free(); until(s, () => s.state === 'scored', 90, pilot(s, learner)); const [card] = g.cards; expect(card.judges).toHaveLength(5); expect(card.score).toBeGreaterThan(0); s.key('Escape', true);
    g.act.contest(); for (let i = 0; i < 40 && s.state !== 'menu'; i++) { until(s, () => s.state !== 'surf', 200, pilot(s, idle)); s.on(); } expect(g.podiums.at(-1)!.outcome).toBe('out'); expect(s.state).toBe('menu'); s.close();
    const best = open(somewhere, { store }).s.career.best(somewhere.id); expect(best.score).toBeGreaterThanOrEqual(card.score); expect(best.time).toBeGreaterThan(3);
  }, 20000);
});

describe('the way down to the water', () => {
  it('shows no card and hears no keys and fingers until the camera is there, and then the picture does not jump', () => {
    const g = open('snapper', { late: true }), { s } = g, eye = s.camera.at.clone(); expect(eye.length()).toBeGreaterThan(2); expect(Number.isFinite(eye.x + eye.y + eye.z)).toBe(true); expect(s.out).toBe('snapper');
    const wave = s.wave, far = wave.until(0), from = s.camera.turn.clone();
    for (const k of ['KeyW', 'Space', 'Enter', 'Escape']) { expect(s.key(k, true)).toBe(false); s.key(k, false); } s.thumb.down(1, 100, 500, 0); s.look(300, 0);
    for (let i = 0; i < 240; i++) s.update(DT); expect(g.told).toEqual([]); expect(s.state).toBe('menu'); expect(wave.until(0)).toBeLessThan(far - 3); expect(s.camera.at.distanceTo(eye)).toBeLessThan(2.5); expect(s.camera.turn.angleTo(from)).toBeLessThan(0.2);
    const at = s.camera.at.clone(); s.welcome(); expect(g.told).toEqual(['menu']); s.update(DT); expect(s.camera.at.distanceTo(at)).toBeLessThan(0.1); expect(s.camera.jumped).toBe(false); s.welcome(); expect(g.told).toEqual(['menu']);
    g.act.free(); expect(s.hands.go).toBe(0); expect(s.key('KeyW', true)).toBe(true); s.update(DT); expect(s.hands.go).toBe(1);
  });
  it('shows the beach over the card, on a computer and on an upright phone', () => {
    for (const [wide, tall] of [[1280, 720], [390, 844]]) {
      vi.stubGlobal('innerWidth', wide); vi.stubGlobal('innerHeight', tall); try { const { s } = open('snapper'); for (let i = 0; i < 200; i++) s.update(DT); const c = s.camera, eye = new THREE.PerspectiveCamera(c.fov, wide / tall); expect(c.aspect).toBeCloseTo(wide / tall, 2); eye.position.copy(c.at); eye.quaternion.copy(c.turn); eye.updateProjectionMatrix(); eye.updateMatrixWorld();
        const [x, z] = s.frame.world(0, 400), v = new THREE.Vector3(x, s.frame.sea, z).project(eye), y = ((1 - v.y) / 2) * tall; expect(y).toBeGreaterThan(tall * 0.1); expect(y).toBeLessThan(wide < tall ? 170 : 330); } finally { vi.unstubAllGlobals(); }
    }
  });
  it('brings a light of its own, and leaves the city its own again', () => {
    const lights: (string | null)[] = [], { s } = open('snapper', { late: true, light: (l) => lights.push(l && l.name) }); expect(lights).toEqual(['Morning glass']); s.close(); s.close(); expect(lights).toEqual(['Morning glass', null]);
  });
  it('remembers how many waves somebody has had, also with another board and on another day', () => {
    const store = new Kept(), kept = { store: store as unknown as Storage & Kept }, g = open('snapper', kept), { s } = g; expect(s.ride.waves).toBe(0); g.act.free(); until(s, () => s.state === 'scored', 90, pilot(s, learner)); s.key('Escape', true);
    g.act.board(s.career.board.id); expect(s.ride.waves).toBe(1); expect(open('pipeline', kept).s.ride.waves).toBe(1);
  });
  it('keeps the camera above the land', () => { const g = open('snapper', { ground: () => 30 }); g.s.update(DT); expect(g.s.camera.at.y).toBeGreaterThanOrEqual(31); });
});

/** A keyboard as browsers have it: a key that is held is said again and again, and each one goes to the card first, as in hud.ts. */
class Keyboard {
  readonly keys = new Keys(); private held: string | null = null; private next = 0; constructor(private g: ReturnType<typeof open>) {}
  private send(code: string, repeat: boolean) {
    const { s, act } = this.g, whose = this.keys.down(code, repeat, s.state !== 'surf' && /^(Escape|Tab|Enter|Space|Arrow.*)$/.test(code));
    if (whose === 'game') s.key(code, true, repeat); else if (whose === 'card' && !repeat && /Space|Enter/.test(code)) { if (s.state === 'menu') act.free(); else act.on(); }
  }
  down(code: string) { this.held = code; this.next = 0.5; this.send(code, false); }
  up(code: string) { if (this.held === code) this.held = null; if (!this.keys.up(code)) this.g.s.key(code, false); }
  /** Time goes by, for the keyboard and for the sea. */
  wait(t: number) { for (; t > 0; t -= DT) { if (this.held && (this.next -= DT) < 0) { this.next = 0.033; this.send(this.held, true); } this.g.s.update(DT); } }
  /** Paddles and stands up with the bar. */
  stand() { const { g } = this, { s } = g; this.down('KeyW'); until(s, () => s.ride.drop !== null && s.ride.drop > -0.05, 20, () => {}); this.down('Space'); s.update(DT); const { mode } = s.moment.surfer; this.wait(0.15); this.up('Space'); this.up('KeyW'); return mode; }
}

describe('keys that are down while cards come and go', () => {
  it.each(['ArrowRight', 'ArrowUp', 'KeyD', 'Space', 'ShiftLeft'])('%s held until the judges come, and let go of there: the next wave begins with free hands', (code) => {
    const g = open('snapper', { seed: 5 }), { s } = g, k = new Keyboard(g); g.act.free(); expect(k.stand()).toBe('popup'); k.wait(1.3); k.down(code); k.wait(0.3);
    until(s, () => s.state === 'scored', 90, () => {}); k.wait(1.2); expect(s.state).toBe('scored'); k.up(code); k.down('Space'); k.wait(0.06); k.up('Space'); expect(s.state).toBe('surf'); k.wait(0.3);
    expect(s.hands).toMatchObject({ steer: 0, go: 0, load: false, grab: false }); expect(s.moment.surfer.mode).toBe('wait'); expect(k.stand()).toBe('popup');
    // And the first jump on it is there, too.
    until(s, () => s.ride.seconds > 1, 5); k.down('Space'); k.wait(0.1); expect(s.hands.load).toBe(true); k.up('Space'); s.update(DT); expect(s.hands.pop).toBe(true);
  });
  it.each([['menu', 'Space'], ['menu', 'Enter'], ['scored', 'Space'], ['scored', 'Enter']])('the key that closes the card %s may be held: %s', (card, code) => {
    const g = open('snapper', { seed: 5 }), { s } = g, k = new Keyboard(g); if (card === 'scored') { g.act.free(); until(s, () => s.state === 'scored', 90, pilot(s, idle)); s.letGo(); }
    k.down(code); expect(s.state).toBe('surf'); k.wait(1); expect(s.hands.load).toBe(false); k.up(code); expect(k.stand()).toBe('popup');
  });
  it('whoever holds the key for paddling while he closes the card paddles at once', () => {
    const g = open('snapper', { seed: 5 }), { s } = g, k = new Keyboard(g); k.down('KeyW'); k.wait(0.2); k.down('Enter'); k.up('Enter'); k.wait(0.1); expect(s.hands.go).toBe(1); k.up('KeyW'); k.wait(0.1); expect(s.hands.go).toBe(0);
  });
  it('the first jump works for who was late for the take-off', () => {
    const g = open('snapper', { seed: 5 }), { s } = g; g.act.free(); s.key('KeyW', true); until(s, () => s.ride.seconds > 1, 20); s.key('KeyW', false); s.key('Space', true); s.update(DT); expect(s.hands.load).toBe(true);
  });
  it('the game never hears of a press that is only said again', () => { const k = new Keys(); for (const code of ['Space', 'Enter', 'KeyR']) { expect(k.down(code, false, false)).toBe('game'); expect(k.down(code, true, false)).toBe('nobody'); expect(k.up(code)).toBe(false); } expect(k.down('KeyD', true, false)).toBe('game'); });
  it('a bar that is said to be down again is no press', () => {
    const g = open('snapper', { seed: 5 }), { s } = g; g.act.free(); s.key('KeyW', true); until(s, () => s.ride.drop !== null, 20); s.letGo(); s.key('Space', true, true); s.update(DT); expect(s.moment.surfer.mode).toBe('paddle');
  });
});

describe('on to the next stop', () => {
  it('leads there from the podium, and only where there is a way', () => {
    expect(open('snapper').act.go).toBeUndefined(); const gone: string[] = [], g = open('snapper', { seed: 1, go: (id) => gone.push(id) }), { s } = g; g.act.contest();
    for (let i = 0; i < 40 && !g.podiums.at(-1)?.tour; i++) { until(s, () => s.state !== 'surf', 200, pilot(s, idle)); s.on(); } const { tour } = g.podiums.at(-1)!; expect(tour!.stop).toBe(1);
    const next = nextStop(tour!, BREAKS); expect(next.id).not.toBe('snapper'); g.act.go!(next.id); expect(gone).toEqual([next.id]); expect(nextStop({ stop: BREAKS.length }, BREAKS)).toBe(BREAKS[0]);
  }, 20000);
});

describe('words', () => {
  const hints = (g: ReturnType<typeof open>, most: number, hands: () => void) => { const all = new Set<string>(); until(g.s, () => g.s.state === 'scored', most, () => { hands(); if (g.live?.hint) all.add(g.live.hint); }); return [...all].join(' | '); };
  it('tells nobody to jump who has not turned yet, and does not tell twice what somebody can do', () => {
    const g = open('snapper', { seed: 3 }), { s } = g; g.act.free(); for (let i = 0; i < 3; i++) { expect(hints(g, 90, pilot(s, idle))).not.toMatch(/Space/); s.on(); }
    const h = open('snapper', { seed: 3 }); suited(h.s); h.act.free(); const said: string[] = []; for (let i = 0; i < 6; i++) { said.push(hints(h, 90, pilot(h.s, good, 0.1))); h.s.on(); } expect(said[0]).toMatch(/climbs up|drops down/); expect(said.slice(0, 4).join()).toMatch(/\[Space\] on the way up/); expect(said[5]).not.toMatch(/climbs up|drops down/);
  }, 20000);
  it('shows a hint for a few seconds, and then the same one rests for a good while', () => {
    // On a long wave, somebody who turns and never jumps.
    const g = open('jeffreys', { seed: 3 }), { s } = g; g.act.free(); let all = 0, jump = 0, run = 0, was: string | null = null;
    for (let i = 0; i < 3; i++) { const hands = pilot(s, learner); until(s, () => s.state === 'scored', 90, () => {
      hands(); const now = s.moment.surfer.mode === 'ride' ? g.live?.hint ?? null : null; if (s.moment.surfer.mode === 'ride') all++; if (now !== was) { was = now; run = 0; } if (!now) return;
      if (/At the lip/.test(now)) jump++; run += DT; expect(run, now).toBeLessThan(5.2);
    }); s.on(); }
    expect(all * DT).toBeGreaterThan(90); expect(jump * DT).toBeGreaterThan(4); expect(jump / all).toBeLessThan(0.25);
  }, 20000);
  it('speaks of the ski where one is pulled in', () => {
    vi.stubGlobal('innerWidth', 390); vi.stubGlobal('innerHeight', 844); try {
      const said = (id: BreakId, phone: boolean) => { const g = open(id, { phone }), { s } = g, all = new Set<string>(), hear = () => { if (g.live?.hint) all.add(g.live.hint); }; g.act.free(); for (let i = 0; i < 30; i++) { s.update(DT); hear(); } s.key('KeyW', true); until(s, () => s.ride.drop !== null, 20, hear); return [...all].join(' | '); };
      for (const phone of [false, true]) { expect(said('nazare', phone)).not.toMatch(/paddl/i); expect(said('nazare', phone)).toMatch(/pulled in/); expect(said('pipeline', phone)).toMatch(/paddle.* \| Keep paddling/); }
    } finally { vi.unstubAllGlobals(); }
  });
  it('says what to do better after a fall, and keeps it on the card', () => {
    const all = new Set<string>(); for (const [id, seed] of [['snapper', 2], ['pipeline', 3], ['teahupoo', 4], ['nazare', 5]] as const) {
      const g = open(id, { seed }), { s } = g, hands = pilot(s, masher); suited(s); g.act.free(); for (let i = 0; i < 6; i++) { g.told.length = 0; until(s, () => s.state === 'scored', 90, hands); const at = g.told.indexOf('scored'), fell = g.cards.at(-1)!.fell && s.moment.surfer.mode === 'fall'; if (fell) { const word = g.told[at + 1]; expect(g.told.slice(0, at)).toContain(word); expect(word).toMatch(/^[A-Z][^.]+\. [A-Z][^.]+\.$/); expect(word.split(' ').length).toBeLessThan(11); all.add(word); } s.on(); }
    } expect(all.size).toBeGreaterThan(1);
  }, 20000);
});

describe('how big he is, and how far from the edge', () => {
  /** How tall he is in the picture, and the widest his body comes to the side of it. */
  const look = (id: BreakId, aspect: number, from: number) => {
    const g = open(id, { seed: 11 }), { s } = g, hands = pilot(s, good, 0.15), eye = new THREE.PerspectiveCamera(60, aspect), v = new THREE.Vector3(), pl = somewhere(); suited(s); s.camera.aspect = aspect; g.act.free(); let n = 0, tall = 0, brim = 0, start = 0;
    until(s, () => s.state === 'scored', 90, () => {
      hands(); const c = s.camera, f = s.moment.surfer; if (f.mode !== 'popup' && f.mode !== 'ride' && f.mode !== 'air') return; eye.position.copy(c.at); eye.quaternion.copy(c.turn); eye.fov = c.fov; eye.updateProjectionMatrix(); eye.updateMatrixWorld();
      placeOf(f, s.wave, s.frame, pl); const big = 1.7 / (2 * Math.tan((c.fov * Math.PI) / 360) * pl.at.distanceTo(c.at)); if (f.mode === 'popup') start = big; if (s.ride.seconds < from) return; n++; tall += big; v.copy(pl.at).addScaledVector(pl.up, 0.9).project(eye); if (Math.abs(v.x) + big / aspect > 0.97) brim++;
    }); expect(n).toBeGreaterThan(300); return { tall: tall / n, brim: brim / n, start };
  };
  it('a giant wave is seen from far away in the drop, and after it one can see what he does', () => { const { tall, start } = look('nazare', 16 / 9, 5); expect(start).toBeLessThan(0.07); expect(tall).toBeGreaterThan(0.095); });
  it.each(BREAKS.map((b) => [b.id] as const))('at %s no arm is cut off on an upright phone', (id) => { expect(look(id, 390 / 844, 0).brim).toBeLessThan(0.05); });
});

describe('the take-off', () => {
  // The needle hangs in the sky: so many points from the top of the picture, see .gauge in hud.css.
  it.each([['a computer', 1280, 720, 118], ['an upright phone', 390, 844, 184], ['a phone across', 844, 390, 100]] as const)('leaves the surfer free on %s, and no hint lies on him', (_, wide, tall, low) => {
    for (const b of BREAKS) {
      const g = open(b.id, { seed: 3 }), { s } = g, eye = new THREE.PerspectiveCamera(60, wide / tall), v = new THREE.Vector3(), pl = somewhere(); s.camera.aspect = wide / tall; g.act.free(); let n = 0; const hands = pilot(s, idle);
      until(s, () => s.moment.surfer.mode === 'popup', 20, () => {
        hands(); if (s.ride.drop === null) return; n++; if (g.live!.drop !== null) expect(g.live!.hint).toBeNull(); const c = s.camera; eye.position.copy(c.at); eye.quaternion.copy(c.turn); eye.fov = c.fov; eye.updateProjectionMatrix(); eye.updateMatrixWorld();
        placeOf(s.moment.surfer, s.wave, s.frame, pl); v.copy(pl.at).y += 1.1; v.project(eye); expect(((1 - v.y) / 2) * tall, b.id).toBeGreaterThan(low);
      }); expect(n).toBeGreaterThan(20);
    }
  });
});

describe('hands', () => {
  it('steers to the side one presses, on rights and on lefts', () => {
    for (const id of ['snapper', 'teahupoo'] as const) {
      const g = open(id), { s } = g; g.act.free(); until(s, () => s.ride.seconds > 1.5, 20, pilot(s, idle));
      s.key('KeyD', true); s.update(DT); expect(s.hands.steer).toBe(s.frame.hand); s.key('KeyD', false); s.key('ArrowLeft', true); s.update(DT); expect(s.hands.steer).toBe(-s.frame.hand); s.letGo(); s.update(DT); expect(s.hands.steer).toBeCloseTo(0);
    }
  });
  it('does not take the bar that made one stand up for a jump', () => {
    const g = open('jeffreys'), { s } = g; g.act.free(); s.key('KeyW', true); until(s, () => (g.live?.drop ?? -1) > -0.1, 20); s.key('Space', true); s.update(DT); expect(s.moment.surfer.mode).toBe('popup'); s.key('KeyW', false);
    until(s, () => s.ride.seconds > 1, 5); expect(s.hands.load).toBe(false); s.key('Space', false); s.update(DT); expect(s.hands.pop).toBe(false);
    s.key('Space', true); s.update(DT); expect(s.hands.load).toBe(true); s.key('Space', false); s.update(DT); expect(s.hands.pop).toBe(true); s.update(DT); expect(s.hands.pop).toBe(false);
  });
  it('is steered by a thumb on the picture', () => {
    vi.stubGlobal('innerWidth', 390); vi.stubGlobal('innerHeight', 844); let now = 0; const clock = vi.spyOn(performance, 'now').mockImplementation(() => now * 1000);
    try {
      const g = open('snapper', { phone: true }), { s } = g, tick = () => { now += DT; }; g.act.free(); s.thumb.down(1, 200, 500, now); until(s, () => s.moment.surfer.mode === 'paddle', 8, tick); until(s, () => s.ride.seconds > 1.5, 20, tick);
      expect(s.hands.go).toBe(0); s.thumb.move(1, 290, 500); tick(); s.update(DT); expect(s.hands.steer * s.frame.hand).toBeGreaterThan(0.5); s.thumb.move(1, 200, 400); tick(); s.update(DT); expect(s.hands.go).toBe(1); s.thumb.up(1, now); s.update(DT); expect(s.hands.steer).toBeCloseTo(0);
    } finally { clock.mockRestore(); vi.unstubAllGlobals(); }
  });
  it('leaves the buttons where they are as long as one rides, however far the thumb slides', () => {
    vi.stubGlobal('innerWidth', 390); vi.stubGlobal('innerHeight', 844); let now = 0; const clock = vi.spyOn(performance, 'now').mockImplementation(() => now * 1000);
    try {
      const g = open('snapper', { phone: true }), { s } = g, tick = () => { now += DT; }, sides = () => new Set(g.pads.splice(0)); g.act.free(); g.pads.length = 0; s.thumb.down(1, 136, 520, now); until(s, () => s.ride.seconds > 1.5, 20, tick); expect([...sides()]).toEqual([false]);
      for (const x of [230, 330, 380, 300, 136, 20]) { s.thumb.move(1, x, 520); for (let i = 0; i < 30; i++) { tick(); s.update(DT); } } expect([...sides()]).toEqual([]);
      // The other hand is asked for its side before the next wave.
      s.thumb.up(1, now); s.menu(); g.act.free(); s.thumb.down(1, 300, 520, now); for (let i = 0; i < 90; i++) { tick(); s.update(DT); } expect([...sides()]).toEqual([true]);
    } finally { clock.mockRestore(); vi.unstubAllGlobals(); }
  });
  it('turns the head, and lets it come back', () => {
    const g = open('snapper'), { s } = g; g.act.free(); for (let i = 0; i < 60; i++) s.update(DT); const before = s.camera.at.clone(); for (let i = 0; i < 40; i++) { s.look(12, 0); s.update(DT); } expect(s.camera.at.distanceTo(before)).toBeGreaterThan(2);
  });
});

describe('time', () => {
  const pace = (calm: boolean) => { const g = open('pipeline', { calm, seed: 42 }), { s } = g, hands = pilot(s, good, 0.1); suited(s); g.act.free(); let least = 1; for (let i = 0; i < 4; i++) { until(s, () => s.state === 'scored', 90, () => { hands(); least = Math.min(least, s.moment.dt / DT || 1); }); s.on(); } return least; };
  it('slows down for the best moments, but not for those who want it calm', () => { expect(pace(false)).toBeLessThan(0.5); expect(pace(true)).toBe(1); });
  it('takes next to none of a picture', () => {
    const { s, act } = open('teahupoo'), hands = pilot(s, good); suited(s); act.free(); let n = 0; const from = performance.now(); for (; n < 6000; n++) { hands(); s.update(DT); if (s.state === 'scored') s.on(); } expect((performance.now() - from) / n).toBeLessThan(1);
  });
});

/** The water at one place of the crest, drawn all the way round: the back, over the lip and in under it, the face and the flats. */
function outline(w: Breaker, u: number) {
  const p: number[][] = [], put = (q: { n: number; y: number }) => p.push([w.n + q.n, q.y]); for (let i = 0; i <= 24; i++) put(w.at(u, 2 - (i / 24) * (2 - BEHIND)));
  if (w.lip(u, 1)) { for (let k = 0; k <= 14; k++) put(w.roof(u, k / 14)!); for (let k = 14; k >= 0; k--) put(w.lip(u, k / 14)!); } for (let i = 0; i <= 50; i++) put(w.at(u, 1 - i / 25)); p.push([p[p.length - 1][0], -99], [p[0][0], -99]); return p;
}
const within = (p: number[][], n: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [d, e] = p[j]; if (b > y !== e > y && n < ((d - a) * (y - b)) / (e - b) + a) c = !c; } return c; };

describe.each(BREAKS.map((b) => [b.id] as const))('what one sees at %s', (id) => {
  it.each([['a good surfer on a wide screen', good, 16 / 9], ['one who hits any key, on an upright phone', masher, 390 / 844]] as const)('of %s: never from under water, and never without him', (_, make, aspect) => {
    const g = open(id, { seed: 11 }), { s } = g, hands = pilot(s, make, 0.15), eye = new THREE.PerspectiveCamera(60, aspect), v = new THREE.Vector3(), q = new THREE.Quaternion(), pl = somewhere(); suited(s); s.camera.aspect = aspect; g.act.free(); let n = 0, wet = 0, lost = 0, up = 0, hidden = 0, soaked = 0, waves = 0; const was = new THREE.Vector3(); let fast = 0, whirl = 0;
    while (waves < 3) {
      hands(); s.update(DT); if (s.state === 'scored') { waves++; s.on(); continue; } const c = s.camera, f = s.moment.surfer, [u, m] = s.frame.local(c.at.x, c.at.z); n++;
      for (const w of s.swell.waves) { const off = m - w.n; if (off < 30 && off > -30 - 4 * w.height && within(outline(w as Breaker, u), m, c.at.y)) wet++; } if (c.at.y < 0.1) wet++;
      if (!c.jumped) { fast = Math.max(fast, c.at.distanceTo(was) / DT); whirl = Math.max(whirl, c.turn.angleTo(q) / DT); } was.copy(c.at); q.copy(c.turn);
      eye.position.copy(c.at); eye.quaternion.copy(c.turn); eye.fov = c.fov; eye.updateProjectionMatrix(); eye.updateMatrixWorld(); placeOf(f, s.wave, s.frame, pl); v.copy(pl.at).addScaledVector(pl.up, 0.9); const body = v.clone(); v.project(eye); if (f.mode !== 'out' && (v.z > 1 || Math.abs(v.x) > 0.9 || Math.abs(v.y) > 0.9)) lost++;
      if (f.mode !== 'ride' && f.mode !== 'air') continue; up++; const [bu, bn] = s.frame.local(body.x, body.z); if (within(outline(s.wave, bu), bn, body.y)) soaked++;
      for (const k of [0.3, 0.55, 0.8]) if (within(outline(s.wave, u + (bu - u) * k), m + (bn - m) * k, c.at.y + (body.y - c.at.y) * k)) { hidden++; break; }
    }
    expect(wet / n).toBeLessThan(0.001); expect(lost / n).toBeLessThan(0.03); expect(hidden / up).toBeLessThan(0.07); expect(soaked / up).toBeLessThan(0.02); expect(fast).toBeLessThan(id === 'nazare' ? 80 : 40); expect(whirl).toBeLessThan(3.6);
  }, 30000);
  it('is judged like this', () => {
    const mean = (make: (wave: number) => Player, lag: number, waves = 5) => { const g = open(id, { seed: 42 }), { s } = g, hands = pilot(s, make, lag); suited(s); g.act.free(); for (let i = 0; i < waves; i++) { until(s, () => s.state === 'scored', 90, hands); s.on(); } return g.cards.reduce((a, c) => a + c.score, 0) / waves; };
    const a = mean(idle, 0.2, 1), b = mean(learner, 0.2), c = mean(good, 0.1); // Who does more is worth more. How much exactly the judges give for what is the affair of surf-score.test.ts.
    expect(a).toBeLessThan(2.7); expect(b).toBeGreaterThan(a); expect(b).toBeGreaterThan(1.5); expect(b).toBeLessThan(6.5); expect(c).toBeGreaterThan(4.5); expect(c).toBeLessThan(9.6); expect(c).toBeGreaterThan(b + 1.5);
  }, 30000);
});
