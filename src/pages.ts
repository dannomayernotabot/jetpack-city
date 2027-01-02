import { writeHash, type Place } from './places';
import { distance } from './shared/geo';

/** The water is a page of its own in the browser's history, on top of the one of the beach. So "back", which on a phone is the way out of everything, leads to the beach and not out of the city. */
export class Pages {
  /** On the way back to the page of the beach, and nobody may write into the address until it is there. */ leaving = false;
  private wait?: ReturnType<typeof setTimeout>;
  constructor(private h: Pick<History, 'state' | 'pushState' | 'replaceState' | 'back'>) {}
  /** Out on the water. at: where the bike waits, with what the address says about the waves. */
  out(at: Place) {
    // Loaded again out here, or come back to by the browser: then the beach is below already.
    if (this.h.state?.surf) { this.h.replaceState(this.h.state, '', writeHash(at)); return; }
    this.h.replaceState(null, '', writeHash({ ...at, surf: undefined })); this.h.pushState({ surf: true }, '', writeHash(at));
  }
  /** Back on the beach. */
  in(at: Place) {
    if (!this.h.state?.surf) { this.h.replaceState(null, '', writeHash(at)); return; }
    // It takes the browser a moment, and then it says so: see changed. If it never does, all goes on without.
    // On a slow computer the first picture of the beach comes before that, and may take seconds.
    this.leaving = true; clearTimeout(this.wait); this.wait = setTimeout(() => { this.leaving = false; }, 15000); this.h.back();
  }
  /** The address is another one. at: where the rider is now. in: that means out of the water; stay: nothing is to be done about it. */
  changed(to: Place, at: Place): 'load' | 'in' | 'stay' {
    const { leaving } = this; this.leaving = false; if (to.surf) return 'load';
    if (leaving && distance(at, to) < 500) { this.h.replaceState(null, '', writeHash(at)); return 'stay'; }
    return at.surf && distance(at, to) < 2 ? 'in' : 'load';
  }
}
