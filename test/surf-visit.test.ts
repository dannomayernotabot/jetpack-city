import { describe, expect, it } from 'vitest';
import { join, suggest, wavesFor } from '../src/cities';
import { WAVES } from '../src/places';
import { originAt, toLocal } from '../src/shared/geo';
import { BREAKS, breakOf } from '../src/surf/breaks';
import { breakAt, type Here, shoreOf } from '../src/surf/visit';

// Sea to the north of a straight shore, or none at all.
const here = (lat: number, lon: number, wet = (_: number, z: number) => z < -20): { at: Here; origin: ReturnType<typeof originAt> } => ({ origin: originAt(lat, lon), at: { world: { wet, tile: () => 1, region: { cc: 'br', sea: [0x2c5f6c, 0x6fb5a8] } }, at: { x: 0, z: 0 }, name: 'Praia' } });

describe('the way out to the waves', () => {
  it('leads to the beach of each of the five, as the menu has it', () => {
    for (const w of WAVES) expect(shoreOf(w.surf)).toEqual({ name: w.name, lat: w.lat, lon: w.lon, cc: w.cc, look: w.look, exact: true });
    for (const bad of ['here', 'today', '', 'constructor', '__proto__', '1.pipeline.pure.abc.stepup.893.AA.x', 'Pipeline']) expect(shoreOf(bad), bad).toBeNull();
  });
  it('finds whatever breaks in front of the bike, and nothing where nothing does', () => {
    const { at, origin } = here(-22.98, -43.2), b = breakAt('here', at, origin)!; expect(b.name).toBe('Surf at Praia'); expect(BREAKS).not.toContain(b);
    expect(breakAt('here', here(-22.98, -43.2, () => false).at, origin)).toBeNull(); for (const bad of ['today', '', '1.pipeline.pure.abc.stepup.893.AA.x']) expect(breakAt(bad, at, origin), bad).toBeNull();
    expect(breakAt('nazare', at, origin)).toBe(breakOf('nazare'));
  });
  it('promises nothing about what swims in a lake', () => {
    const said = new Set<string>();
    // Lake Victoria and Lake Malawi have crocodiles.
    for (const [lat, lon, high] of [[-1.05, 32.9, 1135], [-12.3, 34.1, 475]]) for (let i = 0; i < 20; i++) { const { at, origin } = here(lat + i / 50, lon); said.add(breakAt('here', { ...at, world: { ...at.world, land: () => high + 2, bed: () => high } }, origin)!.about); }
    expect([...said].filter((s) => /^(Fresh water|The ducks|Nobody believes)/.test(s)).length).toBeGreaterThan(5); for (const s of said) expect(s).not.toMatch(/teeth|safe|harmless/i);
  });
  it('takes the famous wave from anywhere on its beach, and only there', () => {
    for (const w of BREAKS) {
      const { at, origin } = here(w.beach.lat, w.beach.lon), to = (m: number) => ({ ...at, at: { x: m, z: 0 } }); expect(toLocal(origin, w.beach.lat, w.beach.lon).map(Math.round).map(Math.abs)).toEqual([0, 0]);
      for (const m of [0, 690, -690]) expect(breakAt('here', to(m), origin), `${w.id} ${m}`).toBe(w); expect(BREAKS).not.toContain(breakAt('here', to(720), origin));
    }
  });
});

describe('breaks in the search', () => {
  const names = (text: string) => { const { sure, maybe } = wavesFor(text); return [sure.map((w) => w.surf), maybe.map((w) => w.surf)]; }, all = WAVES.map((w) => w.surf);
  it('come by a word for surfing', () => { for (const t of ['surf', 'Surfing', 'wave', ' waves ', 'surf waves']) expect(names(t), t).toEqual([all, []]); });
  it('come by their name, however it is written', () => {
    for (const [t, id] of [['pipe', 'pipeline'], ['Teahupoo', 'teahupoo'], ["teahupo'o", 'teahupoo'], ['Teahupoʻo', 'teahupoo'], ['nazare', 'nazare'], ['Nazaré', 'nazare'], ['jeffreys b', 'jeffreys'], ['surf j', 'jeffreys']]) expect(names(t), t).toEqual([[id], []]);
  });
  it('come after the cities by their country, and before them if somebody says what for', () => {
    for (const [t, id] of [['hawaii', 'pipeline'], ["Hawai'i", 'pipeline'], ['tahiti', 'teahupoo'], ['Portugal', 'nazare'], ['south africa', 'jeffreys'], ['australia', 'snapper'], ['j-bay', 'jeffreys'], ['gold coast', 'snapper'], ['rocks', 'snapper'], ['oahu', 'pipeline']]) { expect(names(t), t).toEqual([[], [id]]); expect(names(`surf ${t}`), t).toEqual([[id], []]); }
  });
  it('stay out of the way of everything else', () => {
    for (const t of ['', ' ', 'sur', 'seattle', 'p', 'po', 'ba', 'ro', 'te', 'surfers paradise', 'bay city', 'london', 'waverly', '<b>']) expect(names(t), t).toEqual([[], []]);
    expect(suggest('port')[0].name).toMatch(/^Port/); for (const [t, city] of [['p', 'Paris'], ['ba', 'Barcelona'], ['ro', 'Rome'], ['te', 'Tel Aviv']]) expect(suggest(t)[0].name, t).toBe(city);
  });
  it('do not hide the town that has the same name', () => {
    for (const [text, lat, lon, cc] of [['Nazaré', 39.6012, -9.0701, 'pt'], ['Jeffreys Bay', -34.0507, 24.9103, 'za']] as const) {
      const town = { name: text, lat, lon, cc, town: true, detail: 'A town' }, list = join(wavesFor(text).sure.map((w) => ({ ...w, detail: w.more })), [town, { ...town, lat: lat + 0.01, detail: 'The same once more' }]);
      expect(list.map((p) => !!p.surf), text).toEqual([true, false]); expect(list[1]).toBe(town);
    }
  });
});
