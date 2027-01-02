import { expect, it } from 'vitest';
import { clock, factor, headline, keyed, linked, many, needs, nth, outline, said, stands, strip, struck, towards, type Box } from '../src/surf/hudwords';
import type { Board, HeatView, LiveView, Standing } from '../src/surf/types';

const row = (name: string, total: number, need: number | null): Standing => ({ name, cc: '', you: name === 'You', best: total ? [total] : [], waves: total ? 1 : 0, total, need });
const heat = (need: number | null, o: Partial<HeatView> = {}, mine = 6): HeatView => ({ round: 'Semi-final', left: 90, waves: 3, through: 2, over: false, standings: [row('A', 14, 0), row('B', 12, 0), row('You', mine, need), row('C', 2, null)], ...o });

it('writes times, points and places the way one reads them', () => {
  expect([210, 61.2, 59.01, 0.4, 0, -3].map(clock)).toEqual(['3:30', '1:02', '1:00', '0:01', '0:00', '0:00']);
  expect([0, 999.6, 12480, 1234567, -4].map(many)).toEqual(['0', '1,000', '12,480', '1,234,567', '0']);
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 112].map(nth)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '112th']);
  expect([1, 1.5, 2.04, 8].map(factor)).toEqual(['×1', '×1.5', '×2', '×8']);
  expect(said('You won', '', 'Two new stars.')).toBe('You won. Two new stars.');
});

it('says what one needs, and never something that cannot be', () => {
  expect(needs(heat(7.43))).toBe('You need 7.43');
  expect(needs(heat(7.4, { round: 'Final' }))).toBe('You need 7.40 to win');
  expect(needs(heat(0))).toBe('That takes you through');
  expect(needs(heat(0, { round: 'Final' }))).toBe('You are in the lead');
  expect(needs(heat(null))).toBe('You need two good waves');
  expect(needs(heat(null, { waves: 1 }))).toBe('Out of reach now');
  // No wave left: no score helps any more, whatever it would have been.
  expect(needs(heat(4, { waves: 0 }))).toBe('Out of reach now');
  // Before the first wave everybody would be through.
  expect(needs(heat(0, {}, 0))).toBe('Your best two waves count');
  expect(needs(heat(0, { standings: [row('A', 3, 0)] }))).toBe('');
  expect(stands(heat(7.43))).toBe('You are 3rd of 4. You need 7.43.');
});

it('strikes out one highest and one lowest score, also when several are equal', () => {
  const left = (j: number[]) => j.filter((_, i) => !struck(j)[i]);
  expect(left([7.5, 7, 8.2, 7.3, 7.5])).toEqual([7.5, 7.3, 7.5]);
  for (const all of [[5, 5, 5, 5, 5], [0, 0, 0, 0, 9], [9, 9, 9, 9, 0]]) expect(struck(all).filter(Boolean)).toHaveLength(2);
  expect(struck([5, 6, 7])).toEqual([false, false, false]);
});

it('has a kind word for every score', () => {
  const words = [0, 1.4, 1.5, 3, 5, 6.5, 8, 9, 10].map((score) => headline({ score, fell: false }));
  expect(new Set(words).size).toBe(8); expect(words.at(-1)).toBe('A perfect ten'); expect(headline({ score: 0.9, fell: true })).toBe('Washed away');
});

it('keeps the newest links of a long chain and says that there are more', () => {
  const chain = ['Late drop', 'Snap', 'Floater', 'Deep tube', 'Roundhouse cutback'];
  expect(linked(chain, 100)).toEqual({ more: 0, shown: chain });
  expect(linked(chain, 34)).toEqual({ more: 3, shown: chain.slice(3) });
  // The last one is always there, however long it is.
  expect(linked(chain, 3)).toEqual({ more: 4, shown: ['Roundhouse cutback'] });
  expect(linked([], 34)).toEqual({ more: 0, shown: [] });
});

it('cuts the wave ahead to the strip without gaps', () => {
  const ahead: LiveView['ahead'] = [{ kind: 'fat', from: -60, to: -20 }, { kind: 'wall', from: -20, to: 30 }, { kind: 'barrel', from: 30, to: 60 }, { kind: 'closeout', from: 60, to: 200 }, { kind: 'closeout', from: 200, to: 220 }];
  const p = strip(ahead, 10, 90);
  expect(p.map((s) => s.kind)).toEqual(['wall', 'barrel', 'closeout']);
  expect(p[0].from).toBe(0); expect(p.at(-1)!.to).toBe(1); expect(p[0].to).toBeCloseTo(0.4);
  for (let i = 1; i < p.length; i++) expect(p[i].from).toBe(p[i - 1].to);
});

it('draws every board closed, as long and as wide as it is', () => {
  const boards: [Board['id'], number, number][] = [['shortboard', 1.85, 0.48], ['fish', 1.7, 0.54], ['longboard', 2.75, 0.58], ['stepup', 2.05, 0.48], ['gun', 2.95, 0.5]];
  for (const [id, long, wide] of boards) {
    const d = outline({ id, long, wide }, 10), n = d.match(/-?\d*\.?\d+/g)!.map(Number), x = n.filter((_, i) => i % 2 === 0), y = n.filter((_, i) => i % 2);
    expect(d, id).toMatch(/^M0 0C.*Z$/); expect(d, id).not.toMatch(/NaN|e-/);
    // Handles may stand out a little.
    expect(Math.max(...y), id).toBeCloseTo(long * 10, 0); expect(Math.max(...x), id).toBeGreaterThan(wide * 5 - 0.01); expect(Math.max(...x), id).toBeLessThan(wide * 5.2); expect(Math.min(...y), id).toBeGreaterThan(-0.5);
    expect(Math.max(...x) + Math.min(...x), id).toBeCloseTo(0, 5);
  }
});

it('goes to the next button the arrow points at, rather in the same line', () => {
  const box = (left: number, top: number, w = 40, h = 20): Box => ({ left, top, right: left + w, bottom: top + h });
  const all = [box(0, 0, 100), box(0, 30, 100), box(150, 0), box(200, 0), box(150, 60), box(200, 60)];
  expect(towards(all[0], all, 'ArrowDown')).toBe(1); expect(towards(all[1], all, 'ArrowUp')).toBe(0);
  expect(towards(all[0], all, 'ArrowRight')).toBe(2); expect(towards(all[2], all, 'ArrowRight')).toBe(3); expect(towards(all[2], all, 'ArrowDown')).toBe(4);
  expect(towards(all[5], all, 'ArrowLeft')).toBe(4); expect(towards(all[3], all, 'ArrowRight')).toBe(-1); expect(towards(all[0], all, 'ArrowUp')).toBe(-1);
});

it('finds the keys in a hint', () => {
  expect(keyed('Hold [Space], then [W]')).toEqual([{ words: 'Hold ', key: false }, { words: 'Space', key: true }, { words: ', then ', key: false }, { words: 'W', key: true }]);
  expect(keyed('Tap Jump')).toEqual([{ words: 'Tap Jump', key: false }]);
});
