import { clamp, hash } from '../shared/geo';
import { BREAKS } from './breaks';
import css from './hud.css?inline';
import { clock, count, DANGERS, factor, GRABS, headline, keyed, linked, LOOKS, many, marks, needs, nextStop, nth, outline, placed, said, stands, strip, struck, towards } from './hudwords';
import { Keys } from './keys';
import type { BoardId, BoardView, Break, BreakId, HeatView, LiveView, Marked, MenuView, Podium, Ridden, SectionKind, TourView } from './types';

// Everything that is written over the water: the card in the line-up, what runs along while riding, the heat, what the judges say, and who won.
// It only shows what it is told. The points may shout, but the middle of the picture belongs to the surfer.

export interface HudActions { free(): void; contest(): void; board(id: BoardId): void; /** Back to the beach. */ leave(): void; /** After a wave or a podium. */ on(): void; menu(): void; /** To another stop of the tour. Left out where nothing leads there. */ go?(id: BreakId): void }

type Inside = Node | string | null | false;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inside: Inside[]): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside.filter((i) => i !== null && i !== false)); return e; };
/** A drawing of our own. Only fixed text goes in here, never anything from a map. */
const draw = (inside: string, box = '0 0 20 20', cls = '') => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="${box}" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${inside}</svg>`; return t.content.firstElementChild as SVGSVGElement; };
const icon = (name: string) => draw(`<use href="#i-${name}"/>`);
const attr = <T extends Element>(e: T, about: Record<string, string>) => { for (const k in about) e.setAttribute(k, about[k]); return e; };
/** [Space] in a text becomes a key. */
const keys = (text: string) => keyed(text).map((p) => (p.key ? el('kbd', '', p.words) : p.words));
const button = (cls: string, press: () => void, ...inside: Inside[]) => { const b = el('button', cls, ...inside); b.type = 'button'; b.onclick = press; return b; };

const WAVE = '<path d="M2.500 15.500c3.500 0 3-9.500 9-10.500 3.600-.600 6 1.800 6 4.300 0 2-1.500 3.200-3 3.200s-2.600-1-2.600-2.300c0-1 .700-1.700 1.500-1.700M2.500 15.500h15"/>';
const CUP = '<path d="M6.250 3.500h7.500V8a3.750 3.750 0 0 1-7.500 0ZM6.250 5H3.750v1a2.750 2.750 0 0 0 2.750 2.750M13.750 5h2.500v1a2.750 2.750 0 0 1-2.750 2.750M10 11.750v2.750M7 16.500h6M8 16.500c0-1.200.800-2 2-2s2 .800 2 2"/>';
const STAR = '<path d="m10 2.800 2.200 4.650 5.100.680-3.740 3.540.93 5.060L10 14.300l-4.490 2.430.93-5.060L2.700 8.130l5.100-.680Z"/>';
/** The same five signs as on the strip, in a box of 14. */
const SIGNS: Record<SectionKind, string> = {
  fat: 'M1 9.500c2 0 2.200-3 4.300-3s2.400 3 4.400 3c1.600 0 2-1.200 3.300-1.200', wall: 'M1.500 10.500C5 10.500 4.800 3.500 7.500 3.500S10 8.500 12.800 8.500', barrel: 'M1.500 12C1.500 5.500 4.600 2 8.300 2c2.700 0 4.400 1.800 4.400 4.100 0 1.900-1.300 3.200-2.900 3.200S7.300 8.200 7.300 7',
  ramp: 'M7 12V2.500M3 6.300l4-4 4 4', closeout: 'M3 3l8 8M11 3l-8 8',
};
/** How one surfs, in four pictures: paddle, stand up, turn, jump. */
const SEA = '<path class="sky" d="M0 0h132v76H0Z"/>';
const LESSONS = [
  `${SEA}<path class="face" d="M0 76V52c20-2 30-26 58-26 26 0 34 28 74 28v22Z"/><g class="line"><path d="M62 24.500l25 11.500"/><path d="m66 20.500 9 4.500 7-1M66 20.500l-5-3"/><circle cx="85" cy="23" r="2.800"/><path class="warm" d="M97 30l13 7m-8 .500 8.500-.300-4-7.500"/></g>`,
  `${SEA}<path class="face" d="M0 76V66h132v10Z"/><g class="line"><path class="dim" d="M31 58a37 37 0 0 1 70 0"/><path class="good" d="M53.500 35.600a37 37 0 0 1 25 0"/><path class="warm thick" d="M66 60 71 31"/><circle class="warm" cx="66" cy="60" r="2.500"/></g>`,
  `${SEA}<path class="face" d="M0 76V20c40-6 84 0 132 14v42Z"/><g class="line"><path class="warm" d="M10 34c14 0 12 28 28 28s14-32 30-32 14 30 28 30 12-15 24-17m-7-4.500 8 4-4.500 7.500"/></g>`,
  `${SEA}<path class="face" d="M0 76V44c12-9 26-10 38-5 22 9 42 27 94 28v9Z"/><g class="line"><path class="foam" d="M16 66c14-2 12-18 26-25"/><path class="warm dots" d="M46 36C58 17 84 14 104 44"/><path d="M66 29.500l25-3.500M75 28l2.500-8 6.500 1.500 2 5M77.500 20l3.500-7.500M79 15.500l-7-1.500M79.500 15.500l7 2.500"/><circle cx="82.500" cy="9.500" r="2.800"/></g>`,
];

/** How far from the right moment it still counts, and how far it is perfect, on a scale of -1 to 1. */
const ZONE = { good: 0.3, best: 0.1 };
/** So many lines of tricks the card of the judges shows at first. */
const FEW = 5;
/** Degrees the needle swings to either side. */
const SWING = 66;

export class Hud {
  /** The round buttons for thumbs. Each carries data-surf; session.ts listens to them. */ readonly pad: HTMLElement;
  private stops = BREAKS.map((b) => b.name);
  /** Which way the strip runs. Comes with the menu. */ side: Break['side'] = 'right';
  /** Metres of wave ahead that the strip shows. Comes with the menu, too: about five seconds. */ reach = 60;
  private zone = { ...ZONE };

  private box = el('div', 'surf');
  private water = el('div', 'water');
  private veil = el('div', 'veil');
  /** What is on the veil. */ private card: 'lobby' | 'scored' | 'podium' | null = null;
  private toast = el('p', 'toast'); private told = attr(el('p', 'unseen'), { role: 'status' });
  private calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** A phone held upright has room for one thing at a time. The same line as in hud.css. */ private upright = matchMedia('(max-width: 720px) and (min-height: 481px)');
  private turned = () => { if (this.menued) this.menu(this.menued); };
  private before: HTMLElement | null = null;
  private keys = new Keys();
  private opened = 0; private hush = 0; private timers = new Set<number>();

  // While riding.
  private seen: Record<string, number | string | boolean> = {};
  private then = 0; private shown = 0;
  private points = el('b'); private times = el('b'); private ring: SVGCircleElement; private tally: HTMLElement;
  private chain = el('p', 'chain'); private holds = el('i'); private chained = el('div', 'chained');
  private slot = el('div', 'slot'); private tube: HTMLElement; private tubed = el('b', '', '0.0'); private air: HTMLElement; private spun = el('b'); private height = el('span'); private hand = el('em');
  private speed = el('b', '', '0'); private hint = el('p', 'hint'); private gauge: HTMLElement; private needle: SVGElement;
  private sheet = el('canvas', 'strip'); private brush = this.sheet.getContext('2d')!; private size = { w: 0, h: 0, dpr: 0 }; private fit: ResizeObserver; private signs: Record<SectionKind, Path2D> | null = null;

  // The heat.
  private heatbox = el('section', 'heat'); private time = el('b', 'clock'); private round = el('span'); private left = el('span', 'left'); private rows = el('ol'); private need = el('p', 'need'); private rank = el('span', 'rank');
  private riders = new Map<string, HTMLElement>(); private after: HTMLElement | null = null;

  // The card in the line-up.
  private menued: MenuView | null = null; private tab: 'here' | 'boards' | 'tour' | 'how' = 'here'; private peek: BoardId | null = null;
  private confetti = 0; private counting = 0;

  constructor(root: HTMLElement, private act: HudActions, private phone: boolean) {
    if (!document.getElementById('surf-style')) { const s = el('style', '', css); s.id = 'surf-style'; document.head.append(s); }
    this.box.classList.toggle('thumbs', phone);
    // The count: the ring fills with the flow, the figure in it multiplies what comes next.
    const dial = draw('<circle class="bed" cx="26" cy="26" r="22"/><circle class="flow" cx="26" cy="26" r="22" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/>', '0 0 52 52');
    this.ring = dial.querySelector<SVGCircleElement>('.flow')!;
    this.tally = el('div', 'tally', el('span', 'dial', dial, this.times, el('small', '', 'Flow')), el('span', 'points', this.points));
    this.chained.append(this.chain, el('span', 'hold', this.holds));
    this.tube = el('p', 'tube', el('span', '', this.tubed, el('i', '', 's')), el('small', '', 'In the tube')); this.air = el('p', 'up', this.spun, el('span', '', this.height, this.hand));
    this.slot.append(this.tube, this.air);
    const a = (d: number, r: number) => { const t = ((d * SWING - 90) * Math.PI) / 180; return `${(100 + Math.cos(t) * r).toFixed(1)} ${(96 + Math.sin(t) * r).toFixed(1)}`; }, arc = (by: number) => `M${a(-by, 80)}A80 80 0 0 1 ${a(by, 80)}`;
    const swing = draw(`<path class="bed" d="${arc(1)}"/><path class="good" d="${arc(ZONE.good)}"/><path class="best" d="${arc(ZONE.best)}"/><g class="needle"><path d="M100 46V12"/><path class="tip" d="m100 1 7 14h-14Z"/></g>`, '14 0 172 72');
    this.needle = swing.querySelector<SVGElement>('.needle')!;
    this.gauge = el('div', 'gauge', swing, el('p', '', el('kbd', '', phone ? 'Jump' : 'Space'), el('b', '', 'Stand up')));
    const out = button('out', () => act.menu(), icon('left'), el('span', '', 'Menu')); out.setAttribute('aria-label', 'Back to the menu');
    // A click must not leave the keyboard there, or the space bar would press the button again.
    out.onmousedown = (e) => e.preventDefault();
    this.heatbox.append(el('header', '', this.time, this.rank, this.round, this.left), this.rows, this.need); this.heatbox.setAttribute('aria-label', 'Heat'); this.heatbox.hidden = true;
    const hold = (what: string, name: string, sign: string) => { const b = el('button', what, draw(sign), el('span', '', name)); b.type = 'button'; b.dataset.surf = what; b.onmousedown = (e) => e.preventDefault(); return b; };
    this.pad = el('div', 'pad', hold('grab', 'Grab', '<path d="M4 13.500c4 2.500 8 2.500 12 0M7 10V6.500a1.250 1.250 0 0 1 2.500 0M9.500 9V5.250a1.250 1.250 0 0 1 2.500 0V9m0-2a1.250 1.250 0 0 1 2.500 0v3"/>'), hold('stall', 'Stall', '<path d="M15.500 5.500v9M12 6l-6.500 4L12 14Z"/>'), hold('jump', 'Jump', '<path d="M10 15.500V5M5.500 9.250 10 4.750l4.500 4.500"/>'));
    this.pad.hidden = true;
    this.water.append(el('div', 'shade'), el('div', 'top', this.tally, this.chained, this.slot), this.sheet, el('p', 'fast', this.speed, el('span', '', 'km/h')), el('div', 'low', this.hint, this.gauge), this.heatbox, out, this.pad);
    attr(this.sheet, { 'aria-hidden': 'true' }); this.water.hidden = this.veil.hidden = this.toast.hidden = true;
    this.box.append(this.water, this.veil, this.toast, this.told); root.append(this.box);
    this.fit = new ResizeObserver(() => this.measure()); this.fit.observe(this.sheet);
    for (const e of [this.tube, this.air, this.gauge, this.hint, this.sheet, this.chained]) e.hidden = true;
    // Ahead of the game's own listeners, as the arrows and the space bar mean something else there.
    addEventListener('keydown', this.down, true); addEventListener('keyup', this.up, true); this.upright.addEventListener('change', this.turned);
    document.body.classList.add('surfing');
  }

  get open() { return this.card !== null; }
  /** How far from the right moment one may be, if it is not the usual. */
  timing(good: number, best: number) { this.zone = { good, best }; }
  /** left: for those who steer with the right thumb. */
  pads(show: boolean, left = false) { this.pad.hidden = !show; this.pad.classList.toggle('left', left); }

  // In the water.

  live(v: LiveView | null): void {
    if (!v) { if (this.water.hidden) return; this.water.hidden = true; document.body.classList.remove('surf-live'); this.seen = {}; this.shown = 0; this.chained.hidden = true; for (const s of this.slot.querySelectorAll('.shout')) s.remove(); return; }
    if (this.water.hidden) { this.water.hidden = false; document.body.classList.add('surf-live'); }
    const now = performance.now(), dt = Math.min((now - this.then) / 1000, 0.1); this.then = now;
    const up = v.mode !== 'wait' && v.mode !== 'paddle';
    if (this.fresh('mode', v.mode)) { this.water.dataset.mode = v.mode; this.water.classList.toggle('riding', up); }
    if (this.fresh('tally', up)) this.tally.hidden = !up;
    // The figure runs after the points, so that one sees them come in.
    this.shown = v.points < this.shown || this.calm.matches ? v.points : this.shown + (v.points - this.shown) * (1 - Math.exp(-dt * 10));
    if (v.points - this.shown < 1) this.shown = v.points;
    if (this.fresh('points', Math.round(this.shown))) this.points.textContent = many(this.shown);
    if (this.fresh('times', Math.round(v.times * 10))) { const more = v.times > 1; this.times.textContent = factor(v.times); this.tally.classList.toggle('multi', more); if (more) this.bump(this.times, 1.35); }
    const flow = Math.round(clamp(v.flow, 0, 1) * 100);
    if (this.fresh('flow', flow)) { this.ring.style.strokeDashoffset = String(100 - flow); this.tally.classList.toggle('full', flow >= 97); this.ring.style.visibility = flow ? '' : 'hidden'; }
    if (this.fresh('speed', Math.round(v.speed))) this.speed.textContent = String(Math.round(v.speed));
    this.link(v);
    this.deep(v.tube); this.fly(v.air); this.swing(v.drop);
    if (this.fresh('hint', v.hint ?? '')) { this.hint.hidden = !v.hint; if (v.hint) this.hint.replaceChildren(...keys(v.hint)); }
    const strip = v.ahead.length > 0;
    if (this.fresh('strip', strip)) { this.sheet.hidden = !strip; }
    if (strip && !this.open) this.paint(v, now / 1000);
  }
  /** Whether this is new since the last time. */
  private fresh(what: string, now: number | string | boolean) { if (this.seen[what] === now) return false; this.seen[what] = now; return true; }
  private bump(e: HTMLElement, by: number) { if (!this.calm.matches) e.animate([{ transform: `scale(${by})` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); }

  private link(v: LiveView) {
    const n = v.chain.length, last = n ? v.chain[n - 1] : '', was = (this.seen.links as number | undefined) ?? 0;
    if (this.fresh('last', last) || was !== n) {
      this.seen.links = n;
      if (n) {
        const { more, shown } = linked(v.chain, this.phone || innerWidth < 720 ? 34 : 56);
        this.chain.replaceChildren(...(more ? [el('i', '', '…')] : []), ...shown.flatMap((t, i) => [i || more ? el('i', '', '+') : null, el('span', i === shown.length - 1 ? 'new' : '', t)].filter((e) => e !== null)));
        this.chained.hidden = false; this.chained.className = 'chained';
      } else if (was) {
        // Lost in a fall, or safe in the bank.
        this.chained.classList.add(v.mode === 'fall' ? 'lost' : 'kept'); this.later(() => { if (!this.seen.links) this.chained.hidden = true; }, this.calm.matches ? 300 : 620);
        if (v.mode !== 'fall') this.bump(this.points, 1.16);
      } else this.chained.hidden = true;
    }
    if (n && this.fresh('hold', Math.round(v.hold * 200))) { this.holds.style.transform = `scaleX(${clamp(v.hold, 0, 1).toFixed(3)})`; if (this.fresh('soon', v.hold < 0.3)) this.chained.classList.toggle('soon', v.hold < 0.3); }
  }
  private deep(s: number) {
    if (this.fresh('tubed', s > 0)) { this.tube.hidden = !(s > 0); this.water.classList.toggle('inside', s > 0); }
    if (!(s > 0) || !this.fresh('tube', Math.floor(s * 10))) return;
    this.tubed.textContent = (Math.floor(s * 10) / 10).toFixed(1);
    this.tube.style.setProperty('--deep', clamp(s / 5, 0, 1).toFixed(2));
    const step = s >= 4 ? 3 : s >= 2.5 ? 2 : s >= 1 ? 1 : 0;
    if (this.fresh('step', step)) { this.tube.dataset.step = String(step); if (step) this.bump(this.tubed, 1.3); }
  }
  private fly(a: LiveView['air']) {
    if (this.fresh('air', !!a)) this.air.hidden = !a;
    if (!a) return;
    const turned = Math.round(Math.abs(a.spin) / 10) * 10;
    if (this.fresh('spin', turned)) this.spun.textContent = turned < 40 ? 'Air' : `${turned}°`;
    if (this.fresh('high', Math.round(a.high * 10))) this.height.textContent = `${Math.max(0, a.high).toFixed(1)} m`;
    if (this.fresh('grab', a.grab)) { this.hand.textContent = GRABS[a.grab]; this.hand.hidden = a.grab === 'none'; if (a.grab !== 'none') this.bump(this.hand, 1.4); }
  }
  private swing(drop: number | null) {
    if (this.fresh('drop', drop !== null)) { this.gauge.hidden = drop === null; if (drop === null) this.pad.classList.remove('now'); }
    if (drop === null || !this.fresh('needle', Math.round(drop * 100))) return;
    this.needle.style.transform = `rotate(${(clamp(drop, -1, 1) * SWING).toFixed(1)}deg)`;
    const at = Math.abs(drop) <= this.zone.best ? 'best' : Math.abs(drop) <= this.zone.good ? 'good' : drop < 0 ? 'early' : 'late';
    if (this.fresh('when', at)) { this.gauge.dataset.when = at; this.pad.classList.toggle('now', at === 'best' || at === 'good'); }
  }

  /** The wave ahead as a small picture of itself: how high it stands, what it is good for, and the lip that comes after you. */
  private measure() {
    const r = this.sheet.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2.5);
    if (!r.width || (r.width === this.size.w && r.height === this.size.h && dpr === this.size.dpr)) return;
    this.size = { w: r.width, h: r.height, dpr }; this.sheet.width = Math.round(r.width * dpr); this.sheet.height = Math.round(r.height * dpr);
  }
  private paint(v: LiveView, time: number) {
    if (!this.size.w) this.measure();
    const { w, h, dpr } = this.size, g = this.brush; if (!w) return;
    const signs = (this.signs ??= Object.fromEntries(Object.entries(SIGNS).map(([k, d]) => [k, new Path2D(d)])) as Record<SectionKind, Path2D>);
    const reach = this.reach, back = reach * 0.24, all = back + reach, hand = this.side === 'right' ? 1 : -1, x = (m: number) => ((m + back) / all) * w;
    const pieces = strip(v.ahead, back, reach), floor = h, tall = h - 5;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    // For a left all of it is turned over, except the signs and words.
    g.save(); if (hand < 0) { g.translate(w, 0); g.scale(-1, 1); }
    g.beginPath(); g.roundRect(0, 0, w, h, 9); g.fillStyle = 'rgb(12 20 32 / .5)'; g.fill(); g.clip();
    // How high it stands at a place: a ramp rises to its end, the rest goes over into what follows.
    const high = (px: number) => {
      const s = px / w; let i = pieces.findIndex((p) => s < p.to); if (i < 0) i = pieces.length - 1; if (i < 0) return 0.5;
      const p = pieces[i], own = (k: number) => { const q = pieces[k]; return q.kind === 'ramp' ? 0.68 + 0.32 * clamp((s - q.from) / (q.to - q.from), 0, 1) ** 2 : LOOKS[q.kind].high; };
      const soft = 7 / w, near = s - p.from < soft && i ? i - 1 : p.to - s < soft && i < pieces.length - 1 ? i + 1 : -1;
      if (near < 0) return own(i); const t = Math.min(s - p.from, p.to - s) / soft; return own(near) * (0.5 - t / 2) + own(i) * (0.5 + t / 2);
    };
    const face = new Path2D(); face.moveTo(0, floor); for (let px = 0; px <= w + 3; px += 3) face.lineTo(px, floor - tall * high(Math.min(px, w))); face.lineTo(w, floor); face.closePath();
    g.save(); g.clip(face);
    for (const p of pieces) { g.fillStyle = LOOKS[p.kind].colour; g.fillRect(p.from * w, 0, (p.to - p.from) * w, h); g.fillStyle = 'rgb(255 255 255 / .55)'; if (p.from > 0) g.fillRect(p.from * w - 0.5, 0, 1, h); }
    const light = g.createLinearGradient(0, 0, 0, h); light.addColorStop(0, 'rgb(255 255 255 / .2)'); light.addColorStop(0.5, 'rgb(255 255 255 / 0)'); light.addColorStop(1, 'rgb(4 16 30 / .18)'); g.fillStyle = light; g.fillRect(0, 0, w, h);
    g.restore();
    g.strokeStyle = 'rgb(255 255 255 / .85)'; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke(face);
    // Behind the falling lip: first the room under it, then only foam.
    const lip = x(v.peel), foam = x(v.peel - 6.5), hot = clamp(1 - -v.peel / 9, 0, 1);
    if (lip > foam && lip > 0) { const t = g.createLinearGradient(foam, 0, lip, 0); t.addColorStop(0, 'rgb(255 255 255 / .95)'); t.addColorStop(0.35, 'rgb(214 248 250 / .6)'); t.addColorStop(1, 'rgb(214 248 250 / .3)'); g.fillStyle = t; g.fillRect(foam, 3, lip - foam, h); }
    g.fillStyle = '#fff'; if (foam > 0) g.fillRect(0, 4, foam, h);
    for (let i = 0; i < 64; i++) {
      // Each ball of foam keeps its place behind the lip and rolls a little: shade first, then white ones on the edge.
      const edge = i > 30, deep = hash(i, 3), px = foam - (edge ? deep * 5 : 4 + deep * 120), r = edge ? 3 + hash(i, 5) * 3.5 : 1.5 + hash(i, 5) * 3; if (px < -9) continue;
      g.fillStyle = edge ? '#fff' : '#d5e5ef'; g.beginPath(); g.arc(px + Math.sin(time * 5 + i) * 1.4, 3 + hash(i, 4) * (h - 3) + Math.cos(time * 6 + i * 2) * 1.6, r, 0, 7); g.fill();
    }
    if (lip > -10) { g.strokeStyle = hot > 0.35 ? '#ffd27a' : '#fff'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(foam, 5); g.quadraticCurveTo(lip + 1, 1, lip + 3 + Math.sin(time * 7) * 0.8, h * 0.62); g.stroke(); }
    g.restore();
    // Signs and words, upright whichever way it runs.
    const X = (px: number) => (hand > 0 ? px : w - px), you = x(0);
    g.textBaseline = 'middle'; g.font = `640 ${h > 32 ? 12 : 11}px system-ui, -apple-system, "Segoe UI", sans-serif`; g.lineCap = g.lineJoin = 'round';
    for (const p of pieces) {
      const from = Math.max(p.from * w, lip + 4, 4), to = Math.min(p.to * w, w - 5), room = to - from; if (room < 20) continue;
      // Not below your own mark: the longer side of it will do.
      const a = you > from - 12 && you < to + 12 ? (to - you > you - from ? [you + 12, to] : [from, you - 12]) : [from, to], own = a[1] - a[0]; if (own < 18) continue;
      const word = LOOKS[p.kind].name, wide = g.measureText(word).width, both = own > wide + 30, mid = X((a[0] + a[1]) / 2), y = floor - Math.min(tall * LOOKS[p.kind].high, h * 0.86) / 2;
      const ink = p.kind === 'ramp' ? '#14181f' : '#fff'; g.save(); g.translate(mid - (both ? (wide + 19) / 2 : 7), y - 7); g.strokeStyle = ink; g.lineWidth = 1.8; g.stroke(signs[p.kind]); g.restore();
      if (both) { g.fillStyle = ink; g.fillText(word, mid - (wide + 19) / 2 + 19, y + 0.5); }
    }
    // You.
    const at = X(you); g.lineWidth = 5; g.strokeStyle = 'rgb(12 20 32 / .75)'; g.beginPath(); g.moveTo(at, 3); g.lineTo(at, h - 3); g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.strokeStyle = 'rgb(12 20 32 / .85)'; g.lineWidth = 2; g.beginPath(); const y = h / 2; g.moveTo(at + 9 * hand, y); g.lineTo(at - 5 * hand, y - 7.5); g.lineTo(at - 2 * hand, y); g.lineTo(at - 5 * hand, y + 7.5); g.closePath(); g.stroke(); g.fill();
  }

  /** Something was done. The better it was, the louder. */
  trick(m: Marked): void {
    const wow = clamp(Math.round(m.wow), 0, 3), calm = this.calm.matches;
    for (const s of this.slot.querySelectorAll('.shout')) { s.classList.add('gone'); this.later(() => s.remove(), 200); }
    const shout = el('p', `shout wow${wow}`, el('strong', '', m.name), el('span', '', `+${many(m.points)}`)); shout.style.setProperty('--tilt', `${calm ? 0 : (hash(Math.round(m.points), m.name.length) - 0.5) * wow * 2.4}deg`);
    // A long name in a narrow picture comes smaller.
    shout.style.setProperty('--letters', String(Math.max(m.name.length, 6)));
    this.slot.append(shout);
    this.later(() => { shout.classList.add('gone'); this.bump(this.points, 1.08 + wow * 0.05); }, 950 + wow * 380); this.later(() => shout.remove(), 1250 + wow * 380);
  }

  /** A word in passing. On a card that tells how it went it becomes a line of the card. */
  say(text: string, tone: 'good' | 'bad' | 'plain' = 'plain'): void {
    const list = this.card && this.card !== 'lobby' ? this.veil.querySelector('.news') : null;
    this.told.textContent = text;
    if (list) { const line = this.newsline(text); if (tone === 'bad') line.className = 'tip'; list.append(line); return; }
    this.toast.textContent = text; this.toast.className = `toast ${tone}`; this.toast.hidden = true; void this.toast.offsetWidth; this.toast.hidden = false;
    clearTimeout(this.hush); this.hush = window.setTimeout(() => { this.toast.hidden = true; }, 1900 + text.length * 35);
  }
  private newsline(text: string) { const sign = /\bstars?\b/i.test(text) ? STAR : /\bboard\b/i.test(text) ? WAVE : /champion|\bwin\b|tour|points/i.test(text) ? CUP : ''; return el('li', sign === STAR ? 'star' : '', sign ? draw(sign) : null, el('span', '', text)); }

  // The heat.

  heat(v: HeatView | null): void {
    if (this.heatbox.hidden !== !v) { this.heatbox.hidden = !v; this.water.classList.toggle('heats', !!v); }
    if (!v) { this.rows.replaceChildren(); this.riders.clear(); this.after = null; return; }
    const put = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
    put(this.time, clock(v.left)); this.time.classList.toggle('soon', v.left <= 30); put(this.round, v.round); put(this.left, v.waves ? `${count(v.waves, 'wave')} left` : 'No waves left');
    const at = placed(v.standings); put(this.rank, at ? nth(at) : ''); put(this.need, needs(v)); this.need.classList.toggle('safe', v.standings[at - 1]?.need === 0);
    this.rows.style.setProperty('--rows', String(v.standings.length));
    v.standings.forEach((s, i) => {
      let row = this.riders.get(s.name);
      if (!row) { row = el('li', s.you ? 'you' : '', el('i'), el('span', 'name'), el('span', 'best'), el('b')); this.riders.set(s.name, row); this.rows.append(row); row.children[1].append(s.name, el('small', '', s.cc.toUpperCase())); }
      const [n, , best, total] = row.children as unknown as HTMLElement[], sum = marks(s.total);
      if (total.textContent && total.textContent !== sum) { row.classList.remove('hot'); void row.offsetWidth; row.classList.add('hot'); }
      put(n, String(i + 1)); put(best, s.best.map(marks).join('  ')); put(total, sum); row.classList.toggle('in', i < v.through); row.classList.toggle('edge', i === v.through - 1);
      const y = `translateY(calc(var(--row) * ${i}))`; if (row.style.transform !== y) row.style.transform = y;
    });
    if (this.after) { const t = this.afterwards(v); if (this.after.textContent !== t) this.after.textContent = t; }
  }
  private afterwards(v: HeatView) { return v.over ? said('The heat is over', stands(v)) : said(stands(v), v.waves ? `${clock(v.left)} and ${count(v.waves, 'wave')} left` : 'That was your last wave'); }

  // Cards.

  private show(what: 'lobby' | 'scored' | 'podium', card: HTMLElement, first: HTMLElement | null) {
    const again = this.card === what;
    if (!this.card) this.before = document.activeElement as HTMLElement | null;
    cancelAnimationFrame(this.counting); cancelAnimationFrame(this.confetti);
    this.card = what; this.veil.className = `veil ${what}`; this.veil.replaceChildren(card); this.veil.hidden = false; this.box.classList.add('covered'); document.body.classList.add('surf-card');
    this.toast.hidden = true; if (!again) this.opened = performance.now();
    first?.focus({ preventScroll: true });
  }
  private shut(what?: 'lobby' | 'scored' | 'podium') {
    if (!this.card || (what && what !== this.card)) return;
    cancelAnimationFrame(this.counting); cancelAnimationFrame(this.confetti);
    this.card = null; this.after = null; this.menued = null; this.veil.hidden = true; this.veil.replaceChildren(); this.box.classList.remove('covered'); document.body.classList.remove('surf-card');
    const back = this.before?.isConnected && this.before !== document.body ? this.before : document.getElementById('view'); this.before = null; back?.focus({ preventScroll: true });
  }

  /** Takes away whatever card there is. */
  close(): void { this.shut(); }

  menu(v: MenuView | null): void {
    if (!v) { this.shut('lobby'); return; }
    this.side = v.break.side; this.reach = clamp(v.break.wave.peel * 5, 50, 130);
    const again = this.card === 'lobby' && this.menued?.break.id === v.break.id, keep = again ? (document.activeElement as HTMLElement | null)?.dataset.key : undefined, down = again ? this.scrolled() : [];
    if (!again) { this.tab = v.fresh ? 'how' : 'here'; this.peek = null; }
    this.menued = v;
    const card = this.lobby(v); card.classList.toggle('still', again);
    this.show('lobby', card, null); this.scrolled().forEach((e, i) => { if (down[i]) e[0].scrollTop = down[i][1]; });
    (card.querySelector<HTMLElement>(`[data-key="${keep ?? 'free'}"]`) ?? card.querySelector<HTMLElement>('[data-key=free]'))?.focus({ preventScroll: true });
  }
  private scrolled() { return [...this.veil.querySelectorAll<HTMLElement>('.dock, .pane, .intro')].map((e): [HTMLElement, number] => [e, e.scrollTop]); }

  private lobby(v: MenuView): HTMLElement {
    const b = v.break, close = (then: () => void) => () => { this.shut('lobby'); then(); }, mark = (e: HTMLElement, key: string) => { e.dataset.key = key; return e; };
    const name = el('h2', '', b.name); name.id = 'surf-name';
    const danger = attr(el('span', 'danger'), { role: 'img', 'aria-label': `Danger ${b.danger} of 5, ${DANGERS[b.danger - 1].toLowerCase()}` }); for (let i = 1; i <= 5; i++) danger.append(el('i', i <= b.danger ? 'on' : '')); danger.append(DANGERS[b.danger - 1]);
    const intro = el('div', 'intro',
      el('header', '', el('p', 'where', b.where), name),
      el('p', 'today', el('span', '', v.today), el('span', '', b.side === 'left' ? 'Breaks left' : 'Breaks right'), danger),
      el('p', 'about', b.about),
      el('div', 'picks',
        mark(button('pick go', close(() => this.act.free()), draw(WAVE), el('span', '', el('strong', '', 'Free surf'), el('small', '', 'All day, no clock'))), 'free'),
        mark(button('pick', close(() => this.act.contest()), draw(CUP), el('span', '', el('strong', '', 'Contest'), el('small', '', b.contest)), v.counts && el('em', '', 'Next tour stop')), 'contest')),
      el('div', 'ways', mark(button('leave', close(() => this.act.leave()), icon('back'), el('span', '', el('i', '', 'Back to the '), 'beach'), this.phone ? null : el('kbd', '', 'Esc')), 'leave'), this.quiet()));
    const pane = attr(el('div', 'pane'), { role: 'tabpanel', id: 'surf-pane' }), tabs = attr(el('div', 'tabs'), { role: 'tablist', 'aria-label': 'About this break' });
    const one = this.upright.matches, own = v.goals.length > 0, names = one ? { here: own ? 'Goals' : 'Best', boards: 'Boards', tour: 'Tour', how: 'How to' } : { here: own ? 'Goals and boards' : 'Boards', tour: 'World tour', how: 'How to surf' };
    if (!one && this.tab === 'boards') this.tab = 'here';
    const fill = () => {
      pane.className = `pane ${this.tab}`; pane.replaceChildren(...(this.tab === 'here' ? (one ? [this.goals(v)] : [this.goals(v), this.rack(v)]) : this.tab === 'boards' ? [this.rack(v)] : this.tab === 'tour' ? [this.tour(v.tour, false)] : [this.how(b)]));
      for (const t of tabs.children as unknown as HTMLElement[]) { const on = t.dataset.key === this.tab; attr(t, { 'aria-selected': String(on) }); }
      pane.setAttribute('aria-labelledby', `surf-tab-${this.tab}`); 
      const you = pane.querySelector<HTMLElement>('tr.you'); if (you && you.offsetTop + you.offsetHeight > pane.clientHeight) pane.scrollTop = you.offsetTop - pane.clientHeight / 2;
    };
    for (const [id, text] of Object.entries(names) as [Hud['tab'], string][]) { const t = attr(mark(button('', () => { this.tab = id; pane.scrollTop = 0; fill(); }, text), id), { role: 'tab', id: `surf-tab-${id}`, 'aria-controls': 'surf-pane' }); tabs.append(t); }
    fill();
    const stars = attr(el('p', 'stars', draw(STAR), el('b', '', String(v.stars)), ` of ${v.allStars}`, el('span', 'unseen', ' stars')), { title: 'Stars from goals at all five breaks' });
    return attr(el('section', 'dock', intro, el('div', 'beside', el('header', '', tabs, stars), pane)), { role: 'dialog', 'aria-labelledby': 'surf-name' });
  }
  /** The bar of the city is away out here, and a phone has no key for the sound. */
  private quiet() {
    const city = this.phone ? document.getElementById('sound') : null; if (!city) return null;
    const b = button('hush', () => { city.click(); show(); }), show = () => { const on = city.getAttribute('aria-pressed') !== 'false'; b.replaceChildren(icon(on ? 'sound' : 'mute')); attr(b, { 'aria-pressed': String(on) }); };
    show(); return attr(b, { 'aria-label': 'Sound' });
  }
  private goals(v: MenuView) {
    const done = v.goals.filter((g) => g.done).length, list = el('ul');
    for (const g of v.goals) list.append(el('li', g.done ? 'done' : '', draw(STAR), el('span', '', g.text, el('span', 'unseen', g.done ? ', done' : '')), g.best ? el('small', '', g.best) : null));
    const best = (text: string, what: string) => el('div', '', el('dd', '', text), el('dt', '', what));
    // The wave of some beach has none of its own.
    return el('div', v.goals.length ? 'goals' : 'goals bare', ...(v.goals.length ? [el('h3', '', 'Goals', el('small', '', done === v.goals.length ? 'All done' : `${done} of ${v.goals.length}`)), list] : [el('h3', '', 'Your best here')]),
      el('dl', 'records', best(v.best.score ? marks(v.best.score) : '–', 'Best wave'), best(v.best.tube ? `${v.best.tube.toFixed(1)} s` : '–', 'Longest tube'), best(v.best.air ? `${v.best.air.toFixed(1)} m` : '–', 'Highest air')));
  }
  private rack(v: MenuView) {
    const row = attr(el('div', 'rack'), { role: 'radiogroup', 'aria-label': 'Board' }), about = el('div', 'board'), name = el('strong'), words = el('p'), bars = ['speed', 'turn', 'air', 'hold'].map((k) => { const i = el('i'), e = el('div', '', k[0].toUpperCase() + k.slice(1), el('span', '', i)); return { k: k as 'speed' | 'turn' | 'air' | 'hold', i, e }; });
    about.append(el('p', 'name', name, words), el('div', 'bars', ...bars.map((b) => b.e)));
    const chosen = v.boards.find((b) => b.chosen) ?? v.boards[0], look = (b: BoardView) => {
      name.textContent = b.name; words.textContent = b.open ? b.about : `Opens with ${count(b.stars, 'star')}. You have ${v.stars}.`;
      for (const x of bars) x.i.style.transform = `scaleX(${clamp(b[x.k], 0.04, 1)})`;
      for (const c of row.children as unknown as HTMLElement[]) c.classList.toggle('seen', c.dataset.key === b.id);
    };
    for (const b of v.boards) {
      const t = attr(button('', () => { this.peek = b.id; look(b); if (b.open && !b.chosen) this.act.board(b.id); }, this.shape(b), b.open ? el('span', '', b.name) : el('span', 'price', draw(STAR), String(b.stars))), { role: 'radio', 'aria-checked': String(b.chosen), 'aria-label': b.open ? `${b.name}. ${b.about}` : `${b.name}, opens with ${count(b.stars, 'star')}` });
      if (!b.open) t.setAttribute('aria-disabled', 'true'); t.dataset.key = b.id; t.classList.toggle('shut', !b.open);
      // Having a look costs nothing.
      t.onpointerenter = (e) => { if (e.pointerType === 'mouse') look(b); }; t.onfocus = () => look(b); row.append(t);
    }
    const back = () => look(v.boards.find((b) => b.id === this.peek) ?? chosen); row.onpointerleave = back; back();
    return el('div', 'boards', el('h3', '', 'Board', el('small', '', `${v.boards.filter((b) => b.open).length} of ${v.boards.length}`)), row, about);
  }
  private shape(b: BoardView) {
    const k = 32, d = outline(b, k, 1.25), h = b.long * k, w = (b.wide * k * 1.25) / 2 + 1, [deck, second, third] = b.colours.map((c) => `#${c.toString(16).padStart(6, '0')}`), id = `surf-cut-${b.id}`;
    const y = (s: number) => (h * s).toFixed(1), W = (w * 2).toFixed(1), X = (-w).toFixed(1);
    const paint: Record<BoardId, string> = {
      shortboard: `<path fill="${second}" d="M${X} 0h${W}v${y(0.2)}l-${W} ${y(0.1)}Z"/><path fill="${third}" d="M${X} ${y(0.33)}l${W} -${y(0.1)}v${y(0.045)}l-${W} ${y(0.1)}Z"/>`,
      fish: `<path fill="${second}" d="M${X} ${y(0.52)}h${W}V${h}H${X}Z"/><path fill="${third}" d="M${X} ${y(0.44)}h${W}v${y(0.05)}H${X}Z"/>`,
      longboard: `<path fill="${second}" d="M${X} ${y(0.16)}h${W}v${y(0.09)}H${X}Z"/><path fill="${third}" d="M${X} ${y(0.27)}h${W}v${y(0.03)}H${X}ZM${X} ${y(0.8)}h${W}v${y(0.03)}H${X}Z"/>`,
      stepup: `<path fill="${second}" d="M${X} ${y(0.66)}l${W} -${y(0.14)}V${h}H${X}Z"/><path fill="${third}" d="M${X} ${y(0.6)}l${W} -${y(0.14)}v${y(0.03)}l-${W} ${y(0.14)}Z"/>`,
      gun: `<path fill="${second}" d="M${(-w * 0.42).toFixed(1)} 0h${(w * 0.84).toFixed(1)}v${h}h-${(w * 0.84).toFixed(1)}Z"/><path fill="${third}" d="M${X} 0h${W}v${y(0.13)}H${X}Z"/>`,
    };
    const s = draw(`<clipPath id="${id}"><path d="${d}"/></clipPath><path class="deck" fill="${deck}" d="${d}"/><g clip-path="url(#${id})">${paint[b.id]}<path class="stringer" d="M0 0V${h}"/><path class="gloss" d="M${X} 0h${w.toFixed(1)}v${h}H${X}Z"/></g><path class="rim" d="${d}"/>`, `${-w - 0.5} -1 ${w * 2 + 1} ${h + 2}`);
    s.style.height = `${(h / (3.1 * k)) * 100}%`; return s;
  }
  private how(b: Break) {
    const right = b.side === 'right', up = right ? 'D' : 'A', down = right ? 'A' : 'D';
    const words = this.phone ? [
      ['Paddle', 'Rest a thumb on the water as the wave lifts you.'], ['Stand up', 'Tap Jump when the needle is in the green.'], ['Turn', `Slide ${right ? 'right' : 'left'} to go up the face, ${right ? 'left' : 'right'} to drop for speed.`], ['Fly', 'Hold Jump to crouch. At the lip let go of everything.'],
    ] : [
      ['Paddle', 'Hold [W] as the wave lifts you.'], ['Stand up', 'Press [Space] when the needle is in the green.'], ['Turn', `[${up}] goes up the face, [${down}] drops down it for speed.`], ['Fly', 'Hold [Space] to crouch. At the lip let go of everything.'],
    ];
    const list = el('ol', '', ...words.map(([t, w], i) => el('li', '', draw(LESSONS[i], '0 0 132 76', right || i === 1 ? '' : 'left'), el('div', '', el('strong', '', t), el('p', '', ...keys(w))))));
    return el('div', 'lessons', list, el('p', 'fine', ...keys(this.phone ? 'Stall lets the tube catch up with you. Grab holds the board in the air, and lets the tail slide on the wave. Link tricks: different ones, close to the lip, count most.' : '[S] stalls, so that the tube catches up with you. [Shift] grabs the board in the air, and lets the tail slide on the wave. Link tricks: different ones, close to the lip, count most. [M] turns the sound off.')));
  }
  private tour(t: TourView, short: boolean) {
    const table = el('table'), at = t.rows.findIndex((r) => r.you), rows = short ? t.rows.filter((_, i) => i < (at < 5 ? 5 : 4) || i === at) : t.rows, over = t.stop >= this.stops.length;
    // Every stop is a way there, but for the one where one is.
    const go = short ? undefined : this.act.go, next = nextStop(t, BREAKS), here = (b: Break) => b.id === this.menued?.break.id;
    const way = (b: Break, cls: string, ...inside: Inside[]) => attr(button(cls, () => { this.shut(); go!(b.id); }, ...inside), { 'aria-label': `Go to ${b.name}`, title: `Go to ${b.name}` });
    const head = el('tr', '', el('th', 'n'), el('th', 'who', 'Surfer'), ...BREAKS.map((b, i) => { const name = [el('span', '', b.name), el('abbr', '', b.name[0])]; return attr(el('th', i === t.stop ? 'stop next' : 'stop', ...(go && !here(b) ? [way(b, 'way', ...name)] : name)), { scope: 'col' }); }), el('th', 'sum', 'Points'));
    table.append(el('thead', '', head), el('tbody', '', ...rows.map((r) => el('tr', r.you ? 'you' : '', el('td', 'n', String(t.rows.indexOf(r) + 1)), el('td', 'who', r.name, el('small', '', r.cc.toUpperCase())), ...this.stops.map((_, i) => { const p = r.places[i]; return el('td', `stop${i === t.stop ? ' next' : ''}${p === 1 ? ' won' : ''}`, p ? String(p) : '·'); }), el('td', 'sum', many(r.points))))));
    return el('div', 'tour', el('p', 'season', el('strong', '', `Season ${t.season}`), over ? `The season is over. ${t.rows[0]?.you ? 'You are the champion.' : t.rows[0] ? `${t.rows[0].name} is the champion.` : ''}` : `Next stop: ${this.stops[t.stop]}`, t.titles ? el('em', '', count(t.titles, 'title')) : null, go && !here(next) ? way(next, 'there', over ? `On to ${next.name}` : 'Go there', icon('right')) : null), el('div', 'sheet', table));
  }

  /** What the judges say. news: anything to shout about, such as new stars. */
  scored(r: Ridden, heat: HeatView | null, news: readonly string[] = []): void {
    const calm = this.calm.matches, name = el('h2', '', headline(r)); name.id = 'surf-name';
    const total = el('b', 'total', calm ? marks(r.score) : '0.00'), out = struck(r.judges), judges = el('ol', 'judges');
    r.judges.forEach((j, i) => { const c = el('li', out[i] ? 'off' : '', el('span', '', j.toFixed(1))); c.style.setProperty('--i', String(i)); judges.append(c); });
    const fact = (what: string, text: string, more = '') => el('div', '', el('dt', '', what), el('dd', '', text, more ? el('small', '', ` ${more}`) : null));
    const facts = el('dl', 'facts', fact('Best trick', r.best ? r.best.name : 'None yet', r.best ? many(r.best.points) : ''), fact('In the tube', r.tubed >= 0.05 ? `${r.tubed.toFixed(1)} s` : '–'), fact('Top speed', `${Math.round(r.top)} km/h`), r.highest >= 0.3 ? fact('Highest air', `${r.highest.toFixed(1)} m`) : fact('Ride', `${Math.round(r.far)} m`, `in ${Math.round(r.time)} s`));
    // The same move again goes into the same line, and what paid most stands on top. The turns at the bottom are no tricks, but they have paid, too.
    const rows = new Map<string, { n: number; points: number; best: boolean }>(), turns = r.tricks.filter((t) => t.deed.kind === 'bottom'); for (const t of r.tricks) { if (t.deed.kind === 'bottom') continue; const k = rows.get(t.name); if (k) { k.n++; k.points += t.points; k.best ||= t === r.best; } else rows.set(t.name, { n: 1, points: t.points, best: t === r.best }); }
    const moves = r.tricks.length - turns.length, tricks = el('ol', 'tricks', ...[...rows].sort((a, b) => b[1].points - a[1].points).map(([name, k]) => el('li', k.best ? 'best' : '', el('span', '', name), k.n > 1 ? el('small', '', `${k.n} times`) : null, el('b', '', many(k.points)))));
    const rest = [...tricks.children].slice(FEW); if (rest.length > 1) { const more = el('li', 'more', button('', () => { more.replaceWith(...rest); tricks.classList.add('all'); on.focus({ preventScroll: true }); }, `and ${rest.length} more`)); rest[0].before(more); for (const e of rest) e.remove(); }
    const gone = r.fell ? Math.round(r.tricks.reduce((a, t) => a + t.points, 0) - r.points) : 0;
    if (!rows.size) tricks.append(el('li', 'none', 'No tricks on this one. Turn up to the lip and back down.'));
    if (turns.length) tricks.append(el('li', 'turns', el('span', '', count(turns.length, 'bottom turn')), el('b', '', many(turns.reduce((a, t) => a + t.points, 0)))));
    if (gone > 0) tricks.append(el('li', 'turns', el('span', '', 'Lost in the fall'), el('b', '', `−${many(gone)}`)));
    // Whoever has turned for half a minute wants to know why the judges yawn.
    const why = !r.fell && r.score < 6 && r.time > 12 && moves > 3 && r.highest < 0.3 ? el('p', 'after', r.tubed > 1 ? 'They want to see something else, too. A jump would have counted for more.' : 'All turns. A jump or a deep tube would have counted for more.') : null;
    const mine = heat?.standings.find((s) => s.you), counts = !!mine && mine.best.some((b) => Math.abs(b - r.score) < 0.005);
    const on = button('primary', () => this.proceed(), heat?.over || heat?.waves === 0 ? 'See the result' : 'Next wave', this.phone ? null : el('kbd', '', 'Space'));
    this.after = heat ? el('p', 'after', this.afterwards(heat)) : null;
    const news2 = el('ul', 'news', ...news.map((n) => this.newsline(n)));
    const card = attr(el('section', 'sheet-card', el('div', 'verdict', name, el('p', 'sum', total, counts ? el('em', '', 'Counts') : null), judges, this.after, why, news2), el('div', 'detail', facts, el('header', '', el('h3', '', moves ? count(moves, 'trick') : 'Tricks'), el('p', '', many(r.points), el('small', '', ' points'))), tricks), el('footer', '', button('quiet-button', () => { this.shut(); this.act.menu(); }, 'Menu'), on)), { role: 'dialog', 'aria-labelledby': 'surf-name' });
    this.show('scored', card, on);
    this.told.textContent = said(`${headline(r)}: ${marks(r.score)} out of 10`, `${many(r.points)} points`, heat ? stands(heat) : '');
    if (calm) { card.classList.add('done'); return; }
    // The cards turn first, then the sum runs up.
    const start = performance.now() + 380 + r.judges.length * 190 + 260, run = () => {
      const t = clamp((performance.now() - start) / 700, 0, 1), to = marks(r.score * (1 - (1 - t) ** 3)); if (total.textContent !== to) total.textContent = to;
      if (t < 1) this.counting = requestAnimationFrame(run); else { card.classList.add('done'); this.bump(total, 1.12); }
    }; this.counting = requestAnimationFrame(run);
  }

  podium(p: Podium | null): void {
    if (!p) { this.shut('podium'); return; }
    const won = p.outcome === 'won', name = el('h2', '', p.title ?? (won ? 'You won the contest' : p.outcome === 'through' ? 'You are through' : 'Out this time')); name.id = 'surf-name';
    const list = el('ol', 'result', ...p.standings.map((s, i) => el('li', s.you ? 'you' : '', el('i', '', String(i + 1)), el('span', 'name', s.name, el('small', '', s.cc.toUpperCase())), el('span', 'best', s.best.map(marks).join('  ')), el('b', '', marks(s.total)))));
    // The contest is over and the tour goes on: so does the way, if there is one.
    const go = this.act.go, next = p.tour && go ? nextStop(p.tour, BREAKS) : null, space = this.phone ? null : el('kbd', '', 'Space');
    const on = next && go ? button('primary', () => { this.shut(); go(next.id); }, `On to ${next.name}`, space) : button('primary', () => this.proceed(), p.outcome === 'through' ? 'Next round' : 'Go on', space);
    const medal = el('p', `medal place${Math.min(p.place, 4)}`, el('b', '', String(p.place)), el('sup', '', nth(p.place).replace(/\d+/, '')));
    const card = attr(el('section', `sheet-card is-${p.outcome}`, el('div', 'verdict', medal, name, el('p', 'of', p.prize > 0 ? `${nth(p.place)} of ${p.of}, ${many(p.prize)} points` : `${nth(p.place)} of ${p.of}`), el('ul', 'news', ...p.news.map((n) => this.newsline(n)))), el('div', 'detail', el('h3', '', 'This heat'), list, p.tour ? this.tour(p.tour, true) : null), el('footer', '', next ? button('quiet-button', () => this.proceed(), 'Stay here') : null, on)), { role: 'dialog', 'aria-labelledby': 'surf-name' });
    this.show('podium', card, on); card.classList.add('done');
    this.told.textContent = said(name.textContent ?? '', `${nth(p.place)} of ${p.of}`, ...p.news);
    if (won && !this.calm.matches) this.celebrate();
  }
  /** Paper in the air, for four seconds. */
  private celebrate() {
    const c = el('canvas', 'confetti'), g = c.getContext('2d')!, w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2); c.width = w * dpr; c.height = h * dpr; g.scale(dpr, dpr); this.veil.append(c);
    const hues = ['#ffb21f', '#0b6e4f', '#14b8c4', '#ff6b57', '#ffffff', '#1673ad'], n = w < 600 ? 90 : 160, start = performance.now();
    const fall = () => {
      const t = (performance.now() - start) / 1000; g.clearRect(0, 0, w, h); if (t > 4.6) { c.remove(); return; }
      g.globalAlpha = clamp((4.6 - t) / 0.9, 0, 1);
      for (let i = 0; i < n; i++) {
        // From both lower corners, up and then slowly down again.
        const side = i % 2 ? 1 : -1, a = t - hash(i, 1) * 0.5; if (a < 0) continue;
        const k = 1 - Math.exp(-a * 1.9), px = w / 2 - side * (w / 2 + 10) + side * (0.15 + hash(i, 2) * 0.95) * w * 0.75 * k + Math.sin(a * 3 + i) * 12, py = h * 0.95 - (0.45 + hash(i, 3) * 0.75) * h * k + a * a * (26 + hash(i, 4) * 30);
        g.save(); g.translate(px, py); g.rotate(a * (2 + hash(i, 5) * 5) * side); g.scale(1, Math.cos(a * (5 + hash(i, 6) * 5))); g.fillStyle = hues[i % hues.length]; g.fillRect(-4, -2.5, 8 + hash(i, 7) * 4, 5 + hash(i, 8) * 3); g.restore();
      }
      this.confetti = requestAnimationFrame(fall);
    }; this.confetti = requestAnimationFrame(fall);
  }
  private proceed() { this.shut(); this.act.on(); }

  // Keys on a card.

  private down = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const on = e.target as HTMLElement, free = on === document.body || on.id === 'view' || this.veil.contains(on);
    // Somebody types into the search of the game, which lies above this card.
    if (!free) return;
    const whose = this.keys.down(e.code, e.repeat, !!this.card && /^(Escape|Tab|Enter| |Arrow.*)$/.test(e.key)); if (whose === 'game') return;
    e.stopImmediatePropagation(); e.preventDefault(); if (whose === 'nobody') return;
    const all = [...this.veil.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetParent), i = all.indexOf(on);
    if (e.key === 'Escape') { if (e.repeat) return; const lobby = this.card === 'lobby'; this.shut(); if (lobby) this.act.leave(); else this.act.menu(); return; }
    if (e.key === 'Tab') { all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus(); return; }
    if (e.key.startsWith('Arrow')) {
      if (i < 0) { all[0]?.focus(); return; }
      const n = towards(on.getBoundingClientRect(), all.map((b) => b.getBoundingClientRect()), e.key as 'ArrowUp'); if (n >= 0) { all[n].focus(); all[n].scrollIntoView({ block: 'nearest' }); } return;
    }
    // The bar is often pressed once more for a jump that comes too late. That is no answer, least of all one that leads to another country.
    if (e.repeat || performance.now() - this.opened < (this.card === 'podium' ? 900 : 320)) return;
    (i >= 0 ? on : this.veil.querySelector<HTMLElement>('.primary'))?.click();
  };
  private up = (e: KeyboardEvent) => { if (this.keys.up(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); } };

  private later(what: () => void, ms: number) { const t = window.setTimeout(() => { this.timers.delete(t); what(); }, ms); this.timers.add(t); }
  dispose(): void {
    this.shut(); this.fit.disconnect(); for (const t of this.timers) clearTimeout(t); clearTimeout(this.hush);
    removeEventListener('keydown', this.down, true); removeEventListener('keyup', this.up, true); this.upright.removeEventListener('change', this.turned);
    document.body.classList.remove('surfing', 'surf-live', 'surf-card'); this.box.remove();
  }
}
