import type { Landmark } from '../../../src/landmarks';
import { solid } from '../../../src/landmarks/seattle';
import { Facade, bar, box, dye, group, lights, made, prism, rod, shine, type P2, type Parts } from '../../../src/landmarks/kit';

// 29 floors of dark brown bands between pale corners, 120 metres to the roof and 144 to the tip of the mast.
const BROWN = 0x4d443c, PALE = 0xbfb6a4, GREY = 0x5d6165;
function tower() {
  const plan: P2[] = [[1.6, 17.3], [17.5, 2.1], [15.9, 0.4], [17.8, -1.4], [2.8, -17.3], [0.7, -15.3], [-1.4, -17.5], [-17.3, -2.3], [-15.6, -0.5], [-17.8, 1.6], [-2.7, 17.5], [-0.3, 15.2]];
  const walls = new Facade(), trim: Parts = [], metal: Parts = [], red: Parts = [];
  walls.ring(plan, 0, 108, { style: 'bands', colour: BROWN, bay: 2.1, floor: 3.6, seed: 0.13 });
  const small = plan.map(([x, z]): P2 => [x * 0.86, z * 0.86]), top = plan.map(([x, z]): P2 => [x * 0.62, z * 0.62]);
  trim.push(prism(plan, 107.6, 108.4, GREY), prism(small, 108, 115, GREY), prism(top, 115, 120, 0x8a6b4f), prism(plan, -3, 0.2, GREY));
  // Upright fins between the windows, and blank pale strips at every corner.
  for (let i = 0; i < plan.length; i++) {
    const [ax, az] = plan[i], [bx, bz] = plan[(i + 1) % plan.length], l = Math.hypot(bx - ax, bz - az); if (l < 5) continue;
    const n = Math.round(l / 2.1), turn = -Math.atan2(bz - az, bx - ax);
    for (let k = 0; k <= n; k++) { const t = k / n, end = k === 0 || k === n; trim.push(dye(box(end ? 1.5 : 0.2, 106, end ? 0.7 : 0.45).rotateY(turn).translate(ax + (bx - ax) * t, 55, az + (bz - az) * t), end ? PALE : 0x37322d)); }
  }
  for (const [x, z] of [[4, 4], [-4, -3], [5, -4]]) metal.push(dye(rod(0.9, 0.9, 0.4, x, 121, z, 12), 0xe6e6e2), dye(rod(0.1, 0.1, 4, x, 120, z, 5), 0xcfd2d2));
  metal.push(dye(bar([0, 120, 0], [0, 132, 0], 1.3, 0.9, 8), 0xd8d9d6), dye(bar([0, 132, 0], [0, 144, 0], 0.35, 0.12, 6), 0xc05a45));
  for (const y of [123, 126, 129]) metal.push(dye(rod(1.9, 1.9, 0.3, 0, y, 0, 12), 0xb9bcba));
  red.push(dye(rod(0.4, 0.4, 0.6, 0, 144, 0, 8), 0xff6a55));
  return group(walls.mesh(), made(trim, 'concrete'), solid(metal, 0.5, 0.3), lights(red, 0xff3018));
}
export default [
  { name: 'Tour Bretagne', lat: 47.217602, lon: -1.558225, look: 180, build: tower, move(o, _, night) { shine(o, night, 4); } },
] satisfies Landmark[];
