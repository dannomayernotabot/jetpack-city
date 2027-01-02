import * as THREE from 'three';
import { clamp, mix, smooth } from '../shared/geo';
import type { Frame } from './frame';
import type { Cut, Moment, Spot, Surfer, Wave } from './types';
import { BEHIND, Breaker } from './wave';

// The camera. It is somebody who swims, rides along and dives with the surfer, and never gets wet.
//
// While one waits it lies off towards the shore, so that the sets come in behind the surfer. There it stays for the drop, and lets him run away to
// the side; then it follows down the line. Under the roof it is behind him and looks out through the mouth of the tube.
// Places are worked out in the break frame around the surfer: an angle (0 ahead of him down the line, 90 towards the shore, 180 behind), how far and
// how high. Everything goes through springs. At the very end the water pushes it out, if it has to.

const RAD = Math.PI / 180;
const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: -1, ty: 0 }, cut: Cut = { height: 0, stage: 0, span: 1, tube: 0 };

/** The water at one place of the crest, as a line from the back of the wave to the flats in front of it. */
export class Slice {
  private readonly n = new Float64Array(96); private readonly y = new Float64Array(96); private many = 0; /** It begins at the edge of the lip, and all one may be in lies below it. */ private roofed = false;
  private put(n: number, y: number) { this.n[this.many] = n; this.y[this.many++] = y; }
  /** As seen from outside: what lies under the lip counts as water. */
  outer(w: Wave, u: number) {
    this.many = 0; this.roofed = false; w.cut(u, cut); const lip = cut.stage > 0.64 && cut.stage < 3 && w instanceof Breaker ? w.lip(u, 1, spot) : null, boil = w.height * 0.2 * smooth(1.3, 2.3, cut.stage);
    for (let i = 0; i <= 8; i++) { const s = 2 - (i / 8) * (2 - BEHIND); w.at(u, s, spot); this.put(w.n + spot.n, spot.y + boil * smooth(2, 1.5, s)); }
    if (lip) {
      for (let i = 1; i <= 8; i++) { (w as Breaker).roof(u, i / 8, spot); this.put(w.n + spot.n, spot.y + boil); }
      // From the edge of the lip straight down, and on over the flats.
      const edge = this.n[this.many - 1]; let on = false;
      for (let i = 0; i <= 44; i++) { const s = i < 32 ? 1 - i / 32 : -(i - 32) / 12; w.at(u, s, spot); const n = w.n + spot.n; if (n <= edge) continue; if (!on) { on = true; this.put(edge + 1e-3, spot.y); } this.put(n, spot.y); }
    } else for (let i = 0; i <= 44; i++) { const s = i < 32 ? 1 - i / 32 : -(i - 32) / 12; w.at(u, s, spot); this.put(w.n + spot.n, spot.y + boil * smooth(0, 0.3, s)); }
    return this;
  }
  /** From within: the face and the underside of the roof. */
  inner(w: Breaker, u: number) {
    if (!w.lip(u, 1, spot)) return this.outer(w, u);
    this.many = 0; this.roofed = true; for (let i = 12; i >= 1; i--) { w.lip(u, i / 12, spot); this.put(w.n + spot.n, spot.y); }
    for (let i = 0; i <= 44; i++) { const s = i < 32 ? 1 - i / 32 : -(i - 32) / 12; w.at(u, s, spot); this.put(w.n + spot.n, spot.y); }
    return this;
  }
  /** All of it as it is, with what hangs over and the room below it. */
  whole(w: Wave, u: number) {
    this.many = 0; this.roofed = false; const roof = w instanceof Breaker && !!w.lip(u, 1, spot);
    for (let i = 0; i <= 5; i++) { w.at(u, 2 - (i / 5) * (2 - BEHIND), spot); this.put(w.n + spot.n, spot.y); }
    if (roof) { for (let i = 1; i <= 6; i++) { (w as Breaker).roof(u, i / 6, spot); this.put(w.n + spot.n, spot.y); } for (let i = 5; i > 0; i--) { (w as Breaker).lip(u, i / 6, spot); this.put(w.n + spot.n, spot.y); } }
    for (let i = 0; i <= 20; i++) { w.at(u, i < 16 ? 1 - i / 16 : -(i - 16) / 4, spot); this.put(w.n + spot.n, spot.y); } return this;
  }
  /** How far a place is from the water, below zero if it lies in it; where to points the shortest way out. */
  away(n: number, y: number, to: { n: number; y: number }) {
    let best = Infinity, bn = n, by = y + 1, over = 0;
    for (let i = 0; i + 1 < this.many; i++) {
      const an = this.n[i], ay = this.y[i], dn = this.n[i + 1] - an, dy = this.y[i + 1] - ay, t = clamp(((n - an) * dn + (y - ay) * dy) / (dn * dn + dy * dy || 1), 0, 1), pn = an + dn * t, py = ay + dy * t, d = Math.hypot(n - pn, y - py);
      if (d < best) { best = d; bn = pn; by = py; }
      if (an <= n !== an + dn <= n && ay + (dy * (n - an)) / dn > y) over++;
    }
    const wet = this.roofed ? over > 1 || (!over && n < this.n[0]) : over % 2 === 1 || (!over && y < 0 && (n < this.n[0] || n > this.n[this.many - 1])), k = (wet ? 1 : -1) / Math.max(best, 1e-6);
    to.n = (bn - n) * k; to.y = (by - y) * k; if (best < 1e-6) { to.n = 0; to.y = 1; } return wet ? -best : best;
  }
  /** Moves a place until nothing is nearer than room. */
  push(p: { n: number; y: number }, room: number) { for (let i = 0; i < 4; i++) { const d = this.away(p.n, p.y, way); if (d >= room - 1e-3) return; p.n += way.n * (room - d); p.y += way.y * (room - d); } }
  /** The highest water above or below a place. */
  top(n: number) { let y = 0; for (let i = 0; i + 1 < this.many; i++) { const a = this.n[i], b = this.n[i + 1]; if (a <= n !== b <= n) y = Math.max(y, this.y[i] + ((this.y[i + 1] - this.y[i]) * (n - a)) / (b - a)); } return y; }
}
const way = { n: 0, y: 0 };

/** One number on a spring that does not swing. */
class Soft {
  v = 0; constructor(public x = 0) {}
  to(x: number, quick: number, dt: number) { const e = Math.exp(-quick * dt), d = this.x - x, k = (this.v + quick * d) * dt; this.v = (this.v - quick * k) * e; this.x = x + (d + k) * e; return this.x; }
  set(x: number) { this.x = x; this.v = 0; }
}

export class SurfCamera {
  readonly at = new THREE.Vector3(); readonly turn = new THREE.Quaternion(); fov = 60;
  /** The card is open in the line-up: look at the beach. */ menu = false;
  /** Width over height of the picture. Upright phones get a wider look. */ aspect = 16 / 9;
  /** This picture has nothing to do with the last one: no blur, no blending between the two. */ jumped = true;
  /** It is in the tube. */ inside = false;
  private fresh = true; private feet = 0; private wet = 0; private since = 0; private heading = 0; private low = 0; private free = 0; private roll = 0; private round = 0; private mode = ''; /** Seconds until it may go in again. */ private rest = 0; private own = 0.25; /** Degrees it has gone round towards the shore, because the wave stood in the way. */ private aside = 0; /** So many pictures in a row the water has pushed it along. */ private shoved = 0; /** How much the lip curls over where he is, 0 to 1. */ private hang = 0; /** He is on the way up to it, or over it. */ private lofty = 0; /** Seconds without a sight of him from within. */ private lost = 0; /** It has lost sight of him and has to hurry, 0 to 1. */ private haste = 0; private past = new Soft();
  // Where the surfer is, without his quick ups and downs; where the camera is from there; and what it looks at.
  private u = 0; private n = 0; private y = 0; private vu = 0; private du = new Soft(); private dn = new Soft(); private dy = new Soft(); private au = new Soft(); private an = new Soft(); private ay = new Soft(); private lens = new Soft(60); private back = new Soft(3);
  private slice = new Slice(); private p = { n: 0, y: 0 }; private mid = { n: 0, y: 0 }; private aim = new THREE.Vector3(); private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion();

  /** The next picture is a new one. */
  cut() { this.fresh = true; }

  update(m: Moment, f: Frame, look: { yaw: number; pitch: number }) {
    const { surfer: s, wave: w } = m, dt = clamp(m.dt, 0, 0.1), h = w?.height ?? m.break.wave.height, size = clamp(Math.sqrt(h / 3), 0.85, 1.95), big = smooth(8, 14, h), up = s.mode === 'popup' || s.mode === 'ride' || s.mode === 'air';
    this.jumped = this.fresh; this.rest -= dt; if (s.mode !== this.mode) { this.mode = s.mode; this.since = 0; } else this.since += dt;
    this.feet = up ? this.feet + dt : s.mode === 'wait' || s.mode === 'paddle' ? 0 : this.feet; this.round = s.mode === 'fall' || (s.mode === 'out' && s.end !== 'kickout') ? this.round + dt : 0;
    if (this.fresh) { this.u = s.u; this.n = s.n; this.y = s.y; this.vu = s.vu; this.heading = s.heading; this.low = 0; this.inside = false; this.wet = 0; }
    const near = (a: number, b: number, rate: number) => a + (b - a) * (1 - Math.exp(-dt * rate));
    this.vu = near(this.vu, s.vu, 7); this.u = near(this.u + this.vu * dt, s.u, 5); this.n = near(this.n + (up ? m.break.wave.drift * dt : 0), s.n, up ? 3.6 : 3); this.y = near(this.y, s.y, up ? 3.4 / Math.sqrt(size) : 2.2);
    this.heading = near(this.heading, s.heading, 5); this.low = near(this.low, up && s.s < 0.3 && s.mode !== 'air' ? smooth(0.3, 0.05, s.s) : 0, 3.5); this.free = near(this.free, s.mode === 'air' ? smooth(0.1, 0.8, s.high) : 0, 5); this.wet = s.tube > 0.05 ? this.wet + dt : 0;

    // --- What one wants to see ---
    // The line: behind him, a little to the shore, with the lip over one shoulder and the next section ahead.
    this.hang = near(this.hang, w && up ? smooth(0.5, 0.8, w.cut(s.u, cut).stage) * smooth(3, 2, cut.stage) : 0, 2.5); this.lofty = near(this.lofty, !up ? 0 : s.mode === 'air' ? 1 : smooth(0.4, 0.7, s.s) * smooth(0.15, 0.6, s.heading), s.mode === 'air' ? 9 : 5); const turned = smooth(0.9, 1.9, -this.heading) * (s.mode === 'ride' ? 1 : 0), line = smooth(mix(0.55, 1.2, big), mix(2.1, 5, big), this.feet);
    // How big the wave is shows in the drop. After it one wants to see what he does, so at a giant one it comes as close as anywhere.
    const k = mix(size, Math.min(size, 1.15), smooth(0.2, 1, line));
    let a = mix(166 - (14 + 24 * this.hang) * smooth(0.5, 0.95, m.break.wave.hollow), 128, turned) - 14 * this.free - 34 * this.hang * this.lofty, d = k * (6.3 + 1.8 * turned + 1.9 * this.free), high = k * (1.75 - 1 * this.low + 0.5 * turned + 0.25 * this.free), ahead = 4.2 * k * (1 - 0.9 * turned) * (1 - 0.5 * this.free), lift = 0.85 + 0.25 * this.low * k, in_ = 0.6 * k, fov = mix(60, 66, big) + 5 * smooth(0.5, 1.1, s.speed / (m.break.wave.peel * 1.5)), base = this.y;
    // The drop, and before it the line-up with the sets behind him.
    if (line < 1) {
      const t = 1 - line, sit = s.mode === 'wait' || s.mode === 'paddle';
      a = mix(a, mix(74, 48, big), t); d = mix(d, mix(9.5, 54, big), t); high = mix(high, mix(1.55, 7, big), t); base = mix(base, mix(0.18 * s.y, 0.2 * s.y, big), t); ahead = mix(ahead, mix(1.2, 8, big), t); in_ = mix(in_, sit ? mix(3, 5, big) : 0.4, t); lift = mix(lift, mix(0.9, 2, big), t); fov = mix(fov, mix(52, 36, big), t);
    }
    if (s.mode === 'fall' || (s.mode === 'out' && s.end !== 'kickout')) { a = 120 + 9 * Math.min(this.round, 12); d = 8 * k; high = 3.4 * k; ahead = 0; in_ = 0; lift = 0.3; fov = 54; base = s.y; }
    else if (s.mode === 'out') { a = 222; d = 7.5 * k; high = 2.6 * k; ahead = 3; in_ = -5; lift = 0.6; fov = 58; base = s.y; }
    // On an upright phone the card leaves only a strip at the top free. There the beach has to be, so it looks down.
    if (this.menu) { a = 262 + 7 * Math.sin(m.time * 0.05); d = 8.5; high = 2.6; ahead = 0; in_ = -14; lift = mix(1.2, -10.5, smooth(0.8, 0.55, this.aspect)); fov = 50; base = s.y * 0.6; }

    // --- In the tube or out of it ---
    const ride = w instanceof Breaker && up && s.mode !== 'air';
    if (this.inside) {
      // Out again with him: through the mouth, once it is behind the camera. If the roof comes down first there is no time for that.
      const gone = ride ? w.peel : Infinity, out = this.u + this.du.x - gone; if (!ride || (out > 0.8 && s.tube < 0.05)) { this.inside = false; this.rest = 0.5; if (!ride) this.fresh = true; }
      // He is out in front of the curtain, and it has still to get there.
      else if (s.tube < 0.05 && (this.lost = this.sees(w, this.u + this.du.x, this.n + this.dn.x, this.y + this.dy.x, s) ? 0 : this.lost + dt) > 0.12) { this.inside = false; this.fresh = true; this.rest = 1; }
      else if (out < 0.8 && (this.room(w, this.u - this.back.x) < 0.42 || this.off(w, s) > 2.8)) { this.inside = false; this.fresh = true; this.rest = 1.2; }
    } else if (ride && this.wet > 0.14 && this.rest < 0 && this.room(w, s.u - 2.2) > 0.6 && this.off(w, s) < 1.5) { this.inside = true; this.fresh = true; this.lost = 0; }
    if (this.fresh) this.jumped = true;
    // Where the lip hangs between it and him it goes round towards the shore until he is in sight again.
    if (this.fresh && line < 1) this.aside = 0; if (w && up && !this.inside) {
      const clear = (by: number) => { const b = Math.max(a - by, 84) * RAD; return this.sees(w, this.u + d * Math.cos(b), this.n + d * Math.sin(b), this.y + high, s); };
      const blind = !this.fresh && !this.sees(w, this.u + this.du.x, this.n + this.dn.x, this.y + this.dy.x, s); this.haste = near(this.haste, blind ? 1 : 0, blind ? 14 : 2.5);
      if (blind || !clear(this.aside)) this.aside = Math.min(this.aside + (this.fresh ? 40 : 190 * dt), 74); else if (this.aside && clear(this.aside - 12)) this.aside = Math.max(this.aside - 45 * dt, 0);
    } else this.aside = near(this.aside, 0, 2);
    if (this.fresh) this.past.set(this.aside); else this.past.to(this.aside, 11, dt); if (up && !this.inside) a = Math.max(a - this.past.x, Math.min(a, 84));

    let tu: number, tn: number, ty: number, gu: number, gn: number, gy: number, quick = 4.2;
    if (this.inside && w instanceof Breaker) {
      // As far behind him as the tube is still high enough.
      let want = 1.7; for (let b = 4.4; b > 1.7; b -= 0.45) if (this.room(w, s.u - b) > 0.75) { want = b; break; }
      if (this.fresh) this.back.set(Math.min(want, 3.2)); else this.back.to(want, 3, dt);
      const u = this.u - this.back.x, c = this.middle(w, u, s.y + 1.3); tu = -this.back.x; tn = c.n - this.n; ty = c.y - this.y; const eye = this.middle(w, Math.max(w.peel, s.u + 2), s.y + 1.3);
      // Between him and the light at the end.
      gu = Math.max(w.peel - s.u, 2) * 0.5 + 2; gn = mix(s.n, eye.n, 0.55) - this.n; gy = mix(s.y + 0.85, eye.y, 0.5) - this.y; fov = 74; quick = 7;
    } else {
      tu = d * Math.cos(a * RAD + look.yaw * f.hand); tn = d * Math.sin(a * RAD + look.yaw * f.hand); ty = Math.max(high - look.pitch * d, 0.4) + base - this.y;
      gu = ahead; gn = -in_; gy = lift + (line < 1 && up || this.menu || s.mode === 'wait' || s.mode === 'paddle' ? mix(0, base - this.y, 0.35) : 0);
      // The wish itself keeps its distance from the water already. That is softer than being pushed.
      const room = 0.7 + 0.35 * k; this.keep(m, this.u + tu, this.n + tn, this.y + ty, room); tn = this.p.n - this.n; ty = this.p.y - this.y; quick = up && line < 1 ? 5 : this.round || s.mode === 'out' ? 2.4 : 4.2 + 3.6 * this.haste;
    }
    if (this.fresh) { this.du.set(tu); this.dn.set(tn); this.dy.set(ty); this.au.set(gu); this.an.set(gn); this.ay.set(gy); this.lens.set(fov); this.roll = 0; }
    else { this.du.to(tu, quick, dt); this.dn.to(tn, quick, dt); this.dy.to(ty, quick, dt); this.au.to(gu, 4, dt); this.an.to(gn, 4, dt); this.ay.to(gy, 4, dt); this.lens.to(fov, 3, dt); }
    this.fresh = false;

    // --- And what the water allows ---
    const u = this.u + this.du.x; if (this.inside && w instanceof Breaker) { this.p.n = this.n + this.dn.x; this.p.y = this.y + this.dy.x; this.slice.inner(w, u).push(this.p, Math.min(0.42, this.room(w, u) * 0.6)); this.p.y = Math.max(this.p.y, 0.12); if (this.slice.away(this.p.n, this.p.y, way) < 0.06) { this.inside = false; this.fresh = this.jumped = true; this.rest = 1.2; this.keep(m, u, this.p.n, this.p.y, 0.3 + 0.15 * k); } } else this.keep(m, u, this.n + this.dn.x, this.y + this.dy.x, 0.3 + 0.15 * k);
    // When a lip comes down on it there is no way out of there but to be somewhere else.
    const shove = Math.hypot(this.p.n - this.n - this.dn.x, this.p.y - this.y - this.dy.x); this.shoved = shove > 0.4 ? this.shoved + 1 : 0;
    if (shove > 1.2) this.jumped = true; else if (this.shoved > 2) { this.fresh = true; this.shoved = 0; }
    this.dn.x = this.p.n - this.n; this.dy.x = this.p.y - this.y;
    const [x, z] = f.world(u, this.p.n), [ax, az] = f.world(this.u + this.au.x, this.n + this.an.x); this.at.set(x, f.sea + this.p.y, z);
    // The eye follows half of what he does up and down the face.
    this.own = this.jumped ? (up ? 0.5 : 0.25) : near(this.own, up ? 0.5 : 0.25, 3); this.aim.set(ax, f.sea + this.y + this.ay.x + (s.y - this.y) * this.own, az);
    this.turn.setFromRotationMatrix(this.m4.lookAt(this.at, this.aim, Y)); if (this.inside && (look.yaw || look.pitch)) { this.turn.premultiply(this.q.setFromAxisAngle(Y, look.yaw)).multiply(this.q.setFromAxisAngle(X, look.pitch)); }
    this.roll = near(this.roll, m.calm || !up ? 0 : -s.lean * 0.045 * f.hand, 3); if (this.roll) this.turn.multiply(this.q.setFromAxisAngle(Z, this.roll));
    // So much to the sides is always in the picture, or as much of it as an upright phone can show.
    this.fov = this.aspect >= 1.5 ? this.lens.x : Math.min(2 * Math.atan(Math.tan((this.lens.x * RAD) / 2) * Math.sqrt(1.5 / this.aspect)) / RAD, 86);
    // And he himself always is, with his arms and all: a narrow picture turns after him before he leaves it.
    if (!this.menu && !look.yaw) {
      const [sx, sz] = f.world(s.u, s.n); this.aim.set(sx, f.sea + s.y + 0.8, sz).sub(this.at).applyQuaternion(this.q.copy(this.turn).invert());
      const side = Math.atan2(this.aim.x, -this.aim.z), wide = Math.tan((this.fov * RAD) / 2) * this.aspect, brim = clamp(1 - 0.2 / this.aspect, 0.56, 0.84), soon = Math.atan(wide * brim * 0.6), rest = Math.atan(wide * brim) - soon, over = Math.abs(side) - soon; if (this.aim.z < 0 && over > 0) this.turn.premultiply(this.q.setFromAxisAngle(Y, Math.sign(side) * (rest * Math.tanh(over / rest) - over)));
    }
  }

  /** Whether nothing of the wave stands between a place and the surfer, or where he is about to be. */
  private sees(w: Wave, u: number, n: number, y: number, s: Surfer) {
    w.at(s.u, clamp(s.s + (s.mode === 'ride' ? Math.sin(s.heading) * (s.heading > 0 ? 0.3 : 0.2) : 0), -1, 0.96), spot); const tn = s.n + (s.mode === 'air' ? 0 : w.n + spot.n - s.n) + spot.nn * 0.9, ty = Math.max(s.y, spot.y) + Math.max(spot.ny * 0.9, 0.2);
    for (let i = 0; i < SIGHT.length; i++) { const q = SIGHT[i], d = this.slice.whole(w, u + (s.u - u) * q).away(n + (tn - n) * q, y + (ty - y) * q, way); if (d < 0.12) return false; }
    return true;
  }
  /** Half the room under the roof. */
  private room(w: Breaker, u: number) { return w.cut(u, cut).tube; }
  /** How far he is above the place from which one would look at him in there. On a giant one can be high up by the lip, and nowhere near the tube. */
  private off(w: Breaker, s: Surfer) { return s.y + 1.3 - this.middle(w, s.u - 2.2, s.y + 1.3).y; }
  /** The middle of the tube there, or of where it is about to be. In a tube like a hall it is the part of it around the surfer. */
  private middle(w: Breaker, u: number, by: number) {
    w.cut(u, cut); const all = Math.max(cut.tube, 0.27 * cut.height), r = Math.min(all, 2.4), low = w.at(u, 0, spot).y, mid = clamp(by, low + r, low + Math.max(2 * all - r, r)); let lo = 0, hi = 1;
    for (let i = 0; i < 12; i++) { const s = (lo + hi) / 2; if (w.at(u, s, spot).y < mid) lo = s; else hi = s; }
    this.mid.n = w.n + w.at(u, lo, spot).n + r * 0.95; this.mid.y = mid; return this.mid;
  }
  /** A place above all the waves around it. */
  private keep(m: Moment, u: number, n: number, y: number, room: number) {
    const { p } = this; p.n = n; p.y = y;
    for (let i = -1; i < m.next.length; i++) { const w = i < 0 ? m.wave : m.next[i]; if (!w || (i >= 0 && w === m.wave)) continue; const off = p.n - w.n; if (off > 2 * w.height + 9 || off < -4 * w.height - 11) continue; this.slice.outer(w, u).push(p, room); }
    if (p.y < room) p.y = room;
  }
}
/** Where on the way to him one looks for water in between. */
const SIGHT = [0.14, 0.28, 0.4, 0.52, 0.63, 0.74, 0.83, 0.91];
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
