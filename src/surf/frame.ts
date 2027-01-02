import { toLocal, type Origin } from '../shared/geo';
import type { Break } from './types';

/** Between the break frame (types.ts) and the world of the game: x east, z south, in metres. */
export class Frame {
  /** Where the line-up is. */ readonly x: number; readonly z: number;
  /** Towards the shore, and along the crest the way it peels. */ readonly nx: number; readonly nz: number; readonly ux: number; readonly uz: number;
  /** 1 for a right, -1 for a left. */ readonly hand: 1 | -1;
  /** The still sea. */ sea = 0;
  constructor(b: Pick<Break, 'lat' | 'lon' | 'bearing' | 'side'>, origin: Origin) {
    [this.x, this.z] = toLocal(origin, b.lat, b.lon);
    const a = (b.bearing * Math.PI) / 180; this.hand = b.side === 'right' ? 1 : -1;
    this.nx = Math.sin(a); this.nz = -Math.cos(a);
    // Facing the shore, a right peels to the right.
    this.ux = -this.nz * this.hand; this.uz = this.nx * this.hand;
  }
  world(u: number, n: number): [x: number, z: number] { return [this.x + u * this.ux + n * this.nx, this.z + u * this.uz + n * this.nz]; }
  local(x: number, z: number): [u: number, n: number] { const a = x - this.x, b = z - this.z; return [a * this.ux + b * this.uz, a * this.nx + b * this.nz]; }
  /** The game's yaw (0 north, clockwise) for a direction in the break frame. */
  yaw(du: number, dn: number) { return Math.atan2(du * this.ux + dn * this.nx, -(du * this.uz + dn * this.nz)); }
}
