import { expect, it, vi } from 'vitest';
import { beams } from '../src/scene/lamps';
import { castOf, dress, type Person } from '../src/scene/people';
import { outfit } from '../src/scene/skiwear';
import { pathOf, Streets } from '../src/scene/streets';
import { Traffic } from '../src/scene/traffic';
import { bit } from '../src/scene/wear';
import { TWO, Wheels } from '../src/scene/wheels';
import { settle } from '../src/shared/ask';
import { regionFor } from '../src/shared/region';

const jos = regionFor(9.92, 8.89, 'ng'), lagos = regionFor(6.45, 3.4, 'ng'), accra = regionFor(5.55, -.2, 'gh'), london = regionFor(51.51, -.12, 'gb');

it('chooses people by country, but cabs and the extra bustle by city', () => {
  for (const r of [jos, lagos, accra]) { expect(castOf(r.cc)).toBe('west'); expect(r.left).toBe(false); }
  for (const cc of ['', 'gb', 'jp', 'us', 'cm', 'td', 'ke', 'za']) expect(castOf(cc)).toBe('people');
  expect(london.left).toBe(true);
  expect(jos.palm).toBe(0); expect(jos.trees).toBeLessThan(1);
  for (const r of [lagos, accra]) { expect(r.palm).toBeGreaterThan(0); expect(r.trees).toBe(1); }
  expect(jos.street.kekes && lagos.street.kekes).toBe(true);
  expect(jos.street.taxis[0].two).toBe(lagos.street.taxis[0].body);
  for (const r of [accra, london, regionFor(9.08, 7.4, 'ng')]) expect(r.street.kekes).toBeUndefined();
  const shops = (region: typeof jos) => new Streets({ region, tile: () => ({ data: { size: 100, x: 0, z: 0, busy: [7] } }) } as never).bustle(0, 0);
  expect([jos, lagos, accra, london].map(shops)).toEqual([14, 3.5, 3.5, 3.5]);
});

it('keeps a headscarf clear of hats and collars, even in winter and under an umbrella', () => {
  for (const chill of [0, 1]) {
    const p = { id: 'west-f201', woman: true, wild: true, wrapped: true, gown: true, dye: [1, 1] } as Person;
    const d = dress(.42, p, 0, chill, false, ['beanie', 'cap', 'helmet', 'hood', 'scarf', 'collar', 'umbrella']);
    expect(d.ink.slice(4, 7)).toEqual(d.ink.slice(0, 3));
    if (chill) outfit(d, p, .42, false, false);
    expect(d.kit & ~(bit('pack') | bit('purse'))).toBe(bit('umbrella'));
  }
});

it('keeps a keke in the car lane and draws its occupants once, even while stopped', async () => {
  const streets = new Streets({ region: jos, origin: {}, floor: () => ({ y: 0 }) } as never);
  const road = { rank: 4, half: 4, walk: 2, verge: 0, oneway: 0, bridge: false, pts: new Float32Array([0, 0, 90, 0, 0, -90]) };
  streets.close = [pathOf(road)];
  const wheels = new Wheels(), eye = { at: { x: 0, z: 0 }, in: () => true }, fleet = { ready: true, moving: [] };
  const crowd = { cast: Array.from({ length: 4 }, () => ({ dye: [1, 1] })), put: vi.fn() };
  const traffic = new Traffic(streets, { signalsNear() {} } as never, fleet as never, eye as never, 14, {} as never, wheels, crowd as never, { back() {} } as never, 0);
  settle();
  await vi.waitFor(() => expect(traffic['all'].some(c => c.sort === 'keke')).toBe(true));
  const k = traffic['all'].find(c => c.sort === 'keke')!, car = traffic['all'][0];
  expect(traffic['all'].filter(c => c.sort === 'keke')).toHaveLength(5);
  for (const dir of [-1, 1]) expect(traffic['place'](k, road, dir, .5)).toBe(traffic['place'](car, road, dir, .5));
  const random = vi.spyOn(Math, 'random').mockReturnValue(.5);
  try {
    const spawn = () => traffic['spawn'](k, 0, 0, 0, 100, () => 0);
    spawn();
    expect(k.v).toBeCloseTo(.6 * k.want);
    expect(k.act.doing).toBe('sit');
    expect(new Set(k.aboard!.map(d => d.who)).size).toBe(3);
    expect(traffic.push({ x: k.x, z: k.z }, .4, 0)).toBeGreaterThan(0);
    const draw = (back = false) => {
      crowd.put.mockClear(); wheels.begin(); beams.length = 0;
      eye.at.x = back ? 48 : 0;
      traffic.update(1 / 30, { ...eye.at, y: 0, yaw: 0, v: 0 }, visit => { if (!back) visit(k.x, k.z + 2); });
      wheels.done();
      return wheels['rows'][TWO.keke][0].mesh.count;
    };
    k.v = 0; k.still = 2; k.brake = 1;
    expect(draw()).toBe(1); expect(crowd.put).toHaveBeenCalledTimes(3);
    expect(wheels['rows'][TWO.keke][0].own!.getY(0)).toBe(3); // Brake, no turn.
    expect(fleet.moving).toHaveLength(0); expect(beams[3]).toBeLessThan(0);
    k.waiting = { ...k }; k.back = 1;
    draw(true);
    expect(k.rolled).toBeLessThan(0); expect(fleet.moving).toHaveLength(0);
    expect(crowd.put).toHaveBeenCalledTimes(3);
    traffic.forget(() => null);
    expect(draw()).toBe(0); expect(crowd.put).not.toHaveBeenCalled();
    random.mockReturnValue(.7); spawn();
    expect(k.aboard).toHaveLength(1); expect(k.brake).toBe(0);
    expect(draw()).toBe(0); expect(wheels['rows'][TWO.keke][1].mesh.count).toBe(1);
    expect(crowd.put).toHaveBeenCalledOnce();
  } finally { random.mockRestore(); wheels.close(); beams.length = 0; }
});
