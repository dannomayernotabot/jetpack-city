import type { Break, BreakId } from './types';

// Five real waves, in the order of the world tour: each stands higher and forgives less than the one before. Two rights to learn on, then three lefts.
//
// Where things are: the edge of the breaking water in Copernicus Sentinel-2 pictures of days with a good swell (2021 to 2024, 10 m a dot),
// over the coast, beaches and lookouts of OpenStreetMap as Overture Maps hands them out, and the open terrain tiles that the game uses too.
// A wave here has a straight crest and comes in at a walking pace, so `bearing` is not quite the swell's own. It is turned until the whole
// ride, along the crest and a little towards the shore, follows the reef or the sandbank on which the real one breaks.
// Colours come from free photographs of the waves and, where there were none, from the same satellite.

export const BREAKS: readonly Break[] = [
  // From just outside the rock along the sandbank, past Rainbow Bay and on towards Greenmount. The bike stands on the sand below the surf club.
  {
    id: 'snapper', name: 'Snapper Rocks', where: 'Gold Coast, Australia', cc: 'au',
    lat: -28.16114, lon: 153.54999, bearing: 174, side: 'right', beach: { lat: -28.16289, lon: 153.54892, look: 340 },
    about: 'Sand pumped over from the river next door built this wave, and it runs and runs. Warm, quick and friendly. Start here.',
    wave: { height: 2, vary: 0.15, steep: 0.55, hollow: 0.5, peel: 9.5, drift: 2.4, flow: 3.2, length: 340, mix: { fat: 1, wall: 3, barrel: 1.2, ramp: 2.8 } },
    colours: { deep: 0x0b4f5e, lip: 0x63d2b2, foam: 0xc0dad8 }, danger: 1, warm: true, contest: 'Rainbow Bay Opener',
  },
  // Supertubes, from the corner of the reef northwards past the surfers' lookout in the dunes, where the bike stands.
  {
    id: 'jeffreys', name: 'Jeffreys Bay', where: 'Eastern Cape, South Africa', cc: 'za',
    lat: -34.03296, lon: 24.93503, bearing: 262, side: 'right', beach: { lat: -34.03095, lon: 24.93226, look: 85 },
    about: 'The longest wall of the tour, and it waits for nobody. Draw big turns and keep your speed. The water is cold.',
    wave: { height: 2.6, vary: 0.15, steep: 0.7, hollow: 0.55, peel: 12.5, drift: 2.6, flow: 4, length: 520, mix: { fat: 0.5, wall: 5, barrel: 1.5, ramp: 1 } },
    colours: { deep: 0x17484f, lip: 0x5fb394, foam: 0xb8c8ce }, danger: 2, warm: false, contest: 'Long Wall Classic',
  },
  // From the first reef over the sand channel to Ehukai Beach Park. Breaks a good hundred metres out.
  {
    id: 'pipeline', name: 'Pipeline', where: 'Oʻahu, Hawaiʻi', cc: 'us',
    lat: 21.66445, lon: -158.05384, bearing: 122, side: 'left', beach: { lat: 21.66468, lon: -158.05192, look: 305 },
    about: 'So close to the sand that the whole beach hears it break. Get down the drop, then stay in the tube until it spits you out.',
    wave: { height: 3.6, vary: 0.18, steep: 0.9, hollow: 0.9, peel: 11.5, drift: 3, flow: 5, length: 265, mix: { fat: 0.5, wall: 1.6, barrel: 4, ramp: 2 } },
    colours: { deep: 0x07485a, lip: 0x45c2bf, foam: 0xc0ced9 }, danger: 4, warm: true, contest: 'Ehukai Winter Cup',
  },
  // Round the corner of the reef into the pass. No beach is near: the bike stands on Faremahora point, some 800 m away across the lagoon.
  {
    id: 'teahupoo', name: 'Teahupoʻo', where: 'Tahiti, French Polynesia', cc: 'pf',
    lat: -17.86795, lon: -149.25226, bearing: 40, side: 'left', beach: { lat: -17.86108, lon: -149.24939, look: 206 },
    about: 'Out past the lagoon the deep sea trips over a reef. Short, thick and hollow all the way: one drop, one tube, no second chance.',
    wave: { height: 4, vary: 0.2, steep: 1, hollow: 1, peel: 10.5, drift: 3.4, flow: 6, length: 235, mix: { fat: 0.2, wall: 1.2, barrel: 5, ramp: 0.5 } },
    colours: { deep: 0x0a5a80, lip: 0x62c8e0, foam: 0xc6e0ee }, danger: 5, warm: true, contest: 'End of the Road Trophy',
  },
  // The first peak in front of the lighthouse. Most of the big ones are ridden to the left: on the right
  // wait the cliff and its rocks. The bike stands on the lookout above the south end of the beach.
  {
    id: 'nazare', name: 'Nazaré', where: 'Praia do Norte, Portugal', cc: 'pt',
    lat: 39.60990, lon: -9.09137, bearing: 100, side: 'left', beach: { lat: 39.60637, lon: -9.08385, look: 312 },
    about: 'A canyon in the sea floor piles winter swells up into the biggest waves anyone rides. A jet ski pulls you in. Getting out is up to you.',
    wave: { height: 18, vary: 0.11, steep: 0.75, hollow: 0.35, peel: 16, drift: 4, flow: 10, length: 500, mix: { fat: 1.5, wall: 4.5, barrel: 0.2, ramp: 0.2 }, tow: true },
    colours: { deep: 0x1d4746, lip: 0x6fa58c, foam: 0xbccac6 }, danger: 5, warm: false, contest: 'Lighthouse Giants',
  },
];

const byId = new Map(BREAKS.map((b) => [b.id, b]));
export const breakOf = (id: BreakId): Break => byId.get(id)!;
