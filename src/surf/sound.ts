import type * as THREE from 'three';
import { clamp, hash, mix, smooth } from '../shared/geo';
import type { Frame } from './frame';
import type { Cut, Moment, SectionKind, Spot, Surfer, Wave } from './types';

// What one hears in the water. As everywhere in the game it is made from noise and simple waves, and there are no recordings.
// A fixed graph hums along all the time and only its knobs turn. Whatever is short gets nodes of its own and gives them back.
//
//   sea (roar, crash, foam) → veil ─┐                 veil: the curtain of the tube, and the air under the board
//   board (hull, rail)      ────────┼→ wet → room → top   wet: closes when the head is under water; room: makes way for a cue
//   veil, board, drone → two pipes ─┘                 pipes: short echoes, as long as the tube is wide
//   bass, twang → duck → wet,  cues → top,  twang and cues → spring → top

/** Strength goes from 0 to 1. trick: how long the chain is, it lifts the pitch. score: the score over ten. horn: how long it blows. cheer: how many shout. */
export type Cue = 'catch' | 'trick' | 'big' | 'chain' | 'fall' | 'splash' | 'horn' | 'score' | 'cheer' | 'through' | 'win' | 'out' | 'star' | 'click';

/** A sixteenth at 108 beats a minute. The second of each pair comes late by this share. */
const STEP = 60 / 108 / 4, SWING = 0.17;
/** Notes are laid down this many seconds ahead, so that a slow picture does not trip the band. */
const AHEAD = 0.2;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
// Everything that has a pitch stays on these five notes, from E3 up, so that any cue fits any bar.
const FIVE = [0, 3, 5, 7, 10], note = (k: number) => 52 + 12 * Math.floor(k / 5) + FIVE[((k % 5) + 5) % 5];
/** Eight bars: the bass note, its third, fifth and seventh, and what the offbeat strums. */
const EM = { root: 40, up: [0, 3, 7, 10, 12], strum: [59, 62, 67] }, A = { root: 45, up: [0, 4, 7, 10, 12], strum: [61, 64, 69] }, C = { root: 36, up: [0, 4, 7, 11, 12], strum: [59, 64, 67] }, D = { root: 38, up: [0, 4, 7, 9, 12], strum: [57, 62, 66] };
const BARS = [EM, A, EM, A, EM, A, C, D];
type Line = readonly (readonly [step: number, pitch: number, steps: number])[];
const BASS: readonly Line[] = [
  [[0, 0, 3], [6, 0, 1.5], [8, 2, 2], [11, 3, 1], [14, 4, 1.5]],
  [[0, 0, 5], [7, 2, 1], [8, 4, 2.5], [12, 3, 1.5], [14, 2, 1.5]],
  [[2, 0, 2], [4, 0, 1], [6, 2, 3], [10, 3, 1.5], [12, 4, 3]],
];
/** Tunes in steps of the five notes. The last two answer and lead back. */
const LEAD: readonly Line[] = [
  [[0, 5, 2], [3, 7, 1], [4, 8, 3], [8, 7, 1], [10, 6, 1], [11, 5, 4]],
  [[2, 8, 1], [3, 9, 1], [4, 10, 3], [8, 9, 1], [10, 8, 2], [13, 7, 3]],
  [[0, 7, 1], [2, 8, 1], [3, 7, 2], [6, 5, 2], [8, 8, 3], [12, 9, 1], [14, 8, 2]],
  [[0, 5, 1], [3, 5, 1], [6, 8, 3], [10, 7, 1], [11, 6, 1], [12, 5, 4]],
  [[0, 8, 2], [3, 7, 2], [6, 5, 2], [8, 4, 2], [11, 3, 5]],
  [[0, 5, 1], [2, 6, 1], [4, 7, 1], [6, 8, 1], [8, 9, 2], [11, 10, 1], [12, 11, 4]],
];
/** How hard the lip lands in each kind of section. */
const WEIGHT: Record<SectionKind, number> = { fat: 0.55, wall: 0.85, ramp: 0.85, barrel: 1.2, closeout: 1.35 };

interface Tape { white: AudioBuffer; deep: AudioBuffer; fizz: AudioBuffer; bubbles: AudioBuffer; claps: AudioBuffer; spring: AudioBuffer; strings: Map<number, { b: AudioBuffer; hz: number }>; mallet: PeriodicWave; reed: PeriodicWave }
const tapes = new WeakMap<BaseAudioContext, Tape>();
/** A quick even noise from -1 to 1, the same one every time. */
const dice = (seed: number) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648;
/** Something small is struck, rings at w radians a sample and is gone after so many. Worked out from its own last two samples, which is much faster than sines. */
function ring(d: Float32Array, at: number, w: number, long: number, loud: number) {
  const n = d.length, k = Math.exp(-5 / long), b = 2 * k * Math.cos(w), c = k * k; let y0 = 0, y1 = loud * k * Math.sin(w);
  for (let i = 1; i < long; i++) { const o = at + i; d[o < n ? o : o - n] += y1; const y = b * y1 - c * y0; y0 = y1; y1 = y; }
}
/** Half of what the speakers can do is plenty for most of it, and costs half as much. */
const RATE = 24000;

function tapeOf(ac: BaseAudioContext): Tape {
  const had = tapes.get(ac); if (had) return had;
  const r = dice(7), blank = (long: number, rate = RATE) => ac.createBuffer(1, Math.ceil(long * rate), rate);
  const join = (d: Float32Array) => { const n = 1200; for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * Math.sqrt(k) + d[d.length - n + i] * Math.sqrt(1 - k); } };
  const white = blank(3, 44100), deep = blank(7); { const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = r(); }
  { const d = deep.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) { s = s * 0.985 + r() * 0.06; d[i] = s * 2.4; } join(d); }
  // Foam: thousands of bubbles burst, few of them loud.
  const fizz = blank(4, 44100); { const d = fizz.getChannelData(0), n = d.length; for (let k = 0; k < 3200; k++) ring(d, Math.floor((r() + 1) / 2 * n), 0.14 + 0.18 * (r() + 1) ** 2, 60 + 90 * (r() + 1), 0.05 + 0.8 * Math.abs(r()) ** 7); }
  // A bubble under water rings like a small bell whose note climbs.
  const bubbles = blank(5, RATE / 2); { const d = bubbles.getChannelData(0), n = d.length; for (let k = 0; k < 85; k++) { const at = Math.floor((r() + 1) / 2 * n), w = (4 * Math.PI * (230 + 520 * (r() + 1) ** 1.6)) / RATE, long = 550 + 450 * (r() + 1), loud = 0.12 + 0.3 * Math.abs(r()) ** 2; for (let i = 0, a = 0; i < long; i++) { a += w * (1 + (0.7 * i) / long); d[(at + i) % n] += Math.sin(a) * loud * Math.min(1, i / 30) * Math.exp((-i * 4.5) / long); } } }
  // Many hands.
  const claps = blank(3); { const d = claps.getChannelData(0), n = d.length; for (let hand = 0; hand < 17; hand++) { const every = 0.19 + 0.05 * r(), w = (2 * Math.PI * (1150 + 420 * r())) / RATE, loud = 0.12 + 0.05 * r(); for (let t = 0.25 + 0.25 * r(); t < 2.9; t += every * (1 + 0.12 * r())) { const at = Math.floor(t * RATE), hard = loud * smooth(0, 0.5, t) * (1 - smooth(1.5, 2.9, t)); ring(d, at, w, 300, hard * 0.6); for (let i = 0, e = hard; i < 300 && at + i < n; i++, e *= 0.984) d[at + i] += r() * e; } } }
  // The springs in an old guitar amplifier: each time round, the high notes have fallen further behind the low ones, and it drips.
  const spring = ac.createBuffer(2, Math.ceil(ac.sampleRate * 1.4), ac.sampleRate), rough = new Float32Array(Math.ceil(spring.length / 4) + 1), sr = ac.sampleRate / 4;
  for (const c of [0, 1]) {
    const round = c ? 0.0437 : 0.0391; let s = 0, e = 0.05; rough.fill(0);
    for (let j = 1; j < 15; j++) { const from = Math.floor(round * j * sr), n = round * j * 0.4 * sr, loud = ((j % 2 ? 1 : -1) * 0.8 ** j) / Math.sqrt(j); for (let i = 0, a = 0; i < n && from + i < rough.length; i++) { const k = i / n; a += (2 * Math.PI * (140 + 3400 * Math.sqrt(k))) / sr; rough[from + i] += Math.sin(a) * loud * (1 - k) * Math.min(1, i / 10); } }
    for (let i = 0; i < rough.length; i++, e *= 1 - 3.4 / sr) { s += (r() - s) * 0.5; rough[i] = (rough[i] + s * e * Math.min(1, i / 300)) * (1 - smooth(1.1, 1.4, i / sr)); }
    const d = spring.getChannelData(c); for (let i = 0; i < d.length; i++) { const k = i >> 2, t = (i & 3) / 4; d[i] = rough[k] * (1 - t) + rough[k + 1] * t; }
  }
  const wave = (parts: number[]) => ac.createPeriodicWave(new Float32Array(parts.length + 1), new Float32Array([0, ...parts]), { disableNormalization: true });
  const t: Tape = { white, deep, fizz, bubbles, claps, spring, strings: new Map(), mallet: wave([1, 0.1, 0.03, 0.34, 0.02, 0, 0, 0.03, 0, 0.06]), reed: wave([0.5, 0.42, 0.4, 0.3, 0.26, 0.2, 0.15, 0.11, 0.08, 0.06, 0.04, 0.03]) };
  tapes.set(ac, t); return t;
}
/** A plucked string: a little noise runs round and round and loses its edge. Muted, the hand lies on the bridge. One string serves three notes. */
function stringOf(ac: BaseAudioContext, tape: Tape, midi: number, muted: boolean) {
  const at = Math.round(midi / 3) * 3, key = at + (muted ? 1000 : 0), had = tape.strings.get(key); if (had) return had;
  const n = Math.round(RATE / hz(at) + 0.5), real = RATE / (n - 0.5), long = muted ? 0.42 : 1.5, keep = 10 ** (-3 / (real * (muted ? 0.3 : 2.4))), ring = new Float32Array(n), r = dice(key), b = ac.createBuffer(1, Math.ceil(long * RATE), RATE), d = b.getChannelData(0);
  let s = 0, mean = 0; for (let i = 0; i < n; i++) { s += (r() - s) * (muted ? 0.42 : 0.62); ring[i] = s; mean += s / n; }
  // Picked near the bridge: what swings there is missing from the sound.
  const pick = Math.max(1, Math.round(n * 0.17)), raw = ring.slice(); let most = 0; for (let i = 0; i < n; i++) { ring[i] = raw[i] - mean - 0.75 * (raw[(i + pick) % n] - mean); most = Math.max(most, Math.abs(ring[i])); }
  for (let i = 0, p = 0; i < d.length; i++) { const v = ring[p], q = p + 1 === n ? 0 : p + 1; ring[p] = (v + ring[q]) * 0.5 * keep; d[i] = Math.tanh((v / most) * 1.5) * Math.min(1, i / 14) * Math.min(1, (d.length - i) / 500); p = q; }
  const made = { b, hz: real }; tape.strings.set(key, made); return made;
}

/** A knob. It moves only when there is something to move, and never to a number that is none. */
class Dial {
  private was: number;
  constructor(private p: AudioParam, start: number) { p.value = this.was = start; }
  to(v: number, t: number, soft: number) { if (!Number.isFinite(v) || Math.abs(v - this.was) <= Math.abs(this.was) * 0.01 + 1e-5) return; this.was = v; this.p.setTargetAtTime(v, t, soft); }
}
interface Layer { loud: Dial; hz: Dial; side: Dial | null }
interface Shot { from: AudioScheduledSourceNode; nodes: AudioNode[]; shake: boolean }

const cut: Cut = { height: 0, stage: 0, span: 0, tube: 0 }, spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: 1, ty: 0 };
const standing = (s: Surfer) => s.mode === 'popup' || s.mode === 'ride' || s.mode === 'air';

export class SurfSound {
  /** The little band that plays along while one stands on the board. */ music = true;
  private tape: Tape; private nodes: AudioNode[] = []; private loops: AudioScheduledSourceNode[] = []; private live = new Set<Shot>(); private dead = false;
  private top: GainNode; private wet!: BiquadFilterNode; private near!: GainNode; private cues!: GainNode; private far!: BiquadFilterNode; private farSide!: StereoPannerNode; private twang!: GainNode; private low!: GainNode; private brush!: BiquadFilterNode; private shaker!: BiquadFilterNode; private duck!: GainNode; private room!: GainNode; private shake!: GainNode;
  private l = {} as Record<'roar' | 'crash' | 'foam' | 'mist' | 'rumble' | 'swash' | 'lap' | 'hiss' | 'hull' | 'rail' | 'bite' | 'windL' | 'windR' | 'droneL' | 'droneR' | 'bubbles', Layer>;
  private d = {} as Record<'veil' | 'veiled' | 'under' | 'pipe' | 'pipeL' | 'pipeR' | 'bass' | 'twang' | 'thin' | 'dull', Dial>;
  // Where the eye is and what is to the right of it. away and side: what aim() has just found.
  private ex = 0; private ey = 0; private ez = 0; private rx = 1; private rz = 0; private away = 0; private side = 0; private f: Frame | null = null;
  private then = 0; private mode: Surfer['mode'] = 'wait'; private high = 0; private tubed = 0; private inside = false; private count = 0; private sunk = false; private splashed = -9; private stroke = 0; private boom = 0; private crowds = 0; private kind: SectionKind | '' = ''; private hard = 1;
  private tuned = 0; private step = -1; private at = 0; private heat = 0; private seed = 1;

  constructor(private ac: AudioContext, out: AudioNode) {
    const t = (this.tape = tapeOf(ac));
    const own = <T extends AudioNode>(n: T) => { this.nodes.push(n); return n; };
    const gain = (v: number, ...to: (AudioNode | AudioParam)[]) => { const g = own(ac.createGain()); g.gain.value = v; for (const n of to) g.connect(n as AudioNode); return g; };
    const filter = (type: BiquadFilterType, at: number, q: number, to?: AudioNode) => { const f = own(ac.createBiquadFilter()); f.type = type; f.frequency.value = at; f.Q.value = q; if (to) f.connect(to); return f; };
    const pan = (v: number, to: AudioNode) => { const p = own(ac.createStereoPanner()); p.pan.value = v; p.connect(to); return p; };
    const loop = (b: AudioBuffer, rate: number, from: number) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.start(0, from); this.loops.push(s); return s; };
    const layer = (from: AudioNode, type: BiquadFilterType, at: number, q: number, to: AudioNode, side?: number): Layer => {
      const p = side === undefined ? null : pan(side, to), g = gain(0, p ?? to), f = filter(type, at, q, g); from.connect(f);
      return { loud: new Dial(g.gain, 0), hz: new Dial(f.frequency, at), side: p && new Dial(p.pan, side!) };
    };
    /** Something that is never steady: its loudness follows a noise that is slower than beat hertz. */
    const uneven = (from: AudioNode, beat: number, deep: number, to: AudioNode) => { const g = gain(1, to); from.connect(filter('lowpass', beat, 0.5, gain(deep, g.gain))); return g; };

    const top = (this.top = gain(0, out)), wet = (this.wet = filter('lowpass', 19000, 0.3, (this.room = gain(1, top)))), veiled = gain(1, wet), veil = filter('lowpass', 19000, 0.5, veiled), near = (this.near = gain(1, wet));
    this.top.gain.setTargetAtTime(1, ac.currentTime, 0.25);
    const white = loop(t.white, 1, 0), pale = loop(t.white, 0.93, 1.3), deep = loop(t.deep, 1, 0), dark = loop(t.deep, 0.9, 3.1), foam = loop(t.fizz, 1, 0), air = loop(t.bubbles, 1, 0);
    const surge = uneven(dark, 2.2, 2.6, veil), tremor = uneven(deep, 9, 1.9, wet), slap = uneven(dark, 15, 2.2, near), tear = uneven(pale, 75, 7, near);
    const l = this.l, d = this.d;
    l.roar = layer(deep, 'bandpass', 320, 0.6, surge, 0); l.crash = layer(white, 'bandpass', 1300, 0.45, surge, 0); l.foam = layer(foam, 'highpass', 900, 0.3, surge, 0); l.mist = layer(pale, 'highpass', 4200, 0.2, surge, 0);
    l.rumble = layer(dark, 'lowpass', 150, 0.6, tremor); l.swash = layer(dark, 'bandpass', 480, 0.3, veil); l.lap = layer(pale, 'bandpass', 650, 1.3, near);
    l.hiss = layer(white, 'bandpass', 3000, 0.4, near); l.hull = layer(deep, 'bandpass', 250, 1.3, slap); l.rail = layer(pale, 'bandpass', 2200, 0.55, tear, 0); l.bite = layer(deep, 'bandpass', 760, 0.7, tear);
    l.windL = layer(white, 'bandpass', 420, 0.7, wet, -0.75); l.windR = layer(pale, 'bandpass', 460, 0.7, wet, 0.75); l.bubbles = layer(air, 'lowpass', 2600, 0.3, top);
    const into = gain(0); veil.connect(into); near.connect(into); d.pipe = new Dial(into.gain, 0);
    const pipe = (long: number, side: number) => { const e = own(ac.createDelay(0.06)), back = gain(0.68, e), soft = filter('lowpass', 1300, 0.2, back); e.delayTime.value = long; into.connect(e); e.connect(soft); soft.connect(pan(side, wet)); return new Dial(e.delayTime, long); };
    d.pipeL = pipe(0.0087, -0.75); d.pipeR = pipe(0.0101, 0.75);
    l.droneL = layer(deep, 'bandpass', 150, 2.6, pan(-0.6, wet)); l.droneR = layer(dark, 'bandpass', 157, 2.6, pan(0.6, wet));
    d.veil = new Dial(veil.frequency, 19000); d.veiled = new Dial(veiled.gain, 1); d.under = new Dial(wet.frequency, 19000);

    const spring = own(ac.createConvolver()); spring.buffer = t.spring; spring.connect(gain(0.9, top));
    this.cues = gain(1, top, gain(0.2, spring)); this.farSide = pan(0, top); this.far = filter('lowpass', 3600, 0.2, gain(1, this.farSide, gain(0.5, spring)));
    this.duck = gain(1, wet); const strum = gain(0, this.duck, gain(0.55, spring)), dull = filter('lowpass', 5200, 0.3, strum), thin = filter('highpass', 90, 0.4, dull); this.twang = gain(1, thin); this.brush = filter('bandpass', 2300, 0.5, thin); this.shaker = filter('highpass', 6000, 0.3, thin);
    const bass = gain(0, this.duck); this.low = gain(1, filter('lowpass', 480, 0.4, bass));
    d.twang = new Dial(strum.gain, 0); d.bass = new Dial(bass.gain, 0); d.dull = new Dial(dull.frequency, 5200); d.thin = new Dial(thin.frequency, 90);
    // The player's hand on the lever of the guitar.
    const hand = ac.createOscillator(); hand.frequency.value = 5.4; hand.start(0); this.loops.push(hand); this.shake = gain(11); hand.connect(this.shake);
  }

  /** From the picture that is being drawn. turn: how the eye is turned; without it the eye looks at the surfer. */
  update(m: Moment, eye: THREE.Vector3, frame: Frame, turn?: THREE.Quaternion) {
    const { ac, l, d } = this, s = m.surfer; if (this.dead || ac.state !== 'running') return;
    const now = ac.currentTime, dt = clamp(now - this.then, 0, 0.1), t = m.time || 0, v = Math.max(0, s.speed) || 0; this.then = now; this.f = frame;
    this.ex = eye.x; this.ey = eye.y; this.ez = eye.z;
    { const [x, z] = frame.world(s.u, s.n); let a = eye.z - z, b = x - eye.x; if (turn) { a = 1 - 2 * (turn.y * turn.y + turn.z * turn.z); b = 2 * (turn.x * turn.z - turn.w * turn.y); } const far = Math.hypot(a, b); if (far > 0.6) { this.rx = a / far; this.rz = b / far; } }

    // While one waits, a string is made with every picture, so that the first bar does not have to make them all.
    if (this.tuned < 30) { const i = this.tuned++; stringOf(ac, this.tape, i < 18 ? 36 + i * 3 : 39 + (i - 18) * 3, i >= 18); }
    // How much of the head is where: in a tube, in the air, under water.
    const ride = s.mode === 'ride' || s.mode === 'popup', tube = ride ? clamp(s.tube, 0, 1) || 0 : 0, hollow = smooth(0, 0.3, tube), airy = s.mode === 'air' ? smooth(0.03, 0.3, s.since) : 0;
    const under = (s.mode === 'fall' && s.since > 0.3 && s.since < 2.6) || this.drowned(m.wave, frame);

    // The waves. The loudest one decides where it comes from; the others add to it.
    let best = 0, sum = 0, side = 0, tall = 0, away = 0, hard = 1, foamy = 0, foamSide = 0, lift = 0;
    for (let i = -1; i < m.next.length; i++) {
      const w = i < 0 ? m.wave : m.next[i]; if (!w) continue;
      const broke = this.broken(w), h = w.height, big = clamp(Math.log2(h / 1.3) / 4, 0.02, 1);
      // One that is still green hums as it stands up under the board.
      if (!broke) { if (!ride) lift = Math.max(lift, smooth(0.05, 0.95, w.cut(s.u, cut).stage) * (0.4 + big)); continue; }
      this.aim(w.peel, w.n - h * 0.4, h * 0.5); const k = (broke * (0.45 + 0.75 * big) * (w.over ? 0.35 : 1)) / (1 + this.away / (20 + 2.5 * h)); if (!(k > 0)) continue;
      sum += k * k; if (k > best) { best = k; side = this.side; tall = big; away = this.away; hard = WEIGHT[w.section(w.peel).kind]; this.aim(w.peel - 16 - h * 2, w.n + h, 0.5); foamy = broke / (1 + this.away / (14 + h)); foamSide = this.side; if (w === m.wave) this.lands(w, big, k, now, dt); }
    }
    // From afar it grows, close by it is there at once.
    const soft = ride ? 0.16 : 0.5; this.hard += (hard - this.hard) * Math.min(1, dt * 2.5);
    const roar = Math.sqrt(sum) * this.hard * (ride || airy ? 1 : 1.35), out = (1 - 0.85 * airy) * (under ? 0.5 : 1), lid = mix(1, 0.5, hollow), close = 1 / (1 + away / 60);
    l.roar.loud.to(roar * (0.27 + 0.1 * tall) * out, now, soft); l.roar.hz.to(mix(380, 250, tall), now, 0.4); l.roar.side!.to(side * 0.8, now, 0.12);
    l.crash.loud.to(roar * (0.11 + 0.14 * tall) * close * out, now, soft); l.crash.hz.to((900 + 900 * close) * mix(1.1, 0.75, tall), now, 0.3); l.crash.side!.to(side, now, 0.12);
    l.foam.loud.to(foamy * 0.42 * out, now, soft * 1.5); l.foam.side!.to(foamSide * 0.9, now, 0.2); l.mist.loud.to(foamy * 0.02 * out, now, 0.25); l.mist.side!.to(foamSide * 0.9, now, 0.2);
    l.rumble.loud.to((roar * (0.05 + 0.27 * tall ** 1.5) + (under ? 0.1 : 0) + hollow * 0.06) * (1 - 0.85 * airy), now, soft * 1.4); l.rumble.hz.to(mix(130, 210, tall), now, 0.5);
    l.swash.loud.to((0.075 + 0.045 * Math.sin(t * 0.55) * Math.sin(t * 0.23) + 0.16 * lift) * out, now, 0.4);

    // Sitting there, small water slaps at the board. Lying down, the hands dig.
    const sits = s.mode === 'wait' || s.mode === 'paddle' || (s.mode === 'out' && v < 3), lap = sits ? Math.max(0, Math.sin(t * 1.7) + 0.7 * Math.sin(t * 2.9 + 1) - 0.45) : 0;
    l.lap.loud.to(lap * 0.085, now, 0.05); l.lap.hz.to(420 + 420 * lap, now, 0.06);
    if (s.mode === 'paddle' && (this.stroke -= dt) < 0) { this.stroke = 0.43; this.count++; this.puff(this.tape.white, 420, 1250, 0.3, 0.06, 1.1, 0.35, now, this.count % 2 ? 0.35 : -0.35, this.near); }

    // The board: it hisses with the speed, slaps over the chop, and the rail tears the face open in a turn.
    const fast = v / 15, runs = ride ? 1 : 0, rate = Math.min(1, Math.abs(s.rate) / 3.2) || 0, cuts = runs * (clamp(s.spray, 0, 1) || 0), slip = runs * (clamp(s.slide, 0, 1) || 0), rail = Math.max(cuts * (0.3 + 0.7 * rate), slip * 0.7) * Math.min(1.2, 0.35 + 0.75 * fast);
    l.hiss.loud.to(runs * 0.05 * Math.min(1.5, fast) ** 1.3, now, 0.08); l.hiss.hz.to(1900 + 1500 * Math.min(1.7, fast), now, 0.12); l.hull.loud.to(runs * 0.16 * Math.min(1.6, fast) ** 1.2 * (1 - 0.5 * hollow), now, 0.08); l.hull.hz.to(190 + 120 * fast, now, 0.12);
    l.rail.loud.to(rail * 0.25, now, rail > 0.25 ? 0.03 : 0.09); l.rail.hz.to(1500 + 1900 * rate + 700 * cuts - 500 * slip, now, 0.06); l.rail.side!.to(clamp(s.side * frame.hand * 0.3, -0.3, 0.3), now, 0.08); l.bite.loud.to(rail * 0.34, now, rail > 0.25 ? 0.03 : 0.1); l.bite.hz.to(560 + 380 * rate, now, 0.08);

    // Wind in the ears, each hears its own. In the air there is nothing else.
    const k = Math.min(1.5, v / 16), gust = Math.sin(t * 0.7) * 0.5 + Math.sin(t * 1.9 + 1) * 0.3, wind = (0.008 + 0.055 * k * k) * (1 - 0.75 * hollow) + airy * (0.1 + 0.07 * k);
    l.windL.loud.to(wind * (1 + gust * 0.3), now, 0.1); l.windR.loud.to(wind * (1 - gust * 0.3), now, 0.1); l.windL.hz.to(330 + 330 * k + airy * 460 + gust * 60, now, 0.15); l.windR.hz.to(360 + 350 * k + airy * 500 - gust * 60, now, 0.15);

    // Inside: the world goes dull, and the walls answer. The narrower the tube, the higher they ring.
    let wide = 1.5; if (hollow && m.wave) { const c = m.wave.cut(s.u, cut); if (c.tube > 0) wide = clamp(c.tube, 0.8, 7); }
    const time = ride && tube ? s.tubed || 0 : 0, ring = (200 / wide ** 0.7) * (1 + 0.25 * tube + 0.1 * Math.min(3, time));
    d.veil.to(Math.min(19000, 19000 * (900 / 19000) ** hollow * (3200 / 19000) ** airy), now, 0.1); d.veiled.to(lid, now, 0.12); d.pipe.to(hollow * 0.5, now, 0.1); d.pipeL.to((2 * wide) / 343, now, 0.2); d.pipeR.to((2.3 * wide) / 343, now, 0.2);
    l.droneL.loud.to(hollow * (0.34 + 0.32 * tube), now, 0.12); l.droneR.loud.to(hollow * (0.34 + 0.32 * tube), now, 0.12); l.droneL.hz.to(ring, now, 0.2); l.droneR.hz.to(ring * 1.06, now, 0.2);
    if (hollow > 0.3) { if (!this.inside) { this.inside = true; this.tubed = 0; this.count = 0; } this.tubed = Math.max(this.tubed, time); if (time > 0.5 * (this.count + 1)) { this.mallet(note(6 + Math.min(12, this.count)), now, 0.08 + 0.006 * Math.min(8, this.count), 0.5, this.count % 2 ? 0.25 : -0.25); this.count++; } }
    else if (this.inside && hollow < 0.1) { this.inside = false; if (standing(s) && this.tubed > 0.35) this.spit(clamp(this.tubed / 2.2, 0.35, 1), now); }

    // Under water one hears oneself. Then the head comes up and all of it is there again.
    d.under.to(under ? 260 : 19000, now, under ? 0.03 : 0.16); l.bubbles.loud.to(under ? 0.34 * (1 - smooth(1.4, 2.6, s.since) * 0.6) : 0, now, under ? 0.05 : 0.12);
    if (under && !this.sunk && now - this.splashed > 1) this.play('splash', 0.6);
    if (!under && this.sunk) this.surface(now); this.sunk = under;

    if (s.mode !== this.mode) {
      if (s.mode === 'popup') for (const a of [0, 0.11]) { this.drum(150 - 300 * a, 0.09, 0.13, now + a, this.near); this.puff(this.tape.white, 900, 500, 0.05, 0.05, 1, 0.05, now + a, 0, this.near); }
      if (s.mode === 'air') { this.puff(this.tape.white, 500, 2600, 0.38, 0.13, 0.8, 0.3, now, 0, this.near); this.high = 0; }
      if (this.mode === 'air' && ride) this.land(clamp(this.high / 2.5, 0.15, 1), now);
      this.mode = s.mode;
    }
    if (s.mode === 'air') this.high = Math.max(this.high, s.high || 0);

    // The band goes dark in the tube until only the bass is left, thin in the air, and comes back whole.
    this.heat += ((clamp(s.flow, 0, 1) || 0) - this.heat) * Math.min(1, dt * 1.5); const on = this.music && standing(s);
    d.twang.to(on ? mix(0.9, 1.25, this.heat) * mix(1, 0.22, hollow) * mix(1, 0.7, airy) : 0, now, on ? 0.12 : 0.3); d.bass.to(on ? mix(1, 0.75, hollow) * mix(1, 0.3, airy) : 0, now, on ? 0.1 : 0.25);
    d.dull.to(mix(mix(3600, 5600, this.heat), 520, hollow), now, 0.12); d.thin.to(mix(90, 620, airy), now, 0.08);
    this.band(on, m, now);
  }

  /** A short sound for something that happened. Strength from 0 to 1, see Cue. */
  play(what: Cue, strength = 0.5) {
    const ac = this.ac; if (this.dead || ac.state !== 'running') return;
    const k = clamp(strength, 0, 1) || 0, t = ac.currentTime + 0.005, { white, deep, claps } = this.tape;
    switch (what) {
      case 'click': this.drum(880, 0.045, 0.07, t, this.cues); this.puff(white, 3000, 1800, 0.025, 0.05, 1.2, 0.05, t, 0, this.cues); break;
      case 'trick': {
        // Up the five notes as the chain grows, a picked note and a softer one that answers.
        const i = 6 + Math.round(k * 9); this.pluck(note(i), t, 0.26, 0.5, false, this.cues, 0, 0.1); this.mallet(note(i), t, 0.15, 0.4, -0.1); this.mallet(note(i + 2), t + 0.075, 0.16 + 0.05 * k, 0.6, 0.15); break;
      }
      case 'big': {
        this.hush(0.5, 0.7); const i = 6 + Math.round(k * 4); this.drum(98, 0.42, 0.34, t, this.cues); this.puff(white, 5200, 2600, 1.5, 0.07 + 0.04 * k, 0.4, 0.015, t, 0.1, this.cues);
        for (let j = 0; j < 5; j++) { this.pluck(note(i - 3 + j + (j > 2 ? 1 : 0)), t + j * 0.022, 0.19, 1.1, false, this.cues, 0, j * 0.12 - 0.24); if (j > 1) this.mallet(note(i + j), t + 0.05 + j * 0.06, 0.14, 0.7, j * 0.15 - 0.4); }
        break;
      }
      case 'chain': {
        // The coins drop: a run that is longer the longer the chain was, and a chord to close it.
        this.hush(0.4, 0.8); const n = 3 + Math.round(k * 5); for (let j = 0; j < n; j++) this.mallet(note(6 + j), t + j * 0.052, 0.12 + 0.005 * j, 0.3, j * 0.08 - 0.3);
        const e = t + n * 0.052 + 0.03; for (const [p, side] of [[n + 6, 0], [n + 8, 0.25], [n + 10, -0.25]]) this.mallet(note(p), e, 0.12, 0.9, side); this.pluck(note(n + 1), e, 0.12, 1.1, false, this.cues); this.puff(white, 7500, 6000, 0.4, 0.03 + 0.03 * k, 0.5, 0.05, e, 0, this.cues); break;
      }
      case 'catch': {
        this.puff(white, 300, 1700, 0.75, 0.07 + 0.05 * k, 0.7, 0.55, t, 0, this.cues); this.drum(82, 0.3, 0.18 + 0.1 * k, t, this.cues);
        for (const [j, p] of [1, 3, 5, 6, 8, ...(k > 0.6 ? [11] : [])].entries()) this.pluck(note(p), t + j * 0.028, 0.15 + 0.05 * k, 1.2, false, this.cues, 0, j * 0.1 - 0.25);
        if (k > 0.8) for (let j = 0; j < 3; j++) this.mallet(note(11 + j), t + 0.17 + j * 0.06, 0.07, 0.6, 0.2 * j - 0.2); break;
      }
      case 'fall': {
        // The lever goes down and takes the note along, and something tumbles down the stairs.
        this.hush(0.9, 1.2); this.pluck(note(8), t, 0.2, 0.95, false, this.cues, -1900); this.pluck(note(6), t + 0.02, 0.14, 0.95, false, this.cues, -1900);
        for (let j = 0; j < 4; j++) this.drum(190 - 32 * j, 0.2, 0.13 + 0.05 * k, t + 0.1 + j * 0.105, this.cues, j * 0.2 - 0.3); break;
      }
      case 'splash': {
        this.splashed = t; this.drum(70, 0.3, 0.16 + 0.22 * k, t, this.cues); this.puff(deep, 900, 260, 0.5, 0.35 + 0.35 * k, 0.5, 0.02, t, 0, this.cues); this.puff(white, 1900, 800, 1.3, 0.13 + 0.15 * k, 0.5, 0.02, t, -0.15, this.cues); this.puff(white, 5600, 3800, 2.2, 0.04 + 0.06 * k, 0.5, 0.08, t + 0.05, 0.2, this.cues);
        for (let j = 0; j < 3 + k * 5; j++) this.drop(t + 0.35 + 0.09 * j + 0.05 * hash(j, 3), 0.03); break;
      }
      case 'horn': {
        // Three reeds on the deck of the judges' boat: the air has to get going first. The cliffs send a little back.
        this.hush(0.5, 1.2 + k); this.from(-60, 20); const long = 0.45 + 1.15 * k;
        for (const [p, side] of [[55, 0], [59, 7], [62, -6]]) for (const [wait, loud] of [[0, 0.085], [0.62, 0.014]]) { const o = this.reed(hz(p), side), at = t + wait; o.frequency.setValueAtTime(hz(p) * 0.9, at); o.frequency.exponentialRampToValueAtTime(hz(p), at + 0.09); o.frequency.setValueAtTime(hz(p), at + long - 0.1); o.frequency.exponentialRampToValueAtTime(hz(p) * 0.93, at + long); this.held(o, [], this.far, at, long, loud, 0.045); }
        this.puff(white, 1500, 1200, long, 0.03, 0.7, 0.05, t, 0, this.far); break;
      }
      case 'score': { const i = 1 + Math.round(k * 10); this.drum(620, 0.05, 0.09, t, this.cues); this.puff(white, 2600, 1500, 0.035, 0.08, 1, 0.04, t, 0, this.cues); this.mallet(note(i + 5), t, 0.17, 0.4 + 0.5 * k); break; }
      case 'cheer': {
        // Breath, hands, a dozen throats and somebody who can whistle with two fingers.
        this.from(0, 140); const loud = 1.1 + 1.1 * k, long = 1.5 + 1.3 * k, who = 10 * ++this.crowds;
        this.puff(white, 750, 1150, long * 1.15, 0.13 * loud, 1.1, 0.28, t, 0, this.far); this.puff(white, 2300, 1500, long, 0.045 * loud, 1, 0.22, t, 0, this.far);
        { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = claps; s.playbackRate.value = 1.05 - 0.15 * k; g.gain.value = 0.42 * loud; this.shot(s, [g], this.far, t + 0.12, 3); }
        for (let j = 0; j < 4 + k * 7; j++) this.woo(t + 0.02 + 0.35 * hash(j, who) * long, 225 + 190 * hash(j, who + 1), 0.5 + 0.55 * hash(j, who + 2), 0.05 * loud);
        if (k > 0.45) for (let j = 0; j < 1 + k; j++) { const o = ac.createOscillator(), a = t + 0.35 + 0.8 * j, up = 1750 + 260 * j; o.frequency.setValueAtTime(up, a); o.frequency.exponentialRampToValueAtTime(up * 1.55, a + 0.16); o.frequency.exponentialRampToValueAtTime(up * 1.02, a + 0.3); o.frequency.exponentialRampToValueAtTime(up * 1.7, a + 0.62); this.held(o, [], this.far, a, 0.66, 0.022 * loud, 0.03); }
        break;
      }
      case 'through': this.hush(0.7, 1.4); this.tune([[0, 6, 1.5], [1.5, 8, 1.5], [3, 9, 1], [4, 11, 6]], t, 0.1, 3); this.pluck(43, t + 4 * STEP, 0.2, 1.3, false, this.cues); this.drum(82, 0.4, 0.2, t + 4 * STEP, this.cues); break;
      case 'win':
        this.hush(0.9, 4.2); this.tune([[0, 4, 1], [1, 6, 1], [2, 8, 1], [3, 9, 3], [6, 10, 2], [8, 9, 1], [9, 10, 1], [10, 11, 1], [11, 13, 2], [13, 11, 9]], t, 0.12, 3, true);
        for (const [j, p] of [[3, 43], [6, 48], [8, 50], [11, 43]]) { this.pluck(p, t + j * STEP, 0.2, 1, false, this.cues); this.drum(88, 0.35, 0.24, t + j * STEP, this.cues); } this.puff(white, 6200, 3600, 1.8, 0.09, 0.4, 0.015, t + 11 * STEP, 0, this.cues);
        for (let j = 0; j < 8; j++) this.mallet(note(13 + (j % 4) * 2), t + (12 + j) * STEP, 0.045, 0.6, j % 2 ? 0.4 : -0.4); break;
      case 'out': this.hush(0.8, 1.8); for (const [j, p, bend] of [[0, 8, 0], [2.5, 7, 0], [5, 5, -180]]) { this.pluck(note(p), t + j * STEP, 0.15, j === 5 ? 1.4 : 0.6, false, this.cues, bend); this.mallet(note(p - 5), t + j * STEP, 0.07, j === 5 ? 1.3 : 0.5); } this.pluck(40, t + 5 * STEP, 0.17, 1.4, false, this.cues); break;
      case 'star': this.hush(0.3, 0.8); for (let j = 0; j < 6; j++) { const a = t + j * 0.062, side = j * 0.16 - 0.4; this.mallet(note(13 + j), a, 0.11, 0.9, side); this.chime(hz(note(18 + j)), a, 0.03, 0.8, side); } this.mallet(note(8), t + 0.37, 0.09, 1.1); break;
    }
  }

  /** Fades all of it out and hands every node back. After that it stays silent. */
  stop() {
    if (this.dead) return; this.dead = true; const { ac, top, loops } = this, t = ac.currentTime;
    const end = () => { for (const s of [...this.live]) this.free(s); for (const n of loops) { n.onended = null; n.disconnect(); } for (const n of this.nodes) n.disconnect(); loops.length = this.nodes.length = 0; };
    if (ac.state !== 'running') { for (const n of loops) n.stop(); end(); return; }
    top.gain.cancelScheduledValues(t); top.gain.setTargetAtTime(0, t, 0.09); loops[loops.length - 1].onended = end; for (const n of loops) n.stop(t + 0.6);
  }

  // ——— Where it comes from ———

  /** The eye is in the water. In front of a big wave the sea itself lies metres lower. */
  private drowned(w: Wave | null, f: Frame) {
    const y = this.ey - f.sea; if (!(y < -0.1)) return false; if (!w) return true;
    const [u, n] = f.local(this.ex, this.ez), s = w.find(u, n - w.n); return s <= -1 || s >= 2 || y < w.at(u, s, spot).y - 0.1;
  }
  /** How much of a wave has come down, 0 for a swell that is still green. */
  private broken(w: Wave) { return smooth(0.95, 1.08, w.cut(w.peel - 3, cut).stage) || 0; }
  private aim(u: number, n: number, y: number) { const f = this.f!, [x, z] = f.world(u, n), a = x - this.ex, b = z - this.ez; this.away = Math.hypot(a, b, f.sea + y - this.ey); this.side = (0.9 * (a * this.rx + b * this.rz)) / Math.max(5, this.away); }
  /** Cheers and horns come from a place in the break frame, whatever the eye does meanwhile. */
  private from(u: number, n: number) { if (!this.f) return; this.aim(u, n, 2); const s = clamp(this.side, -0.8, 0.8); if (Number.isFinite(s)) this.farSide.pan.setTargetAtTime(s, this.ac.currentTime, 0.01); }

  // ——— What happens on the wave ———

  /** Tons of water land in lumps. Small waves patter, big ones shake the ground. */
  private lands(w: Wave, big: number, k: number, now: number, dt: number) {
    const kind = w.section(w.peel).kind, other = this.kind !== '' && kind !== this.kind && (kind === 'closeout' || kind === 'barrel'); this.kind = kind;
    if ((this.boom -= dt) > 0 && !other) return; this.boom = (0.7 + 1.3 * hash(w.seed, Math.floor(w.time * 10))) * mix(1, 1.5, big);
    const loud = k * (0.12 + 0.26 * big ** 1.2) * (other ? 1.3 : 1); this.drum(mix(74, 46, big), mix(0.28, 0.95, big), loud * 0.55, now, this.wet, this.side * 0.5); this.puff(this.tape.deep, mix(420, 230, big), 110, mix(0.4, 1.3, big), loud * 1.1, 0.5, 0.06, now, clamp(this.side, -0.8, 0.8), this.wet);
  }
  /** The tube breathes out, and whoever was in it flies along. */
  private spit(k: number, t: number) { const { white, deep } = this.tape; this.puff(deep, 220, 900, 1.1, 0.7 * k, 0.6, 0.18, t, 0, this.near); this.puff(white, 480, 3000, 1.1, 0.55 * k, 0.6, 0.2, t, -0.35, this.near); this.puff(white, 620, 3500, 1.2, 0.5 * k, 0.6, 0.24, t, 0.35, this.near); this.puff(white, 6200, 4200, 2.6, 0.16 * k, 0.4, 0.14, t + 0.1, 0, this.near); this.drum(64, 0.5, 0.22 * k, t + 0.08, this.near); }
  private land(k: number, t: number) { const { white, deep } = this.tape; this.drum(104, 0.2, 0.1 + 0.26 * k, t, this.near); this.puff(deep, 800, 300, 0.24, 0.25 + 0.35 * k, 0.6, 0.02, t, 0, this.near); this.puff(white, 2100, 1100, 0.38, 0.06 + 0.13 * k, 0.6, 0.04, t, 0, this.near); this.puff(white, 5200, 4200, 0.6, 0.03 * k, 0.5, 0.15, t + 0.04, 0, this.near); }
  /** The head comes up: water runs off, and a big gulp of air. */
  private surface(t: number) { const { white } = this.tape; this.puff(white, 500, 2400, 0.6, 0.2, 0.7, 0.2, t, 0, this.cues); this.puff(white, 1150, 1900, 0.5, 0.16, 3, 0.72, t + 0.16, 0, this.cues); for (let j = 0; j < 6; j++) this.drop(t + 0.2 + 0.11 * j + 0.07 * hash(j, 8), 0.025); }
  private drop(t: number, loud: number) { const o = this.ac.createOscillator(), a = 620 + 900 * hash(Math.floor(t * 1000), 4); o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(a * 1.9, t + 0.05); this.ping(o, [], this.cues, t, 0.07, loud, 0.004, hash(Math.floor(t * 1000), 6) - 0.5); }

  // ——— The band ———

  private band(on: boolean, m: Moment, now: number) {
    if (!on) { if (this.step >= 0) { this.step = -1; if (this.music && m.surfer.end === 'kickout') this.last(now + 0.05); } return; }
    if (this.step < 0) { this.step = 0; this.at = now + 0.06; this.seed = m.wave?.seed ?? 1; this.heat = clamp(m.surfer.flow, 0, 1) || 0; }
    // The picture stood still: go on where the band would be by now.
    if (this.at < now - 0.02) { const lost = Math.ceil((now + 0.02 - this.at) / STEP); this.step += lost; this.at += lost * STEP; }
    for (; this.at < now + AHEAD; this.step++, this.at += STEP) this.beat(this.step, this.at + (this.step % 2 ? SWING * STEP : 0), this.heat);
  }
  /** One sixteenth. First only bass and a muted string; the offbeat, the tune and the fills come in as the ride gets better. */
  private beat(step: number, t: number, heat: number) {
    const i = step % 16, bar = Math.floor(step / 16), chord = BARS[bar % 8], r = (n: number) => hash(this.seed, bar, n), { low, twang, brush, shaker } = this;
    for (const [at, p, long] of BASS[Math.floor(hash(this.seed, bar >> 1, 1) * 3)]) if (at === i) this.bass(chord.root + chord.up[p], t, long * STEP * 0.92, 0.085);
    if (i === 8 || (heat > 0.4 && i === 0) || (heat > 0.65 && i === (r(2) < 0.5 ? 6 : 10))) this.drum(i === 8 ? 78 : 70, 0.2, 0.15, t, low);
    if (i % 8 === 4) { this.tap(t, 0.16, 0.075 + 0.05 * heat, 0.3, brush); if (heat > 0.2) for (const [j, p] of chord.strum.entries()) this.pluck(p, t + j * 0.007, 0.07 + 0.02 * heat, 0.13, true, twang); }
    else if (heat > 0.3 && i % 8 === 7 && r(i) < 0.45) this.tap(t, 0.09, 0.035, 0.2, brush);
    if (heat > 0.12 && i % 2 === 0) this.tap(t, 0.035, (i % 4 === 2 ? 0.045 : 0.024) * (0.6 + 0.6 * heat), 0.1, shaker);
    // Three, three and two: the gallop of the surf guitar, with the hand on the strings.
    if (i % 8 === 0 || i % 8 === 3 || i % 8 === 6) this.pluck(chord.root + 12 + chord.up[[0, 2, 4, 2, 4, 2][(i >> 3) * 3 + Math.floor((i % 8) / 3)]], t, i ? 0.085 : 0.11, 0.2, true, twang);
    const four = bar % 4, pick = Math.floor(hash(this.seed, bar >> 3, four) * 4), line = bar % 8 === 7 ? LEAD[5] : four === 3 ? LEAD[4] : LEAD[pick];
    // It leaves room: every other bar is empty until the ride is really good.
    if (heat > 0.38 && (four !== 1 || heat > 0.72)) for (const [at, p, long] of line) {
      if (at === i) this.pluck(note(p + (heat > 0.85 && four === 2 ? 5 : 0)), t, 0.1 + 0.03 * heat, long * STEP + 0.12, false, twang, 0, 0, long > 2);
      // At full flow long notes are picked over and over, as fast as the sixteenths go.
      else if (heat > 0.6 && i > at && i < at + long) this.pluck(note(p), t, 0.07, 0.16, false, twang);
    }
    if (heat > 0.5 && four === 3 && i > 11) this.drum([196, 165, 131, 110][i - 12], 0.16, 0.16, t, twang);
  }
  /** The ride ended well, and so does the tune. */
  private last(t: number) { for (const [j, p] of [1, 3, 4, 6, 8].entries()) this.pluck(note(p), t + j * 0.03, 0.075, 1.4, false, this.cues, 0, j * 0.1 - 0.2); this.pluck(43, t, 0.13, 1.4, false, this.cues); }
  private bass(midi: number, t: number, long: number, loud: number) { const o = this.ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(hz(midi) * 0.97, t); o.frequency.exponentialRampToValueAtTime(hz(midi), t + 0.03); this.held(o, [], this.low, t, long, loud, 0.008); }
  private tap(t: number, long: number, loud: number, rise: number, to: AudioNode) { const s = this.ac.createBufferSource(); s.buffer = this.tape.white; this.ping(s, [], to, t, long, loud, long * rise, 0, 2.5 * hash(Math.floor(t * 500))); }
  /** The band steps back for a moment, and the sea a little, or a big wave would swallow the good news. */
  private hush(k: number, long: number) { const t = this.ac.currentTime; for (const [n, by] of [[this.duck, k], [this.room, 0.25 + 0.2 * k]] as const) { const g = n.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1 - by, t, 0.03); g.setTargetAtTime(1, t + long, 0.25); } }

  // ——— Instruments. Each lasts as long as it sounds ———

  private shot(from: AudioScheduledSourceNode, chain: AudioNode[], to: AudioNode, t: number, long: number, shake = false, offset = 0) {
    const s: Shot = { from, nodes: chain, shake }; let n: AudioNode = from; for (const c of chain) { n.connect(c); n = c; } n.connect(to); this.live.add(s); from.onended = () => this.free(s);
    if (offset) (from as AudioBufferSourceNode).start(t, offset); else from.start(t); from.stop(t + long);
  }
  private free(s: Shot) { if (!this.live.delete(s)) return; s.from.onended = null; if (s.shake) this.shake.disconnect((s.from as AudioBufferSourceNode).detune); s.from.disconnect(); for (const n of s.nodes) n.disconnect(); }
  /** Up quickly, then it dies away. */
  private ping(from: AudioScheduledSourceNode, chain: AudioNode[], to: AudioNode, t: number, long: number, loud: number, rise: number, side = 0, offset = 0) {
    if (!(loud > 0.0004)) return; const { ac } = this, g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.exponentialRampToValueAtTime(loud * 0.002, t + long); chain.push(g);
    if (side) { const p = ac.createStereoPanner(); p.pan.value = side; chain.push(p); } this.shot(from, chain, to, t, long, false, offset);
  }
  /** Up, held, and let go. */
  private held(from: AudioScheduledSourceNode, chain: AudioNode[], to: AudioNode, t: number, long: number, loud: number, rise: number) {
    const g = this.ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + rise); g.gain.linearRampToValueAtTime(loud * 0.8, t + Math.max(rise, long - 0.04)); g.gain.linearRampToValueAtTime(0, t + long + 0.02); chain.push(g); this.shot(from, chain, to, t, long + 0.03);
  }
  /** A breath of noise whose pitch moves. rise: when it is loudest, as a share of its length. */
  private puff(b: AudioBuffer, a: number, z: number, long: number, loud: number, q: number, rise: number, t: number, side: number, to: AudioNode) {
    const { ac } = this, s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = b; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(z, t + long);
    this.ping(s, [f], to, t, long, loud, long * rise, side || 0, 2.4 * hash(Math.floor(t * 997), a | 0));
  }
  private drum(a: number, long: number, loud: number, t: number, to: AudioNode, side = 0) { const o = this.ac.createOscillator(); o.frequency.setValueAtTime(a * 1.7, t); o.frequency.exponentialRampToValueAtTime(a, t + 0.035); o.frequency.exponentialRampToValueAtTime(a * 0.62, t + long); this.ping(o, [], to, t, long, loud, 0.003, side || 0); }
  private mallet(midi: number, t: number, loud: number, long: number, side = 0) { const o = this.ac.createOscillator(), f = this.ac.createBiquadFilter(), a = hz(midi); o.setPeriodicWave(this.tape.mallet); o.frequency.value = a; f.frequency.setValueAtTime(a * 7, t); f.frequency.exponentialRampToValueAtTime(a * 1.3, t + 0.11); f.Q.value = 0; this.ping(o, [f], this.cues, t, long, loud, 0.003, side); }
  private chime(a: number, t: number, loud: number, long: number, side: number) { const o = this.ac.createOscillator(); o.frequency.value = Math.min(9000, a); this.ping(o, [], this.cues, t, long, loud, 0.002, side); }
  private reed(a: number, cents: number) { const o = this.ac.createOscillator(); o.setPeriodicWave(this.tape.reed); o.frequency.value = a; o.detune.value = cents; return o; }
  /** bend: cents it slides by while it rings. shake: with the lever. */
  private pluck(midi: number, t: number, loud: number, long: number, muted: boolean, to: AudioNode, bend = 0, side = 0, shake = false) {
    const { ac } = this, x = stringOf(ac, this.tape, midi, muted), s = ac.createBufferSource(), g = ac.createGain(), chain: AudioNode[] = [g]; s.buffer = x.b; s.playbackRate.value = hz(midi) / x.hz;
    if (bend) { s.detune.setValueAtTime(0, t + 0.06); s.detune.linearRampToValueAtTime(bend, t + long); } if (shake) this.shake.connect(s.detune);
    g.gain.setValueAtTime(loud, t); g.gain.setTargetAtTime(0, t + long * 0.8, long * 0.07); if (side) { const p = ac.createStereoPanner(); p.pan.value = side; chain.push(p); }
    this.shot(s, chain, to, t, long * 1.3, shake);
  }
  /** One of the crowd: the mouth says oo and opens. */
  private woo(t: number, a: number, long: number, loud: number) {
    const { ac } = this, o = this.reed(a, 0), f = ac.createBiquadFilter(); o.frequency.setValueAtTime(a * 0.85, t); o.frequency.exponentialRampToValueAtTime(a * 1.5, t + long * 0.4); o.frequency.exponentialRampToValueAtTime(a * 1.1, t + long);
    f.type = 'bandpass'; f.Q.value = 2.6; f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(980, t + long * 0.5); f.frequency.linearRampToValueAtTime(620, t + long); this.ping(o, [f], this.far, t, long, loud, long * 0.25, hash(Math.floor(a * 9), 2) - 0.5);
  }
  /** A tune in the five notes with a second voice some notes below; brass: with a few horns. */
  private tune(line: Line, t: number, loud: number, below: number, brass = false) {
    for (const [j, p, long] of line) {
      const a = t + j * STEP, d = long * STEP; for (const [q, k] of [[p, 1], [p - below, 0.7]]) {
        this.mallet(note(q), a, loud * 0.75 * k, Math.max(0.35, d * 1.2), k < 1 ? -0.2 : 0.2); this.pluck(note(q), a, loud * k, Math.max(0.3, d), false, this.cues, 0, k < 1 ? 0.25 : -0.25);
        if (brass) { const o = this.reed(hz(note(q)), k < 1 ? 5 : -5), f = this.ac.createBiquadFilter(); f.frequency.setValueAtTime(700, a); f.frequency.linearRampToValueAtTime(2600, a + 0.06); f.frequency.linearRampToValueAtTime(1300, a + d); f.Q.value = 0; this.held(o, [f], this.cues, a, d * 0.9, loud * 0.42 * k, 0.025); }
      }
    }
  }
}
