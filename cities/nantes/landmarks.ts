import * as THREE from 'three';
import type { Landmark } from '../../src/landmarks';
import { ngon, rect, type P2 } from '../../src/landmarks/kit';

// The first land to arrive can be a rough one. Follow it when it gets finer, or a model sinks.
// dry: how far out the paving starts, where the map has a pool in the middle and would give the height of its floor.
const settle = (dry: number): Landmark['fit'] => (o, land) => {
  const { x, z } = o.position, all = (dry ? [[dry, 0], [-dry, 0], [0, dry], [0, -dry]] : [[0, 0]]).map(([i, j]) => land(x + i, z + j)), h = all.filter((v): v is number => v !== null);
  if (h.length === all.length) o.position.y = h.reduce((a, b) => a + b, 0) / h.length + (dry && 0.25);
};
// The streets need clearings and solid outlines before the models arrive.
const from = (load: () => Promise<{ default: Landmark[] }>, near: number, ...places: (Omit<Landmark, 'build' | 'late' | 'fit'> & { dry?: number })[]): Landmark[] => places.map(({ dry = 0, ...place }) => ({
  ...place, build: () => new THREE.Group(),
  late: { near, load: () => load().then((m) => ({ ...m.default.find((k) => k.name === place.name)!, fit: settle(dry) })) },
}));
const line = (a: P2, b: P2, w: number): P2[] => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (b[1] - a[1]) / l * w / 2, v = -(b[0] - a[0]) / l * w / 2; return [[a[0] + u, a[1] + v], [b[0] + u, b[1] + v], [b[0] - u, b[1] - v], [a[0] - u, a[1] - v]]; };

export default [
  ...from(() => import('./places/chateau'), 1500, {
    name: 'Château des ducs de Bretagne', lat: 47.216138, lon: -1.549145, look: 181.3, clear: 84,
    body: [
      [[30, -62], [37, -66], [47, -62], [51, -55], [39, -50], [31, -58]], [[51, -55], [39, -50], [59, -12], [72, -8], [62, -29]],
      ngon(7.5, 16, 0, 44.3, -68.9), ngon(8.4, 16, 0, 76.8, -23.6), ngon(6.6, 16, 0, 70, 6.8), ngon(6.6, 16, 0, 64.4, 25.8), ngon(7.1, 16, 0, -40.4, -20), ngon(8, 16, 0, 50.6, 56.8),
      [[58, -11], [70, -8], [66.6, 13.7], [50.6, 16.6]], [[49.8, 21], [66, 18.2], [62, 31], [47.4, 27.4]],
      [[30, -62], [31, -58.4], [-5, -36], [-9, -38]], [[-9, -38], [-3, -30], [-24, -18], [-29.6, -14], [-35, -18.6], [-34, -23], [-29, -26]],
      line([-33.6, 36.8], [-22.4, -7.4], 16.8), [[-43, -12], [-54, 33], [-50, 37], [-39, -11]],
      [[-54, 33], [-73, 33], [-81, 36], [-84.6, 43], [-84.6, 47], [-80, 54], [-75, 57], [-69, 57], [-51, 54], [-52, 46]],
      [[-51, 54], [-48, 52], [-26, 56], [15, 57], [15, 54], [2, 49], [-20, 48], [-51, 45]], [[0, 56], [1.4, 76], [22, 69], [17, 57]],
      [[17, 57], [42, 58], [43, 55], [17, 54]], [[55, 47], [52, 45], [56, 31], [60, 32]], [[4, 38], [7, 30], [14, 33], [16, 49], [15, 54], [2, 49], [1, 47]], ngon(1.9, 8, 0, 36, -20),
    ],
  }),
  ...from(() => import('./places/cathedrale'), 1700, {
    name: 'Cathédrale Saint-Pierre-et-Saint-Paul', lat: 47.218371, lon: -1.550176, look: 255.8, clear: 3, high: true,
    spots: [[17.2, -39.4, 2], [-15.9, -39.5, 2], [0.6, -46.4, 2], [0.3, 12.4, 2], [0.3, 19.4, 2], [0.3, 26.2, 2], [0.3, -23.1, 2], [11.9, -46.4, 2], [-14.8, 35.5, 2], [-9.6, 43.2, 2], [0.1, 46.7, 2], [10.5, 43.1, 2], [15.4, 35.9, 2], [-10.6, -46.4, 2], [0.6, 29.5, 2], [0.6, -5.7, 2]],
    body: [[[-17.6, -53.4], [17.6, -53.4], [17.6, -40], [24, -40], [24, 27], [22, 38], [13, 48], [0, 52], [-13, 48], [-22, 38], [-24, 27], [-24, -40], [-17.6, -40]], rect(36, 8.4, 0, -53.8)],
    frontage: { width: 34, noParking: 14 },
  }),
  ...from(() => import('./places/nicolas'), 1900, {
    name: 'Basilique Saint-Nicolas', lat: 47.21552, lon: -1.557752, look: 177.7, high: true, clear: 36, spots: [[16.1, -35, 4], [-11.9, -35, 4]],
    body: [[[-12, -37], [-4, -40], [8, -40], [17, -37], [17, 8], [19, 26], [10, 36], [2, 40], [-6, 36], [-15, 26], [-12, 8]]],
  }),
  ...from(() => import('./places/royale'), 700, {
    // Its basin covers the pool on the map, on a square that falls two metres to the east.
    name: 'Place Royale', lat: 47.214487, lon: -1.558346, look: 178, dry: 14, body: [ngon(11.2, 8, Math.PI / 8)],
    // Nobody sits on the rim of the pool on the map, which is inside this basin.
    floor: () => { const p = ngon(10, 8, Math.PI / 8).flat(); return { x: 0, z: 0, own: [p], kerbs: [], slabs: [{ p, rgb: 0xb9b1a4, kind: 1, f: { x: 0, z: 0, dx: 1, dz: 0 }, up: 0.1, clear: true }] }; },
    frontage: { width: 0, noParking: 30, free: [[0, 0, 15]] },
  }),
  ...from(() => import('./places/graslin'), 900, {
    name: 'Théâtre Graslin', lat: 47.213646, lon: -1.562223, look: 181.3, clear: 3,
    body: [rect(32, 65, 0, 2), rect(24.4, 6.2, 0, -33.5)], frontage: { width: 30, noParking: 12, free: [[0, -36, 9]] },
  }),
  ...from(() => import('./places/tour-lu'), 1500, {
    name: 'Tour LU', lat: 47.215452, lon: -1.546205, look: 300, clear: 4, body: [ngon(4.8, 16)],
  }),
  ...from(() => import('./places/bretagne'), 6000, {
    name: 'Tour Bretagne', lat: 47.217602, lon: -1.558225, look: 180, clear: 11, high: true,
    body: [[[1.6, 17.3], [17.5, 2.1], [15.9, 0.4], [17.8, -1.4], [2.8, -17.3], [0.7, -15.3], [-1.4, -17.5], [-17.3, -2.3], [-15.6, -0.5], [-17.8, 1.6], [-2.7, 17.5], [-0.3, 15.2]]],
  }),
  ...from(() => import('./places/elephant'), 800, {
    name: "Grand Éléphant · Machines de l'île", lat: 47.20645, lon: -1.56535, look: 285,
    body: [rect(6, 13, 0, 0), rect(2.4, 6, 0, -8)], frontage: { width: 0, noParking: 25, free: [[0, 0, 16]] },
  }),
  ...from(() => import('./places/nefs'), 1100, {
    name: 'Nefs Dubigeon', lat: 47.2055, lon: -1.564137, look: 343, clear: 14, spots: [[14.8, 12, 12], [14.8, 40, 12], [14.8, 62, 14], [-24.6, 58, 14]],
    body: [...[-35, -14.6, 5, 25.4].flatMap((x) => Array.from({ length: 15 }, (_, i): [number, number] => [x, -88 + i * 12.5]).filter(([, z]) => x < 20 || z > -72)).map(([x, z]) => rect(1.5, 1.7, x, z)), rect(16, 52, 14.8, 12), rect(16, 34, 14.8, 62), rect(15, 44, -24.6, 58)],
  }),
  ...from(() => import('./places/carrousel'), 1200, {
    name: 'Carrousel des Mondes Marins', lat: 47.205903, lon: -1.567784, look: 349.5, clear: 12, body: [ngon(12, 24)], frontage: { width: 0, noParking: 20, free: [[0, 0, 17]] },
  }),
  ...from(() => import('./places/grues'), 3500,
    { name: 'Grue Titan jaune', lat: 47.205093, lon: -1.569749, look: 344.3, clear: 9, high: true, body: [-5.2, 5.2].flatMap((x) => [-3.6, 3.6].map((z) => rect(2.6, 2.2, x, z))), frontage: { width: 0, noParking: 0, free: [[0, 0, 12]] } },
    { name: 'Grue Titan grise', lat: 47.19921, lon: -1.5739, look: 290, clear: 9, high: true, body: [-5.6, 5.6].flatMap((x) => [-3.9, 3.9].map((z) => rect(2.2, 2.2, x, z))), frontage: { width: 0, noParking: 0, free: [[0, 0, 12]] } }),
  ...from(() => import('./places/anneaux'), 1500, {
    name: 'Les Anneaux de Buren', lat: 47.20276, lon: -1.57249, look: 294.8, body: Array.from({ length: 18 }, (_, i) => rect(0.9, 1.6, (i - 8.5) * 27, 0)),
  }),
  ...from(() => import('./places/houses'), 1200,
    { name: 'Place Royale, east side', lat: 47.214563, lon: -1.557869, look: 0, clear: 4, body: [[[-1.3, -14.7], [-12.0, -9.2], [-0.4, 14.6], [12.7, 7.8]]] },
    { name: 'Rue de Strasbourg, north end', lat: 47.219552, lon: -1.55402, look: 0, clear: 4, body: [[[0.4, 19.1], [18.2, 7.4], [-3.7, -18.7], [-17.0, -10.7]]] },
  ),
] satisfies Landmark[];
