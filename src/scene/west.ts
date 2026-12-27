import m007 from '../assets/folk/m007.webp?url';
import m023 from '../assets/folk/m023.webp?url';

// Keep even the URLs of the second cast out of the first download.
const own = import.meta.glob<string>('../assets/folk/west*.{bin,webp}', { eager: true, query: '?url', import: 'default' });
// Two scans use the same pictures as the first cast.
export const files: Record<string, string> = { ...own, '../assets/folk/west-m007.webp': m007, '../assets/folk/west-m023.webp': m023 };
/** Wax prints, lace and plain cotton. */
export const tops = [0xe8e2d2, 0xf0ece0, 0x1f5fa8, 0x2a8a5a, 0xc9462c, 0xe0a021, 0x7a2f7a, 0x1f8f96, 0xb8325a, 0xd8742a, 0x3a3f8f, 0x5f7f2a, 0x23262b, 0x8c2f2a, 0x6f9fc0];
