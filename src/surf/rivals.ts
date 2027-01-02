import type { BreakId } from './types';

/** Somebody to beat. None of them exists. */
export interface Rival {
  name: string; cc: string;
  /** From 0 to 1, over the whole season. */ skill: number;
  /** Where this one is better than anywhere else. */ likes: BreakId;
  /** How they surf, in one short line. */ line: string;
}

// From the one who is hardest to beat to the one who came for the trip.
export const RIVALS: readonly Rival[] = [
  { name: 'Manutea Haoatai', cc: 'pf', skill: 0.95, likes: 'teahupoo', line: 'Sits deepest, says least, comes out last.' },
  { name: 'Jandira Pimentel', cc: 'br', skill: 0.92, likes: 'snapper', line: 'If there is a ramp, she is above it.' },
  { name: 'Keola Nahinu', cc: 'us', skill: 0.9, likes: 'pipeline', line: 'Grew up two streets from the reef and it shows.' },
  { name: 'Darcy Marchbank', cc: 'au', skill: 0.87, likes: 'snapper', line: 'Fast feet, faster mouth, never misses a section.' },
  { name: 'Wandile Grobbelaar', cc: 'za', skill: 0.84, likes: 'jeffreys', line: 'Draws one long line where others need five.' },
  { name: 'Maëlle Etchegoyhen', cc: 'fr', skill: 0.8, likes: 'pipeline', line: 'Loves a tube that everybody else lets go.' },
  { name: 'Haruto Tsukinoki', cc: 'jp', skill: 0.76, likes: 'snapper', line: 'Small turns, all of them perfect.' },
  { name: 'Duarte Salgueiral', cc: 'pt', skill: 0.73, likes: 'nazare', line: 'Yawns below ten metres.' },
  { name: 'Nengah Mandrayasa', cc: 'id', skill: 0.69, likes: 'teahupoo', line: 'Goes in with his hands behind his back.' },
  { name: 'Ngaire Whatarau', cc: 'nz', skill: 0.65, likes: 'jeffreys', line: 'Cutbacks you could hang on a wall.' },
  { name: 'Ximena Huarcaya', cc: 'pe', skill: 0.6, likes: 'jeffreys', line: 'Rides every wave to the very last metre.' },
  { name: 'Unai Mendizorrotz', cc: 'es', skill: 0.55, likes: 'nazare', line: 'Big board, big drop, no plan after that.' },
  { name: 'Anouar Oubihi', cc: 'ma', skill: 0.5, likes: 'snapper', line: 'Falls often, and always from high up.' },
  { name: 'Fionn Devenney', cc: 'ie', skill: 0.44, likes: 'nazare', line: 'Used to cold, wind and bad ideas.' },
  { name: 'Coumba Diattara', cc: 'sn', skill: 0.38, likes: 'jeffreys', line: 'First season on tour, in no hurry at all.' },
];
