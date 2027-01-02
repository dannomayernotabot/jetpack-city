// What the parts of the surfing have agreed on. Nothing here draws or needs a browser.
//
// The break frame: u runs along the crest the way the wave peels, n towards the shore, y up from the still sea, all in metres.
// A left is a right seen in a mirror. Everything is worked out as a right; frame.ts turns it over once, on the way to the world.
// On the wave s says where on its skin one is: -1 far out on the flats in front, 0 in the trough, 1 on the crest, 2 down its back.
// The water under the lip that has been thrown is not part of s: see Wave.lip.

export type BreakId = 'pipeline' | 'teahupoo' | 'jeffreys' | 'snapper' | 'nazare';
/** What a stretch of the wave is good for. fat: slow and soft; wall: for turns; barrel: it throws a roof; ramp: a lip to jump from; closeout: all of it comes down at once, the end. */
export type SectionKind = 'fat' | 'wall' | 'barrel' | 'ramp' | 'closeout';
export interface Section { kind: SectionKind; /** Metres along the crest. */ from: number; to: number; /** What people there call it. */ name?: string }

export interface WaveShape {
  /** From the trough to the crest at the take-off, in metres. */ height: number;
  /** How much a set can differ from that, as a share. */ vary: number;
  /** 0 a soft roller, 1 a wall that stands upright. */ steep: number;
  /** 0 it only crumbles, 1 it throws a tube as wide as it is high. */ hollow: number;
  /** How fast the break runs along the crest, in metres a second, in a wall section. */ peel: number;
  /** How fast all of it comes towards the shore. Slower than a real one, or the beach would be there at once. */ drift: number;
  /** How fast the water runs up the face. */ flow: number;
  /** Metres one can ride from the take-off to the end. */ length: number;
  /** How likely each kind of section is, in any unit. The last one is always a closeout. */ mix: Record<Exclude<SectionKind, 'closeout'>, number>;
  /** Pulled in by a jet ski, since nobody can paddle that fast. */ tow?: boolean;
}

export interface Break {
  /** A wave that was made up from the map of some other beach has an id that is none of the five: see isAnywhere and like in anywhere.ts. */ id: BreakId; name: string; /** Island, region or country for the menu. */ where: string; cc: string;
  /** Where one sits and waits for a wave. */ lat: number; lon: number;
  /** Compass bearing in which the waves travel, towards the shore. */ bearing: number; side: 'left' | 'right';
  /** Where the bike stands on the beach, with a look at the wave. */ beach: { lat: number; lon: number; look: number };
  /** One or two lines for the menu. */ about: string;
  wave: WaveShape;
  /** Colour of deep water, of the thin lip with the sun behind it, and of the foam's shade, as 0xrrggbb. */ colours: { deep: number; lip: number; foam: number };
  /** How dangerous it is, 1 to 5. */ danger: number;
  /** Warm water needs no wetsuit. */ warm: boolean;
  /** What the contest there is called: a name of our own. */ contest: string;
}

/** A point on the skin of the wave. */
export interface Spot {
  n: number; y: number;
  /** Normal, out of the water, in u, n, y. */ nu: number; nn: number; ny: number;
  /** Along the skin towards the crest, in n and y; length 1. */ tn: number; ty: number;
}
/** What the wave does above one place of the crest. */
export interface Cut {
  /** From trough to crest, now. */ height: number;
  /** 0 a green shoulder; up to 1 the lip stands up and is thrown; 1 to 2 a tube, open; 2 to 3 it falls in; 3 only foam. */ stage: number;
  /** Metres of skin from the trough, s = 0, to the crest, s = 1. */ span: number;
  /** Half the width and height of the hollow, 0 without a tube. */ tube: number;
}
/** One wave, from a swell on the horizon to foam. Made by wave.ts. All of it is a pure function of shape, seed and time. */
export interface Wave {
  readonly shape: WaveShape; readonly seed: number; readonly height: number; readonly sections: readonly Section[];
  /** Seconds since it has come into view. */ time: number;
  /** Where the lip comes down right now: behind it (smaller u) the tube and then foam, ahead of it the open face. */ peel: number;
  /** Metres towards the shore that the trough has come. */ n: number;
  /** Nothing is left to ride. */ over: boolean;
  step(dt: number): void;
  cut(u: number, out?: Cut): Cut;
  /** The skin at u and s, n counted from the trough line of the wave, which is Wave.n. */
  at(u: number, s: number, out?: Spot): Spot;
  /** The sheet of water the crest has thrown, k from 0 at the crest to 1 at its tip. Null where none is. */
  lip(u: number, k: number, out?: Spot): Spot | null;
  section(u: number): Section;
  /** Where on the skin, seen from above, the place is that lies n metres from the trough line; below -1 or above 2 it is flat sea. */ find(u: number, n: number): number;
  /** Seconds until the lip falls at u, below zero if it already has. */ until(u: number): number;
}

/** What the player wants, already free of keys and fingers, and as on a right: session.ts turns steer over for a left. */
export interface Controls {
  /** Above zero it turns from the line up the face to the lip, below zero down to the trough; -1 to 1. */ steer: number; /** Paddle; standing: pump for speed. */ go: number; /** Hang back towards the tube; in the air: tuck in. */ stall: number;
  /** Held down: crouch and load. */ load: boolean; /** Let go just now: jump, or stand up. */ pop: boolean;
  /** Hold the rail; on the wave: let the tail slide. */ grab: boolean;
}

export type Mode = 'wait' | 'paddle' | 'popup' | 'ride' | 'air' | 'fall' | 'out';
export type Grab = 'none' | 'indy' | 'mute' | 'method' | 'stalefish';
/** The surfer. ride.ts moves it, everybody else only looks. */
export interface Surfer {
  mode: Mode; /** Seconds in this mode. */ since: number;
  /** Place in the break frame, n from the still line-up, not from the wave. */ u: number; n: number; y: number; s: number;
  /** Speed along the crest, up the face, and over the water in all. */ vu: number; vs: number; speed: number;
  /** Where the nose points on the skin: 0 down the line, above zero up the face, pi/2 straight at the lip, below zero towards the trough. */ heading: number;
  /** How fast it turns, radians a second. */ rate: number;
  /** Lean into the turn, above zero for a turn with heading going up; -1 to 1. */ lean: number;
  /** How deep behind the curtain, 0 outside, 1 as deep as one can be and still come out. */ tube: number;
  /** Seconds in the tube so far. */ tubed: number;
  /** In the air: metres above the skin, turned how far since take-off, tipped over how far, which hold. */ high: number; spin: number; flip: number; grab: Grab;
  /** 0 standing tall, 1 as low as it goes. */ crouch: number;
  /** Water thrown by the rail, 0 to 1, and to which side. */ spray: number; side: number;
  /** The tail has let go, 0 to 1. */ slide: number;
  /** How good it runs, 0 to 1: fills with tricks, empties with a fall. */ flow: number;
  /** The jetpack: how hard it pushes now, and how much fuel there is, 0 to 1. Undefined where nobody wears one. */ jet?: number; fuel?: number;
  /** Where the weight is on the board: -1 on the tail, 1 on the nose. */ foot?: number;
  /** Out of balance, and to which side: 0 not at all, -1 or 1 is a fall. */ wobble?: number;
  /** What was done wrong, for the same words: see MASTERY in ride.ts. */ slip?: string; /** Why it ended, for the words on the screen. */ end?: 'kickout' | 'wipeout' | 'clipped' | 'closeout' | 'landing' | 'missed';
}

export type TrickKind = 'drop' | 'bottom' | 'carve' | 'snap' | 'lip' | 'cutback' | 'roundhouse' | 'floater' | 'slide' | 'tube' | 'air' | 'kickout';
/** Something the surfer has just finished. ride.ts reports it, score.ts values it. Shares from 0 to 1. */
export interface Deed {
  kind: TrickKind; /** Seconds since the start of the ride. */ at: number;
  /** Speed at its height against the best this board can do. */ speed: number;
  /** How tight or how far: degrees turned for turns, seconds for tubes and floaters, metres high for airs. */ amount: number;
  /** How close to the steepest part, next to the falling lip. */ critical: number;
  /** How clean the end of it was. */ clean: number;
  /** Airs only: degrees turned, flips, the hold and how long it was held. */ spin?: number; flips?: number; grab?: Grab; held?: number; /** The share of it that the jetpack did. */ jet?: number; /** Drops only: how much more the place asked of one than the usual one. */ deep?: number;
  /** The section it was done in. */ section: SectionKind;
}
/** What it was worth. */
export interface Marked { deed: Deed; name: string; /** With everything. */ points: number; /** What it was multiplied by. */ times: number; /** Good enough to shout about, 0 to 3. */ wow: number }
export interface Ridden {
  /** From 0 to 10, in hundredths, as judges give it. */ score: number; judges: number[];
  /** All points. */ points: number; best: Marked | null; tricks: Marked[]; longest: number; /** Seconds in tubes. */ tubed: number; /** Seconds on the wave. */ time: number; fell: boolean; /** Metres along the crest. */ far: number; top: number; highest: number;
}

export type BoardId = 'shortboard' | 'fish' | 'longboard' | 'stepup' | 'gun';
export interface Board {
  id: BoardId; name: string; about: string; /** Metres. */ long: number; wide: number;
  /** 0 to 1 each, 0.5 is ordinary. */ speed: number; turn: number; air: number; hold: number; paddle: number;
  /** Stars it takes to get it. */ stars: number; colours: [number, number, number];
}

/** Everything the camera, the figure, the water and the sound need to know about one moment. */
export interface Moment { surfer: Surfer; wave: Wave | null; /** The waves behind it. */ next: readonly Wave[]; break: Break; board: Board; dt: number; /** Seconds, never stands still. */ time: number; /** People who asked for less motion. */ calm: boolean }

// What the game tells the screen. session.ts fills these in, hud.ts only shows them.

export interface Standing { name: string; cc: string; you: boolean; /** The two that count, best first. */ best: number[]; waves: number; total: number; /** The score this one needs to go through, 0 if already there, null if no single wave is enough. */ need: number | null }
export interface HeatView { /** 'Round 1', 'Semi-final', 'Final'. */ round: string; /** Seconds. */ left: number; /** Waves you may still take. */ waves: number; standings: Standing[]; /** How many go on. */ through: number; over: boolean }
export interface GoalView { id: string; text: string; done: boolean; /** The best so far, such as '2.1 s'. */ best?: string }
export interface BoardView extends Board { open: boolean; chosen: boolean }
export interface TourRow { name: string; cc: string; you: boolean; points: number; /** The place in each of the five contests, null where it has not been held. */ places: (number | null)[] }
export interface TourView { season: number; /** The next contest, 0 to 4, 5 when the season is over. */ stop: number; rows: TourRow[]; titles: number }
export interface MenuView { break: Break; /** Such as '3 m, clean'. */ today: string; goals: GoalView[]; stars: number; allStars: number; boards: BoardView[]; best: { score: number; tube: number; air: number }; tour: TourView; /** This contest is the next one of the tour. */ counts: boolean; /** Never surfed before: show how it is done first. */ fresh: boolean }
/** One picture of the HUD while in the water. */
export interface LiveView {
  mode: Mode; points: number; times: number; /** 0 to 1. */ flow: number; /** Kilometres an hour. */ speed: number; /** Seconds in the tube, 0 outside. */ tube: number;
  /** The tricks that are linked right now, oldest first. */ chain: string[]; /** 0 to 1, how long the chain still holds. */ hold: number;
  /** The wave ahead, for the strip along the bottom: metres from the surfer, what it is, and where the falling lip is. */ ahead: { kind: SectionKind; from: number; to: number }[]; peel: number;
  /** Take-off: -1 to 1, 0 is the moment to stand up; null when there is none. */ drop: number | null;
  /** In the air: degrees and height. */ air: { spin: number; high: number; grab: Grab } | null;
  /** What to press now, for those who are new. */ hint: string | null;
}
export interface Podium { place: number; of: number; prize: number; /** Into the next round, out, or the contest is won. */ outcome: 'through' | 'out' | 'won'; standings: Standing[]; /** Anything new: stars, boards, ranking. */ news: string[]; tour?: TourView; /** Instead of 'You won the contest': who has won, among friends. */ title?: string }
