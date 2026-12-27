import type * as THREE from 'three';
import { world } from './materials';
import type { Sewing } from './wear';
import { KEKE } from './wheels';

type V = [number, number, number];
const FRAME = 0, BLACK = 1, METAL = 2, CANVAS = 3, LAMP = 4, REAR = 5, STRIPE = 6, AMBER = 7;
export const inks = [0x1b7a3c, 0x131415, 0x9a9fa2, 0x8b7364, 0xfff2d8, 0xc01810, 0xe3ae24, 0xff7f0b];
const KW = KEKE.radius, KR: V = [0, KW, KEKE.base], KF: V = [0, KW, -KEKE.base];
/** A keke: one wheel in front, two behind, a seat for the driver, a bench and a canvas roof. */
export const keke = (fine: boolean) => (w: Sewing) => {
  const n = fine ? 6 : 3, box = (at: V, half: V, ink: number, hard = 0.9) => w.lump(at, half, ink, hard, fine ? 8 : 4, fine ? 5 : 3);
  const tyre = (x: number, at: V) => w.lathe([x - 0.05, at[1], at[2]], [1, 0, 0], fine ? [[0, 0.001], [0, 0.11], [0, KW - 0.02], [0.02, KW], [0.08, KW], [0.1, KW - 0.02], [0.1, 0.11], [0.1, 0.001]] : [[0, 0], [0, KW], [.1, KW], [.1, 0]], (i) => (fine && (i < 2 || i > 6) ? METAL : BLACK), fine ? 16 : 8);
  w.joint = 1; for (const e of [-1, 1]) tyre(e * KEKE.track / 2, KR);
  w.joint = 2; tyre(0, KF);
  w.joint = 4; box([0, 0.47, -0.94], [0.12, 0.05, 0.25], FRAME, 0.5);
  if (fine) for (const e of [-1, 1]) w.tube([[e * .07, KW, -.9], [e * .07, .54, -.81]], .024, BLACK, n);
  w.joint = 0; box([0, 0.18, 0.14], [0.58, 0.035, 0.91], BLACK);
  box([0, .47, 1.12], [.62, .25, .18], FRAME);
  for (const e of [-1, 1]) {
    box([e * .6, .46, .58], [.035, .24, .51], FRAME);
    if (fine) box([e * .55, .47, .9], [.09, .08, .3], FRAME, .5);
  }
  if (fine) {
    box([0, .58, .52], [.53, .08, .24], BLACK, .7); box([0, .86, .8], [.53, .27, .06], BLACK, .7);
    box([0, .54, -.16], [.27, .09, .16], BLACK, .7); box([0, .35, -.16], [.18, .15, .13], FRAME);
  }
  // The nose: a shield that leans back, the lamp, the mudguard.
  w.net([[0.3, -0.95, 0.4], [0.62, -1.02, 0.5], [0.92, -0.92, 0.52], [1.0, -0.86, 0.5]].map(([y, z, x]) => [-1, -0.6, 0, 0.6, 1].map((t): V => [t * x, y, z + t * t * 0.24])), FRAME, 1, false);
  box([0, .72, 1.13], [.64, .075, .18], STRIPE);
  w.joint = -1; w.lump([0, 0.74, -1.02], [0.085, 0.085, 0.05], LAMP, 0.2, fine ? 12 : 6, fine ? 5 : 2);
  // The windscreen rim and the rubber blade leave the driver visible.
  w.joint = 0;
  if (fine) w.tube([[-.5, 1, -.62], [-.32, 1, -.78], [0, 1, -.86], [.32, 1, -.78], [.5, 1, -.62]], .025, BLACK, n);
  if (fine) w.tube([[.12, 1, -.86], [-.18, 1.29, -.70], [-.36, 1.44, -.56]], .009, BLACK, 4);
  for (const e of [-1, 1]) {
    w.joint = 0; box([e * .615, .71, .55], [.026, .075, .49], STRIPE);
    w.tube([[e * 0.5, 0.98, -0.63], [e * 0.52, 1.35, -0.5], [e * 0.54, 1.67, -0.36]], 0.02, BLACK, n); w.tube([[e * 0.6, 0.75, 0.12], [e * 0.58, 1.68, 0.12]], 0.018, BLACK, n); w.tube([[e * 0.6, 0.76, 0.98], [e * 0.57, 1.66, 0.98]], 0.018, BLACK, n);
    w.joint = -3;
    w.lump([e * .44, .85, -.79], [.055, .035, .033], AMBER, .7, 4, 2);
    w.lump([e * .5, .625, 1.305], [.05, .03, .015], AMBER, .7, 4, 2);
    w.joint = -2; w.lump([e * 0.5, 0.52, 1.305], [0.05, 0.08, 0.015], REAR, 0.7, 4, 3);
  }
  // Canvas over hoops, and down the back.
  w.joint = 0;
  const hoop = [-1, -.92, -.5, 0, .5, .92, 1];
  const top = (t: number) => Math.abs(t) > .95 ? 1.52 : Math.abs(t) > .8 ? 1.7 : 1.8 - t * t * .1;
  w.net([-.54, 1.05].map((z, k) => hoop.map((t): V => [t * .63, top(t) - (k ? 0 : .03), z + (k ? 0 : .2 * t * t)])), CANVAS, 1, false);
  w.net([[1.8, 1.05], [1.3, 1.15], [.78, 1.24]].map(([y, z]) => hoop.map((t): V => [t * .63, Math.min(y, top(t)), z])), CANVAS, .92, false);
  if (!fine) return;
  box([0, 0.62, 1.305], [0.2, 0.05, 0.008], METAL, 0.95);
  w.joint = 4; w.tube([[0, 0.42, -0.86], [0, 0.84, -0.63]], 0.03, BLACK, n); w.tube([[-0.22, .81, -.48], [0, .84, -.63], [.22, .81, -.48]], 0.017, BLACK, n);
};

/** The three negative limb numbers mark the headlamp, tail lamps and indicators. No extra draw. */
export function lamps(m: THREE.MeshStandardMaterial) {
  const old = m.onBeforeCompile;
  m.onBeforeCompile = function (s, renderer) {
    old.call(this, s, renderer);
    s.uniforms.uNight = world.night; s.uniforms.uTime = world.time;
    s.vertexShader = 'uniform float uNight, uTime; varying float vGlow;\n' + s.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      float blink = floor(go.y * .5) - 1.;
      vGlow = limb == -1. ? 6. * uNight : limb == -2. ? uNight + 5. * mod(go.y, 2.) :
        limb == -3. && blink * position.x > 0. ? 5. * step(.45, fract(uTime * 1.4)) : 0.;`);
    s.fragmentShader = 'varying float vGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow * vColor.rgb;');
  };
  return m;
}
