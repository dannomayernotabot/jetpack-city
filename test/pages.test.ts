import { describe, expect, it, vi } from 'vitest';
import { Pages } from '../src/pages';
import { readHash, WAVES, writeHash, type Place } from '../src/places';

/** A browser with nothing but its history, and a game that does what main.ts does with it. */
class Browser {
  at = 0; all: { state: unknown; hash: string }[]; said: string[] = []; surf: string | undefined; place: Place;
  pages = new Pages({ get state() { return null; }, pushState: () => {}, replaceState: () => {}, back: () => {} } as never);
  constructor(first: Place, before = 'another site') {
    this.place = { ...first, surf: undefined }; this.all = [{ state: null, hash: before }, { state: null, hash: writeHash(first) }]; this.at = 1; const b = this;
    this.pages = new Pages({ get state() { return b.all[b.at].state as never; }, pushState: (state, _, url) => { b.all.splice(++b.at, 99, { state, hash: String(url) }); }, replaceState: (state, _, url) => { b.all[b.at] = { state, hash: String(url) }; }, back: () => b.go(-1) });
  }
  /** As the browser does it: later, and only if the address is another one. */
  go(by: number) { const was = this.all[this.at].hash; this.at += by; const { hash } = this.all[this.at]; if (hash !== was && hash[0] === '#') this.coming.push(hash); }
  coming: string[] = [];
  settle() { for (const h of this.coming.splice(0)) { const p = readHash(h)!, what = this.pages.changed(p, this.spot()); this.said.push(what); if (what === 'in') this.comeIn(); if (what === 'load') { this.place = { ...p, surf: undefined }; this.surf = undefined; if (p.surf) this.embark(p.surf); } } }
  spot(): Place { return { ...this.place, surf: this.surf }; }
  embark(out: string) { this.surf = out; this.pages.out(this.spot()); }
  comeIn() { this.surf = undefined; this.pages.in(this.spot()); }
  get hash() { return this.all[this.at].hash; }
}
const { more: _, also: _2, surf: _3, ...beach } = WAVES[2], water = { ...beach, surf: 'pipeline' };

describe('back out of the water', () => {
  it('leads to the beach, and only then out of the city', () => {
    const b = new Browser(beach); b.embark('pipeline'); expect(readHash(b.hash)!.surf).toBe('pipeline'); b.go(-1); b.settle(); expect(b.said).toEqual(['in']); expect(b.surf).toBeUndefined(); expect(b.hash).toBe(writeHash(beach)); expect(b.at).toBe(1); b.go(-1); expect(b.hash).toBe('another site');
  });
  it('does the same when a link led straight out there', () => {
    const b = new Browser(water); b.embark('pipeline'); expect(b.at).toBe(2); b.go(-1); b.settle(); expect(b.said).toEqual(['in']); expect(b.hash).toBe(writeHash(beach));
  });
  it('leaves no page behind when one comes in by the button of the game, however often', () => {
    vi.useFakeTimers(); const b = new Browser(beach);
    for (let i = 0; i < 3; i++) { b.embark('here'); expect(b.at).toBe(2); b.comeIn(); expect(b.pages.leaving).toBe(true); b.settle(); expect(b.pages.leaving).toBe(false); expect(b.at).toBe(1); expect(b.hash).toBe(writeHash(beach)); }
    expect(b.said).toEqual(['stay', 'stay', 'stay']);
    // And if the browser never says that it is back, the next city is not taken for the beach.
    b.embark('here'); b.comeIn(); vi.advanceTimersByTime(15100); expect(b.pages.leaving).toBe(false); vi.useRealTimers();
  });
  it('knows its own way back also when a slow computer says so seconds later', () => {
    vi.useFakeTimers(); const b = new Browser(beach); b.embark('pipeline'); b.comeIn(); vi.advanceTimersByTime(5000); b.settle(); expect(b.said).toEqual(['stay']); expect(b.hash).toBe(writeHash(beach)); expect(b.pages.leaving).toBe(false);
    // Another city in the meantime is another city.
    b.embark('pipeline'); b.comeIn(); expect(b.pages.changed({ ...beach, lat: 47.6, lon: -122.3 }, b.spot())).toBe('load'); vi.useRealTimers();
  });
  it('does not pile up pages when the page is loaded again out there', () => {
    const b = new Browser(water); for (let i = 0; i < 4; i++) { b.surf = undefined; b.embark('pipeline'); } expect(b.at).toBe(2); expect(b.all).toHaveLength(3);
  });
  it('is a new start for everything else', () => {
    const b = new Browser(beach); b.embark('pipeline'); const go = (p: Place) => { b.all.splice(++b.at, 99, { state: null, hash: writeHash(p) }); b.coming.push(writeHash(p)); b.settle(); };
    go(WAVES[4]); expect(b.surf).toBe('nazare'); expect(b.place.name).toBe('Nazaré'); go({ name: 'Paris', cc: 'fr', lat: 48.85, lon: 2.35 }); expect(b.surf).toBeUndefined(); expect(b.said).toEqual(['load', 'load']);
    b.go(-1); b.settle(); expect(b.surf).toBe('nazare'); b.go(-1); b.settle(); expect([b.surf, b.place.name]).toEqual([undefined, 'Nazaré']); b.go(-1); b.settle(); expect(b.surf).toBe('pipeline'); b.go(-1); b.settle(); expect([b.surf, b.place.name]).toEqual([undefined, 'Pipeline']); expect(b.at).toBe(1);
  });
});
