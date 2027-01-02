import type { Deed, TrickKind } from './types';

// Which hint comes next. It goes by what somebody has done, not by the number of waves: whoever has never turned must not hear about jumping.

/** low: down for speed; high: up to the lip; tube; air; out: over the back before the end. */
export type Lesson = 'low' | 'high' | 'tube' | 'air' | 'out';
const OF: Partial<Record<TrickKind, Lesson>> = { bottom: 'low', carve: 'high', snap: 'high', lip: 'high', cutback: 'high', roundhouse: 'high', floater: 'high', tube: 'tube', air: 'air', kickout: 'out' };
/** A hop of a hand's breadth is no jump, and a splash on the head no tube. */
const ENOUGH: Partial<Record<TrickKind, number>> = { tube: 1, air: 0.35 };
/** Twice, and one can do it. After so many waves without it one hears of it again. Who has heard it so often does not want to. */
const LEARNT = 2, FORGOTTEN = 3, TIRED = 5;

export class Coach {
  private done = new Map<Lesson, number>(); private rest = new Map<Lesson, number>(); private vain = new Map<Lesson, number>(); private said = new Set<Lesson>(); private now = new Set<Lesson>();
  /** knows: what was learnt on another day. */
  constructor(knows: readonly Lesson[] = []) { for (const l of knows) this.done.set(l, LEARNT); }
  did(d: Deed) { const l = OF[d.kind]; if (l && d.amount >= (ENOUGH[d.kind] ?? 0)) { this.done.set(l, (this.done.get(l) ?? 0) + 1); this.now.add(l); } }
  /** Whether that is still to be learnt. */
  needs(l: Lesson) { const n = this.done.get(l) ?? 0; return n < LEARNT && (!n || (this.rest.get(l) ?? 0) >= FORGOTTEN) && (this.vain.get(l) ?? 0) < TIRED; }
  /** The same, and now it is said. */
  says(l: Lesson) { const so = this.needs(l); if (so) this.said.add(l); return so; }
  /** The wave is over. */
  over() {
    for (const l of this.done.keys()) this.rest.set(l, this.now.has(l) ? 0 : (this.rest.get(l) ?? 0) + 1);
    for (const l of this.said) if (!this.now.has(l)) this.vain.set(l, (this.vain.get(l) ?? 0) + 1);
    this.said.clear(); this.now.clear();
  }
}
