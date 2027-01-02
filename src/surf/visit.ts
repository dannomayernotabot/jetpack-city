import { toLocal, type Origin } from '../shared/geo';
import { findBreak, type Shore } from './anywhere';
import { BREAKS } from './breaks';
import { type Host, Session } from './session';
import type { Break } from './types';

// From an address or a beach to the water in front of it. `out` is what the address says: the id of one of the five breaks, or 'here' for whatever
// breaks in front of the bike. It comes out of a link, so anything else may be in it as well: then there are no waves, and nobody is the worse for it.

/** Where somebody is who would like to go out. */
export interface Here { world: Shore & { region: { cc: string; sea: [number, number] } }; at: { x: number; z: number }; name: string }

/** From so far along the beach one still goes out to the famous wave, and not to one that is made up for the next best sandbank. */
const SAME = 700;
const known = (out: string) => BREAKS.find((b) => b.id === out);

/** Where the bike stands for what an address asks for. Null for 'here', which is wherever the address says itself, and for nonsense. */
export function shoreOf(out: string): { name: string; lat: number; lon: number; cc: string; look: number; exact: true } | null {
  const b = known(out); return b ? { ...b.beach, name: b.name, cc: b.cc, exact: true } : null;
}
/** What breaks there. */
export function breakAt(out: string, { world, at, name }: Here, origin: Origin): Break | null {
  if (out !== 'here') return known(out) ?? null;
  const off = (b: Break) => { const [x, z] = toLocal(origin, b.beach.lat, b.beach.lon); return Math.hypot(x - at.x, z - at.z); };
  return BREAKS.find((b) => off(b) < SAME) ?? findBreak(at, world, origin, { cc: world.region.cc, sea: world.region.sea, name });
}
/** Opens a visit: board, water and screen, with the surfer in the line-up. Null if there are no waves. */
export async function visit(host: Host, out: string, here: Here): Promise<Session | null> {
  const b = breakAt(out, here, host.origin); if (!b) return null;
  const s = await Session.open(host, b); s.out = known(b.id) ? b.id : 'here'; return s;
}
