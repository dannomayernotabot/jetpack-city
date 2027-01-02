// Drawn cards, separate from the scans.
import { ficus } from '../../src/scene/flora/species/ficus.ts';
import { mango } from '../../src/scene/flora/species/mango.ts';
import { monkeypod } from '../../src/scene/flora/species/monkeypod.ts';
import { bleed, Card, Sheet } from './draw.mjs';

const page = new Sheet(1024, 1344), grey = { c: { w: 1, h: 1, d: [149, 149, 149] } };
let seed = 137;
const roll = (a, b) => a + (b - a) * ((seed = seed * 16807 % 2147483647) / 2147483647);

/** A blade folded down its centre. The points give the spine and the half widths from root to tip. */
function blade(card, points, rgb, fold, tilt = 0, wood = false, paint = grey) {
  for (const side of [-1, 1]) {
    const at = [], nor = [], uv = [], idx = [];
    for (const [i, [x, y, w, z = 0]] of points.entries()) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(i + 1, points.length - 1)], turn = Math.atan2(b[1] - a[1], b[0] - a[0]), dx = -Math.sin(turn) * side, dy = Math.cos(turn) * side;
      at.push([x, y, z], [x + dx * w, y + dy * w, z - 1]);
      for (let j = 0; j < 2; j++) { nor.push(dx * fold + Math.cos(turn) * tilt, dy * fold + Math.sin(turn) * tilt, 1); uv.push(i / (points.length - 1), j); }
      const k = i * 2;
      if (k) idx.push(k - 2, k - 1, k, k - 1, k, k + 1);
    }
    card.put({ nor, uv, idx }, paint, (i) => at[i], (x, y, z) => [x, y, z], { rgb: rgb.map((v) => v * (1 + side * 0.18)), wood });
  }
}

for (const stiff of [false, true]) {
  const card = new Card(1024, 256, [0, -128, 1024, 128]), n = stiff ? 92 : 82;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const t = (i + roll(0, 0.65)) / n, x = 92 + 885 * t, l = Math.min(1, 0.38 + 4 * t) * (1 - t ** 3.4) * roll(89, 122);
    const y = l * s, reach = Math.min(1016 - x, l * (roll(0.29, 0.62) + 0.7 * t) + 21), w = roll(3.7, 6.5) * (1 - t * 0.42), b = roll(0.65, 1.32);
    const bend = stiff ? 0.45 : roll(0.19, 0.44);
    blade(card, [[x, 0, w * 0.5], [x + reach * bend, y * 0.52, w], [x + reach * 0.74, y * 0.87, w * 0.62], [x + reach, y, 0]], [b * roll(0.89, 1.16), b, b * roll(0.73, 1.03)], roll(0.2, 0.75));
  }
  blade(card, [[1, 0, 9], [470, 0, 4.5], [930, 0, 2], [1020, 0, 0]], [1.65, 1.28, 0.68], 0.45);
  page.lay(bleed(card.done()), 0, stiff ? 256 : 0);
}

for (const dry of [false, true]) {
  const card = new Card(512, 512, [0, -256, 512, 256]);
  blade(card, [[1, 0, 6], [211, 0, 4], [301, 0, 0]], [1.8, 1.28, 0.7], 0.32);
  for (let i = -20; i <= 20; i++) {
    const a = i * 0.099, l = (222 + 78 * Math.cos(a) ** 4) * roll(dry ? 0.6 : 0.86, 1.02), b = roll(0.76, 1.22);
    const point = (r, w, twist = 0) => [196 + l * r * Math.cos(a + twist), l * r * Math.sin(a + twist), w];
    blade(card, [point(0, 1), point(0.49, 10), point(0.78, roll(5, 9)), point(1, 0, roll(-0.044, 0.044))], dry ? [b * 2.8, b, b * 1.65] : [b, b, b], 0.7);
  }
  page.lay(bleed(card.done()), dry ? 512 : 0, 512);
}

page.save(`${process.argv[2]}/palms`);

// Monkeypod. A twig forks in the plane of the light. The last leaflets are the largest.
const stem = [0.86, 0.72, 0.48];
const f = monkeypod.spray, pod = new Sheet(512 * f.leaves.length, 512), rad = Math.PI / 180;
const along = ([x, y], a, d, w) => [x + Math.cos(a) * d, y + Math.sin(a) * d, w];
const pairs = ([lo, hi]) => Math.floor(roll(lo, hi + 1));
function leaf(card, base, a) {
  const length = roll(...f.leaf), n = pairs(f.pairs), light = roll(0.68, 1.3), bend = roll(-0.19, 0.19);
  const spine = (t, w) => along(base, a + bend * t, length * 0.74 * t, w);
  blade(card, [spine(0, f.rachis[0]), spine(0.55, f.rachis[1]), spine(1, f.rachis[2])], stem, 0.3);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), long = roll(...f.pinna) * (0.75 + 0.25 * Math.sin(t * 2.4));
    for (const side of [-1, 1]) {
      const p = spine(0.23 + 0.76 * t + roll(-0.02, 0.01)), b = a + bend * t * 2 + side * (1.36 - 0.57 * t + roll(-0.13, 0.13));
      const count = pairs(f.leaflets), c = light * roll(0.82, 1.18);
      blade(card, [along(p, b, 0, f.rib[0]), along(p, b, long, f.rib[1])], stem, 0.24);
      for (let j = 0; j < count; j++) for (const sign of [-1, 1]) {
        const u = j / (count - 1), q = along(p, b, long * (0.14 + 0.83 * u + roll(-0.04, 0.03)));
        const turn = b + sign * (1.38 - 0.6 * u + roll(-0.2, 0.2)), l = roll(f.leaflet[0] * (1 + 0.35 * u), f.leaflet[1] * (0.91 + 0.09 * u)), w = l * roll(...f.width);
        const point = (v, width) => along(q, turn + 0.09 * sign * v, l * v, w * width), k = c * roll(0.72, 1.28);
        blade(card, [point(0, 0.08), point(0.32, 0.72), point(0.68, 1), point(0.92, 0.71), point(1, 0.23)],
          [k * roll(0.94, 1.22), k * 1.12, k * roll(0.76, 1.06)], roll(0.18, 0.46), Math.tan(rad * roll(-f.tilt, f.tilt)));
      }
    }
  }
}
for (const [i, leaves] of f.leaves.entries()) {
  seed = 73 + i * 317;
  const card = new Card(512, 512, [0, -f.size / 2, f.size, f.size / 2]), start = [0.009, 0], a = (i - 1) * 0.045;
  const twig = (p, angle, l, r) => {
    const point = (t, w) => along(p, angle + (t - 1) * 0.11, l * t, w * r);
    blade(card, [point(0, 1), point(0.45, 0.74), point(1, 0.28)], [0.46, 0.33, 0.19], 0.44, 0, true);
    return point;
  };
  const main = twig(start, a, f.spine, f.radius);
  leaf(card, main(1), a + roll(-0.18, 0.18));
  const extra = leaves - 1 - f.forks.length * 2;
  for (const [j, d] of f.forks.entries()) for (const side of [-1, 1]) {
    const b = a + side * rad * (f.turn[j] + roll(-9, 9)), shoot = twig(main((d + roll(-0.025, 0.025)) / f.spine), b, f.reach[j] * roll(0.8, 1.08), f.radius * 0.64);
    leaf(card, shoot(1), a + side * rad * (f.tip[j] + roll(-11, 11)));
    if (2 * j + (side + 1) / 2 < extra) leaf(card, shoot(0.58), a + side * rad * (f.lateral[j] + roll(-8, 8)));
  }
  pod.lay(bleed(card.done()), i * 512, 0);
}
pod.save(`${process.argv[2]}/monkeypod`);

// Mango. From the midrib to the edge of one face, lighter towards the point.
const m = mango.spray, ends = new Sheet(512 * m.forks.length, 512);
const face = { c: { w: 16, h: 16, d: [] } };
for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
  const c = Math.round(140 + x * 0.55 + Math.max(0, x - 9) * 1.9);
  face.c.d.push(...(!y && x < 14 ? [207, 190, 144] : [c, c, c]), 255);
}
function rosette(card, x, y, angle, young) {
  const count = young ? m.bronze.leaves : pairs(m.leaves), fan = m.fan[young ? 1 : 0];
  for (let j = 0; j < count; j++) {
    const turn = fan * (2 * (j + roll(0.05, 0.95)) / count - 1), a = rad * (angle + turn);
    const [px, py] = along([x, y], angle * rad, -m.nodes * Math.abs(turn) / fan);
    const tilt = rad * roll(-m.tilt, m.tilt), bend = rad * roll(...m.arc) * (a > 0 ? -1 : 1);
    const length = roll(m.length[0], young ? m.bronze.length : m.length[1]), width = roll(m.width[0], young ? m.bronze.width : m.width[1]) * 0.5 * Math.cos(tilt);
    const reach = Math.min(px - 0.012, length * roll(0.6, 0.98)), depth = roll(2, 32), light = roll(0.4, 1.46) * (Math.abs(turn) < 35 ? 1.12 : 1);
    const rgb = young ? [1.64, 0.71, 0.74] : [roll(0.78, 1.11), 1, roll(0.83, 1.18)];
    const points = [0.07, 0.2, 0.68, 0.94, 1, 0.91, 0.67, 0.32, 0].map((w, i) => {
      const t = i / 8, b = a + (young ? -a * 0.66 : bend * 0.46) * t;
      return [px + Math.cos(b) * reach * t, py + Math.sin(b) * reach * t, w * width, depth];
    });
    blade(card, points, rgb.map((v) => v * light), roll(0.23, 0.71), Math.tan(tilt), false, face);
  }
}
for (const [i, forks] of m.forks.entries()) {
  seed = 249 + 523 * i;
  const card = new Card(512, 512, [0, -m.size / 2, m.size, m.size / 2]), [, end, up] = forks.at(-1);
  const trunk = (x) => [x, up * x / end, m.radius * (1 - 0.72 * x / end)], wood = [0.53, 0.39, 0.22];
  blade(card, [trunk(0.005), trunk(end)], wood, 0.45, 0, true);
  for (const [j, [d, x, y, angle]] of forks.entries()) {
    const node = along([x, y], angle * rad, -m.nodes, 0.002);
    blade(card, [...(d ? [trunk(d), [(x + d) / 2, y * 0.37, 0.0027]] : []), node, [x, y, 0.0014]], wood, 0.38, 0, true);
    rosette(card, x, y, angle, i === m.bronze.at[0] && j === m.bronze.at[1]);
  }
  ends.lay(bleed(card.done()), i * 512, 0);
}
ends.save(`${process.argv[2]}/mango`);

// Chinese banyan. A pale midrib and a narrow sheen on the curve of each half.
const g = ficus.spray, figs = new Sheet(512 * g.forks.length, 512), wax = { c: { w: 32, h: 16, d: [] } };
for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
  const shine = 43 * Math.exp(-((y - 5 - x * 0.13) ** 2 / 5 + (x - 17) ** 2 / 124));
  const c = Math.round(137 + x * 0.45 + shine + 6 * Math.cos(1.38 * x - y * 0.84));
  wax.c.d.push(...(!y && x < 28 ? [198, 184, 132] : [c, c, c]), 255);
}
function figTwig(card, base, tip, radius) {
  const angle = Math.atan2(tip[1] - base[1], tip[0] - base[0]), reach = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
  const point = (t, w) => along(base, angle, reach * t, w), count = pairs(g.leaves), first = roll(0, 1) < 0.5 ? -1 : 1;
  blade(card, [point(0, radius), point(1, 0.0011)], [0.53, 0.41, 0.24], 0.42, 0, true);
  for (let j = 0; j < count; j++) {
    const t = j / (count - 1), side = j % 2 ? -first : first, young = j === count - 1;
    const node = point(1 - (1 - t) * Math.min(0.84, 0.19 / reach), 0.0011);
    const a = angle + side * rad * (g.fan[0] * (1 - t) + g.fan[1] * t + roll(-14, 14));
    const foot = along(node, a, roll(...g.stalk), 0.0008);
    blade(card, [node, foot], stem, 0.3);
    const tilt = rad * roll(-g.tilt, g.tilt), bend = roll(-0.19, 0.19), z = roll(2, 26);
    const length = roll(g.length[0], young ? g.young : g.length[1]), width = roll(...g.width) * 0.5 * Math.cos(tilt);
    const light = roll(0.62, 1.32), rgb = young ? [1.52, 1.26, 0.8] : [roll(0.87, 1.13), 1, roll(0.81, 1.09)];
    const points = [0.06, 0.59, 0.86, 0.97, 1, 0.94, 0.78, 0.48, 0.08].map((w, i) =>
      [...along(foot, a + bend * i / 8, length * i / 8, width * w), z]);
    blade(card, points, rgb.map((v) => v * light), roll(0.19, 0.62), Math.tan(tilt), false, wax);
  }
}
for (const [i, forks] of g.forks.entries()) {
  seed = 523 + 239 * i;
  const card = new Card(512, 512, [0, -g.size / 2, g.size, g.size / 2]), [, end, up] = forks.at(-1);
  for (const [d, x, y, a, b] of forks) {
    const h = up * d / end;
    figTwig(card, [d, h], [x, y], d ? 0.0024 : g.radius);
    if (a) figTwig(card, [(d + x) / 2, (h + y) / 2], [a, b], 0.0016);
  }
  figs.lay(bleed(card.done()), i * 512, 0);
}
figs.save(`${process.argv[2]}/ficus`);
