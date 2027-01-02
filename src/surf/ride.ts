import { clamp, mix, smooth } from '../shared/geo';
import type { Board, Break, Controls, Cut, Deed, Grab, Mode, SectionKind, Spot, Surfer, TrickKind, Wave } from './types';

// The surfing itself: a board on the skin of the wave.
//
// Water runs up the face all the time and gravity pulls the board down it. A rail that holds turns one against the other into speed
// along the line: that is `push`, and it is strongest next to the falling lip and gone on the flat shoulder. So the break itself sets the
// pace: who is too far ahead slows down until it has caught up, who hangs back in the steep part is shot forward again. On top of that
// there is the speed one makes oneself: down the face and out of a good turn, and spent on the way up.
//
// All of it is arcade. The nose goes where the player wants it, the board follows as fast as the rail grips, and where a beginner would fall
// for no reason he could name, the board helps. What counts as a move is read off what the board has done, never off the keys.

const G = 9.81, DEG = 180 / Math.PI, STEP = 1 / 120;
const near = (a: number, b: number, dt: number, rate: number) => a + (b - a) * (1 - Math.exp(-dt * rate));
/** The way the nose points, lying down or sitting: to the shore. */
const ASHORE = -Math.PI / 2;
/** Nothing was finished in this step. */
const NONE: Deed[] = [];

/** Seconds the needle of the take-off needs from the middle to one end, and what still is good and perfect of that. */
const SWING = 1.5, GOOD = 0.33, BEST = 0.1;
/** No wave of the sea can be ridden as far as this, in metres. */
const ENDS = 2000;
/** So many seconds after the best moment it is too late: the wave rolls on. On the first waves of a life one is on one's feet then all the same. */
const SELF = 0.9, NEW = 2;
/** And after so many waves in a row that went by without one. */
const PITY = 2;
/** From this wave on, whoever stands up when the lip is already falling goes down with it. */
const SURE = 4;
/** Seconds without any key until the board stops looking after itself, how long it then takes to sink to the foot of the wave, and for how long a key that is only held down counts as one. */
const DOZE = 3.5, SINK = 2, HELD = 3;
/** Less of a turn than this was done by the player: then it was the board, and it has no name. */
const MINE = 0.4;
/** Metres. A hop that is lower is none: the board stays on the water. */
const HOP = 0.35;
/** A tail that lets go for less than so many degrees has only twitched. And seconds until it may do so again without losing speed. */
const LOOSE = 40, REST = 3;
/** Metres a second at which the water lifts or lowers whoever swims in it. */
const LIFT = 6;
/** With less time than this before the lip falls a wave is gone: Swell.next() is about to name the one behind it. */
const NEXT = 0.36;
/** A tube with less room than this, in metres from the middle, is none; and on a giant a gap nobody would look at is not one either. */
const ROOM = 0.5, GAP = 0.07;
/** The place on the skin just behind the crest. */
const OUT = 1.06;
/** Where one rides on top of the falling lip: just behind the fold of the crest. */
const ONTOP = 1.075;
/** Metres a second at which a lip that curls over pushes the board down the face. */
const DOWN = 11;
/** Seconds under water. */
const UNDER = 1.6;

export class Ride {
  readonly surfer: Surfer = {
    mode: 'wait', since: 0, u: 0, n: 0, y: 0, s: -1, vu: 0, vs: 0, speed: 0, heading: ASHORE, rate: 0, lean: 0, tube: 0, tubed: 0,
    high: 0, spin: 0, flip: 0, grab: 'none', crouch: 0, spray: 0, side: 0, slide: 0, flow: 0,
  };
  /** The needle of the take-off: -1 far too early, 0 now, 1 far too late. Null when there is none. */
  drop: number | null = null;
  /** Seconds on one's feet, metres ahead of the falling lip, and how close to the lip one is, 0 in the trough to 1. */
  seconds = 0; front = 0; reach = 0;
  /** As hard as the knees are bent for a jump, 0 to 1. */
  charge = 0;
  /** Waves one has stood up on in one's life. The first ones forgive more. session.ts knows better where somebody comes from; here only those of one visit are counted. */
  waves = 0; private gone = 0;
  /** This wave is over one day. Where it never is, in a river or on a wave without end, the place has its own ways with those who sleep, and the board helps for good. */ private ends = true;
  /** The speed this board settles at here, and the best it can do. */
  readonly trim: number; readonly best: number;

  // What the board is like.
  private readonly drag: number; private readonly power: number; private readonly agile: number; private readonly bite: number;
  /** People who asked for less motion see softer knocks and less bobbing. It rides the same. */ private readonly shake: number;
  /** Where the board really goes, on the skin. The nose is Surfer.heading. */
  private course = 0;
  // The wave at this place, asked once for every step.
  private readonly least: number; private gap = 9; private edgeAt: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 }; private cut: Cut = { height: 0, stage: 0, span: 1, tube: 0 }; private spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 }; private probe: Spot = { ...this.spot };
  private ceiling = 1; private was = 0; private peelWas = NaN; /** How fast the lip comes along, in metres a second. */ private run = 0;
  // The player's hands.
  private edge = 0; private idle = 0; private held = 0; private armed = 0; private round = false; /** Thrown back by the foam, for so long. */ private thrown = 0; private kick = 0; private shift = { n: 0, y: 0, left: 0, long: 1, /** And around the edge of a lip that is in the way. */ out: 0 }; private stored = 0; private beat = 0; private asked = 0;
  // Taking off.
  private caught = false; private timing = 0; private dropped = false; /** 1 after a perfect start, 0 after a bad one. */ private start = 1; /** Seconds without a hand on the board, which keys are down, and for how long it has been the same ones. */ private dozed = 0; private keys = 0; private same = 0; /** Seconds there still were to the last moment for a turn at the lip, when the key for it went down. Null while it is up. */ private ease: number | null = null;
  // Moves that are not finished yet.
  private turn = { sign: 0, from: 0, arc: 0, top: 0, low: 1, fast: 0, still: 0, stage: 0, at: 0, /** What of it was done with the key for it down, in radians. */ own: 0, /** Seconds until that key came. */ late: 0, /** And how much too early it came, in seconds before the last moment. */ ease: 9, time: 0, section: 'wall' as SectionKind, line: 0, roof: 0, press: 0 };
  private back: { arc: number; fast: number; critical: number; at: number; section: SectionKind; foam: boolean } | null = null;
  private sliding = { most: 0, fast: 0, critical: 0, at: 0, long: 0, last: -9, soon: false, section: 'wall' as SectionKind };
  private tubing = { time: 0, /** Seconds times how deep it was, and seconds on the line, or steering back to it. */ deep: 0, hand: 0, fast: 0, out: 0, section: 'barrel' as SectionKind };
  private floating = 0; private floats = { time: 0, stage: 0, fast: 0, own: false, section: 'wall' as SectionKind }; private down = 0;
  private jump = { time: 0, long: 1, peak: 0, from: 1, to: 0.6, v: 0, vu: 0, nose: 0, whirl: 0, tip: 0, tipping: 0, held: 0, grab: 'none' as Grab, free: false, old: 0, fast: 0, critical: 0, section: 'wall' as SectionKind, lost: 0, out: 0, up: 0, /** Seconds on the way up. */ rise: 0 };
  // Trouble on the way.
  private soak = 0; private brush = 0; private deepFor = 0; private slow = 0; private dug = 0; private shock = 0; private fell = 0; /** Left the wave over its back. */ private behind = false;
  private here: SectionKind = 'wall'; private done: Deed[] = NONE; private readonly b: Break; private readonly board: Board;

  constructor(b: Break, board: Board, calm = false) {
    this.b = b; this.board = board; this.shake = calm ? 0.35 : 1;
    const { wave } = b; this.least = Math.max(ROOM, GAP * wave.height);
    // The board settles a little faster than the wave breaks, whatever the numbers of the break are. So it can be ridden on any of them.
    this.trim = wave.peel * 1.18 * (0.87 + 0.25 * board.speed); this.best = Math.hypot(this.trim * 1.22, Math.sqrt(2 * G * wave.height * 1.1));
    this.power = clamp((G * 0.7 * wave.flow) / this.trim, 2.1, 4.4); this.drag = this.power / this.trim ** 2;
    this.agile = 2.55 * (0.72 + 0.5 * board.turn); this.bite = 36 * (0.78 + 0.45 * board.hold);
    this.wait();
  }

  private mode(m: Mode) { this.surfer.mode = m; this.surfer.since = 0; }
  /** How one got up, as `drop` shows it: 0 was the best moment. */
  get late() { return this.timing; }
  /** The wave one paddles for has got hold of the board. */
  get carried() { return this.caught; }
  /** In the air, and still on the way up. */
  get rising() { return this.surfer.mode === 'air' && this.jump.time < this.jump.long * 0.42; }

  /** Back to the line-up to sit there. */
  wait(): void {
    const s = this.surfer; this.mode('wait'); delete s.end; delete s.slip;
    s.u = s.n = s.vu = s.vs = s.speed = s.rate = s.lean = s.tube = s.tubed = s.high = s.spin = s.flip = s.crouch = s.spray = s.side = s.slide = s.flow = 0; s.heading = ASHORE; s.grab = 'none'; s.s = -1;
    this.settle();
  }
  private settle() {
    this.drop = null; this.caught = this.dropped = false; this.seconds = this.front = this.reach = this.charge = this.timing = this.edge = this.idle = this.held = this.armed = this.stored = this.asked = this.dozed = 0; this.sliding.last = -9; this.round = false; this.kick = this.thrown = this.shift.left = 0;
    this.turn.sign = 0; this.back = null; this.sliding.most = 0; this.tubing.time = this.tubing.out = 0; this.floating = this.floats.time = this.down = this.soak = this.brush = this.deepFor = this.slow = this.dug = this.shock = this.fell = 0; this.was = 0;
  }

  /** One step; hands back what was finished in it. Waves are stepped by the caller, before this. */
  step(dt: number, c: Controls, wave: Wave): Deed[] {
    this.done = NONE; if (!(dt > 0)) return NONE;
    const many = Math.max(1, Math.ceil(dt / STEP - 1e-6)), h = dt / many, now = wave.time;
    // The wave is a pure function of its clock. Turned back for the small steps, it makes no difference how many pictures a second there are.
    for (let i = 1; i <= many; i++) {
      const { mode } = this.surfer, on = mode === 'popup' || mode === 'ride' || mode === 'air' || mode === 'fall'; wave.time = now - h * (many - i); this.tick(h, c, wave, c.pop && i === 1);
      // Where that is in the water only matters once a picture, or when something else goes on from there.
      if (on && (i === many || this.surfer.mode !== mode)) this.place(wave);
    }
    wave.time = now; return this.done;
  }

  private tick(dt: number, c: Controls, w: Wave, pop: boolean) {
    const s = this.surfer; s.since += dt; if (this.shift.left > 0) this.shift.left -= dt;
    const { peel } = w, { peelWas } = this; this.peelWas = peel; this.run = peel < peelWas || Number.isNaN(peelWas) ? this.b.wave.peel : near(this.run, clamp((peel - peelWas) / dt, 0, this.trim * 1.3), dt, 8);
    if (s.mode === 'wait') this.sit(dt, c, w); else if (s.mode === 'paddle') this.paddle(dt, c, w, pop); else if (s.mode === 'fall') this.tumble(dt, w); else if (s.mode === 'out') this.drift(dt, w);
    else { this.seconds += dt; if (s.mode === 'air') this.fly(dt, c, w); else this.surf(dt, c, w, pop && s.mode === 'ride'); }
    s.flow = Math.max(0, s.flow - dt * 0.03);
  }

  // ---- In the line-up ----

  private rest(w: Wave) { const s = this.surfer; s.s = w.find(s.u, s.n - w.n); w.at(s.u, clamp(s.s, -1, 2), this.spot); s.y = s.s > -1 && s.s < 2 ? this.spot.y : 0; }
  private sit(dt: number, c: Controls, w: Wave) {
    const s = this.surfer; s.u = near(s.u, 0, dt, 1.5); s.n = near(s.n, 0, dt, 0.9); s.heading = near(s.heading, ASHORE, dt, 5); s.speed = near(s.speed, 0, dt, 2); s.vu = s.vs = 0; s.crouch = near(s.crouch, 0, dt, 5); s.rate = s.lean = 0; s.spray = near(s.spray, 0, dt, 6); this.rest(w);
    const left = w.until(s.u);
    if (c.go > 0.3 && left < this.moment(w) + 4.5 && left > NEXT) { this.settle(); delete s.end; delete s.slip; this.mode('paddle'); } else if (left > 0 && left < NEXT) s.end = 'missed';
  }
  /** So many seconds before the lip falls is the best moment to stand up: later for a small quick wave, earlier for a giant. */
  private moment(w: Wave) { return 0.9 * (w.height / 3.6) ** 0.4 + 0.06; }
  private paddle(dt: number, c: Controls, w: Wave, pop: boolean) {
    const s = this.surfer, tow = !!this.b.wave.tow, best = this.moment(w), left = w.until(s.u), size = (w.height / 3.6) ** 0.4;
    this.asked = c.go > 0.3 ? 0 : this.asked + dt;
    const fast = tow ? this.trim * 0.62 : 1.1 + 1.3 * this.board.paddle;
    s.speed = near(s.speed, fast, dt, tow ? 1.2 : 2.5); s.heading = near(s.heading, tow ? -1.15 : ASHORE + 0.25, dt, 2); s.vu = near(s.vu, tow ? 3.2 : 0.5, dt, 1.5); s.u += s.vu * dt; s.crouch = near(s.crouch, tow ? 0.35 : 0, dt, 5);
    // First one only creeps forward; once the wave has got hold of the board it comes along.
    const own = w.find(s.u, s.n - w.n), want = 0.6 * smooth(best + 1.4 * size, best, left) + 0.22 * smooth(best, best - 0.7, left);
    if (!this.caught) { s.n += Math.max(0, 0.7 - s.n) * dt; s.s = own; if (left < best + Math.min(0.8 * size, 1) && own > want - 0.6) { if (this.asked < 0.2) this.caught = true; else if (own > 0.5) return this.miss(); } }
    if (this.caught) { s.s = clamp(near(s.s, want, dt, 4), -1, 1); w.at(s.u, s.s, this.spot); s.n = w.n + this.spot.n; s.y = this.spot.y; } else this.rest(w);
    this.drop = left < best + SWING ? clamp((best - left) / SWING, -1, 1) : null;
    // Whoever stops paddling before the wave has him stays in the line-up.
    if (!this.caught) { if (this.asked > 0.7) { this.drop = null; this.mode('wait'); } else if (left < 0.2) this.miss(); return; }
    if (pop && this.drop !== null && this.drop > -0.75) this.stand(w, left, true); else if (left < Math.max(best - SELF, 0.25)) { if (this.waves < NEW || this.gone >= PITY) this.stand(w, left, false); else { this.gone++; this.miss(); } }
  }
  private miss() { const s = this.surfer; this.drop = null; s.end = 'missed'; this.mode('wait'); }
  private stand(w: Wave, left: number, self: boolean) {
    const s = this.surfer, late = (this.moment(w) - left) / SWING, off = Math.abs(late), slack = 0.04 * this.board.paddle, tow = !!this.b.wave.tow;
    this.timing = late; this.drop = null; this.seconds = this.gone = 0; this.ends = this.b.wave.length < ENDS && w.section(this.b.wave.length + 50).kind === 'closeout';
    // The lip is on its way down already, and takes along whoever stands up under it.
    if (this.waves++ >= SURE && self && late > GOOD + slack) return this.end('wipeout', 'late');
    this.mode('popup');
    // A perfect one runs at once. Too early the wave has nothing to give yet, too late one only just stays ahead of it.
    const good = this.start = self ? 1 - smooth(BEST + slack, GOOD + slack, off) : -0.6;
    this.kick = this.trim * ((tow ? 0.72 + 0.14 * good : mix(late < 0 ? 0.46 : 0.62, 0.86, good)) + 0.06 * (this.board.paddle - 0.5));
    this.course = s.heading; s.rate = 0; this.was = this.cut.stage; s.spray = 0.3;
  }

  // ---- On the wave ----

  /** The highest place one can ride at: the crest, or under a lip that curls over where the face has gone past upright. */
  private top(w: Wave, u: number, stage: number) {
    if (stage < 0.4) return 1;
    const lean = 0.36; if (w.at(u, 0.97, this.probe).tn < lean && w.at(u, 0.85, this.probe).tn < lean) return 1;
    let lo = 0.3, hi = 0.97; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (w.at(u, m, this.probe).tn < lean) lo = m; else hi = m; }
    return lo;
  }
  /** What the place is like, for a move that is done there now: how close to the steepest part. */
  private critical() { return smooth(0.12, 1.1, this.cut.stage); }
  private tell(kind: TrickKind, d: Partial<Deed> & Pick<Deed, 'at' | 'speed' | 'amount' | 'critical' | 'clean' | 'section'>) {
    const deed: Deed = { kind, ...d, speed: clamp(d.speed / this.best, 0, 1), critical: clamp(d.critical, 0, 1), clean: clamp(d.clean, 0, 1) };
    if (this.done === NONE) this.done = []; this.done.push(deed); this.surfer.flow = Math.min(1, this.surfer.flow + 0.1 + 0.12 * deed.critical);
  }

  private surf(dt: number, c: Controls, w: Wave, pop: boolean) {
    const s = this.surfer, { cut, spot, board, b } = this, up = s.mode === 'popup';
    w.cut(s.u, cut); const { stage, height } = cut, span = Math.max(cut.span, 0.5), top = this.ceiling = near(this.ceiling, this.top(w, s.u, stage), dt, 25), low = s.s < 0;
    w.at(s.u, clamp(s.s, -1, ONTOP), spot); const mid = w.at(s.u, 0.55, this.probe), steep = mid.tn > 0 ? 1 : mid.ty, tilt = spot.tn > 0 ? 1 : Math.max(spot.ty, 0), q = s.s / top; this.reach = clamp(q, 0, 1);
    this.front = s.u - w.peel; const ending = w.section(w.peel + 14).kind === 'closeout', kind = w.section(s.u).kind;
    /** Small waves are ridden as if they were longer from top to bottom, or nobody could keep up with them. */
    const room = clamp(span / 6.6, 0.45, 1);
    /** Metres to the curtain. Who is on the other side of it is in the open, whatever hangs over the wave. */
    const tip = stage >= 1 && cut.tube > this.least ? w.lip(s.u, 1, this.edgeAt) : null, gap = this.gap = tip ? tip.n - spot.n : 9;
    const roof = !!tip && gap > -0.1 && stage < 2.3 && !this.floating, depth = roof ? clamp((stage - 1) / 1.1, 0.02, 1) : 0;
    const time = w.time, steer = up ? 0 : clamp(c.steer, -1, 1), go = up ? 0 : clamp(c.go, 0, 1), stall = up ? 0 : clamp(c.stall, 0, 1);

    // --- Hands ---
    const firm = Math.abs(steer); this.edge = firm > 0.05 ? Math.min(firm, this.edge + dt * 3.2) : near(this.edge, 0, dt, 12); this.idle = firm > 0.05 ? 0 : this.idle + dt;
    this.held = c.load && !up ? this.held + dt : 0; if (c.load && !up) this.charge = Math.min(1, this.charge + dt / 0.42); else if (this.armed <= 0) this.charge = near(this.charge, 0, dt, 7);
    this.beat += dt * (2 + 5 * go);
    // The board looks after itself, but not for ever: without a hand on it the line sinks, and the foam comes closer. In a tube it is right to keep still for a while.
    const keys = Math.round(steer * 4) + (go > 0.3 ? 16 : 0) + (stall > 0.2 ? 32 : 0) + (c.load ? 64 : 0) + (c.grab ? 128 : 0); this.same = keys === this.keys ? this.same + dt : 0; this.keys = keys;
    this.dozed = up || !this.ends ? 0 : keys && this.same < HELD ? Math.max(0, this.dozed - dt * 8) : Math.min(DOZE + SINK, this.dozed + dt * (roof ? 0.5 : 1)); const asleep = smooth(DOZE, DOZE + SINK, this.dozed);
    if (pop && this.charge > 0.12) this.armed = 0.38;

    // --- The nose ---
    const sweep = b.wave.flow * 0.42 * (0.25 + 0.75 * smooth(0, 0.6, stage)) * smooth(-0.15, 0.2, s.s) + b.wave.drift * 0.9 * smooth(0.15, -0.1, s.s);
    const v = Math.max(s.speed, 0.5); let most = Math.min(this.agile, (this.bite * (1 + 0.3 * this.charge)) / v) * smooth(0.5, 4, v), want: number, h = s.heading;
    /** In the tube the board helps a beginner through the first seconds. The longer it lasts, the more of it is one's own. */ const help = roof && this.ends ? mix(1, 0.1, smooth(0.6, 3, s.tubed)) : 1;
    // Where it goes when nobody steers: along the line, in the middle of the face; lower for more speed when the lip is close, higher when far ahead.
    const calmLine = -Math.asin(clamp((sweep * room) / v, 0, 0.5)); let level = roof ? 0.4 * top : 0.43 + 0.16 * smooth(0.35, 0.05, stage) - 0.1 * smooth(0.7, 1, stage) - 0.34 * smooth(1, 0.4, this.seconds / (1.6 * Math.sqrt(span / 5)));
    if (go > 0.3 && !roof) level += 0.1 * Math.sin(this.beat); if (this.wet(s.s, stage) > 0.05) level = 0.12; level = mix(level, 0.06, asleep);
    const aim = clamp(calmLine + clamp((level - s.s) * 1.5, -0.75, 0.75), -0.85, 0.6), lost = aim - h, self = clamp(lost * 3.2, -2.1, 2.1) * smooth(0.12, 0.7, this.idle) * help;
    if (up) want = clamp((-0.95 - h) * 5, -5, 5);
    else if (firm > 0.05) {
      if (h < -1.3 && stage < 1) most *= 1.3; if (steer < 0) most *= 1 + 0.55 * smooth(0.55, 0.9, q) * smooth(-0.9, -0.1, h); else most *= 1 + 0.3 * smooth(0.4, 0.05, s.s) * (0.4 + 0.6 * this.charge);
      want = Math.sign(steer) * most * (0.55 * firm + 0.45 * this.edge);
      // Two soft stops. Next to the foam nobody means to turn all the way round into it, and the nose does not go over backwards.
      if (steer < 0 && h < -0.95 && h > -1.95) want *= mix(1, smooth(-1.62, -0.95, h), smooth(0.3, 0.5, stage)); if (steer > 0 && h > 0.9) want *= mix(0.35, 1, smooth(1.2, 0.9, h)) * smooth(1.5, 1.25, h);
    } else want = self * (h < -1.3 ? 1.4 : 1);

    // At the lip the board comes round by itself, as late as it can, unless the knees are bent for a jump.
    const climb = v * Math.sin(this.course) * room + sweep * room, left = (top - s.s) * span, slack = left / Math.max(climb, 0.5) - Math.max(h, 0.3) / (this.agile * 3);
    if (steer < -0.3) { if (this.ease === null) this.ease = slack; } else this.ease = null;
    if (!up && !low && !roof && this.held === 0 && this.armed <= 0 && !this.floating && h > 0.15) {
      const need = (climb * Math.max(h, 0.3)) / (this.agile * 1.5 * 2) + 0.12;
      if (left < need) { const flat = h < 0.5 && steer > 0.3 && stage > 0.66 && top > 0.85; if (!flat) { want = Math.min(want, -this.agile * 1.35 * smooth(0.5, 3, v)); } }
    }
    // Under the roof small turns are enough, and whoever was on the way up when it came down is pulled in below it.
    if (roof) { if (firm > 0.05) want *= 0.5; const high = smooth(0.66, 0.8, q) * smooth(-0.35, 0, h), flat = Math.max(smooth(0.06, -0.06, s.s), smooth(1.4, 0.7, gap)) * smooth(0.3, 0, h); want = mix(mix(want, -this.agile * 1.2, high * (steer > 0.3 ? 0.35 * help : help)), 1.8, flat * (steer < -0.3 ? 0.35 * help : help)); }
    if (this.down > 0.3) want = clamp((-0.75 - h) * 8, -6, 6);
    // In the trough it pulls out, or the wave would run away without it.
    if (!up && s.s < 0.02 && h < -0.2 && h > -1.8) want = Math.max(want, steer > -0.3 ? 1.5 : mix(-9, 1.8, smooth(-0.1, -0.4, s.s)));
    // Foam throws the nose round, back to where it is open.
    const foamy = this.wet(s.s, stage); if (!up && foamy > 0.1 && h < -1.35) want = Math.max(want, 3.2 * smooth(0.1, 0.5, foamy));
    // Off the foam at the end of a cutback it is a good deal quicker, and nobody is swallowed while that lasts.
    if (this.thrown > 0) { this.thrown -= dt; if (h < -0.5) want = Math.max(want, 4.6); }

    // The tail lets go when it is asked to, or when the turn was too much for it.
    const loose = c.grab && !roof && !up && !this.floating && v > this.trim * 0.45 && (firm > 0.3 || s.slide > 0.15) ? 1 : 0;
    s.slide = loose ? Math.min(1, s.slide + dt * 2.3) : Math.max(0, s.slide - dt * 3.6); if (s.slide) want *= 1 + 0.5 * s.slide;
    s.rate = near(s.rate, want, dt, up ? 9 : 13);

    // --- Tube and trouble ---
    if (roof) {
      // Water in a tube never stands still. The deeper, the more the line wobbles; a hand on the rail calms it.
      const wob = (0.35 + 1.5 * depth) * (1 + 0.3 * s.tubed + 0.08 * s.tubed * s.tubed) * (1.25 - 0.5 * board.hold) * (c.grab ? 0.55 : 1), t = time * 2.1 + w.seed % 97;
      s.rate += wob * (Math.sin(t * 1.9) + 0.7 * Math.sin(t * 3.1 + 1.3)) * dt * 9;
    }
    // Landed backwards: the nose comes round while the board goes on as it did.
    if (this.round) { s.rate = (this.course - s.heading) * 9; if (Math.abs(s.heading - this.course) < 0.35) this.round = false; }
    h += s.rate * dt; const far = clamp(h, -3.7, 1.7 + (this.round ? 2 : 0)); if (far !== h) s.rate = 0; h = s.heading = far;
    const slip = this.round ? 0 : h - this.course, grip = mix(14, 1.5, s.slide); this.course += clamp(slip * (1 - Math.exp(-grip * dt)), (-this.bite * 1.7 * dt) / v, (this.bite * 1.7 * dt) / v);
    const a = this.course, sin = Math.sin(a), cos = Math.cos(a);

    // --- Speed ---
    const line = s.s < 0 ? 0.5 * smooth(-0.5, 0, s.s) : 0.5 + 0.5 * smooth(0, 0.55, s.s), push = roof ? 0.86 + 0.75 * depth + 0.05 * s.tubed : (0.16 + 0.84 * smooth(-0.02, 0.45, stage)) * clamp(0.3 + 0.85 * steep, 0, 1.1) * line;
    let f = this.power * push * clamp(this.trim / v, 1, 2.6) * (1 + 0.34 * Math.max(this.start, 0) * smooth(3.4, 2.4, this.seconds)) - G * tilt * room * sin - this.drag * v * v * (1 + 0.3 * smooth(0, -0.5, s.s)) - 0.035 * Math.abs(s.rate) * v - v * 1.5 * Math.sin(slip) ** 2;
    // Pumping: pressing where it goes down, light feet where it goes up. Just holding the key helps a little.
    f += go * (roof ? 4 : 0.22 * this.power) + (sin < -0.12 ? go * 0.42 * G * tilt * room * -sin : sin > 0.12 && go < 0.3 ? 0.14 * G * tilt * room * sin : 0);
    f -= stall * (3 + 0.14 * v) + (1 - this.start) * 0.55 * v * smooth(2.4, 0.8, this.seconds);
    // What is pressed into a good turn at the bottom comes back on the way up.
    if (s.rate > 0.8 && s.s < 0.4 && a < 0.5) this.stored = Math.min(1, this.stored + dt * (s.rate / this.agile) * (1.1 + 1.3 * this.charge)); else if (a > 0.25 && this.stored > 0) { const give = Math.min(this.stored, dt * 2.6); this.stored -= give; f += (give / dt) * (1.1 + 0.12 * v); } else this.stored = Math.max(0, this.stored - dt * 0.8);
    const wet = this.floating || this.down > 0 ? 0 : this.wet(s.s, stage) * (roof ? 0 : 1); f -= wet * 0.08 * v;
    // Close to the falling lip, or in front of the foam, the wave shoves from behind, and the more so the slower one is.
    if (!roof && cos > -0.2 && stall < 0.2) f += (1 - asleep) * 5 * smooth(0.5, 1.05, stage) * smooth(this.trim * 1.2, this.trim * 0.75, v) * smooth(-0.6, -0.1, s.s);
    s.speed = clamp(s.speed + f * dt, 0, this.best * 1.15); if (this.kick) { s.speed = near(s.speed, this.kick, dt, 14); if (Math.abs(s.speed - this.kick) < 0.03 * this.kick) this.kick = 0; } if (asleep) s.speed = near(s.speed, Math.min(s.speed, mix(0.7, 0.45, smooth(8, 25, this.front)) * b.wave.peel), dt, 1.6 * asleep);

    // --- Where that leads ---
    // Turned back towards the foam it is carried along with the wave, or the lip would be past before the turn is done.
    const turned = smooth(0.35, -0.5, cos) * smooth(1.15, 0.85, stage), foam = roof || this.floating ? 0 : (1 - asleep) * 5.4 * smooth(0.85, 1.5, stage) * smooth(-0.7, -0.2, s.s) * smooth(-0.8, 0, cos);
    s.vu = s.speed * (cos < 0 ? cos * 0.35 : cos) + s.speed * 0.26 * sin * sin * (1 - turned) + this.run * 0.5 * turned + (this.thrown > 0 ? 3.5 : 0) + foam;
    s.vs = (s.speed * sin + sweep - wet * 3.2 - (roof ? 7 * smooth(0.72, 1, q) : 0)) * room;
    // The last bit to the lip is the slowest, so that the line gets a round top.
    if (s.vs > 0 && !this.held && this.armed <= 0 && !this.floating) s.vs *= 1 - 0.8 * smooth(0.84, 1, q);
    const length = low ? b.wave.height * 1.8 + 4 : span, before = s.s;
    if (this.floating) this.float(dt, c, w, top); else {
      s.s += (s.vs * dt) / length;
      // Down with the lip as fast as water falls, and a giant's face is long: it lasts until one is down.
      if (this.down > 0) { this.down = Math.max(this.down - dt, s.s > 0.5 ? dt : 0); s.s -= dt * Math.min(1.3, (4 + 0.5 * s.speed) / length) * smooth(0.1, 0.35, s.s) * (1 - Math.max(this.shift.left, 0) / this.shift.long); this.course = near(this.course, -0.7, dt, 5); }
    }
    s.u += s.vu * dt;
    if (!this.floating && s.s > top - 0.015) this.crest(w, c, top, stage, ending, steer, before - (DOWN * dt) / span);
    if (s.mode !== 'ride' && s.mode !== 'popup') return;
    if (!this.floating && this.armed > 0) { this.armed -= dt; if (s.s > top * 0.78 && h > 0.15 && !roof && this.launch(w, c, ending, 1)) return; }

    if (up) { if (s.since > 0.42) { this.mode('ride'); this.idle = 0.4; } }
    else this.judge(dt, steer, kind);
    this.looks(dt, roof, stage, go, stall);

    // --- Ends ---
    if (roof) this.inside(dt, steer, top, depth, kind); else if (this.tubing.time) this.outside(dt, stage);
    s.tube = near(s.tube, depth, dt, depth > s.tube ? 9 : 14); if (!roof && s.tube < 0.015) s.tube = 0;
    if (s.mode !== 'ride' && s.mode !== 'popup') return;
    // The curtain comes down just behind those who are out in front of the trough: a splash and a fright.
    if (this.was < 1 && stage >= 1 && cut.tube > this.least && !roof && !this.floating && this.down <= 0 && s.s > -0.6) { this.shock = 1; s.spray = 1; s.speed *= 0.85; }
    this.was = stage;
    if (stage > 1.05 && !roof && !this.floating) {
      const bad = this.down > 0 || this.thrown > 0 ? 0 : Math.max(smooth(1.5, 2.3, stage), wet * smooth(1.1, 1.7, stage), asleep * smooth(1, 1.2, stage)) * (s.s < -0.55 ? 0.3 : 1) * (stage > 2.6 ? 2 : 1);
      this.soak += dt * bad; if (this.soak > 1) return this.end('closeout', kind === 'closeout' ? 'shut' : 'foam');
    } else this.soak = Math.max(0, this.soak - dt * 1.2);
    this.dive(dt, steer, steep);
    if (s.mode !== 'ride') return;
    // Too slow, too far out in front, or the wave has gone by below: it is over, and nobody got hurt.
    this.slow = s.speed < 2.6 || s.s < -0.86 || height < 0.28 * b.wave.height ? this.slow + dt : 0; if (this.slow > 0.9) this.leave();
  }
  /** How much of the foam that rolls down the face is where the board is, 0 to 1. */
  private wet(s: number, stage: number) { if (stage < 0.85 || this.cut.tube > this.least) return 0; const edge = 1 - smooth(0.62, 2.3, stage); return smooth(edge - 0.06, edge + 0.22, s) * smooth(0.85, 1.25, stage); }
  private place(w: Wave) {
    const s = this.surfer, k = this.shift; w.at(s.u, clamp(s.s, -1, 2), this.spot); s.n = w.n + this.spot.n; s.y = this.spot.y + (s.mode === 'fall' ? this.fell : s.high);
    if (s.mode === 'air') { s.n += this.jump.out; s.y += this.jump.up; } if (k.left > 0) { const x = k.left / k.long, q = smooth(0, 1, x); s.n += k.n * q + k.out * (1 - Math.abs(2 * x - 1) ** 3); s.y += k.y * q; }
  }
  /** To another place on the skin, such as down from the lip with the falling water: the way there takes a while. */
  private move(w: Wave, to: number, long: number) { const s = this.surfer, k = this.shift; this.place(w); const { n, y } = s; k.left = 0; s.s = to; this.place(w); k.n = n - s.n; k.y = y - s.y; k.left = k.long = long;
    // The straight way leads through the crest of a big wave, so it goes around its edge.
    k.out = this.cut.height > 6 ? clamp(this.cut.stage > 0.62 ? this.open(w) + w.n + 0.5 - (n + s.n) / 2 : 0, 0.09 * this.cut.height, 5) : 0; }

  /** At the very top. */
  private crest(w: Wave, c: Controls, top: number, stage: number, ending: boolean, steer: number, least: number) {
    const s = this.surfer, h = s.heading;
    // Nobody jumps through a roof.
    if (this.held > 0 && h > 0.25 && s.speed > this.trim * 0.35 && !(stage >= 1 && stage < 2.3 && this.cut.tube > this.least && this.gap > -0.1)) { if (stage < 0.26 || (ending && steer > 0.3)) return this.over_(true); if (this.launch(w, c, ending, 0.8)) return; }
    // Flat along the top while the lip falls: one rides on it.
    if (s.mode === 'ride' && stage > 0.66 && stage < 1.5 && top > 0.85 && h > -0.45 && h < 0.75 && s.speed > this.trim * 0.55 && steer > -0.3) {
      this.floating = 1e-6; const f = this.floats; f.time = 0; f.stage = stage; f.fast = s.speed; f.section = w.section(s.u).kind; return;
    }
    // A lip that curls over takes the place away from under the board. It comes down quickly then, but it does not jump.
    s.s = Math.min(s.s, Math.max(top, least)); if (this.course > 0) this.course = Math.max(0, this.course - 0.2);
    // Out on the flat shoulder a slow board is simply left behind.
    if (stage < 0.2 && s.speed < this.trim * 0.45) this.leave();
  }
  private float(dt: number, c: Controls, w: Wave, top: number) {
    const s = this.surfer, f = this.floats, { stage } = this.cut; f.time += dt; f.stage = Math.max(f.stage, stage); f.fast = Math.max(f.fast, s.speed);
    s.s = near(s.s, ONTOP, dt, 12); s.vs = 0; s.heading = near(s.heading, 0.05, dt, 6); this.course = near(this.course, 0, dt, 8); this.floating += dt;
    // The lip carries it along, for a while.
    s.vu = Math.max(s.vu, Math.min(this.run * 1.1, this.trim * 1.35)); s.speed = Math.max(s.speed - dt * 0.5, this.trim * 0.3);
    if ((f.time > 0.25 && (c.steer < -0.3 || stage < 0.5)) || f.time > 2.3 || (stage > 2.3 && f.time > 0.4) || (f.time > 0.9 && stage > 1.7 && c.steer < 0.3)) {
      this.floating = 0; f.own = c.steer < -0.3 || !this.ends; this.down = 0.75; this.kick = Math.max(s.speed, this.trim * 0.9); this.turn.sign = 0;
      // Down with the falling water: in front of a lip that throws, along the face where it only crumbles.
      const long = Math.sqrt(Math.max(this.cut.span, 2) / 6); if (top > 0.85) this.move(w, top * 0.9, 0.3 * long); else this.move(w, 0.3, 0.6 * long);
    }
  }
  /** Over the back and out, on purpose or not. */
  private over_(meant: boolean) {
    const s = this.surfer, d = { at: this.seconds, speed: s.speed, amount: clamp(this.charge * 0.6 + (s.heading / 1.6) * 0.4, 0, 1), critical: this.critical() * 0.5, clean: 0.45 + 0.35 * clamp(s.speed / this.trim, 0, 1) + 0.2 * this.charge, section: this.here };
    if (meant) { this.finish(); this.tell('kickout', d); } this.leave();
  }
  private leave() { const s = this.surfer; if (s.mode === 'out') return; this.finish(); s.end = 'kickout'; s.slide = 0; this.behind = s.s > 0.9 * this.ceiling; this.mode('out'); }
  /** slip: what was done wrong, in one word for the screen to make a hint of. late: stood up under the falling lip; nose: straight down into the flats; slid: the tail let go for too long; high, low, deep: where in the tube it ended; sideways, tipped: how one came down; foam: too slow, it caught up; shut: still there when all of the wave came down. */
  private end(why: NonNullable<Surfer['end']>, slip?: 'late' | 'nose' | 'slid' | 'high' | 'low' | 'deep' | 'sideways' | 'tipped' | 'foam' | 'shut') {
    const s = this.surfer; s.end = why; if (slip) s.slip = slip; s.grab = 'none'; s.slide = 0; s.spray = 1; s.flow = 0; this.fell = s.high; this.behind = false; this.drop = null; this.mode('fall');
  }

  // ---- In the tube ----

  private inside(dt: number, steer: number, top: number, depth: number, kind: SectionKind) {
    const s = this.surfer, t = this.tubing; if (!t.time) { t.deep = t.hand = t.fast = 0; t.section = kind; this.brush = this.deepFor = 0; s.tubed = 0; }
    t.time += dt; t.out = 0; s.tubed += dt; t.deep += depth * dt; const need = (0.42 - s.s / top) * 2.2 - s.heading - 0.1; t.hand += dt * (Math.abs(need) < 0.25 || steer * need > 0 ? 1 : Math.abs(steer) > 0.05 ? 0 : 0.35); t.fast = Math.max(t.fast, s.speed);
    // Too high and the roof takes the head, too low and the curtain does. A touch is allowed.
    const q = s.s / top, off = Math.max(smooth(0.86, 1.02, q), smooth(0.9, 0.1, this.gap)); this.brush = off > 0 ? this.brush + dt * off * (steer > 0.3 && q > 0.5 || steer < -0.3 && q < 0.5 ? 1 : 0.45) : Math.max(0, this.brush - dt);
    this.deepFor = depth > 0.88 ? this.deepFor + dt : Math.max(0, this.deepFor - dt * 0.7);
    // Nobody gets a tube for nothing: who has let go of everything before is where the foam comes first.
    if (t.time > 0.25 && this.dozed > DOZE + SINK / 2) return this.end('closeout', 'foam');
    if (this.brush > 0.3 + 0.2 * this.board.hold || this.deepFor > 0.4 + 0.5 * this.board.hold) this.end('clipped', this.brush <= 0.3 + 0.2 * this.board.hold ? 'deep' : q > 0.5 ? 'high' : 'low');
  }
  /** How deep it was, over the whole of it: a blink at the back of it does not make a shallow one deep. */
  private deep() { const t = this.tubing; return 0.3 + 0.7 * Math.min(1, (1.5 * t.deep) / Math.max(t.time, 0.1)); }
  /** How much of it was spent on the line or on the way back to it, rather than rocking up and down until it is over. */
  private calmly() { const t = this.tubing; return 0.35 + 0.65 * smooth(0.6, 0.86, t.hand / Math.max(t.time, 0.1)); }
  private outside(dt: number, stage: number) {
    const t = this.tubing, s = this.surfer; t.out += dt;
    // Out in the open again, or at least out in front of the foam when the roof came down. Otherwise it was no tube, it was a wash.
    if (stage < 0.97 ? t.out > 0.08 : t.out > 0.9) {
      if (t.time > 0.35) this.tell('tube', { at: this.seconds, speed: t.fast, amount: t.time, critical: this.deep(), clean: (stage < 1 ? 1 : stage < 1.7 ? 0.7 : 0.35) * this.calmly(), section: t.section });
      t.time = t.out = 0; s.tubed = 0; this.brush = this.deepFor = 0;
    }
  }

  /** The nose digs in at the foot of a steep face when one goes straight down it. */
  private dive(dt: number, steer: number, steep: number) {
    const s = this.surfer, fall = (-Math.sin(this.course) * s.speed) / this.trim; this.dug = Math.max(0, this.dug - dt);
    if (s.s < 0.1 && s.s > -0.1 && this.course < -1.2 && this.course > -2 && fall > 0.95 && steep > 0.7 && steer < -0.2 && this.dug < 3.3) {
      if (this.dug > 0) return this.end('wipeout', 'nose'); this.dug = 4; this.shock = 1; this.kick = s.speed * 0.62; s.spray = 1;
    }
  }

  // ---- Reading the moves ----

  private judge(dt: number, steer: number, kind: SectionKind) {
    const s = this.surfer, t = this.turn, stage = this.cut.stage, q = this.reach, sign = Math.abs(s.rate) < 0.45 ? 0 : Math.sign(s.rate); this.here = kind;
    if (!this.dropped && (s.s < 0.3 || this.seconds > 1.3)) {
      this.dropped = true; const late = this.timing, off = Math.abs(late), shape = this.b.wave;
      this.tell('drop', { at: this.seconds, speed: s.speed, amount: clamp(0.5 + late, 0, 1), critical: 0.22 + 0.3 * shape.steep * (0.5 + 0.5 * shape.hollow) + 0.12 * smooth(4, 14, shape.height) + clamp(late * 1.1, -0.3, this.start < 0 ? 0 : 0.36), clean: this.start < 0 ? 0.1 : 1 - 0.45 * smooth(BEST, GOOD, off) - 0.4 * smooth(GOOD, 0.7, off), section: kind });
    }
    if (this.round) { t.sign = 0; this.sliding.most = 0; return; }
    if (sign && sign !== t.sign) { if (t.sign) this.turned(); t.sign = sign; t.from = s.heading; t.arc = t.fast = t.still = t.stage = t.own = t.late = t.time = t.top = t.roof = t.press = 0; t.low = 1; t.at = this.seconds; t.section = kind; t.line = s.speed; }
    if (t.sign) {
      t.time += dt; t.arc += s.rate * dt; if (s.tube > 0) t.roof += dt; t.press = Math.max(t.press, this.charge); t.fast = Math.max(t.fast, s.speed); if (q > t.top) { t.top = q; t.stage = stage; } t.low = Math.min(t.low, s.s); if (steer * t.sign > 0.2) { if (!t.own) t.ease = this.ease ?? 9; t.own += Math.abs(s.rate) * dt; } else if (!t.own) t.late += dt;
      t.still = sign ? 0 : t.still + dt; if (t.still > 0.07) { this.turned(); t.sign = 0; }
    }
    // Back into the foam and off it again.
    const back = this.back; if (back) {
      back.critical = Math.max(back.critical, this.critical() * 0.9);
      // The foam throws it back. It has to be foam: under a lip that flies there is nothing to lean on.
      if (!back.foam && stage > 0.86 && s.heading < -1.35 && (stage < 1 || this.cut.tube < this.least)) { back.foam = true; back.critical = Math.max(back.critical, 0.85); this.shock = 0.6; this.kick = Math.max(s.speed, this.trim * 0.95); this.thrown = 1.1; this.soak = 0; s.spray = 1; }
      if (s.heading > -0.95) { this.tell(back.foam ? 'roundhouse' : 'cutback', { at: this.seconds, speed: back.fast, amount: back.foam ? back.arc + 70 : back.arc, critical: back.critical, clean: clamp(0.5 + 0.55 * (s.speed / this.trim), 0, 1), section: back.section }); this.back = null; t.from = s.heading; t.arc = 0; }
    }
    const l = this.sliding; if (s.slide > 0.15) {
      const wide = Math.abs(s.heading - this.course) * DEG; if (!l.most) { /* Again so soon, and the board has no speed left for it. */ l.soon = this.seconds - l.last < REST; if (l.soon) this.kick = s.speed * 0.8; l.at = this.seconds; l.fast = s.speed; l.critical = 0; l.long = 0; l.section = kind; } l.most = Math.max(l.most, wide, 1); l.critical = Math.max(l.critical, this.critical() * (0.5 + 0.5 * q)); l.long += s.slide > 0.85 ? dt * (0.6 + wide / 90) : 0;
      if (l.long > 0.45 + 0.6 * this.board.hold || wide > 128) { l.most = 0; return this.end('wipeout', 'slid'); }
    } else if (l.most) { l.last = this.seconds; if (l.most > LOOSE) this.tell('slide', { at: this.seconds, speed: l.fast, amount: l.most * 1.4, critical: l.critical, clean: (1 - 0.5 * smooth(0.3, 1, l.long)) * (l.soon ? 0.4 : 1), section: l.section }); l.most = 0; }
    if (!this.floating && this.floats.time && (s.s < 0.5 || this.down <= 0)) {
      const f = this.floats; if (f.time > 0.3 && f.own) this.tell('floater', { at: this.seconds, speed: f.fast, amount: f.time, critical: 0.35 + 0.5 * smooth(0.7, 1.6, f.stage), clean: 1 - 0.4 * smooth(1.7, 2.3, stage), section: f.section }); f.time = 0;
    }
  }
  /** One turn of the rail is over. What was it? */
  private turned() {
    const s = this.surfer, t = this.turn, arc = Math.abs(t.arc) * DEG, to = s.heading, spot = { at: t.at, speed: t.fast, section: t.section }, kept = clamp(s.speed / Math.max(t.line, 1), 0, 1), mine = t.own / Math.max(Math.abs(t.arc), 0.01), own = clamp(mine / 0.8, 0, 1);
    if (this.floats.time || this.tubing.time && t.roof > 0.3) return;
    // The board comes round at the lip by itself, or beginners would fall off the back. But that is its turn, not theirs.
    if (mine < MINE) return;
    if (t.sign > 0) { if (!this.back && t.low < 0.45 && t.from < -0.1 && to > 0.3 && arc > 35) this.tell('bottom', { ...spot, amount: arc, critical: this.critical() * 0.9, clean: 0.25 + 0.3 * smooth(0.6, 1, kept) + 0.25 * own + 0.2 * t.press }); return; }
    const critical = smooth(0.12, 1.1, t.stage) * (0.5 + 0.5 * t.top), sharp = smooth(0.45, 1.05, Math.abs(t.arc) / Math.max(t.time, 0.1) / (this.agile * 1.3));
    if (to < -1.95 && arc > 120) { this.back = { arc, fast: t.fast, critical, at: t.at, section: t.section, foam: false }; return; }
    if (arc < 45 || t.from < 0.25) return;
    // The right moment is just before the board would have to come round by itself: not half a second early, and not when it has begun to already.
    const timed = (1 - smooth(0.06, 0.24, t.late)) * (1 - smooth(0.3, 0.6, t.ease > 8 ? 0 : t.ease)), clean = (0.2 + 0.25 * smooth(0.5, 0.9, kept) + 0.3 * own + 0.25 * sharp) * (0.68 + 0.32 * timed);
    if (t.top > 0.84) this.tell(t.stage > 0.62 ? 'lip' : 'snap', { ...spot, amount: arc, critical, clean }); else if (arc > 50) this.tell('carve', { ...spot, amount: arc, critical: critical * 0.9, clean });
  }
  /** Whatever still hangs in the air when the ride ends well. */
  private finish() {
    const s = this.surfer, t = this.tubing; if (t.time > 0.35) this.tell('tube', { at: this.seconds, speed: t.fast, amount: t.time, critical: this.deep(), clean: 0.8 * this.calmly(), section: t.section }); t.time = 0; s.tubed = 0;
    if (this.turn.sign) this.turned(); this.turn.sign = 0;
  }

  private looks(dt: number, roof: boolean, stage: number, go: number, stall: number) {
    const s = this.surfer, pull = Math.abs(s.rate) * s.speed, hard = smooth(6, 34, pull);
    s.lean = near(s.lean, clamp((s.rate * (0.5 + s.speed / 22)) / 3.1, -1, 1), dt, 11);
    this.shock = Math.max(0, this.shock - dt * 2.4);
    const bend = Math.max(this.charge, roof ? 0.62 + 0.3 * s.tube : 0, hard * 0.55, stall * 0.3, this.shock * this.shake, go * (0.25 + 0.25 * this.shake * Math.sin(this.beat)), this.floating ? 0.5 : 0, s.mode === 'popup' ? 0.7 : 0); s.crouch = near(s.crouch, bend, dt, bend > s.crouch ? 13 : 7);
    const spray = clamp(hard * (0.5 + 0.7 * smooth(0.5, 0.95, this.reach)) + s.slide * 0.8 + this.shock * 0.7 * this.shake + this.wet(s.s, stage) * 0.4 + (this.floating ? 0.35 : 0), 0, 1); s.spray = near(s.spray, spray, dt, spray > s.spray ? 18 : 6);
    s.side = near(s.side, pull > 3 ? -Math.sign(s.rate) : 0, dt, 9);
  }

  // ---- In the air ----

  /** Off the lip, unless there is too little in it for a jump: false then, and it goes on as it was. */
  private launch(w: Wave, c: Controls, ending: boolean, share: number): boolean {
    const s = this.surfer, j = this.jump, { stage } = this.cut, charge = this.charge * share;
    if (stage < 0.22 || (ending && c.steer > 0.3 && s.heading > 0.5)) { this.over_(true); return true; }
    const kind = w.section(s.u).kind, face = clamp(this.probe.tn > 0 ? 1 : this.probe.ty + 0.15, 0.4, 1), lift = (Math.max(Math.sin(this.course), 0) * s.speed * 0.28 + 1 + 1.45 * charge) * (0.76 + 0.34 * this.board.air) * face * (kind === 'ramp' ? 1.14 : 1);
    this.armed = 0; if (lift * lift < 2 * G * HOP) { this.shock = Math.max(this.shock, 0.4 * charge); this.charge *= 0.3; return false; } this.turn.sign = 0; this.back = null; this.sliding.most = 0;
    const span = Math.max(this.cut.span, 0.5); j.from = Math.min(s.s, 1); j.to = Math.max(j.from - clamp(2.1 / span, 0.05, 0.42), 0.3); const fall = Math.max(w.at(s.u, j.from, this.probe).y - w.at(s.u, j.to, this.probe).y, 0.2);
    j.peak = (lift * lift) / (2 * G); j.rise = lift / G; j.long = j.rise + Math.sqrt((2 * (j.peak + fall)) / G); j.time = 0; j.v = s.speed; j.nose = s.heading; j.whirl = clamp(s.rate * DEG, -50, 50); j.tip = j.tipping = 0; j.held = 0; j.grab = 'none'; j.free = c.go < 0.3 && c.stall < 0.3; j.old = Math.sign(c.steer); j.fast = s.speed; j.critical = this.critical(); j.section = kind; j.lost = j.out = j.up = 0;
    s.high = s.spin = s.flip = 0; s.grab = 'none'; s.slide = 0; s.spray = 1; this.charge *= 0.3; this.stored = 0; this.mode('air'); return true;
  }
  /** So far out in front nothing hangs over one any more, in metres from the crest line; where no lip flies yet, nowhere in particular. */
  private open(w: Wave) { const tip = this.cut.stage < 2.4 ? w.lip(this.surfer.u, 1, this.edgeAt) : null; return tip ? tip.n + (0.55 + 0.05 * this.cut.height) * smooth(0.62, 0.74, this.cut.stage) * smooth(2.4, 2.2, this.cut.stage) : -Infinity; }
  private fly(dt: number, c: Controls, w: Wave) {
    const s = this.surfer, j = this.jump, { board } = this; j.time += dt; const p = clamp(j.time / j.long, 0, 1), left = j.long - j.time; if (Math.sign(c.steer) !== j.old) j.old = 0;
    // The key that brought one up here may be let go late: it only spins after a moment.
    const steer = clamp(c.steer, -1, 1) * (j.old ? smooth(0.2, 0.3, j.time) : 1);
    w.cut(s.u, this.cut); this.front = s.u - w.peel; if (c.go < 0.3 && c.stall < 0.3) j.free = true;
    // Steering spins, and who tucks in spins faster. Near the landing, hands off, the board finds the water by itself.
    const small = c.load ? 1.22 : 1, most = 395 * (0.8 + 0.4 * board.air) * small * (0.15 + 0.85 * smooth(0.1, 0.8, j.peak)), calm = Math.abs(steer) < 0.15;
    if (!calm) j.whirl = near(j.whirl, steer * most, dt, 7); else j.whirl = near(j.whirl, 0, dt, 2.2);
    if (left < 0.42 && calm) { const to = Math.round(s.spin / 180) * 180; j.whirl = near(j.whirl, clamp((to - s.spin) / Math.max(left, 0.07), -330, 330), dt, 16); }
    s.spin += j.whirl * dt;
    if (c.grab && left > 0.12) { if (s.grab === 'none') { s.grab = c.stall > 0.4 ? 'method' : c.go > 0.4 ? 'mute' : steer > 0.35 ? 'stalefish' : 'indy'; if (j.held < 0.15) j.grab = s.grab; } j.held += dt; } else s.grab = 'none';
    // A flip wants a fresh push and room below.
    if (j.free && s.grab === 'none' && !j.tipping && j.long > 1.05 && p < 0.45 && (c.go > 0.6 || c.stall > 0.6)) j.tipping = c.stall > 0.6 ? 1 : -1;
    if (j.tipping) { const all = 360 * (j.long > 1.75 && (c.go > 0.6 || c.stall > 0.6) && j.lost > 0.6 ? 2 : 1), turns = (330 + 60 * board.air) * small; j.lost += dt; j.tip = Math.min(j.tip + turns * dt, all); s.flip = j.tip * j.tipping; }

    s.heading = mix(j.nose, -0.5, smooth(0, 0.9, p)); s.rate = (j.whirl / DEG) * 0.6; s.lean = near(s.lean, clamp(j.whirl / 600, -0.6, 0.6), dt, 6);
    s.crouch = near(s.crouch, s.grab !== 'none' ? 0.9 : c.load ? 0.8 : left < 0.25 ? 0.15 : 0.5, dt, 10); s.spray = near(s.spray, 0, dt, 7); s.side = near(s.side, 0, dt, 4); s.tube = near(s.tube, 0, dt, 9);
    // The wave gives it a lift along: nobody should come down in the foam for a jump that was right.
    s.vu = near(s.vu, Math.max(j.v * 0.9, Math.min(this.run - 0.4, this.trim * 1.25)), dt, 6); s.u += s.vu * dt; s.vs = 0;
    // Off a lip that curls over one flies out around its edge, and comes down in front of it.
    const open = this.open(w); if (open > w.at(s.u, j.to, this.probe).n) {
      j.to = near(j.to, Math.min(j.to, Math.max(w.find(s.u, open), -0.45)), dt, 9);
      // That is further down, and falling there takes longer. The clock is stretched, so that one goes on from where one is.
      const long = j.rise + Math.sqrt((2 * (j.peak + Math.max(w.at(s.u, j.from, this.probe).y - w.at(s.u, j.to, this.probe).y, 0.2))) / G); if (long > j.long) { j.time *= long / j.long; j.long = long; }
    }
    s.s = mix(j.from, j.to, smooth(0, 1, p * 0.5 + p * p * 0.5));
    j.out = clamp(Math.max(0, open - w.at(s.u, s.s, this.probe).n) * smooth(0, 0.3, p), j.out - 12 * dt, j.out + 12 * dt);
    // And it is thrown up from the lip, not from whatever water lies below later: only in the second half does it drop down to that.
    const { y } = this.probe, late = clamp((p - 0.3) / 0.7, 0, 1); j.up = (w.at(s.u, j.from, this.probe).y - y) * (1 - late * late);
    s.speed = near(s.speed, Math.max(j.v * 0.92, s.vu), dt, 4);
    s.high = 4 * j.peak * p * (1 - p) * (1 + 0.5 * (1 - p)) * 0.86;
    if (p >= 1) this.land();
  }
  private land() {
    const s = this.surfer, j = this.jump, half = Math.round(s.spin / 180), off = Math.abs(s.spin - half * 180), turns = Math.abs(j.tip) / 360, whole = Math.round(turns), tipped = Math.abs(turns - whole) * 360, { stage, tube } = this.cut, ride = 46 + 14 * this.board.hold;
    s.high = 0; s.flip = 0; s.rate = 0; this.was = stage; if (j.out > 0.02) { this.shift.left = this.shift.long = Math.max(0.25, j.out / 8); this.shift.n = j.out; this.shift.y = this.shift.out = 0; }
    if (off > ride || tipped > 60) { s.grab = 'none'; return this.end('landing', off > ride ? 'sideways' : 'tipped'); }
    const late = s.grab !== 'none' ? 0.2 : 0, foam = smooth(1, 1.9, stage) * (tube > this.least ? 0.5 : 1), clean = 1 - 0.6 * smooth(8, ride, off) - 0.3 * smooth(5, 60, tipped) - late - 0.35 * foam - (half % 2 ? 0.06 : 0);
    s.grab = 'none'; this.mode('ride');
    this.tell('air', { at: this.seconds, speed: j.fast, amount: j.peak, critical: 0.25 + 0.75 * j.critical, clean, spin: s.spin, flips: whole, grab: j.held > 0.12 ? j.grab : 'none', held: j.held, section: j.section });
    // Backwards it comes round again with the tail sliding.
    this.course = -0.5; s.heading = half % 2 ? -0.5 - Math.PI * Math.sign(s.spin) * 0.85 : -0.5; if (s.heading > 2.6) s.heading -= 2 * Math.PI; this.round = half % 2 !== 0;
    s.spin = 0; s.slide = this.round ? 0.8 : 0; this.turn.sign = 0; this.kick = Math.max(j.v, this.trim * 0.8) * (0.72 + 0.28 * clean); this.idle = 0.5; this.shock = 0.6 + 0.4 * smooth(0.5, 2.5, j.peak); s.spray = 1; this.armed = 0; this.charge = 0; this.held = 0; this.soak = 0;
  }

  // ---- Afterwards ----

  private tumble(dt: number, w: Wave) {
    const s = this.surfer; s.speed = near(s.speed, 1.2, dt, 2.4); s.vu = near(s.vu, 0.8, dt, 2.2); s.u += s.vu * dt; s.rate = near(s.rate, 0, dt, 4); s.lean = near(s.lean, 0, dt, 4); s.spray = near(s.spray, 0, dt, 1.6); s.crouch = near(s.crouch, 0.5, dt, 4); s.slide = 0; s.tube = near(s.tube, 0, dt, 5);
    this.fell = Math.max(0, this.fell - dt * (2 + s.since * 9)); s.high = 0;
    // Down with the water, no faster than that falls, or a giant's face would be gone in half a second.
    const from = Math.min(s.s, 1), most = (16 * dt) / Math.max(w.cut(s.u, this.cut).span, 1); s.s = from + clamp(near(from, 0.08, dt, 2.4) - from, -most, most);
    if (s.since > UNDER) this.mode('out');
  }
  private drift(dt: number, w: Wave) {
    const s = this.surfer; s.speed = near(s.speed, 0, dt, 1.3); s.vu = near(s.vu, 0, dt, 1.3); s.u += s.vu * dt; s.rate = near(s.rate, 0, dt, 5); s.lean = near(s.lean, 0, dt, 5); s.spray = near(s.spray, 0, dt, 5); s.crouch = near(s.crouch, 0, dt, 3); s.tube = near(s.tube, 0, dt, 5); s.heading = near(s.heading, s.end === 'kickout' ? 0.5 : ASHORE, dt, 1.5);
    // Who went out over the back stays behind the crest. All others are still in front of it: they go under while it passes, and come up behind it.
    const y = s.y; this.rest(w); w.cut(s.u, this.cut); if (this.behind && s.s < OUT) { s.s = OUT; s.y = w.at(s.u, OUT, this.spot).y; }
    const to = !this.behind && s.s > 0.03 && s.s < OUT && this.cut.height > 1 ? -0.6 : s.y; s.y = y + clamp((to - y) * (1 - Math.exp(-dt * 7)), -LIFT * dt, LIFT * dt);
  }
}
