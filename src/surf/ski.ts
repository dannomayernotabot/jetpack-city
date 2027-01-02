import * as THREE from 'three';
import { smooth } from '../shared/geo';
import { patch } from '../scene/materials';
import { lights, READABLE } from '../scene/readable';
import { Cord } from './board';
import { all, type Blob, bone, egg, melt, type Shape, skin } from './body';
import type { Frame } from './frame';
import type { Moment, Spot } from './types';

// The jet ski that pulls a surfer into waves nobody can paddle for, and its driver. Seen for a few seconds from behind, so it is simple:
// two soft shapes, painted by the shader.

/** Half a slice of the hull at t, 0 the bow, 1 the stern: from the keel over chine and rail to the middle of the deck. */
const slice = (t: number) => {
  const w = 0.53 * Math.sin(Math.PI * Math.min(0.5, t * 1.05)) ** 0.7 * (1 - 0.08 * smooth(0.75, 1, t)), keel = -0.17 + 0.42 * (1 - t) ** 3.2, rise = 0.1 * smooth(0.55, 0.1, t);
  return [[0, keel], [w * 0.8, keel + 0.14 - 0.06 * (1 - t)], [w, 0.2 + rise * 0.6], [w * 1.07, 0.24 + rise * 0.8], [w * 1.06, 0.3 + rise], [w * 0.96, 0.35 + rise], [w * 0.5, 0.38 + rise], [0, 0.4 + rise * 1.2]];
};
const RIDE: Blob[] = [bone([0, 0.52, 0.0], [0, 0.55, 1.0], 0.15, 0.17, 0.12), bone([0, 0.42, -0.8], [0, 0.64, -0.3], 0.2, 0.17, 0.14), bone([0, 0.66, -0.3], [0, 0.93, -0.08], 0.1, 0.06, 0.06)];
const TOP: Blob[] = [egg([0, 1.23, 0.34], [0.185, 0.16, 0.125], 0.05), egg([0, 1.02, 0.42], [0.16, 0.17, 0.12], 0.07), egg([0, 0.84, 0.5], [0.165, 0.12, 0.15], 0.06), bone([0.03, 1.37, 0.3], [0.17, 1.34, 0.33], 0.058, 0.066, 0.05)];
const LIMBS: Blob[] = [bone([0.21, 1.32, 0.32], [0.37, 1.1, 0.24], 0.06, 0.047, 0.04), bone([0.37, 1.1, 0.24], [0.35, 0.98, -0.02], 0.045, 0.034, 0.03), bone([0.12, 0.83, 0.45], [0.3, 0.72, 0.02], 0.092, 0.066, 0.05), bone([0.3, 0.72, 0.02], [0.33, 0.42, 0.2], 0.062, 0.043, 0.04), bone([0.33, 0.39, 0.22], [0.35, 0.39, 0.03], 0.047, 0.04, 0.03)];
const HEAD: Blob[] = [egg([0, 1.57, 0.25], [0.088, 0.118, 0.105], 0.03), bone([0, 1.4, 0.3], [0, 1.5, 0.27], 0.06, 0.056, 0.04), bone([0, 1.6, 0.18], [0, 1.585, 0.1], 0.05, 0.03, 0.02)];

async function model() {
  const at: number[] = [], out: number[] = [], who: number[] = [], index: number[] = [];
  const add = async (d: Shape, lo: [number, number, number], hi: [number, number, number], h: number, kind: number) => {
    const net = await skin(d, lo, hi, h);
    for (const side of [1, -1]) { const base = at.length / 3; for (let i = 0; i < net.at.length; i += 3) { at.push(net.at[i] * side, net.at[i + 1], net.at[i + 2]); out.push(net.out[i] * side, net.out[i + 1], net.out[i + 2]); who.push(kind); } for (let i = 0; i < net.index.length; i += 3) index.push(base + net.index[i], base + net.index[i + (side > 0 ? 1 : 2)], base + net.index[i + (side > 0 ? 2 : 1)]); }
  };
  const point = (x: number, y: number, z: number, n: readonly number[]) => { at.push(x, y, z); out.push(n[0], n[1], n[2]); who.push(0); return at.length / 3 - 1; };
  // The hull is laid in strips that keep their edges; the stern is a fan.
  const n = 22, row = Array.from({ length: n + 1 }, (_, i) => slice((i / n) ** 1.3)), zed = (i: number) => (i / n) ** 1.3 * 2.9 - 1.45, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const e of [1, -1]) {
    for (let k = 0; k < 7; k++) for (let i = 0, was = 0; i <= n; i++) {
      const [x0, y0] = row[i][k], [x1, y1] = row[i][k + 1], l = Math.max(i - 1, 0), r = Math.min(i + 1, n); a.set(x1 - x0, y1 - y0, 0); b.set((row[r][k][0] - row[l][k][0] + row[r][k + 1][0] - row[l][k + 1][0]) / 2, (row[r][k][1] - row[l][k][1] + row[r][k + 1][1] - row[l][k + 1][1]) / 2, zed(r) - zed(l)); a.cross(b).normalize(); a.x *= e;
      const p = point(x0 * e, y0, zed(i), [a.x, a.y, a.z]); point(x1 * e, y1, zed(i), [a.x, a.y, a.z]); if (i) index.push(...(e > 0 ? [was, was + 1, p, was + 1, p + 1, p] : [was, p, was + 1, was + 1, p, p + 1])); was = p;
    }
    const mid = point(0, 0.15, 1.45, [0, 0, 1]); row[n].forEach(([x, y], k) => { const p = point(x * e, y, 1.45, [0, 0, 1]); if (k) index.push(mid, e > 0 ? p - 1 : p, e > 0 ? p : p - 1); });
  }
  const bar = new THREE.CylinderGeometry(0.02, 0.02, 0.84, 8).rotateZ(Math.PI / 2).translate(0, 0.965, -0.05), from = at.length / 3; at.push(...bar.attributes.position.array); out.push(...bar.attributes.normal.array); for (let i = 0; i < bar.attributes.position.count; i++) who.push(0); bar.index!.array.forEach((i) => index.push(from + i)); bar.dispose();
  await add((x, y, z) => all(RIDE, Math.abs(x), y, z), [0, 0.3, -1.1], [0.34, 1.0, 1.3], 0.06, 0);
  await add((x, y, z) => { const a = Math.abs(x); return melt(melt(all(TOP, a, y, z), all(LIMBS, a, y, z), 0.05), all(HEAD, a, y, z), 0.03); }, [0, 0.3, -0.1], [0.5, 1.74, 0.72], 0.05, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3)); g.setAttribute('who', new THREE.Float32BufferAttribute(who, 1)); g.setIndex(index); return g;
}
/** The colours go by the place, so that their edges stay sharp on a coarse shape. */
const PAINT = /* glsl */ `
  vec3 p = vec3(abs(vAt.x), vAt.yz), c; float sRough = .25, sMetal = 0., gloss = .6; vec3 sGlow = vec3(0.);
  #define on_(v) smoothstep(0., max(fwidth(v), 1e-4) * 1.5, v)
  if (vWho < .5) {
    float band = .2 + .05 * p.z, hood = -.28 - .5 * p.x - p.z + .9 * max(0., p.y - .5);
    c = mix(vec3(.78, .75, .68), vec3(.018, .022, .026), on_(.075 - abs(p.y - band)));
    c = mix(c, vec3(.68, .1, .03), on_(hood) * on_(p.y - .34)); c = mix(c, vec3(.78, .75, .68), on_(.022 - abs(hood - .09)) * on_(p.y - .34));
    float mat = on_(p.x - .2) * on_(.5 - p.x) * on_(p.z + .1) * on_(1.3 - p.z) * on_(p.y - .345) * on_(.47 - p.y), seat = on_(p.y - .41) * on_(.19 - p.x) * on_(p.z + .1), bars = on_(p.y - .84);
    float dark = max(max(mat, seat), bars); c = mix(c, vec3(.02, .023, .026), dark); sRough = mix(sRough, .7, dark); gloss *= 1. - .8 * dark;
  } else {
    float vest = on_(p.y - .9) * on_(1.4 - p.y) * on_(.225 - p.x), cap = on_(p.y - 1.585 - .12 * (p.z - .2)), skin = max(on_(p.y - 1.43) * (1. - cap), on_(.055 - distance(p, vec3(.35, .98, -.03))));
    c = mix(vec3(.02, .024, .03), vec3(.8, .42, .02), max(vest, 0.)); c = mix(c, vec3(.02, .024, .03), vest * max(on_(.016 - abs(p.y - 1.08)), on_(.016 - abs(p.y - 1.2)))); c = mix(c, vec3(.3, .135, .065), skin); c = mix(c, vec3(.045, .12, .16), cap); sRough = .6; gloss = .12;
  }
  diffuseColor.rgb = c;`;

const spot: Spot = { n: 0, y: 0, nu: 0, nn: 0, ny: 1, tn: 1, ty: 0 }, v = new THREE.Vector3(), w = new THREE.Vector3(), r = new THREE.Vector3(), up = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
/** How long the rope is. */
const LONG = 8.5;
export class Ski {
  /** In the world. */ readonly group = new THREE.Group();
  private mesh: THREE.Mesh | null = null; private rope = new Cord(0.008, 0xf0b62a, 14, 5); private bar: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; private material: THREE.MeshStandardMaterial; private closed = false;
  private at = new THREE.Vector3(NaN, 0, 0); private go = new THREE.Vector3(); private speed = 0; private gone = 0; private loose = new THREE.Vector3();
  constructor() {
    this.material = patch(new THREE.MeshStandardMaterial(), 'jet ski', ['attribute float who; varying float vWho; varying vec3 vAt;', 'vWho = who; vAt = position;'], ['varying float vWho; varying vec3 vAt;', PAINT, /* glsl */ `{ vec3 vw = normalize(vViewPosition), rw = normalize((vec4(reflect(-vw, normal), 0.) * viewMatrix).xyz); sGlow += street_(rw) * gloss * mix(.03, .6, pow(1. - max(dot(vw, normal), 0.), 5.)); }`], lights, READABLE);
    this.bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 10).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.6 })); this.bar.castShadow = true;
    this.group.add(this.rope.mesh, this.bar); this.group.name = 'jet ski';
    void model().then((g) => { if (this.closed) { g.dispose(); return; } this.mesh = new THREE.Mesh(g, this.material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.group.add(this.mesh); });
  }
  /** surfer: where he is; bar: the handle in his hands, all in the world; held: how much he holds on. */
  update(m: Moment, f: Frame, surfer: THREE.Vector3, ahead: THREE.Vector3, turn: THREE.Quaternion, bar: THREE.Vector3, held: number) {
    const s = m.surfer, dt = Math.min(m.dt, 0.1), pulls = s.mode === 'paddle', waits = s.mode === 'wait';
    if (waits || pulls) {
      // Waiting he idles a little to the side; then he goes ahead, over the shoulder of the wave.
      if (waits) v.set(f.ux * 4.5 + f.nx * 5, 0, f.uz * 4.5 + f.nz * 5).add(surfer); else v.copy(ahead).setY(0).normalize().multiplyScalar(0.8).add(w.set(f.ux * 0.6, 0, f.uz * 0.6)).normalize().multiplyScalar(LONG).add(surfer);
      const far = this.at.distanceTo(v); if (!(far < 40)) { this.at.copy(v); this.go.set(f.ux, 0, f.uz); } else { const k = 1 - Math.exp(-dt * (pulls ? 5 : 2)); w.copy(this.at); this.at.lerp(v, k); }
      if (pulls) { v.subVectors(this.at, surfer).setY(0).normalize(); this.go.lerp(v, 1 - Math.exp(-dt * 4)).normalize(); this.speed = Math.max(s.speed, 9); } else this.speed = 2;
      this.gone = 0;
    } else if (Number.isNaN(this.at.x)) { this.group.visible = false; return; } // it has not been anywhere yet
    else { this.gone += dt; this.speed += (17 - this.speed) * (1 - Math.exp(-dt)); this.go.addScaledVector(v.set(f.ux - f.nx * 0.5, 0, f.uz - f.nz * 0.5), dt * 0.5).normalize(); this.at.addScaledVector(this.go, this.speed * dt); }
    this.group.visible = this.gone < 6; if (!this.group.visible) return;
    // It floats on whatever is there.
    up.set(0, 1, 0); let y = f.sea; if (m.wave) { const x = this.at.x - f.x, z = this.at.z - f.z, u = x * f.ux + z * f.uz, n = x * f.nx + z * f.nz, k = m.wave.find(u, n - m.wave.n); if (k > -1 && k < 2) { m.wave.at(u, k, spot); y += spot.y; up.set(spot.nu * f.ux + spot.nn * f.nx, Math.max(spot.ny, 0.6), spot.nu * f.uz + spot.nn * f.nz).normalize(); } }
    this.at.y = y + 0.05 + 0.04 * Math.sin(m.time * 3.1); const mesh = this.mesh; v.copy(this.go).addScaledVector(up, -this.go.dot(up)).normalize(); r.crossVectors(v, up).normalize(); q.setFromRotationMatrix(m4.makeBasis(r, up, w.copy(v).negate()));
    if (mesh) { mesh.position.copy(this.at); mesh.quaternion.slerp(q, mesh.position.lengthSq() ? 1 - Math.exp(-dt * 8) : 1); }
    this.rope.mesh.visible = this.bar.visible = pulls || (this.gone > 0 && this.gone < 2.5); if (!this.rope.mesh.visible) return;
    a.set(0, 0.5, 1.4).applyQuaternion(q).add(this.at); // where it is tied to the ski
    if (held > 0.5 && pulls) this.loose.copy(bar); else { this.loose.lerp(v.copy(a).addScaledVector(this.go, -LONG * 0.8).setY(y + 0.03), 1 - Math.exp(-dt * 3)); }
    b.subVectors(a, this.loose); const sag = 0.08 + 0.5 * (1 - held); v.copy(this.loose).addScaledVector(b, 0.3); v.y -= sag; w.copy(this.loose).addScaledVector(b, 0.7); w.y -= sag; this.rope.lay(this.loose, v, w, a); this.bar.position.copy(this.loose); this.bar.quaternion.copy(turn);
  }
  dispose() { this.closed = true; this.group.removeFromParent(); this.mesh?.geometry.dispose(); this.material.dispose(); this.rope.dispose(); this.bar.geometry.dispose(); this.bar.material.dispose(); }
}
