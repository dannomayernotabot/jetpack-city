import type { Object3D } from 'three';
import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { bar, box, dye, flood, group, lathe, lights, made, prism, rect, shine, type P2, type P3, type Parts } from '../../../src/landmarks/kit';

/** A hammerhead crane of the shipyards: four splayed feet, a slim tower and a lattice jib that once swung over the slips. */
function crane(paint: number, k: number, slew: number, open: boolean) {
  const p: Parts = [], thin: Parts = [], dark: Parts = [], lamp: Parts = [];
  const feet: P2[] = [[-5.2, -3.6], [5.2, -3.6], [5.2, 3.6], [-5.2, 3.6]];
  for (const [x, z] of feet) {
    const leg = rect(open ? 1.3 : 2.1, open ? 1.3 : 2, x, z), hip = rect(open ? 1.1 : 2.4, open ? 1.1 : 2.4, x * 0.32, z * 0.42);
    p.push(prism(leg, -0.6, 10.5, paint, hip)); dark.push(dye(box(3, 1, 1.4, x, 0.1, z), 0x3c3d3a));
  }
  for (const z of [-3, 3]) p.push(dye(box(9, 0.9, 0.7, 0, 3.4, z), paint)); for (const x of [-4.4, 4.4]) p.push(dye(box(0.7, 0.9, 6.4, x, 3.4, 0), paint));
  p.push(prism(rect(4.8, 4.8), 9.6, 11, paint));
  // The yellow tower is closed plate. The grey one shows its bracing.
  if (open) for (const [x, z] of feet.map(([x, z]): P2 => [Math.sign(x) * 1.8, Math.sign(z) * 1.8])) thin.push(dye(bar([x, 11, z], [x * 0.95, 29, z * 0.95], 0.3, 0.3, 5), paint));
  else p.push(prism(rect(4.2, 4.2), 11, 26, paint, rect(3.5, 3.5)), prism(rect(4.5, 4.5), 18, 18.5, paint), prism(rect(3.5, 3.5), 26, 29.5, paint, rect(4.8, 4.8)));
  if (open) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) for (const [a, b] of [[-1.8, 1.8], [1.8, -1.8]]) { const y = 11 + i * 3; thin.push(dye(bar([a, y, s * 1.8], [b, y + 3, s * 1.8], 0.12, 0.12, 4), paint), dye(bar([s * 1.8, y, a], [s * 1.8, y + 3, b], 0.12, 0.12, 4), paint), dye(box(3.8, 0.22, 0.22, 0, y + 3, s * 1.8), paint)); }
  for (let i = 0; i < 9; i++) thin.push(dye(box(0.7, 0.08, 0.08, 0, 12 + i * 1.7, -2.45), paint));
  // Everything from here up turns with the jib.
  const top: Parts = [], net: Parts = [];
  top.push(prism(rect(5.4, 5.4), 29, 31.4, paint), prism(rect(4.4, 4.2), 31.4, 36, paint), dye(box(3.8, 4, 4.4, 0, 32.4, 4.6), paint), dye(box(2.4, 2.6, 2.4, 2.8, 31, -3.4), paint)); dark.push(dye(box(1.9, 1.2, 0.1, 2.8, 31.4, -4.65), 0x29333a).rotateY(slew));
  const front = -31, back = 17.5, low = 35.6, peak = open ? 7.6 : 5.8, high = (z: number) => low + 1.2 + (peak - 1.2) * (1 - z / (z < 0 ? front : back)), steps = 17;
  const tube = (a: P3, b: P3, r: number) => net.push(dye(bar(a, b, r, r, 4), paint));
  for (const x of [-1.7, 1.7]) {
    tube([x, low, front], [x, low, back], 0.27);
    for (let i = 0; i < steps; i++) { const z = front + (back - front) * i / steps, e = front + (back - front) * (i + 1) / steps; tube([x, high(z), z], [x, high(e), e], 0.2); tube([x, low, z], [x, high(z), z], 0.11); tube(i % 2 ? [x, low, z] : [x, high(z), z], i % 2 ? [x, high(e), e] : [x, low, e], 0.11); }
    tube([x, low, back], [x, high(back), back], 0.2);
  }
  for (let i = 0; i <= steps; i += 2) { const z = front + (back - front) * i / steps; tube([-1.7, low, z], [1.7, low, z], 0.14); tube([-1.7, high(z), z], [1.7, high(z), z], 0.1); }
  top.push(dye(box(3.6, 3.2, 4, 0, low - 1.2, back - 2.4), paint), dye(box(2.8, 0.9, 2, 0, low - 0.5, -16), paint)); net.push(dye(bar([0.3, low - 1, -16], [0.3, 25, -16], 0.05, 0.05, 4), 0x33332f), dye(bar([-0.3, low - 1, -16], [-0.3, 25, -16], 0.05, 0.05, 4), 0x33332f), dye(box(0.9, 1.4, 0.7, 0, 24.6, -16), paint));
  lamp.push(lathe([[0, (low + peak)], [0.25, (low + peak) + 0.2], [0, (low + peak) + 0.5]], 0xff7a5c, 7), dye(box(0.3, 0.3, 0.3, 0, low - 0.4, front), 0xff7a5c).rotateY(slew));
  for (const g of [...top, ...net]) g.rotateY(slew);
  const o = group(made([...p, ...top], 'paint'), solid([...thin, ...net], 0.5, 0.15), solid(dark, 0.6, 0.3), lights(lamp, 0xff3a20)); o.scale.setScalar(k); return group(o);
}
const lit = (o: Object3D, night: number, c: number) => { flood(o, night, c, 0.32, 60); shine(o, night, 3); };
export default [
  { name: 'Grue Titan jaune', lat: 47.205093, lon: -1.569749, look: 344.3, build: () => crane(0xe3ad1c, 1, 1.15, false), move(o, _, night) { lit(o, night, 0xffd070); } },
  { name: 'Grue Titan grise', lat: 47.19921, lon: -1.5739, look: 290, build: () => crane(0xb9bdb9, 1.09, -0.5, true), move(o, _, night) { lit(o, night, 0xdfe8ff); } },
] satisfies Landmark[];
