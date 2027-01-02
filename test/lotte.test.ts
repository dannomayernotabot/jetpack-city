import * as THREE from 'three';
import { expect, it } from 'vitest';
import { clearingsOf, FILES } from '../src/landmarks';
import { LOTTE } from '../src/landmarks/seoul/lotte';
import { originAt, toLocal } from '../src/shared/geo';

const [mark] = LOTTE, tower = mark.build();
const meshes: THREE.Mesh[] = [];
tower.traverse(o => { if (o instanceof THREE.Mesh) meshes.push(o); });

it('tapers without steps from the broad lower floors to the split crown', () => {
  const box = new THREE.Box3().setFromObject(tower);
  expect(box.min.y).toBeLessThanOrEqual(-3);
  expect(box.max.y).toBeGreaterThanOrEqual(554);
  expect(box.max.y).toBeLessThanOrEqual(556);
  const widths = new Map<number, number>();
  for (const { geometry } of meshes) {
    const { position: p, grid } = geometry.attributes;
    if (!grid) continue;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      widths.set(y, Math.max(widths.get(y) ?? 0, 2 * Math.abs(p.getX(i))));
    }
  }
  const xs = mark.body![0].map(([x]) => x);
  expect(widths.get(-3)).toBeCloseTo(Math.max(...xs) - Math.min(...xs));
  expect(Math.abs(widths.get(-3)! - 87)).toBeLessThan(3);
  const levels = [...widths].filter(([y]) => y >= 170).sort(([a], [b]) => a - b);
  expect(levels.length).toBeGreaterThanOrEqual(28);
  expect(levels.at(-1)![0]).toBe(512);
  for (let i = 1; i < levels.length; i++) {
    const change = levels[i - 1][1] - levels[i][1];
    expect(change).toBeGreaterThan(0);
    expect(change).toBeLessThan(2);
  }
});

it('recesses both seams and leaves sky between the two halves above the deck', () => {
  for (const sign of [-1, 1]) {
    const dir = new THREE.Vector3(43 * sign, 0, 17 * sign).normalize();
    const hits = (y: number, offset: number) => {
      const eye = new THREE.Vector3(-dir.z * offset, y, dir.x * offset).addScaledVector(dir, -80);
      return new THREE.Raycaster(eye, dir).intersectObject(tower);
    };
    for (const offset of [-3.5, 0, 3.5]) expect(hits(530, offset)).toHaveLength(0);
    for (const offset of [-4, 4]) {
      expect(hits(260, 0)[0].distance - hits(260, offset)[0].distance).toBeGreaterThan(1);
      expect(hits(530, offset * 2).length).toBeGreaterThan(0);
    }
  }
});

it('lights both edges of each seam, the crown lattice and the two red tips only at night', () => {
  const lamps = meshes.filter((m): m is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> =>
    m.userData.lamp && m.material instanceof THREE.MeshStandardMaterial);
  const white = lamps.find(m => m.material.emissive.b > m.material.emissive.r)!;
  const red = lamps.find(m => m.material.emissive.r > 5 * m.material.emissive.b)!;
  mark.move!(tower, 0, 1);
  for (const lamp of [white, red]) expect(lamp.material.emissiveIntensity).toBeGreaterThan(1);
  mark.move!(tower, 0, 0);
  for (const lamp of [white, red]) expect(lamp.material.emissiveIntensity).toBeLessThanOrEqual(0.05);

  const p = white.geometry.attributes.position, axis = new THREE.Vector2(43, 17).normalize();
  const points = Array.from({ length: p.count }, (_, i) => {
    const v = new THREE.Vector2(p.getX(i), p.getZ(i));
    return { y: p.getY(i), along: axis.dot(v), across: axis.cross(v) };
  });
  const tips = new THREE.Box3().setFromObject(red);
  expect(tips.min.y).toBeGreaterThan(554.5);
  expect(tips.max.y).toBeCloseTo(new THREE.Box3().setFromObject(tower).max.y);
  for (const side of [-1, 1]) {
    expect(points.some(p => p.y > 520 && p.y < 550 && side * p.across > 10)).toBe(true);
    expect(side < 0 ? -tips.min.z : tips.max.z).toBeGreaterThan(8);
    for (const end of [-1, 1]) {
      const lip = points.filter(p => end * p.along > 10 && side * p.across > 0 && side * p.across < 5.5);
      for (const y of [9, 170, 304, 433, 512, 554.5]) expect(lip.some(p => p.y === y)).toBe(true);
    }
  }
});

it('keeps the skyline model small', () => {
  const triangles = meshes.reduce((sum, { geometry: g }) => sum + (g.index ?? g.attributes.position).count / 3, 0);
  expect(triangles).toBeLessThan(45000);
  expect(meshes.length).toBeLessThan(8);
});

it('replaces the mapped tower, parts and lobby but leaves both mall buildings', () => {
  const clear = clearingsOf([{ mark, x: 0, z: 0 }]);
  const removed = (x: number, z: number) => clear.some(([u, v, r]) => Math.hypot(x - u, z - v) < r);
  for (const [x, z] of [[0, 0], [14, 34], [8, 36], [-50, 43]]) expect(removed(x, z)).toBe(true);
  for (const [x, z] of [[-62.6, -34.9], [-66, -34]]) expect(removed(x, z)).toBe(false);
});

it('loads from Ttukseom without extending a pin box beyond the 12 km reach', async () => {
  const file = FILES.find(f => f.local && f.at.some(([lat, lon]) => lat === mark.lat && lon === mark.lon))!;
  expect((await file.load()).LOTTE).toBe(LOTTE);
  const origin = originAt(mark.lat, mark.lon), rider = originAt(37.5283, 127.07);
  expect(file.at.some(([a, b]) => toLocal(rider, a, b).every(d => Math.abs(d) < 3800))).toBe(true);
  const pins = file.at.map(([a, b]) => toLocal(origin, a, b));
  for (const x of [-4600, 0, 4600]) for (const z of [-4600, 0, 4600]) {
    expect(pins.some(([u, v]) => Math.hypot(x - u, z - v) < 1)).toBe(true);
  }
  for (const [x, z] of pins) {
    expect(Math.hypot(Math.abs(x) + 3800, Math.abs(z) + 3800)).toBeLessThan(12000);
  }
});

it('stands before its tile arrives and holds its last ground, even at sea level', () => {
  expect(mark.high && mark.roaming).toBe(true);
  const o = new THREE.Group();
  o.position.set(103, 0, -17);
  mark.fit!(o, () => null);
  expect(o.position.y).toBe(9);
  for (const ground of [14, 0]) {
    mark.fit!(o, (x, z) => x === 103 && z === -17 ? ground : null);
    expect(o.position.y).toBe(ground);
    mark.fit!(o, () => null);
    expect(o.position.y).toBe(ground);
  }
});
