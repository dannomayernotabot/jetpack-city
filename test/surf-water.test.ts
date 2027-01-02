import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { shutter } from '../src/scene/film/lens';
import { world } from '../src/scene/materials';
import { water, waterMaterial } from '../src/scene/water';
import { originAt } from '../src/shared/geo';
import { boardOf } from '../src/surf/boards';
import { breakOf } from '../src/surf/breaks';
import { BURST, dropsData, HAZE, LOOSE, SHEET, TILES } from '../src/surf/drops';
import { Frame } from '../src/surf/frame';
import { laceData } from '../src/surf/lace';
import { shelter } from '../src/surf/sea';
import type { Break, BreakId, Moment, Surfer, Wave } from '../src/surf/types';
import { Water } from '../src/surf/water';
import { SKIN, Swell, type Breaker } from '../src/surf/wave';

// What can be known about the water without drawing it. Its inside is looked into here, since all it gives to others is a group to draw.
interface Net { mesh: THREE.Mesh; pos: Float32Array; nor: Int16Array; q: Float32Array; kind: Uint8Array; state: Uint8Array; rows: number; step: number; bends: number[]; end(i: number, side: number): number }
interface Inside { order: { wave: Breaker; skin: Net; stage: Float32Array; clear: Float32Array; lips: boolean }[]; nets: Net[]; hoods: Net[]; u: Float64Array; cols: number; from: number; to: number; back: number; room: number; slant: number }
const ALL: BreakId[] = ['pipeline', 'teahupoo', 'jeffreys', 'snapper', 'nazare'], open: Water[] = [];
afterEach(() => { for (const w of open.splice(0)) w.dispose(); });

function sea(b: Break, detail: 1 | 2 | 3 = 3, seed = 5) {
  const frame = new Frame(b, originAt(b.lat, b.lon)), water = new Water(b, frame, detail), swell = new Swell(b.wave, seed), next: Wave[] = [], eye = new THREE.Vector3(); open.push(water);
  const s: Surfer = { mode: 'wait', since: 0, u: 0, n: 0, y: 0, s: 0.5, vu: 10, vs: 0, speed: 11, heading: 0.1, rate: 0, lean: 0.2, tube: 0, tubed: 0, high: 0, spin: 0, flip: 0, grab: 'none', crouch: 0, spray: 0.8, side: 1, slide: 0, flow: 0 };
  const m: Moment = { surfer: s, wave: null, next, break: b, board: boardOf('shortboard'), dt: 1 / 30, time: 0, calm: false };
  const draw = () => {
    if (m.wave) { s.u = m.wave.peel + 4; const p = m.wave.at(s.u, s.s); s.n = m.wave.n + p.n; s.y = p.y; } swell.others(m.wave, next); const [x, z] = frame.world(s.u - 5, s.n + 3); eye.set(x, 2.5, z); m.time += m.dt; water.update(m, eye);
  };
  return { b, frame, water, in: water as unknown as Inside, m, draw,
    /** Lets so many seconds go by, drawing now and then. */ run(time: number, every = 1) { for (let i = 0; i < time * 30; i++) { swell.step(1 / 30); if (i % every === 0) draw(); } draw(); },
    /** Rides the next wave until its lip falls so far down the line. */
    ride(far: number) { const w = swell.next(); while (w.until(0) > 0.5) swell.step(1 / 30); swell.take(w); m.wave = w; s.mode = 'ride'; while (w.peel < far) swell.step(1 / 30); draw(); draw(); return w; } };
}
const local = (f: Frame, p: Float32Array, i: number) => [p[i * 3] * f.ux + p[i * 3 + 2] * f.uz, p[i * 3] * f.nx + p[i * 3 + 2] * f.nz, p[i * 3 + 1]];

describe('the sheet of water', () => {
  it('has no gap in any of its nets', () => {
    for (const detail of [1, 2, 3] as const) for (const net of sea(breakOf('pipeline'), detail).in.nets) {
      const index = net.mesh.geometry.index!.array, edges = new Map<number, number>(), n = net.pos.length / 3;
      const add = (a: number, b: number) => { const k = Math.min(a, b) * n + Math.max(a, b); edges.set(k, (edges.get(k) ?? 0) + 1); };
      for (let i = 0; i < index.length; i += 3) { add(index[i], index[i + 1]); add(index[i + 1], index[i + 2]); add(index[i + 2], index[i]); }
      expect(Math.max(...edges.values())).toBe(2); expect(new Set(index).size).toBe(n);
      // Only the rim has nothing on its other side.
      const all = { 1: 105, 2: 137, 3: 177 }[detail]; expect([...edges.values()].filter((v) => v === 1)).toHaveLength(2 * (all - 1) + 2 * (net.rows - 1 + net.bends.length));
    }
  });
  it('is one piece: where two waves meet both have the same points', () => {
    for (const id of ALL) {
      const s = sea(breakOf(id)); s.run(6, 30); s.ride(40); const { order, cols } = s.in; expect(order.length).toBeGreaterThan(2);
      for (let k = 1; k < order.length; k++) for (let i = 0; i < cols; i++) {
        const a = order[k - 1].skin, c = order[k].skin, p = a.end(i, 1), q = c.end(i, 0); for (let j = 0; j < 3; j++) { expect(a.pos[p * 3 + j]).toBe(c.pos[q * 3 + j]); expect(a.nor[p * 4 + j]).toBe(c.nor[q * 4 + j]); }
        for (let j = 0; j < 4; j++) { expect(a.kind[p * 4 + j]).toBe(c.kind[q * 4 + j]); expect(a.state[p * 4 + j]).toBe(c.state[q * 4 + j]); }
      }
    }
  });
  it('meets the flat sea at its height, upright, with the same ripples', () => {
    for (const id of ALL) {
      const s = sea(breakOf(id)); s.run(5, 30); s.ride(60); const { order, cols, u, back, room, slant } = s.in, first = order[0].skin, last = order.at(-1)!.skin;
      for (let i = 0; i < cols; i++) for (const [net, side, n] of [[first, 0, room + slant * u[i]], [last, 1, back]] as const) {
        const p = net.end(i, side), [x, z, y] = local(s.frame, net.pos, p); expect(x).toBeCloseTo(u[i], 2); expect(z).toBeCloseTo(n, 2); expect(y).toBe(0); expect(net.nor[p * 4 + 1]).toBe(32767); expect(net.q[p * 2 + 1]).toBeCloseTo(n, 2);
      }
      // And so at its two sides.
      for (const b of order) for (const i of [0, cols - 1]) for (let r = 0; r < b.skin.rows; r++) expect(Math.abs(b.skin.pos[((i / b.skin.step) * b.skin.rows + r) * 3 + 1])).toBeLessThan(0.02);
    }
  });
  it('is where the wave is that one rides on', () => {
    for (const id of ALL) {
      const s = sea(breakOf(id)), w = s.ride(50), { order, u, cols } = s.in, b = order.find((o) => o.wave === w)!, net = b.skin; expect(net.step).toBe(1); let seen = 0;
      for (let i = 0; i < cols; i++) if (Math.abs(u[i] - w.peel) < 25) for (let r = 5; r <= 21; r++) {
        // The other waves lift it a little; that much one does not feel.
        const at = w.at(u[i], SKIN[r]), [x, n, y] = local(s.frame, net.pos, i * net.rows + r + 1); seen++; expect(x).toBeCloseTo(u[i], 2); expect(Math.abs(n - w.n - at.n)).toBeLessThan(0.01 + 0.004 * w.height); expect(Math.abs(y - at.y)).toBeLessThan(0.03 * w.height);
      }
      expect(seen).toBeGreaterThan(300);
    }
  });
  it('is white behind the falling lip, clear before it, and has a lip only where one is', () => {
    for (const id of ALL) {
      const s = sea(breakOf(id)), w = s.ride(70), { order, u, cols, hoods } = s.in, b = order.find((o) => o.wave === w)!, net = b.skin, middle = 13 + 1; let foam = 0, clear = 0;
      for (let i = 0; i < cols; i++) { const k = net.kind[(i * net.rows + middle) * 4]; if (b.stage[i] >= 3 && u[i] > -20) { expect(k).toBeGreaterThan(200); foam++; } if (b.stage[i] < 0.5) { expect(k).toBe(0); clear++; } }
      expect(foam).toBeGreaterThan(5); expect(clear).toBeGreaterThan(5); expect(b.lips).toBe(true); expect(hoods[0].mesh.visible).toBe(true);
    }
    const s = sea(breakOf('pipeline')); s.draw(); expect(s.in.order.some((b) => b.lips)).toBe(false); expect(s.in.hoods.every((h) => !h.mesh.visible)).toBe(true);
  });
  it('ends softly at its sides, and no lip hangs in a place of its own', () => {
    for (const id of ALL) for (const far of [20, 60, 110]) {
      const s = sea(breakOf(id)), w = s.ride(far), { order, u, cols, hoods } = s.in, b = order.find((o) => o.wave === w)!, net = b.skin;
      for (const o of order) for (const i of [0, cols - 1]) for (let r = 0; r < o.skin.rows; r++) expect(o.skin.kind[((i / o.skin.step) * o.skin.rows + r) * 4]).toBe(0);
      const hood = hoods[0], { start, count } = hood.mesh.geometry.drawRange, index = hood.mesh.geometry.index!.array; expect(count).toBeGreaterThan(0);
      for (let k = start; k < start + count; k++) { const [x, n, y] = local(s.frame, hood.pos, index[k]); let i = 0; while (i < cols - 1 && u[i] < x - 1e-3) i++; const crest = (i * net.rows + 22) * 3, [, at, top] = local(s.frame, net.pos, crest / 3); expect(Math.abs(n - at)).toBeLessThan(2.2 * w.height); expect(y - top).toBeLessThan(0.9 * w.height); }
    }
  });
  it('keeps the underside of the lip under its foam, however far that sinks where it boils', () => {
    for (const id of ALL) for (const detail of [1, 3] as const) for (const far of [40, 70, 100]) {
      const s = sea(breakOf(id), detail); s.ride(far); const h = s.in.hoods[0], { start, count } = h.mesh.geometry.drawRange, index = h.mesh.geometry.index!.array, low = (h.rows + 3) / 2; let last = 0, boils = 0, out = 0; for (let k = start; k < start + count; k++) if (index[k] < s.in.cols * h.rows) last = Math.max(last, Math.floor(index[k] / h.rows));
      // sea.ts moves the foam by up to 4 m times what state says, 0.42 of that down when its noise is nought; it hardly ever is under 0.1.
      for (let c = 0; c <= last; c++) for (let j = 1; j < low - 4; j++) { const i = c * h.rows + j, z = h.state[i * 4 + 2] / 255 * 4; if (z < 0.1) continue; boils++; let d = -0.32 * z; for (let k = 0; k < 3; k++) d += (h.pos[i * 3 + k] - h.pos[(i + low) * 3 + k]) * h.nor[i * 4 + k] / 32767; if (d < -0.005 * s.b.wave.height) out++; }
      expect(boils).toBeGreaterThan(10); expect(out, `${id} ${detail} ${far}`).toBe(0);
    }
  });
  it('shows a left as a right in a mirror', () => {
    const b = breakOf('pipeline'), a = sea({ ...b, side: 'right' }), c = sea({ ...b, side: 'left' }); a.ride(50); c.ride(50); const p = a.in.order[0].skin, q = c.in.order[0].skin;
    for (let i = 0; i < p.pos.length / 3; i += 7) { const x = local(a.frame, p.pos, i), y = local(c.frame, q.pos, i); for (let j = 0; j < 3; j++) expect(y[j]).toBeCloseTo(x[j], 2); expect(q.kind[i * 4]).toBe(p.kind[i * 4]); }
  });
  it('stays sound through whole sets of waves, in every detail', () => {
    for (const id of ALL) for (const detail of [1, 2, 3] as const) {
      const s = sea(breakOf(id), detail, 9 + detail); s.run(8, 20); s.ride(10); s.run(30, 20); const top = s.b.wave.height * (1 + s.b.wave.vary) * 1.6 + 1;
      for (const n of [...s.in.nets, ...s.in.hoods]) if (n.mesh.visible) { let bad = 0; for (let i = 0; i < n.pos.length; i++) if (!(Math.abs(n.pos[i]) < 2000) || i % 3 === 1 && Math.abs(n.pos[i]) > top) bad++; for (const v of n.q) if (!Number.isFinite(v)) bad++; expect(bad).toBe(0); }
    }
  });
  it('is filmed with a fast shutter, and the town is not', () => { const s = sea(breakOf('snapper')); expect(shutter.value).toBe(1); s.ride(20); expect(shutter.value).toBe(0); s.water.dispose(); expect(shutter.value).toBe(1); });
  it('knows how far its water has come', () => {
    for (const id of ALL) {
      const s = sea(breakOf(id)), w = s.ride(60), { order, cols } = s.in, skin = order.find((o) => o.wave === w)!.skin; expect(skin.step).toBe(1);
      const before = skin.pos.slice(), q = skin.q.slice(), u = s.in.u.slice(); for (const o of s.in.order) o.wave.step(1 / 60); s.draw(); const now = s.in.order.find((o) => o.wave === w)!.skin, { rows } = now; expect(now).toBe(skin);
      // Where each point says that it was, the last picture had water with the same q.
      const line = (i: number, t: number, k: number) => { const p = (i * rows + k) * 3, n = p + rows * 3, a = local(s.frame, before, p / 3), b = local(s.frame, before, n / 3); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, q[p / 3 * 2 + 1] + (q[n / 3 * 2 + 1] - q[p / 3 * 2 + 1]) * t]; };
      const off: number[] = []; let most = 0; for (let i = 1; i < cols - 1; i++) { if (Math.abs(s.in.u[i] - w.peel - 8) > 20) continue; let a = 0; while (a < cols - 2 && u[a + 1] < s.in.u[i]) a++; const t = (s.in.u[i] - u[a]) / (u[a + 1] - u[a]);
        for (let r = 8; r < 24; r++) {
          const id = i * rows + r, go = (now as unknown as { go: Int16Array }).go, [, n, y] = local(s.frame, now.pos, id), dn = go[id * 2] / 32767 * 2, dy = go[id * 2 + 1] / 32767 * 2, want = now.q[id * 2 + 1]; most = Math.max(most, Math.hypot(dn, dy));
          let best = 9; for (let k = 6; k < 26; k++) { const A = line(a, t, k), B = line(a, t, k + 1), x = (A[2] - want) / (A[2] - B[2]); if (x >= 0 && x <= 1) best = Math.min(best, Math.hypot(A[0] + (B[0] - A[0]) * x - (n - dn), A[1] + (B[1] - A[1]) * x - (y - dy))); } off.push(best);
        } }
      off.sort((x, y) => x - y); expect(off[Math.floor(off.length * 0.98)]).toBeLessThan(0.01); expect(most).toBeGreaterThan(0.03); expect(most).toBeLessThan(1.2);
    }
  });
  it('is filled in time', () => {
    const s = sea(breakOf('snapper')); s.ride(30); const all: number[] = []; for (let i = 0; i < 150; i++) { s.m.wave!.step(1 / 60); const t = performance.now(); s.draw(); all.push(performance.now() - t); }
    // A few thousandths of a second; the limit is this wide because many tests run side by side.
    expect(all.sort((a, b) => a - b)[75]).toBeLessThan(25);
  });
});

describe('the flat sea around it', () => {
  const all = () => { const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }; waterMaterial().onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null!); return s.uniforms; }, uniforms = () => all().uRoom.value as THREE.Vector4[];
  it('makes room only while there are waves', () => {
    const room = uniforms(), s = sea(breakOf('jeffreys')); expect(room[2].y > room[2].x).toBe(false);
    s.draw(); expect(room[2].y).toBeGreaterThan(room[2].x); expect([room[0].x, room[0].y]).toEqual([s.frame.x, s.frame.z]); expect(Math.hypot(room[0].z, room[0].w)).toBeCloseTo(1, 6);
    expect(room[1].z + room[1].w * s.in.u[40]).toBeCloseTo(s.in.room + s.in.slant * s.in.u[40], 6);
    // And it runs past together with the waves.
    const past = all().uRoomRun.value as THREE.Vector2; expect(past.length()).toBe(0); s.water.run.set(3, 2); s.draw(); expect(past.x).toBeCloseTo(3 * s.frame.ux + 2 * s.frame.nx, 6); expect(past.y).toBeCloseTo(3 * s.frame.uz + 2 * s.frame.nz, 6);
    s.water.dispose(); expect(room[2].y > room[2].x).toBe(false); expect(past.length()).toBe(0);
  });
});

describe('spray and foam', () => {
  const cloud = (w: Water) => w.group.getObjectByProperty('renderOrder', 6) as THREE.Mesh<THREE.InstancedBufferGeometry>;
  it('flies in bounds, more of it with more detail, and comes down', () => {
    const many = ([1, 2, 3] as const).map((detail) => { const s = sea(breakOf('pipeline'), detail); s.ride(40); s.run(2.5); const c = cloud(s.water), max = c.geometry.attributes.spot.count; expect(c.geometry.instanceCount).toBeLessThanOrEqual(max); return c.geometry.instanceCount; });
    expect(many[0]).toBeGreaterThan(20); expect(many[1]).toBeGreaterThan(many[0]); expect(many[2]).toBeGreaterThan(many[1]);
    const s = sea(breakOf('pipeline')); s.ride(40); s.run(1); s.m.wave = null; s.m.surfer.mode = 'wait'; (s.m.next as Wave[]).length = 0; for (let i = 0; i < 240; i++) s.water.update(s.m, new THREE.Vector3()); expect(cloud(s.water).visible).toBe(false);
  });
  it('stands still while the game does', () => {
    const s = sea(breakOf('pipeline')); s.ride(40); s.run(1); const c = cloud(s.water), before = Array.from(c.geometry.attributes.spot.array); s.m.dt = 0; s.draw(); s.draw(); expect(Array.from(c.geometry.attributes.spot.array)).toEqual(before);
  });
  it('has lace that leaves just as much white as is asked for, and repeats without a seam', () => {
    const n = 128, a = laceData(n); for (const c of [0.1, 0.35, 0.6, 0.9]) { let white = 0; for (let i = 0; i < n * n; i++) if (a[i * 4] / 255 > 1 - c) white++; expect(Math.abs(white / (n * n) - c)).toBeLessThan(0.02); }
    const step = (x: number, to: number) => { let sum = 0; for (let y = 0; y < n; y++) sum += Math.abs(a[(y * n + x) * 4] - a[(y * n + to) * 4]); return sum / n; }; let within = 0; for (let x = 0; x < n - 1; x++) within += step(x, x + 1) / (n - 1); expect(step(n - 1, 0)).toBeLessThan(within * 1.6);
  });
});

describe('water in the air', () => {
  const n = 256, s = n / TILES, a = dropsData(n, laceData(128), 128), at = (tile: number, x: number, y: number, k = 0) => a[(((tile >> 2) * s + y) * n + (tile & 3) * s + x) * 4 + k];
  it('has splashes that do not touch the edge of their own picture, and that come apart the longer they last', () => {
    for (let t = 0; t < TILES * TILES; t++) {
      for (let i = 0; i < s; i++) for (const [x, y] of [[0, i], [s - 1, i], [i, 0], [i, s - 1]]) expect(at(t, x, y)).toBe(0);
      const left = [0.1, 0.5, 0.9].map((c) => { let k = 0; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (at(t, x, y) > c * 255) k++; return k / (s * s); }), kind = t >> 2;
      expect(left[0]).toBeGreaterThan(kind === LOOSE ? 0.04 : 0.2); expect(left[0]).toBeLessThan(0.75); expect(left[1]).toBeLessThan(left[0]); expect(left[2]).toBeLessThan(left[1]); expect(left[2]).toBeGreaterThan(kind === HAZE ? 0 : 0.002);
    }
  });
  it('has four of each, none like another', () => {
    for (const kind of [BURST, SHEET, LOOSE, HAZE]) for (let k = 1; k < 4; k++) { let off = 0; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) off += Math.abs(at(kind * 4, x, y) - at(kind * 4 + k, x, y)); expect(off / (s * s)).toBeGreaterThan(8); }
  });
  it('hands every single drop to the graphics card once, also after pictures that nobody drew', () => {
    const w = sea(breakOf('pipeline')), rain = (w.water.spray as unknown as { rain: { max: number; next: number; list: THREE.InstancedBufferAttribute[] } }).rain, first = rain.list[0], sent = new Set<number>();
    const upload = () => { let many = 0; for (const { start, count } of first.updateRanges) for (let i = start / 4; i < (start + count) / 4; i++) { sent.add(i); many++; } first.onUploadCallback(); return many; };
    w.ride(40); w.run(0.4); const some = rain.next; expect(some).toBeGreaterThan(50); expect(upload()).toBe(some); w.draw(); const more = rain.next - some; expect(upload()).toBe(more);
    // Until the ring has come round, and a little more.
    let steps = 0; while (sent.size < rain.max && steps++ < 2000) { w.draw(); if (steps % 3 === 0) upload(); } expect(sent.size).toBe(rain.max);
    w.draw(); w.draw(); const was = rain.next; upload(); w.draw(); expect(first.updateRanges.reduce((sum, r) => sum + r.count / 4, 0)).toBe((rain.next - was + rain.max) % rain.max);
  });
});

describe('light, wind and streaming water', () => {
  interface Cloud { all: Float32Array; near: { value: number } } interface Hit { u: number; n: number; much: number }
  const spray = (w: Water) => w.spray as unknown as { cloud: Cloud; rain: { next: number; now: { value: THREE.Vector3 }; list: THREE.InstancedBufferAttribute[] }; track: { n: number; all: Float32Array }; hits: Hit[] }, on = (w: Water) => (w as unknown as { look: { on: { uRun: { value: THREE.Vector4 }; uGlow: { value: number }; uHim: { value: THREE.Vector4 }; uSplash: { value: THREE.Vector4[] } } } }).look.on;
  const flying = (w: Water) => { const a = spray(w).cloud.all; let n = 0; for (let i = 0; i < a.length; i += 16) if (a[i + 8] < a[i + 9]) n++; return n; };
  /** The single drops in the air, and where one of them is, as the graphics card works it out. */
  const single = (w: Water) => { const { list: [start, go], now } = spray(w).rain; let n = 0; for (let i = 0; i < start.count; i++) { const t = now.value.z - start.getW(i); if (t >= 0 && t < go.getW(i)) n++; } return n; };
  it('reads the wave as it is', () => {
    for (const id of ['pipeline', 'snapper'] as const) {
      const s = sea(breakOf(id)), w: Wave = s.ride(50);
      const o = s.in.order.find((v) => v.wave === w)! as unknown as { n: Float32Array; y: Float32Array; nu: Float32Array; nn: Float32Array; ny: Float32Array }, rows = SKIN.length; let most = 0, off = 0, sum = 0, many = 0;
      // Every second column is asked for; the ones between two calm ones lie on a straight line.
      for (let i = 2; i < s.in.cols - 2; i += 2) for (let r = 0; r < rows; r++) {
        const p = w.at(s.in.u[i], SKIN[r]), k = i * rows + r; if (Math.abs(s.in.u[i] - w.peel) > 40) { if (w.cut(s.in.u[i]).stage > 0) continue; } most = Math.max(most, Math.hypot(o.n[k] - w.n - p.n, o.y[k] - p.y));
        const dot = o.nu[k] * p.nu + o.nn[k] * p.nn + o.ny[k] * p.ny; off = Math.max(off, 1 - dot); sum += 1 - dot; many++;
      }
      // The slope along the crest is taken from one column to the next.
      expect(many).toBeGreaterThan(1000); expect(most).toBeLessThan(0.001); expect(sum / many).toBeLessThan(0.002); expect(off).toBeLessThan(0.35);
    }
  });
  it('streams: what lies on the water and hangs in the air is carried off as far as the water runs', () => {
    const s = sea(breakOf('pipeline')); s.ride(40); s.run(1); const a = spray(s.water), { ux, uz, nx, nz } = s.frame, before = a.cloud.all.slice(), track = a.track.all.slice(), n = a.track.n; a.hits[0].much = 1; a.hits[0].u = 5;
    s.m.dt = 0; s.water.run.set(1.5, -0.5); s.m.surfer.mode = 'out'; s.water.update(s.m, new THREE.Vector3()); let seen = 0;
    for (let i = 0; i < before.length; i += 16) if (before[i + 8] < before[i + 9]) { expect(a.cloud.all[i] - before[i]).toBeCloseTo(-1.5 * ux + 0.5 * nx, 4); expect(a.cloud.all[i + 2] - before[i + 2]).toBeCloseTo(-1.5 * uz + 0.5 * nz, 4); seen++; }
    expect(seen).toBeGreaterThan(50); for (let i = 0; i < n; i++) expect(a.track.all[i * 6] - track[i * 6]).toBeCloseTo(-1.5, 4); expect(a.hits[0].u).toBeCloseTo(3.5, 5); expect(on(s.water).uRun.value.toArray()).toEqual([1.5, -0.5, 1.5, -0.5]);
    // A jump is no movement.
    s.water.run.set(900, 0); s.water.update(s.m, new THREE.Vector3()); expect(on(s.water).uRun.value.z).toBe(0);
  });
  it('forgets all that flew and lay there at a cut', () => {
    const s = sea(breakOf('pipeline')); s.ride(40); s.run(1); s.m.surfer.mode = 'fall'; s.draw(); expect(flying(s.water)).toBeGreaterThan(50); expect(spray(s.water).track.n).toBeGreaterThan(5); expect(spray(s.water).hits.some((h) => h.much > 0)).toBe(true);
    expect(single(s.water)).toBeGreaterThan(200); s.water.cut(); expect(flying(s.water)).toBe(0); expect(single(s.water)).toBe(0); expect(spray(s.water).track.n).toBe(0); expect(spray(s.water).hits.every((h) => h.much === 0)).toBe(true);
  });
  it('glows only at night, and more the faster one goes', () => {
    const s = sea(breakOf('pipeline')); s.water.glow = 1; s.ride(40); expect(on(s.water).uGlow.value).toBe(0); world.night.value = 1;
    try { s.draw(); expect(on(s.water).uGlow.value).toBe(1); const fast = on(s.water).uHim.value.w; s.m.surfer.speed = 4; s.draw(); expect(on(s.water).uHim.value.w).toBeLessThan(fast); s.water.glow = 0; s.draw(); expect(on(s.water).uGlow.value).toBe(0); } finally { world.night.value = 0; }
  });
  it('lets the wind drop and rise, and leaves it as it was', () => {
    const s = sea(breakOf('snapper')); s.ride(20); expect(water.uWind.value).toBe(1); expect(water.uSparks.value).toBe(1); s.water.glassy = 1; s.draw(); expect(water.uWind.value).toBeLessThan(0.4); s.water.glassy = -1; s.draw(); expect(water.uWind.value).toBeGreaterThan(1.8); s.water.dispose(); expect(water.uWind.value).toBe(1); expect(water.uSparks.value).toBe(0);
  });
  it('bursts open where somebody falls, and the foam of it stays', () => {
    const s = sea(breakOf('pipeline')); s.ride(40); s.run(0.5); const before = flying(s.water), drops = single(s.water); s.m.surfer.mode = 'fall'; s.draw(); expect(flying(s.water) - before).toBeGreaterThan(60); expect(single(s.water) - drops).toBeGreaterThan(300);
    for (let i = 0; i < 45; i++) s.draw(); const patch = on(s.water).uSplash.value.find((v) => v.w > 0)!; expect(patch.w).toBeGreaterThan(0.5); expect(patch.z).toBeGreaterThan(1.5); for (let i = 0; i < 200; i++) s.draw(); expect(on(s.water).uSplash.value.every((v) => v.w === 0)).toBe(true);
  });
  it('spits when a tube is over, once, and not after a short one', () => {
    for (const [inside, spits] of [[0.3, false], [2, true]] as const) {
      const b = breakOf('teahupoo'), s = sea(b); const w = s.ride(60), m = s.m.surfer, a = spray(s.water) as unknown as { blow: number }; let blows = 0, was = 0;
      for (let t = 0; t < 4; t += 1 / 30) { w.step(1 / 30); m.tubed = t < inside ? t : 0; s.draw(); if (a.blow > was) blows++; was = a.blow; } expect(blows).toBe(spits ? 1 : 0);
    }
  });
  it('is dark and green where the surfer stands in a tube, and bright outside', () => {
    const s = sea(breakOf('teahupoo')), w = s.ride(60), m = s.m.surfer, grey = () => (shelter.value.r + shelter.value.g + shelter.value.b) / 3, at = (du: number, y: number) => { m.u = w.peel + du; const p = w.at(m.u, 0.3); m.n = w.n + p.n; m.y = y; for (let i = 0; i < 40; i++) s.water.update(s.m, new THREE.Vector3()); return grey(); };
    expect(at(12, 1)).toBeGreaterThan(0.95); const deep = at(-9, 1); expect(deep).toBeLessThan(0.7); expect(shelter.value.g).toBeGreaterThan(shelter.value.r); expect(at(12, 1)).toBeGreaterThan(0.95); s.water.dispose(); expect(grey()).toBe(1);
  });
});
