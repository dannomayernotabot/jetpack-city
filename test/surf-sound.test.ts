import { beforeEach, expect, it } from 'vitest';
import * as THREE from 'three';
import { originAt } from '../src/shared/geo';
import { Frame } from '../src/surf/frame';
import { SurfSound, type Cue } from '../src/surf/sound';
import type { Moment, Mode, Surfer, Wave } from '../src/surf/types';

// Just enough of an AudioContext to count what is plugged in and to catch a number that is none.
const good = (...v: number[]) => { for (const x of v) if (!Number.isFinite(x)) throw Error(`not a number for a knob: ${v}`); };
class Param {
  private v = 0; aim = 0; get value() { return this.v; } set value(x: number) { good(x); this.v = this.aim = x; }
  setValueAtTime(x: number, t: number) { good(x, t); this.aim = x; } linearRampToValueAtTime(x: number, t: number) { good(x, t); this.aim = x; }
  exponentialRampToValueAtTime(x: number, t: number) { good(x, t); if (!(x > 0)) throw Error('an exponential ramp cannot reach ' + x); this.aim = x; }
  setTargetAtTime(x: number, t: number, soft: number) { good(x, t, soft); this.aim = x; } cancelScheduledValues(t: number) { good(t); }
}
class Node {
  to = new Set<object>(); onended: (() => void) | null = null; from = -1; until = Infinity; buffer: unknown = null; loop = false;
  gain = new Param(); frequency = new Param(); Q = new Param(); pan = new Param(); detune = new Param(); playbackRate = new Param(); delayTime = new Param();
  constructor(private ac: Fake) { ac.nodes.add(this); }
  connect(n: object) { this.to.add(n); return n; } disconnect(n?: object) { if (n) this.to.delete(n); else this.to.clear(); }
  setPeriodicWave() {}
  start(t = 0, offset = 0) { good(t, offset); if (t && t < this.ac.currentTime - 1e-9) throw Error('starts in the past'); this.from = t; this.ac.playing.add(this); }
  stop(t = this.ac.currentTime) { good(t); this.until = t; }
}
class Fake {
  state = 'running'; currentTime = 0; sampleRate = 8000; nodes = new Set<Node>(); playing = new Set<Node>(); made = 0;
  private node = () => { this.made++; return new Node(this); };
  createGain = this.node; createBiquadFilter = this.node; createStereoPanner = this.node; createOscillator = this.node; createBufferSource = this.node; createDelay = this.node; createConvolver = this.node;
  createPeriodicWave() { return {}; }
  createBuffer(channels: number, length: number, rate: number) { const d = Array.from({ length: channels }, () => new Float32Array(length)); return { length, sampleRate: rate, getChannelData: (c: number) => d[c] }; }
  /** Time goes by, and what has come to its end says so. */
  go(dt: number) { this.currentTime += dt; for (const n of [...this.playing]) if (n.until <= this.currentTime) { this.playing.delete(n); n.onended?.(); } }
  /** How many cords are plugged in. */
  get cords() { let n = 0; for (const x of this.nodes) n += x.to.size; return n; }
}

const CUES: Cue[] = ['catch', 'trick', 'big', 'chain', 'fall', 'splash', 'horn', 'score', 'cheer', 'through', 'win', 'out', 'star', 'click'];
const origin = originAt(0, 0), frame = (side: 'left' | 'right') => new Frame({ lat: 0, lon: 0, bearing: 0, side }, origin);
const wave = (peel: number, height = 3) => ({ seed: 4, height, time: 5, peel, n: 0, over: false, cut: (u: number, out = {}) => Object.assign(out, { height, stage: u < peel ? 2 : 0.3, span: 5, tube: 1.4 }), section: () => ({ kind: 'barrel', from: 0, to: 99 }) }) as unknown as Wave & { peel: number };
const surfer = (o: Partial<Surfer> = {}): Surfer => ({ mode: 'ride', since: 1, u: 0, n: 0, y: 1, s: 0.5, vu: 10, vs: 0, speed: 12, heading: 0, rate: 0, lean: 0, tube: 0, tubed: 0, high: 0, spin: 0, flip: 0, grab: 'none', crouch: 0, spray: 0, side: 1, slide: 0, flow: 0.9, ...o });
const moment = (s: Surfer, w: Wave | null, time = 0): Moment => ({ surfer: s, wave: w, next: [], break: {}, board: {}, dt: 1 / 60, time, calm: false }) as unknown as Moment;

let ac: Fake, out: Node, sound: SurfSound; const eye = new THREE.Vector3(-7, 2.5, 3);
beforeEach(() => { ac = new Fake(); out = new Node(ac); sound = new SurfSound(ac as unknown as AudioContext, out as unknown as AudioNode); });
function run(seconds: number, m: (t: number) => Moment, f = frame('right')) { for (let t = 0; t < seconds; t += 1 / 30) { sound.update(m(ac.currentTime), eye, f); ac.go(1 / 30); } }

it('hands back every short sound once it is over', () => {
  const still = ac.cords, fixed = ac.playing.size; expect(ac.made).toBeLessThan(140);
  for (const c of CUES) for (const k of [0, 0.5, 1]) { sound.play(c, k); ac.go(0.1); } expect(ac.cords).toBeGreaterThan(still);
  ac.go(9); expect(ac.cords).toBe(still); expect(ac.playing.size).toBe(fixed);
  // A whole ride, with all there is in it.
  const w = wave(0), modes: [Mode, number, Partial<Surfer>?][] = [['wait', 1], ['paddle', 1.5], ['popup', 0.5], ['ride', 4, { rate: 2, spray: 1 }], ['ride', 2, { tube: 0.8, tubed: 2 }], ['ride', 1], ['air', 1, { high: 2 }], ['ride', 3, { slide: 1 }], ['fall', 3], ['ride', 2], ['out', 1, { end: 'kickout' }]];
  let most = 0; for (const [mode, long, o] of modes) { let since = 0; const s = surfer({ mode, ...o }); run(long, (t) => { s.since = since += 1 / 30; w.peel = s.u += 0.3; most = Math.max(most, ac.cords - still); return moment(s, w, t); }); }
  expect(most).toBeLessThan(260);
  ac.go(9); expect(ac.cords).toBe(still); expect(ac.playing.size).toBe(fixed);
});

it('is gone after stop, at once if nobody listens', () => {
  const s = surfer(), w = wave(-5); run(1, (t) => moment(s, w, t)); sound.play('win'); sound.stop(); expect(ac.cords).toBeGreaterThan(0); ac.go(0.7); expect(ac.cords).toBe(0);
  const made = ac.made; sound.update(moment(s, w), eye, frame('right')); sound.play('big'); sound.stop(); expect(ac.made).toBe(made);
  sound = new SurfSound(ac as unknown as AudioContext, out as unknown as AudioNode); ac.state = 'suspended'; sound.stop(); expect(ac.cords).toBe(0);
});

it('does nothing while the sound sleeps', () => {
  const made = ac.made; ac.state = 'suspended'; for (const c of CUES) sound.play(c); sound.update(moment(surfer(), wave(0)), eye, frame('right')); expect(ac.made).toBe(made);
});

it('never lets a broken number reach a knob', () => {
  const fields = Object.entries(surfer()).filter(([, v]) => typeof v === 'number').map(([k]) => k);
  for (const bad of [NaN, Infinity, -Infinity]) for (const k of fields) for (const mode of ['ride', 'air', 'fall'] as const) { const s = surfer({ mode, tube: 0.4, spray: 1, [k]: bad }); run(0.1, (t) => moment(s, wave(0), t)); }
  for (const k of ['peel', 'n', 'height']) run(0.1, (t) => moment(surfer(), { ...wave(0), [k]: NaN } as Wave, t));
  eye.x = NaN; run(0.2, (t) => moment(surfer(), wave(0), t)); for (const c of CUES) { sound.play(c, NaN); sound.play(c, 40); sound.play(c, -3); } eye.x = -7;
  // And it is well again afterwards.
  const made = ac.made; run(1, (t) => moment(surfer(), wave(0), t)); expect(ac.made).toBeGreaterThan(made);
});

it('hears the wave where it breaks, for both hands', () => {
  const panned = () => [...ac.nodes].reduce((a, n) => a + n.pan.aim, 0);
  for (const side of ['left', 'right'] as const) for (const at of [-40, 40]) {
    ac = new Fake(); sound = new SurfSound(ac as unknown as AudioContext, new Node(ac) as unknown as AudioNode); const before = panned(), f = frame(side);
    // The eye looks out to sea, over the surfer's shoulder. Down the line of a right is to the right of somebody who looks at the shore.
    eye.set(0, 2, -8); run(0.1, (t) => moment(surfer(), wave(at), t), f); expect(Math.sign(panned() - before)).toBe(side === 'right' ? -Math.sign(at) : Math.sign(at));
    // The same with the eye turned to the shore, when somebody says so.
    run(0.1, (t) => moment(surfer(), wave(at), t), f); sound.update(moment(surfer(), wave(at)), eye, f, new THREE.Quaternion()); expect(Math.sign(panned() - before)).toBe(side === 'right' ? Math.sign(at) : -Math.sign(at));
  } eye.set(-7, 2.5, 3);
});

it('closes its ears under water, but not in the trough of a big wave', () => {
  // The low-pass that everything but the cues goes through sits two steps before the end.
  const last = [...ac.nodes].find((n) => n.to.has(out))!, wet = [...ac.nodes].find((n) => n.frequency.value === 19000 && [...n.to].some((x) => (x as Node).to?.has(last)))!, s = surfer({ mode: 'wait' }), w = Object.assign(wave(-30, 18), { find: () => 0, at: (_: number, __: number, o = {}) => Object.assign(o, { y: -2.4 }) });
  eye.y = -1; run(0.2, (t) => moment(s, w, t)); expect(wet.frequency.aim).toBe(19000);
  eye.y = -3; run(0.2, (t) => moment(s, w, t)); expect(wet.frequency.aim).toBeLessThan(400); eye.y = -1; run(0.2, (t) => moment(s, null, t)); expect(wet.frequency.aim).toBeLessThan(400);
  eye.y = 2.5; run(0.2, (t) => moment(s, null, t)); expect(wet.frequency.aim).toBe(19000);
  s.mode = 'fall'; s.since = 1; run(0.2, (t) => moment(s, w, t)); expect(wet.frequency.aim).toBeLessThan(400); s.since = 4; run(0.2, (t) => moment(s, w, t)); expect(wet.frequency.aim).toBe(19000);
});

it('plays along only while one stands, when it is wanted, and finds its way back after a pause', () => {
  const s = surfer({ u: 500 }), notes = (seconds: number) => { const a = ac.made; run(seconds, (t) => moment(s, null, t)); return ac.made - a; };
  s.mode = 'wait'; expect(notes(3)).toBeLessThan(10); s.mode = 'ride'; notes(1); const busy = notes(3); expect(busy).toBeGreaterThan(40); s.flow = 0; notes(5); expect(notes(3)).toBeLessThan(busy / 2);
  sound.music = false; notes(0.3); expect(notes(3)).toBeLessThan(5); sound.music = true; notes(1);
  // Fake.start throws when anything would begin in the past.
  const a = ac.playing.size; ac.go(20); notes(0.04); expect(ac.playing.size).toBeLessThan(a + 20);
});
