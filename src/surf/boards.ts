import type { Board, BoardId } from './types';

// Five boards, each of them the best one somewhere and a nuisance somewhere else. Numbers as in types.ts: 0.5 is ordinary.
//   shortboard  turns and jumps better than any other, but is slow to paddle and skips on a big face: Snapper Rocks, small days at Pipeline
//   fish        runs by itself where the wave is soft, and slides out where it is hollow: Snapper Rocks, the flat parts of Jeffreys Bay
//   longboard   catches everything early and hardly turns: learning, and slow days
//   stepup      holds a steep wall and still turns: Jeffreys Bay when it is big, Pipeline, Teahupoʻo
//   gun         for getting down a giant alive, and for nothing else: Nazaré
// Stars: 25 can be won, 5 at each break. The gun is within reach before Nazaré, where the tour ends.

export const BOARDS: readonly Board[] = [
  {
    id: 'shortboard', name: 'Shortboard', about: 'Turns on a coin and loves the air. You have to work for your speed.',
    long: 1.83, wide: 0.48, speed: 0.52, turn: 0.78, air: 0.8, hold: 0.48, paddle: 0.35, stars: 0, colours: [0xf4f1e8, 0xe8502f, 0x17324d],
  },
  {
    id: 'fish', name: 'Fish', about: 'Short, wide and quick, even where the wave goes soft. Slips out if it gets steep.',
    long: 1.68, wide: 0.54, speed: 0.68, turn: 0.62, air: 0.6, hold: 0.25, paddle: 0.58, stars: 3, colours: [0xf3c33c, 0x1f8a8c, 0xfbf6e6],
  },
  {
    id: 'longboard', name: 'Longboard', about: 'In before everybody else, and in no hurry after that. Turns when it feels like it.',
    long: 2.8, wide: 0.57, speed: 0.45, turn: 0.22, air: 0.08, hold: 0.55, paddle: 0.95, stars: 6, colours: [0xf1e2bf, 0x9c3b2c, 0x2f5d50],
  },
  {
    id: 'stepup', name: 'Step-up', about: 'A little longer, with a pin for a tail. Holds on where others let go, deep in the tube.',
    long: 2.03, wide: 0.48, speed: 0.66, turn: 0.55, air: 0.45, hold: 0.8, paddle: 0.52, stars: 10, colours: [0xeef4f5, 0x1d4f91, 0xf08a24],
  },
  {
    id: 'gun', name: 'Gun', about: 'Long, narrow, heavy and fast. Made for one thing: getting down a giant.',
    long: 2.9, wide: 0.51, speed: 0.95, turn: 0.28, air: 0.15, hold: 0.95, paddle: 0.78, stars: 14, colours: [0xd8342b, 0xfaf3e1, 0x15181d],
  },
];

const byId = new Map(BOARDS.map((b) => [b.id, b]));
export const boardOf = (id: BoardId): Board => byId.get(id)!;
