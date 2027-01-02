import type * as THREE from 'three';
import type { Light } from '../scene/sky';
import { clamp, smooth, type Origin } from '../shared/geo';
import { Thumb } from '../thumb';
import { SurfCamera } from './camera';
import { Career, todayOf } from './career';
import { ROUNDS, type Contest, type RivalRide } from './contest';
import { BREAKS, breakOf } from './breaks';
import { Coach, type Lesson } from './coach';
import { surferFigure, type SurferFigure } from './figure';
import { Frame } from './frame';
import { Hud, type HudActions } from './hud';
import { Ride } from './ride';
import { Tally } from './score';
import { skyOf } from './skies';
import { type Cue, SurfSound } from './sound';
import type { BoardId, Break, BreakId, Controls, LiveView, Marked, Moment, Spot, Wave } from './types';
import { Water } from './water';
import { type Breaker, Swell } from './wave';

// One visit to a break, from the card in the line-up until one goes back to the beach. Here the parts meet: the swell brings a wave, ride.ts moves
// the surfer on it, score.ts counts, contest.ts keeps the clock, and water, figure, camera, sound and screen are told what became of it.
// It knows nothing of the game around it: see Host. And it runs without a screen, so that whole days of surfing can be played in a test.

export interface Host {
  /** Where everything that is drawn goes. */ scene: THREE.Scene; origin: Origin; /** Height of the still water in the scene. */ sea: number;
  phone: boolean; /** People who asked for less motion. */ calm: boolean; detail: 1 | 2 | 3;
  /** The speakers, or null while nothing may be heard. */ sound(): { ac: AudioContext; out: AudioNode } | null;
  /** Where the words go. */ root: HTMLElement; /** Back to the beach. */ leave(): void; store: Storage | null;
  /** Which waves come today. The same number brings the same ones. */ seed?: number;
  /** How high the land is there, in the scene. Null over water, and where no map is loaded yet. */ ground(x: number, z: number): number | null;
  /** Another light than that of the city. Null: the city's own again. */ light(l: Light | null): void;
  /** On to another stop of the tour. Left out where nothing leads there: then there is no such button. */ go?(id: BreakId): void;
}
/** Something else to look at: it is drawn with everything here, and goes with it. */
export interface Extra { readonly group: THREE.Object3D; update(m: Moment, eye: THREE.Vector3): void; dispose(): void }
type Screen = Pick<Hud, 'menu' | 'live' | 'heat' | 'trick' | 'scored' | 'podium' | 'say' | 'close' | 'dispose' | 'pad' | 'pads'>;
/** What can be seen. Tests leave it out. */
export interface Parts { water: Pick<Water, 'group' | 'update' | 'dispose'> | null; figure: Pick<SurferFigure, 'group' | 'update' | 'cut' | 'dispose'> | null; hud: ((act: HudActions) => Screen) | null }

/** menu: the card in the line-up; surf: waiting and riding; scored, podium: the cards after that. */
export type State = 'menu' | 'surf' | 'scored' | 'podium';

/** Seconds until the lip falls at the line-up when one is set down there again: time to look round, and no longer. */
const SOON = 4.1;
/** Seconds one sees what has become of the surfer before the judges speak: after a fall, and after a good end. */
const FELL = 2, DONE = 1.7;
/** Time runs at this pace for a moment where one would like to look twice. */
const SLOW = 0.35;
/** Seconds a hint stays on a wave, and how long the same one rests after that. */
const READ = 5, REST = 20;
const KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], hold: ['ShiftLeft', 'ShiftRight'] }, HELD = new Set(Object.values(KEYS).flat()), USED = new Set(['Space', 'Enter', 'KeyR', ...HELD]);
/** The light out there, and how smooth the water is in it: a morning without much wind. */
const AIR = skyOf('day');
const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 };
const near = (a: number, b: number, dt: number, rate: number) => a + (b - a) * (1 - Math.exp(-dt * rate));

export class Session {
  readonly break: Break; readonly frame: Frame; readonly camera = new SurfCamera(); readonly career: Career; readonly moment: Moment; readonly swell: Swell; state: State = 'menu';
  ride: Ride; /** The wave one is after, or on. */ wave: Breaker; /** Counts what is done on it. */ tally: Tally | null = null; contest: Contest | null = null;
  /** What the hands want. Scripts may look at it. */ readonly hands: Controls = { steer: 0, go: 0, stall: 0, load: false, pop: false, grab: false };
  /** On a phone: whoever listens to the picture hands the fingers on. */ readonly thumb: Thumb;
  private readonly hud: Screen | null; private sound: SurfSound | null = null; private asked = 0; private readonly extras: Extra[] = [];
  private readonly held = new Set<string>(); private pop = false; /** The bar that made one stand up is not meant for a jump. */ private stale = false;
  private readonly head = { yaw: 0, pitch: 0 }; private looked = 0;
  private over = 0; private hurry = false; private pace = 1; private slow = 0; private paused = 0; private rising = false; private horn = false; private ended = 0; private tried = false; private gust = 0; private closed = false;
  private readonly next: Wave[] = []; private readonly live: LiveView; private air = { spin: 0, high: 0, grab: 'none' as const } as NonNullable<LiveView['air']>; private ahead: LiveView['ahead'] = []; private readonly spotAt = { x: 0, z: 0 };
  private readonly soon: { at: number; what: () => void }[] = []; private clock = 0;
  /** What the address says about it: the break's id, or 'here'. */ out: string; /** The camera of the city has arrived, and one may begin. */ private met = false;
  private readonly coach: Coach; /** Of the step before, as a fall wipes it out: how far the tail had let go, how far he had turned in the air, seconds since he last hung back. */ private last = { slide: 0, spin: 0, stall: 9 }; private wrong = ''; private today = ''; /** How long each hint has been up, and when it was last. */ private readonly heard = new Map<string, { long: number; at: number }>();

  /** Fetches what it takes and puts one into the line-up. */
  static async open(host: Host, id: BreakId | Break): Promise<Session> {
    const b = typeof id === 'string' ? breakOf(id) : id, frame = new Frame(b, host.origin), figure = await surferFigure(b.warm), water = new Water(b, frame, host.detail); frame.sea = host.sea; water.glow = AIR.glow; water.glassy = AIR.glassy;
    return new Session(host, b, { water, figure, hud: (act) => new Hud(host.root, act, host.phone) }, frame);
  }
  constructor(private readonly host: Host, b: Break, private readonly parts: Parts, frame = new Frame(b, host.origin)) {
    this.break = b; this.out = b.id; this.frame = frame; frame.sea = host.sea; this.career = new Career(host.store); this.swell = new Swell(b.wave, host.seed ?? Math.floor(Date.now() / 1000) % 1e6);
    this.ride = new Ride(b, this.career.board, host.calm); this.ride.waves = this.career.rides; this.wave = this.swell.next();
    this.moment = { surfer: this.ride.surfer, wave: null, next: this.next, break: b, board: this.career.board, dt: 0, time: 0, calm: host.calm };
    this.live = { mode: 'wait', points: 0, times: 1, flow: 0, speed: 0, tube: 0, chain: [], hold: 0, ahead: [], peel: 0, drop: null, air: null, hint: null };
    this.thumb = new Thumb({ twice: () => {}, look: (x, y) => this.look(x, y), rests: (left) => { if (!this.tally) this.hud?.pads(true, !left); } }); // on a wave no button runs away from the thumb that is about to press it
    this.hud = parts.hud?.({ free: () => this.free(), contest: () => this.enter(), board: (id) => this.take(id), leave: () => host.leave(), on: () => this.on(), menu: () => this.menu(), ...(host.go ? { go: (id: BreakId) => host.go!(id) } : {}) }) ?? null;
    if (host.phone && this.hud) { this.hud.pads(true); this.listen(this.hud.pad); }
    for (const p of [parts.water, parts.figure]) if (p) host.scene.add(p.group);
    const { rides } = this.career, had = [b.id, ...BREAKS.map((x) => x.id)].map((id) => this.career.best(id)), knows: Lesson[] = rides > 4 ? ['low', 'high', 'out'] : [];
    if (had.some((x) => x.tube >= 1)) knows.push('tube'); if (had.some((x) => x.air >= 0.35)) knows.push('air'); this.coach = new Coach(knows);
    // The flight down ends where the camera stands, so that has to be known before the first picture.
    host.light?.(AIR.light(b)); this.resize(); this.sit(); this.camera.menu = true; this.float(); this.camera.update(this.moment, this.frame, this.head); this.camera.cut();
  }

  /** Where the surfer is in the world: the place around which the land should be there. */
  get at(): { x: number; z: number } { const s = this.ride.surfer, [x, z] = this.frame.world(s.u, s.n); this.spotAt.x = x; this.spotAt.z = z; return this.spotAt; }
  /** Draws something else along with it. */
  join(e: Extra) { this.extras.push(e); this.host.scene.add(e.group); }

  // ---- From one thing to the next ----

  /** The camera has arrived: now the card opens. Until then only the sea and the camera move. Nothing jumps, as it is the picture one is looking at already. */
  welcome() { if (this.met || this.closed) return; this.met = true; this.letGo(); this.card(); }
  /** The heat is decided, and only the podium is still to come. So it counts, also for who does not want to see it. */
  private get settled() { const h = this.contest?.heat; return !!h && this.state !== 'podium' && (h.left <= 0 || !h.waves); }
  /** The card in the line-up. Whatever was going on is given up, but for a heat that is decided. */
  menu() {
    if (this.settled) { this.hud?.close(); this.finish(); return; }
    this.met = true; this.hud?.close(); this.state = 'menu'; this.contest = null; this.tally = null; this.soon.length = 0; this.hud?.live(null); this.hud?.heat(null); this.sit(); this.camera.menu = true; this.card();
  }
  private card() {
    this.today ||= todayOf(this.break, this.swell.waves.filter((w) => w.until(0) > 0).map((w) => w.height)); this.hud?.menu(this.career.menu(this.break, this.today));
  }
  private take(id: BoardId) {
    if (!this.career.choose(id)) return; this.cue('click'); this.ride = new Ride(this.break, this.career.board, this.host.calm); this.ride.waves = this.career.rides; this.moment.surfer = this.ride.surfer; this.moment.board = this.career.board;
    if (this.state === 'menu') this.card();
  }
  free() { this.contest = null; this.start(); }
  enter() { this.contest = this.career.contest(this.break); this.heat(); }
  private heat() {
    const { heat } = this.contest!; this.horn = false; this.start(); this.hud?.heat(heat.view()); this.cue('horn', 0.9);
    this.hud?.say(`${ROUNDS[heat.round]}. ${heat.through > 1 ? `The best ${heat.through === 2 ? 'two' : heat.through} go through.` : 'Only one can win.'}`);
  }
  private start() { this.met = true; this.hud?.close(); this.state = 'surf'; this.camera.menu = false; this.sit(); }
  /** Back in the line-up, with a wave on its way. Nobody sees how the sea gets there: the picture changes at the same moment. */
  private sit() {
    this.swell.take(null); for (let i = 0; i < 400; i++) { const left = this.swell.next().until(0); if (left < SOON && left > SOON - 1.1) break; this.swell.step(0.1); }
    // What has already broken is well on its way to the beach by then, and not a wall of foam between the camera and the surfer.
    const first = this.swell.next(); for (const w of this.swell.waves) if (w !== first && w.until(0) < 0) w.step(8);
    this.ride.wait(); this.wave = this.swell.next(); this.tally = null; this.over = this.slow = this.paused = this.ended = 0; this.pace = 1; this.hurry = this.tried = false; this.again(); this.wrong = ''; this.ahead = []; this.camera.cut(); this.parts.figure?.cut();
  }
  /** Goes on after a card. */
  on() {
    if (this.state === 'scored') { const h = this.contest?.heat; if (h && (h.over || !h.waves)) this.finish(); else { this.hud?.close(); this.start(); } }
    else if (this.state === 'podium') { if (this.contest && !this.contest.done) this.heat(); else this.menu(); }
  }
  /** The heat is over. Those who have no wave left need not wait for the horn. */
  private finish() {
    const c = this.contest!; if (!c.heat.over) { c.heat.step(1e4); this.cue('horn', 0.9); } const p = this.career.finish(c); this.state = 'podium'; this.hud?.heat(null); this.hud?.live(null); this.hud?.podium(p);
    this.cue(p.outcome === 'won' ? 'win' : p.outcome); if (p.news.some((n) => n.startsWith('New star'))) this.later(1.2, () => this.cue('star')); if (p.outcome !== 'out') this.cue('cheer', p.outcome === 'won' ? 1 : 0.5);
  }
  /** On one's feet: from here on it counts. */
  private begin() {
    this.swell.take(this.wave); this.tally = new Tally(this.break, this.wave.height); if (this.contest) this.contest.heat.riding = true; this.again(); this.rising = false;
    this.ahead = this.wave.sections.map((s) => ({ kind: s.kind, from: s.from, to: s.to }));
  }
  /** What the judges say. */
  private judge() {
    const { career, contest } = this, card = this.tally!.close(this.ride.surfer, this.ride.seconds), news = career.ridden(this.break, card); contest?.heat.add(card.score); this.state = 'scored'; this.coach.over();
    this.hud?.live(null); this.hud?.scored(card, contest?.heat.view() ?? null, news); if (this.wrong) this.hud?.say(this.wrong, 'bad');
    this.later(1.5, () => this.cue('score', card.score / 10)); if (card.score > 5) this.later(2.1, () => this.cue('cheer', clamp(card.score / 10, 0, 1))); if (news.some((n) => n.startsWith('New star'))) this.later(2.7, () => this.cue('star'));
  }
  private later(s: number, what: () => void) { this.soon.push({ at: this.clock + s, what }); }

  // ---- Hands ----

  /** code as in KeyboardEvent; repeat: it has been down for a while, and the browser says so again. True if it means something here. */
  key(code: string, down: boolean, repeat = false): boolean {
    if (!this.met) return false;
    if (code === 'Escape' && down && this.state !== 'menu') { this.menu(); return true; }
    const used = USED.has(code);
    // Whoever holds a key for steering or paddling while a card closes goes on with it. The others are only worth a press of their own.
    if (!down) { const had = this.held.delete(code); if (code === 'Space' && had && !this.stale && this.ride.surfer.mode === 'ride') this.pop = true; if (code === 'Space') this.stale = false; return had; }
    if (!used || this.held.has(code) || (repeat && !HELD.has(code))) return used && this.state !== 'menu';
    if (this.state === 'menu') { if (HELD.has(code)) this.held.add(code); return false; }
    this.held.add(code); if (this.state !== 'surf') { if (code === 'Space' || code === 'Enter') { this.stale = true; this.on(); } return true; }
    const { mode } = this.ride.surfer;
    if (code === 'Space') { if (mode === 'paddle') { this.pop = true; this.stale = true; } else if (mode === 'wait') this.stale = true; }
    // Enough seen.
    if ((code === 'Space' || code === 'Enter') && (mode === 'fall' || mode === 'out') && this.over > 0.6) this.over = 99;
    if ((code === 'KeyR' || code === 'Enter') && mode === 'wait') this.hurry = true;
    return true;
  }
  /** Nothing is held any more: the window has lost the keyboard. */
  letGo() { this.held.clear(); this.thumb.clear(); this.stale = this.pop = false; }
  /** Something new begins. A bar that is down already is not meant for it, and the thumb counts from where it lies. */
  private again() { this.stale = this.held.has('Space'); this.pop = false; this.thumb.again(); }
  /** Turns the head by so many points of a mouse or a finger. */
  look(dx: number, dy: number) { if (!this.met) return; const { head } = this; head.yaw = clamp(head.yaw - dx * 0.004, -2.4, 2.4); head.pitch = clamp(head.pitch + dy * 0.0028, -0.5, 0.7); this.looked = 1.4; }
  /** The same by its other name. */ turn(dx: number, dy: number) { this.look(dx, dy); }
  /** The round buttons are keys by another name. */
  private listen(pad: HTMLElement) {
    for (const b of pad.querySelectorAll<HTMLElement>('[data-surf]')) {
      const code = { jump: 'Space', grab: 'ShiftLeft', stall: 'KeyS' }[b.dataset.surf!]!, set = (on: boolean) => { if (on === b.classList.contains('on')) return; b.classList.toggle('on', on); this.key(code, on); };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => set(false)); b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }
  private read() {
    const c = this.hands, on = (k: readonly string[]) => k.some((x) => this.held.has(x)), { mode } = this.ride.surfer, grip = this.host.phone ? this.thumb.read(performance.now() / 1000, this.ride.surfer.speed) : null, calls = this.state === 'surf';
    // A thumb that lies still paddles; on the wave it has to be pushed up to pump, or one would never tuck in.
    const go = !!grip && (mode === 'wait' || mode === 'paddle' ? grip.go > 0 : this.thumb.tuck);
    c.steer = calls ? clamp(+on(KEYS.right) - +on(KEYS.left) + (grip?.turn ?? 0), -1, 1) * this.frame.hand : 0; c.go = calls && (on(KEYS.up) || go) ? 1 : 0; c.stall = calls ? Math.max(+on(KEYS.down), grip?.brake ?? 0) : 0;
    c.load = calls && this.held.has('Space') && !this.stale; c.grab = calls && on(KEYS.hold); c.pop = calls && this.pop; this.pop = false;
  }

  // ---- Once a picture ----

  update(dt: number): void {
    if (this.closed) return; const real = clamp(dt, 0, 0.1); this.clock += real; for (let i = this.soon.length; i--;) if (this.soon[i].at <= this.clock) this.soon.splice(i, 1)[0].what();
    const { moment: m, swell } = this, { surfer: s } = m; m.calm = this.host.calm; this.read();
    const h = real * this.tempo(real); let was = s.mode;

    // The sea. While one waits for a wave that is still far out, time goes by a little faster.
    if (s.mode === 'wait') this.wave = swell.next(); const left = this.wave.until(0); if (this.hurry && left < SOON && left > 1.8) this.hurry = false;
    this.gust = near(this.gust, s.mode === 'wait' ? (this.hurry ? 6 : 1.6 * smooth(SOON + 0.3, SOON + 2.5, left)) : 0, real, 6); swell.step(h * (1 + this.gust));

    const { last } = this; last.slide = s.slide; last.spin = Math.abs(s.spin); last.stall = this.hands.stall > 0.2 ? 0 : last.stall + h;
    const deeds = this.ride.step(h, this.hands, this.wave); this.float();
    if (this.state === 'surf' && s.mode !== was && (was === 'wait' || was === 'paddle') && s.mode !== 'wait' && s.mode !== 'paddle') { this.begin(); this.cue('catch', clamp(1 - Math.abs(this.ride.late), 0, 1)); }
    if (s.mode === 'paddle') this.tried = true; else if (this.tried && s.mode === 'wait' && s.end === 'missed') { this.tried = false; if (this.state === 'surf') this.hud?.say(this.host.phone ? 'Gone. Tap Jump when the needle is in the green.' : 'Gone. Press Space when the needle is in the green.', 'bad'); }
    const { tally } = this;
    if (tally && this.state === 'surf') {
      const open = tally.open, links = tally.chain.length, { secured } = tally; for (const d of deeds) { this.coach.did(d); this.cheer(tally.add(d), tally); }
      if (tally.secured > secured && tally.safe >= 500) { this.hud?.say(`Safe! ${tally.safe.toLocaleString('en')} points are yours.`); this.cue('chain', 0.6); }
      tally.step(h, s); s.flow = tally.flow; if (links && !tally.chain.length && !tally.fell && open > 400) this.cue('chain', clamp(links / 9, 0, 1));
      if (s.mode === 'fall' && was !== 'fall') { this.cue('fall', s.end === 'closeout' ? 0.5 : 0.8); this.hud?.say((this.wrong = this.why()), 'bad'); }
      if (s.mode === 'fall' || s.mode === 'out') { this.over += real; if (this.over > (tally.fell || s.end === 'closeout' ? FELL : DONE)) this.judge(); }
    }
    this.watch(h, real);

    m.dt = h; m.time += h; m.surfer = s; this.aim(real);
    swell.others(m.wave, this.next); this.camera.update(m, this.frame, this.head); const eye = this.camera.at, land = this.host.ground?.(eye.x, eye.z) ?? null; if (land !== null) eye.y = Math.max(eye.y, land + 1); // a short beach comes near at the end of a long wave
    this.parts.figure?.update(m, this.frame); this.parts.water?.update(m, eye); for (const e of this.extras) e.update(m, eye);
    this.listenUp(real, m); this.show();
  }
  /** Slower for a moment, deep in a tube and at the top of a big jump. */
  private tempo(dt: number) {
    const s = this.ride.surfer, going = s.mode === 'air' && this.ride.rising, top = this.rising && !going && s.mode === 'air' && s.high > 1.25; this.rising = going; this.slow -= dt; this.paused -= dt;
    if (!this.host.calm && this.paused < 0 && this.slow <= 0 && (top || (s.tube > 0.72 && s.tubed > 1))) { this.slow = top ? 0.55 : 0.95; this.paused = top ? 2 : 6; }
    return (this.pace = near(this.pace, this.slow > 0 ? SLOW : 1, dt, this.slow > 0 ? 16 : 5));
  }
  /** Who sits or swims out there floats on whatever wave comes through, also on those that are not meant for him. */
  private float() {
    const s = this.ride.surfer, m = this.moment; m.wave = this.wave; if (s.mode !== 'wait' && s.mode !== 'out' && (s.mode !== 'paddle' || this.ride.carried)) return;
    for (const w of this.swell.waves) { if (w === this.wave) continue; const n = s.n - w.n; if (n < -4 * w.height - 9 || n > 1.5 * w.height + 4) continue; const k = w.find(s.u, n); if (k <= -1 || k >= 2) continue; w.at(s.u, k, spot); if (spot.y > s.y + 0.02) { s.y = spot.y; s.s = k; m.wave = w; } }
  }
  /** What went wrong, and what to do next time. */
  private why() {
    const touch = this.host.phone, { slide, spin, stall } = this.last, { end, slip } = this.ride.surfer;
    switch (end) {
      case 'clipped': return slip === 'high' ? 'Too high in the tube. Stay in the middle.' : stall < 1.5 ? `Too deep. Let go of ${touch ? 'Stall' : 'S'} sooner.` : `Too deep. ${touch ? 'Push the thumb up' : 'Hold W'} to get out.`;
      case 'landing': return spin > 90 ? `Came down sideways. ${touch ? 'Do not steer' : 'Hands off A and D'} in the air.` : 'Came down sideways. Nose down the line.';
      case 'closeout': return this.wave.section(this.ride.surfer.u).kind === 'closeout' ? 'It shut. Get out over the back sooner.' : 'The foam caught you. Stay ahead of it.';
      default: return slide > 0.3 ? `Slid too long. Let go of ${touch ? 'Grab' : 'Shift'} sooner.` : 'Nose under. Come up the face sooner.';
    }
  }
  private cheer(k: Marked, t: Tally) {
    if (k.deed.kind === 'bottom' && k.points < 120) { this.cue('trick', clamp(t.chain.length / 9, 0, 1) * 0.6); return; } // those one makes all the time
    this.hud?.trick(k); if (k.deed.kind === 'kickout') this.cue('through'); else if (k.wow > 1) this.cue('big', k.wow / 3); else this.cue('trick', clamp(t.chain.length / 9, 0, 1));
  }
  /** The heat goes on around one. */
  private watch(h: number, real: number) {
    const heat = this.contest?.heat; if (!heat || this.state !== 'surf') return; const up = !!this.tally;
    for (const r of heat.step(h)) if (!up || r.passed) this.tell(r);
    if (heat.left <= 0 && !this.horn) { this.horn = true; this.cue('horn', 1); if (!heat.over) this.hud?.say('The horn. This wave still counts.'); }
    // Whom a wave has hold of is about to stand up.
    const taken = this.moment.surfer.mode === 'paddle' && this.ride.carried; if (heat.over && !up && !taken && (this.ended += real) > 1.4) this.finish();
  }
  private tell(r: RivalRide) { const mark = r.score.toFixed(2); this.hud?.say(r.passed ? `${r.name} gets ${mark}, and you are out of the first ${this.contest!.heat.through === 1 ? 'place' : 'two'}.` : r.leads ? `${r.name} takes the lead with ${mark}.` : `${r.name}: ${mark}`, r.passed ? 'bad' : 'plain'); }

  private aim(dt: number) { const { head } = this; if ((this.looked -= dt) < 0 && !this.thumb.looking) { head.yaw = near(head.yaw, 0, dt, 2.6); head.pitch = near(head.pitch, 0, dt, 2.6); if (Math.abs(head.yaw) + Math.abs(head.pitch) < 1e-3) head.yaw = head.pitch = 0; } }
  private cue(what: Cue, strength?: number) { this.sound?.play(what, strength); }
  private listenUp(dt: number, m: Moment) {
    if (!this.met) return; // on the way down one hears the city
    if ((this.asked -= dt) < 0) { this.asked = 0.5; const s = this.host.sound(); if (s && !this.sound) this.sound = new SurfSound(s.ac, s.out); else if (!s && this.sound) { this.sound.stop(); this.sound = null; } }
    this.sound?.update(m, this.camera.at, this.frame, this.camera.turn);
  }

  private show() {
    const { hud, live: v, tally: t } = this, s = this.ride.surfer; if (!hud || this.state !== 'surf') return;
    v.mode = s.mode; v.points = t?.points ?? 0; v.times = t?.times ?? 1; v.flow = s.flow; v.speed = s.mode === 'wait' || s.mode === 'out' ? 0 : s.speed * 3.6; v.tube = s.tube > 0 ? s.tubed : 0; v.chain = t?.chain ?? NOTHING; v.hold = t?.hold ?? 0; v.drop = this.ride.drop;
    const up = !!t && s.mode !== 'out' && s.mode !== 'fall'; v.ahead = up ? this.ahead : NOWHERE; if (up) for (let i = 0; i < this.ahead.length; i++) { const a = this.ahead[i], b = this.wave.sections[i]; a.from = b.from - s.u; a.to = b.to - s.u; } v.peel = this.wave.peel - s.u;
    if (s.mode === 'air') { this.air.spin = s.spin; this.air.high = s.high; this.air.grab = s.grab; v.air = this.air; } else v.air = null;
    v.hint = s.mode === 'ride' ? this.once(this.hint()) : this.hint(); hud.live(v); if (this.contest) hud.heat(this.contest.heat.view());
  }
  /** Nobody wants to read the same words for a whole wave. */
  private once(text: string | null) {
    if (!text) return null; const h = this.heard.get(text) ?? { long: 0, at: -REST }, gone = this.clock - h.at; this.heard.set(text, h);
    if (gone >= REST) h.long = 0; else if (h.long >= READ) return null; h.long += Math.min(gone, 0.1); h.at = this.clock; return text;
  }
  /** What to do now, for those who cannot do it yet. */
  private hint(): string | null {
    const s = this.ride.surfer, { coach, wave: w } = this, { rides } = this.career, touch = this.host.phone, right = this.break.side === 'right', up = right ? 'D' : 'A', down = right ? 'A' : 'D', { tow } = this.break.wave;
    if (s.mode === 'wait') return rides > 2 || this.hands.go ? null : touch ? `Rest a thumb on the water to ${tow ? 'be pulled in' : 'paddle'}` : `Hold [W] to ${tow ? 'be pulled into' : 'paddle for'} the wave behind you`;
    // The needle has words of its own.
    if (s.mode === 'paddle') return rides > 2 || this.ride.drop !== null ? null : tow ? 'Hold on' : 'Keep paddling';
    if (s.mode !== 'ride' || this.ride.seconds < 1.2) return null;
    const kind = w.section(s.u + 12).kind;
    if (kind === 'closeout' && w.section(s.u + 30).kind === 'closeout') return !coach.says('out') ? null : touch ? 'The end: hold Jump and steer up, out over the back' : `The end: hold [Space] and [${up}], up and out over the back`;
    if (s.tube > 0) return !coach.says('tube') ? null : touch ? 'Stay in the middle' : 'Stay in the middle. [W] is faster, [S] goes deeper';
    // First up and down, then everything else.
    if (coach.needs('low') || coach.needs('high')) return s.s > 0.45 ? (!coach.says('low') ? null : touch ? `Slide ${right ? 'left' : 'right'}: down for speed` : `[${down}] drops down for speed`) : !coach.says('high') ? null : touch ? `Slide ${right ? 'right' : 'left'}: up to the lip` : `[${up}] climbs up to the lip`;
    if (kind === 'barrel' && coach.says('tube')) return touch ? 'Hold Stall: let the lip come over you' : 'Hold [S]: let the lip come over you';
    if (coach.says('air')) return touch ? 'Hold Jump on the way up. At the lip let go of everything' : 'Hold [Space] on the way up. At the lip let go of everything';
    return null;
  }

  resize() { if (typeof innerWidth === 'number' && innerHeight) this.camera.aspect = innerWidth / innerHeight; }
  close(): void {
    if (this.closed) return; this.closed = true; if (this.settled) { const c = this.contest!; c.heat.step(1e4); this.career.finish(c); } this.sound?.stop(); this.hud?.dispose(); this.parts.figure?.dispose(); this.parts.water?.dispose(); for (const e of this.extras) { e.group.removeFromParent(); e.dispose(); }
    for (const p of [this.parts.water, this.parts.figure]) p?.group.removeFromParent();
    this.host.light?.(null);
  }
}
const NOTHING: string[] = [], NOWHERE: LiveView['ahead'] = [];
