import * as THREE from 'three';
import type { Landmark } from '../../src/landmarks';
import { rect } from '../../src/landmarks/kit';

// The streets need the clearings and the solid outlines before the models arrive.
const from = (load: () => Promise<{ default: Landmark[] }>, ...places: (Omit<Landmark, 'build' | 'late'> & { near: number })[]): Landmark[] => places.map(({ near, ...place }) => ({
  ...place, build: () => new THREE.Group(),
  late: { near, load: () => load().then((m) => m.default.find((k) => k.name === place.name)!) },
}));

export default [
  ...from(() => import('./places/bombay'), {
    name: 'Chhatrapati Shivaji Maharaj Terminus', near: 2600, high: true, lat: 18.939863, lon: 72.835403, look: 264, clear: 16,
    body: [[[52.4, -36.9], [52.4, 37.2], [-52.4, 37.2], [-52.4, -36.9], [-26.1, -36.9], [-26.1, -8.6], [-31.4, -8.6], [-23.7, -3.6], [-6.9, -3.6], [-7.6, -12.9], [7.6, -12.9], [6.9, -3.6], [23.7, -3.6], [31.4, -8.6], [26.1, -8.6], [26.1, -36.9]]], frontage: { width: 0, noParking: 0, free: [[0, -44, 9], [-14, -44, 9], [14, -44, 9]] },
  }, {
    name: 'BMC Building', near: 2600, high: true, lat: 18.940664, lon: 72.834292, look: 150, clear: 14,
    body: [[[47.3, 21.7], [22, -41.6], [10, -41.4], [-10, -41.4], [-22, -41.6], [-47.3, 25.6], [-16.7, 39.6], [-11.4, 27.8], [-20.3, 23.8], [-5.8, -19.3], [6.7, -18], [16.2, 4.8], [-1.9, 14.8], [8.6, 39.6], [29.7, 29.8]]], frontage: { width: 0, noParking: 0, free: [[0, -48, 8], [0, -60, 8]] },
  }, {
    name: 'Rajabai Clock Tower', near: 2600, high: true, lat: 18.929662, lon: 72.830036, look: 270, clear: 9, spots: [[7, 17, 9], [-86, 18, 12]], frontage: { width: 0, noParking: 0, free: [[2, -30, 9], [4, -45, 9], [7, -60, 9]] },
    body: [rect(12.8, 12.8), rect(47.4, 22, 7.2, 17.6), rect(46, 21, -86.6, 17.8)],
  }, {
    name: 'Bombay High Court', near: 1800, lat: 18.931116, lon: 72.830371, look: 279, clear: 16,
    body: [rect(150, 36, 0, 5), rect(24, 40, -62, 3), rect(26, 40, 62, 3), rect(30, 32, 0, -6.4), rect(10, 10, 0, -27), ...[-1, 1].flatMap((k) => [rect(6, 6, k * 15.2, -22.4), rect(4.4, 4.4, k * 74, -16.4)])],
  }, {
    name: 'Chhatrapati Shivaji Maharaj Vastu Sangrahalaya', near: 1500, lat: 18.926881, lon: 72.832657, look: 219, clear: 9,
    body: [rect(80, 20, 0, 0.3), rect(29, 43, 1.2, 2.6), rect(10.4, 9, -0.4, -22)], frontage: { width: 0, noParking: 0, free: [[0, -34, 8], [0, -46, 9], [0, -58, 9]] },
  }, {
    name: 'Flora Fountain', near: 700, lat: 18.932491, lon: 72.831501, look: 219, clear: 6, spots: [[-19, -13, 10], [-14, -21, 6]], body: [Array.from({ length: 16 }, (_, i): [number, number] => [8.7 * Math.cos(i * Math.PI / 8), 8.7 * Math.sin(i * Math.PI / 8)])],
    frontage: { width: 0, noParking: 0, free: [[0, 0, 13]] },
  }, {
    name: 'Asiatic Society Town Hall', near: 1200, lat: 18.931828, lon: 72.836157, look: 279, clear: 12, body: [rect(87, 37, 0, -3), rect(34, 10.5, 0, -29.75), rect(13, 6, -36.6, -22), rect(13, 6, 36.6, -22)],
    frontage: { width: 0, noParking: 0, free: [[0, -40, 9], [-14, -38, 7], [14, -38, 7]] },
  }, {
    name: 'Crawford Market', near: 1500, lat: 18.94745, lon: 72.834341, look: 290, clear: 12, spots: [[-25, -60, 11], [-44, -64, 14], [-8, -56, 8]],
    body: [[[-87.2, -11], [-56, -31], [-46, -40], [-31, -46], [-17, -47], [-5, -44], [4, -36], [87.2, 14.9], [73, 38], [-2, -6], [-26, -14], [-44, -14], [-75, 8]]],
  }, {
    name: 'Gateway of India', near: 1800, high: true, lat: 18.921963, lon: 72.834561, look: 321, clear: 12, spots: [[-15, 0, 9], [15, 0, 9]],
    body: [-1, 1].flatMap((k) => [rect(4.6, 5, 7, k * 8.6), rect(4.4, 2.2, 11.2, k * 5.9), rect(4.4, 2.2, -11.2, k * 5.9), rect(4.6, 5, -7, k * 8.6), rect(5.2, 2.2, 19, k * 5.9), rect(5.2, 2.2, -19, k * 5.9), rect(2, 4.3, k * 20.6, 4.6), rect(2, 4.3, k * 20.6, -4.6)]),
    frontage: { width: 0, noParking: 0, free: [[0, 0, 24], [0, -26, 16], [0, -44, 14]] },
    floor() { const p = rect(44.6, 19).flat(); return { x: 0, z: 0, own: [p], kerbs: [], slabs: [{ p, up: 0.04, rgb: 0xa59a80, kind: 1, f: { x: 0, z: 0, dx: 1, dz: 0 } }] }; },
  }, {
    name: 'Taj Mahal Palace', near: 2600, high: true, lat: 18.9219, lon: 72.833091, look: 114, clear: 26, spots: [[-60, 14, 10]],
    body: [[[82, -42], [-41, -42], [-41, -33], [-73, -33], [-77.3, 0], [-77.3, 28], [-39, 28], [-8.2, 28], [-8.5, -11], [49.8, -11], [50, 38], [81, 41]]],
  }, {
    name: 'Bandra–Worli Sea Link', near: 5200, high: true, lat: 19.0353, lon: 72.81694, look: 104,
  }, {
    name: 'Haji Ali Dargah', near: 2200, lat: 18.982814, lon: 72.808988, look: 160, clear: 30, spots: [[13, -6, 12], [-6, 17, 9], [20, 4, 9]], frontage: { width: 0, noParking: 0, free: [[39, -44, 9]] },
    body: [[[30.5, 53.2], [68.4, -30.7], [55.4, -36.4], [48.7, -45.9], [40.9, -39.1], [33.9, -43], [32.2, -50.4], [19.8, -56.4], [-4.9, -69.3], [-44.3, 36.4], [2.2, 51.9]]],
  }, {
    name: 'Siddhivinayak Temple', near: 1600, lat: 19.016876, lon: 72.830402, look: 234, clear: 12, spots: [[6, -23, 16]], body: [rect(24, 18)],
  }, {
    name: 'Mount Mary Basilica', near: 1300, lat: 19.046565, lon: 72.822642, look: 267, clear: 14, spots: [[0, -15, 14], [4, 18, 12], [-4, -66, 12], [-10, -39, 7], [2, -39, 7], [13, -39, 7]],
    body: [rect(18, 32, -1, -15), rect(24, 5, -1, -33.2), rect(30, 34, 0, 13), [[-15.7, -57.8], [-12.7, -58.2], [-11, -69], [-4, -72], [4, -69], [4.7, -58], [7.2, -58.6], [9, -68], [0, -76], [-10, -75], [-17, -66]]],
    frontage: { width: 0, noParking: 0, free: [[-1, -42, 9], [-3, -52, 8]] },
  }, {
    name: 'Mahalaxmi Dhobi Ghat', near: 1100, lat: 18.982688, lon: 72.825071, look: 215, clear: 46, spots: [[-3, -54, 11], [-28, -48, 14]], body: [rect(90, 88, 0, 0)],
  }),
  // The building data puts houses on the seafront walk of Marine Drive and between its lanes. There are none.
  ...[[18.94598, 72.8216, 35], [18.94528, 72.82195, 12]].map(([lat, lon, clear]): Landmark => ({ name: 'Seafront of Marine Drive', lat, lon, clear, build: () => new THREE.Group() })),
] satisfies Landmark[];
