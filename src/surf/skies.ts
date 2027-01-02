import type { Light } from '../scene/sky';
import type { Break } from './types';

// The light in which one surfs. Each of the four is made for the break: a wave looks best with the sun ahead of the surfer and a little out to sea, where it shines
// through the thin lip, puts sparks on the flats in front, and still leaves the face in the light of the sky. So the sun stands where that is, whatever the map says.

export type SkyId = 'day' | 'sunset' | 'night' | 'storm';
export interface SurfSky {
  id: SkyId; /** For the menu. */ name: string;
  light(b: Break): Light;
  /** For Water.glow: at night whatever is stirred shines. */ glow: number;
  /** For Water.glassy: 1 is no wind at all, 0 a light breeze, below that it blows, down to -1. */ glassy: number;
}

/** A bearing as one sees it on the wave: 0 is down the line, 90 out to sea, 180 behind the surfer, 270 to the beach. */
export function bearingOf(b: Pick<Break, 'bearing' | 'side'>, way: number) { return (((b.bearing + (b.side === 'right' ? 1 : -1) * (90 + way)) % 360) + 360) % 360; }
/** Sky.set turns the sun of Seattle for other towns. This is the bearing it makes the wanted one of. */
export function asInSeattle(bearing: number, lat: number) { const turned = ((((lat < 0 ? 180 - bearing : bearing) - 270 + 180) % 360) + 360) % 360 - 180; return 270 + turned / Math.max(Math.min(1, Math.abs(lat) / 38), 1e-3); }

const sky = (id: SkyId, name: string, glow: number, glassy: number, way: number, high: number, l: Omit<Light, 'name' | 'sun'>): SurfSky => ({ id, name, glow, glassy, light: (b) => ({ ...l, name, sun: [high, asInSeattle(bearingOf(b, way), b.lat)] }) });

export const SKIES: readonly SurfSky[] = [
  sky('day', 'Morning glass', 0, 0.45, 25, 31, { sunColour: 0xfaf6f0, sunPower: 14, soft: 0.009, top: 0x2a6fc4, low: 0xc0d6ea, give: 1.35, ground: 0x857e70, air: 1 / 400000, night: 0, wet: 0, exposure: 0.82,
    sky: { rise: 31, sky: 14, haze: 0.2, pale: 0, cover: 0.27, thick: 750, dense: 0.013, soft: 0.2, cirrus: 0.14, glow: 1.35, town: 0 } }),
  sky('sunset', 'Golden hour', 0, 0.8, 12, 6, { sunColour: 0xff9d55, sunPower: 11, soft: 0.012, top: 0x5078c4, low: 0xe6b49a, give: 1.6, ground: 0x80705e, air: 1 / 16000, night: 0, wet: 0, exposure: 1.0,
    sky: { rise: 4, sky: 14, haze: 1.1, pale: 0, cover: 0.3, thick: 800, dense: 0.016, soft: 0.25, cirrus: 0.9, glow: 0.8, town: 0 } }),
  sky('night', 'Glowing night', 1, 0.6, 0, 17, { sunColour: 0xaec4ee, sunPower: 0.26, soft: 0.02, top: 0x0c1430, low: 0x1e2c4c, give: 2.5, flat: [1.1, 1.15, 1.2], ground: 0x2c2f38, air: 1 / 16000, night: 1, wet: 0.2, exposure: 1.6,
    sky: { rise: 24, sky: 0.2, haze: 0.7, pale: 0, cover: 0.26, thick: 700, dense: 0.014, soft: 0.25, cirrus: 0.35, glow: 1, town: 0.02 } }),
  // The sun finds a hole in the clouds out at sea; everything else is their shadow.
  sky('storm', 'Storm swell', 0, -0.7, 65, 26, { sunColour: 0xeaf0f4, sunPower: 2.8, soft: 0.02, top: 0x5c6874, low: 0x98a4ac, give: 1.45, ground: 0x5d6063, air: 1 / 4500, night: 0, wet: 1, exposure: 1.0,
    sky: { rise: 26, sky: 8, haze: 0.55, pale: 0.05, cover: 0.56, thick: 2300, dense: 0.03, soft: 0.28, cirrus: 0, glow: 0.45, town: 0 } }),
];
export const skyOf = (id: SkyId): SurfSky => SKIES.find((s) => s.id === id)!;
