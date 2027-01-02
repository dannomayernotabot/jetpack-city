// Whose key it is: that of the card which lies over the water, or that of the game below it. A browser repeats a key that is held, and says that it was
// let go long after a card has come or gone. Whoever was told that a key went down has to hear that it came up, and nobody else may.

/** These are pressed, not held: what a browser says again is no news for the game. */ const ONCE = new Set(['Space', 'Enter', 'KeyR']);

export class Keys {
  /** Went down for a card, and is not up again yet. */ private readonly mine = new Set<string>();
  /** A key goes down, or is repeated. card: one is open, and this is a key that it uses. What to do with it: 'card' takes it, 'game' gets it, 'nobody' may hear of it. */
  down(code: string, repeat: boolean, card: boolean): 'card' | 'game' | 'nobody' {
    // Still held from the wave before, or from the card that it has just closed.
    if (repeat && this.mine.has(code) !== card) return 'nobody';
    if (repeat && !card && ONCE.has(code)) return 'nobody';
    if (card) this.mine.add(code); else this.mine.delete(code);
    return card ? 'card' : 'game';
  }
  /** It came up. True if it was the card's, so that the game must not hear of it. */
  up(code: string) { return this.mine.delete(code); }
}
