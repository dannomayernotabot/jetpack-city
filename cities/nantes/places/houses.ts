import type { Landmark } from '../../../src/landmarks';
import { Facade, box, dye, group, made, prism, type P2, type Parts } from '../../../src/landmarks/kit';

/** Town houses of pale stone under slate, with shops below. The map alone left these with a blank or open front. */
function house(ring: P2[], floors: number, colour: number) {
  const eave = 4 + (floors - 1) * 3.1, walls = new Facade(), c: P2 = [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length) as P2, to = (t: number) => ring.map(([x, z]): P2 => [c[0] + (x - c[0]) * t, c[1] + (z - c[1]) * t]);
  walls.ring(ring, 0, eave, { style: 'plaster', colour, bay: 2.9, floor: 3.1, shop: true, seed: 0.37 });
  const trim: Parts = [prism(to(1.03), eave - 0.2, eave + 0.4, 0xefe9db), prism(to(1.012), 4, 4.3, 0xefe9db), prism(ring, -1.5, 0.1, 0xb9b1a0)], slate: Parts = [prism(to(1), eave + 0.4, eave + 3.6, 0x515c66, to(0.87)), prism(to(0.87), eave + 3.6, eave + 4.6, 0x515c66, to(0.5))];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(l / 3.4); if (l < 6) continue;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = c[0] + (a[0] + (b[0] - a[0]) * t - c[0]) * 0.95, z = c[1] + (a[1] + (b[1] - a[1]) * t - c[1]) * 0.95, turn = -Math.atan2(b[1] - a[1], b[0] - a[0]); trim.push(dye(box(1.3, 2.1, 1.5).rotateY(turn).translate(x, eave + 1.5, z), 0xe6dfcd)); slate.push(dye(box(0.85, 1.5, 1.6).rotateY(turn).translate(x, eave + 1.4, z), 0x28323a)); }
  }
  for (const t of [0.3, -0.35]) trim.push(dye(box(0.9, 3.4, 2, c[0] + t * 12, eave + 5.1, c[1] - t * 9), 0xb0765a));
  return group(walls.mesh(), made(trim, 'stone'), made(slate, 'slate'));
}
export default [
  { name: 'Place Royale, east side', lat: 47.214563, lon: -1.557869, look: 0, build: () => house([[-1.3, -14.7], [-12.0, -9.2], [-0.4, 14.6], [12.7, 7.8]], 5, 0xded6c4) },
  { name: 'Rue de Strasbourg, north end', lat: 47.219552, lon: -1.55402, look: 0, build: () => house([[0.4, 19.1], [18.2, 7.4], [-3.7, -18.7], [-17.0, -10.7]], 4, 0xd9d1be) },
] satisfies Landmark[];
