import { hash } from '../src/shared/geo';
import { boardOf } from '../src/surf/boards';
import type { Ride } from '../src/surf/ride';
import type { Session } from '../src/surf/session';
import type { BreakId, Controls, Cut, Surfer } from '../src/surf/types';
import type { Breaker } from '../src/surf/wave';

// Scripted players: one who only stands up, one who hits any key, one who is learning, and a good one.
// They see what a player sees, a little late, and have nothing but the keys.

/** What a player sees. `ahead`: metres in front of the falling lip; `end`: the last wall is near; `left`: metres to the end of the section. */
export interface Eye { mode: Surfer['mode']; s: number; reach: number; span: number; heading: number; speed: number; ahead: number; stage: number; tube: number; spin: number; high: number; end: boolean; kind: string; left: number; roof: boolean; drop: number | null }
export type Player = (e: Eye, c: Controls, dt: number, r: Ride, w: Breaker) => void;
export const free = (c: Controls) => { c.steer = c.go = c.stall = 0; c.load = c.pop = c.grab = false; };
export const sense = (x: number, dead = 0.12) => (Math.abs(x) < dead ? 0 : Math.max(-1, Math.min(1, x * 2)));
/** Paddles, and presses Space when the needle is here. True as long as that takes. */
export const start = (when = 0) => (e: Eye, c: Controls) => {
  if (e.mode === 'wait' || e.mode === 'paddle') { free(c); c.go = 1; c.pop = e.drop !== null && e.drop >= when; return true; }
  if (e.mode === 'popup') free(c); return e.mode === 'popup';
};
const dice = (seed: number) => { let k = 0; return () => hash(seed, k++, 77); };

export const idle = (): Player => { const up = start(); return (e, c) => { if (!up(e, c)) free(c); }; };
export const masher = (seed: number): Player => {
  const r = dice(seed + 5), up = start((r() - 0.5) * 0.6); let wait = 0;
  return (e, c, dt) => {
    c.pop = false; if (up(e, c) || (wait -= dt) > 0) return; wait = 0.25 + r() * 0.45; const was = c.load;
    c.steer = r() < 0.3 ? 0 : r() < 0.5 ? 1 : -1; c.go = r() < 0.35 ? 1 : 0; c.stall = !c.go && r() < 0.15 ? 1 : 0; c.load = r() < 0.25; c.grab = r() < 0.15; c.pop = was && !c.load;
  };
};
/** Keeps on the face, and tries a turn now and then. */
export const learner = (seed: number): Player => {
  const r = dice(seed + 9), up = start((r() - 0.5) * 0.35); let part = 0, left = 0, next = 2.5 + r() * 2;
  return (e, c, dt) => {
    c.pop = false; if (up(e, c)) return; free(c);
    if (part === 0 && (next -= dt) < 0 && e.speed > 6 && !e.roof) { part = 1; left = 0.9; }
    if (part === 1) { c.steer = e.s > 0.3 && e.heading > -0.7 ? -1 : 1; if ((left -= dt) < 0 || e.heading > 0.6) { part = 2; left = 1.1; } return; }
    if (part === 2) { c.steer = e.reach > 0.72 || left < 0.5 ? -1 : e.heading < 0.7 ? 1 : 0; if ((left -= dt) < 0 || (e.heading < -0.5 && e.reach > 0.4)) { part = 0; next = 2 + r() * 3.5; } return; }
    if (e.s > 0.72 && e.heading > -0.2) c.steer = -1; else if (e.s < 0.2 && e.heading < 0.2) c.steer = 1;
    if (e.ahead < 3) c.go = 1; if (e.ahead > 16 && e.s > 0.4) c.stall = 0.5;
  };
};
/** Knows what is coming, and has hands that do what they should. */
export const good = (seed: number): Player => {
  const r = dice(seed + 17), up = start((r() - 0.5) * 0.14); let plan: 'down' | 'up' | 'top' | 'cut' | 'run' | 'jump' | 'out' = 'down', time = 0, trick = 0, last = '';
  const go = (p: typeof plan) => { plan = p; time = 0; };
  return (e, c, dt) => {
    const was = c.load; c.pop = false; if (up(e, c)) return; free(c); time += dt;
    if (e.mode === 'air') { if (Math.abs(e.spin) < trick - 70) c.steer = -1; c.grab = time > 0.15 && e.high > 0.35; if (plan !== 'jump') go('down'); last = 'air'; return; }
    if (plan === 'jump' && last === 'air') go('down'); last = e.mode;
    // In the tube: not too deep, and out before it ends.
    if (e.roof || e.tube > 0.05) {
      const deep = e.stage - 1, want = e.left < 9 || e.end ? -0.3 : 0.5; c.go = deep > want ? 1 : 0; c.stall = deep < want - 0.25 && e.left > 12 ? 0.7 : 0; c.grab = deep > 0.3;
      c.steer = sense((0.42 - e.reach) * 2.2 - e.heading - 0.1); if (plan !== 'out') go('run'); return;
    }
    // The last wall: out over the back of it, in time.
    if (e.end) { if (plan !== 'out') go('out'); c.load = time > 0.1; c.steer = 1; c.go = 1; if (e.reach > 0.8 && e.heading > 0.5) { c.load = false; c.pop = true; } return; }
    if (e.kind === 'barrel' && e.stage < 1 && e.left > 10 && plan !== 'up' && plan !== 'top' && plan !== 'jump') { c.stall = e.ahead > 1.5 ? 1 : 0; c.steer = sense((0.4 - e.reach) * 2 - e.heading - 0.1, 0.15); plan = 'run'; return; }
    if (plan === 'run' && (e.ahead > 2.5 || time > 1.2)) go('down');
    if (plan === 'run' || (e.ahead < 2 && plan === 'down')) { c.go = 1; c.steer = Math.sign(sense((0.35 - e.s) * 2 - e.heading, 0.15)); return; }
    if (plan === 'down') { c.go = 1; if (e.s > 0.22) c.steer = e.heading > -0.75 ? -1 : 0; else go('up'); }
    if (plan === 'up') {
      c.load = e.kind === 'ramp' || was; c.steer = e.heading < (c.load ? 1.1 : 0.9) ? 1 : 0;
      if (((1 - e.reach) * e.span < 0.5 + 0.1 * e.speed && e.heading > 0.2) || time > 3.5) {
        if (c.load && e.speed > 7) { c.load = false; c.pop = true; trick = r() < 0.4 ? 360 : r() < 0.3 ? 180 : 0; go('jump'); } else go(e.ahead > 11 && e.stage < 0.5 ? 'cut' : 'top');
      }
    }
    if (plan === 'jump' && time > 0.8) go('down');
    if (plan === 'top') { c.steer = -1; if (e.heading < -0.45 || time > 0.9) go('down'); }
    if (plan === 'cut') { c.steer = -1; if (e.heading < -2.5 || e.ahead < 4 || time > 1.3) go('run'); }
  };
};

/** The board somebody sensible takes there. */
export const usual = (id: BreakId) => boardOf(id === 'nazare' ? 'gun' : id === 'pipeline' || id === 'teahupoo' ? 'stepup' : 'shortboard');
/** What there is to see right now. */
export function eyeOf(s: Surfer, ride: Ride, w: Breaker, into: Cut): Eye {
  const cut = w.cut(s.u, into), at = Math.max(s.u, w.peel), part = w.section(at + 4);
  return { mode: s.mode, s: s.s, reach: ride.reach, span: cut.span, heading: s.heading, speed: s.speed, ahead: s.u - w.peel, stage: cut.stage, tube: s.tube, spin: s.spin, high: s.high, end: part.kind === 'closeout' || w.section(w.peel + 16).kind === 'closeout', kind: part.kind, left: part.to - at, roof: cut.stage > 1 && cut.tube > 0.5 && s.s > -0.1, drop: ride.drop };
}

/** Plays through the keys of a whole session, as somebody at a keyboard would: a hand that wants half a turn taps. */
export class Pilot {
  private readonly c: Controls = { steer: 0, go: 0, stall: 0, load: false, pop: false, grab: false }; private readonly seen: Eye[] = []; private readonly cut: Cut = { height: 0, stage: 0, span: 1, tube: 0 }; private owed = 0; private player: Player | null = null; private sat = true; private up = false; waves = 0;
  constructor(private readonly s: Session, private readonly make: (wave: number) => Player, private readonly lag = 0.12) {}
  /** What the fingers do in the next step of the session. */
  step(dt: number) {
    const { s, c, seen } = this, { surfer } = s.moment; if (s.state !== 'surf') { this.sat = true; return; } if (this.up !== !!s.tally) { this.up = !this.up; this.sat ||= !this.up; }
    if (this.sat) { this.sat = false; this.player = this.make(this.waves++); seen.length = 0; for (const k of ['Space', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft']) s.key(k, false); }
    seen.push(eyeOf(surfer, s.ride, s.wave, this.cut)); while (seen.length > Math.round(this.lag / dt) + 1) seen.shift();
    this.player!({ ...seen[0], mode: surfer.mode }, c, dt, s.ride, s.wave);
    this.owed += c.steer; const tap = Math.abs(c.steer) > 0.85 ? Math.sign(c.steer) : this.owed > 0.5 ? 1 : this.owed < -0.5 ? -1 : 0; this.owed = Math.max(-1, Math.min(1, c.steer ? this.owed - tap : 0)); const side = (c.steer ? tap : 0) * s.frame.hand;
    s.key('KeyD', side > 0); s.key('KeyA', side < 0); s.key('KeyW', c.go > 0.3); s.key('KeyS', c.stall > 0.3); s.key('ShiftLeft', c.grab);
    if (surfer.mode === 'paddle') s.key('Space', c.pop); else s.key('Space', c.load);
  }
}
