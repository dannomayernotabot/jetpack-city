import fs from 'node:fs';
import { originAt, tileSize } from '../../src/shared/geo.ts';
import { Pack, STEPS, indexOfSquares } from '../seattle/pack.mjs';
import { clamp, mx, my, Near } from '../seattle/shape.mjs';
import { treeSpots } from '../seattle/trees.mjs';
import data from '../../cities/honolulu/data.json' with { type: 'json' };

const [south, west, north, east] = data.area, size = tileSize(originAt((south + north) / 2, west));
const fileOf = (x, y) => `s-trees-${x}-${y}.bin`;

function group(latin, common) {
  const genus = latin.split(' ')[0];
  if (genus === 'Cocos') return 'coconut';
  if (['Pritchardia', 'Livistona', 'Chamaerops', 'Acoelorrhaphe'].includes(genus)) return 'fan palm';
  if (genus === 'Phoenix' || /\bpalm\b/i.test(common)) return 'feather palm';
  if (latin === 'Albizia saman' || latin === 'Samanea saman') return 'monkeypod';
  if (genus === 'Mangifera') return 'mango';
  if (genus === 'Ficus') return 'banyan';
  if (genus === 'Casuarina') return 'ironwood';
  if (genus === 'Araucaria') return 'cook pine';
  if (genus === 'Cassia') return 'shower tree';
  if (genus === 'Delonix') return 'poinciana';
  if (/^Tabebuia (heterophylla|rosea|pallida)$/.test(latin) || latin === 'Handroanthus impetiginosus') return 'pink tecoma';
  if (genus === 'Plumeria' || /^Tabebuia (berteroi|roseoalba)$/.test(latin)) return 'white tecoma';
  return 'tropical evergreen';
}

// Radius in metres. A palm grows mostly upwards, a rain tree outwards.
function crown(name, h) {
  switch (name) {
    case 'coconut': return clamp(2.5 + h * .22, 2, 5.4);
    case 'feather palm': return clamp(1 + h * .24, 1, 4.1);
    case 'fan palm': return clamp(1 + h * .17, 1, 2.5);
    case 'monkeypod': return Math.min(11, h * .87);
    case 'poinciana': return Math.min(9, h * .84);
    case 'mango': return Math.min(9, h * .56);
    case 'banyan': return Math.min(12, h * .64);
    case 'ironwood': return Math.min(6, h * .24);
    case 'cook pine': return Math.min(3.2, h * .14);
    case 'shower tree': return Math.min(8, h * .59);
    case 'pink tecoma': return Math.min(6, h * .42);
    case 'white tecoma': return Math.min(5, h * .5);
    default: return Math.min(9, h * .46);
  }
}

function medians(rows, by) {
  const out = new Map();
  for (const [key, list] of Map.groupBy(rows, by)) {
    const a = list.map(t => t.h).sort((a, b) => a - b);
    out.set(key, (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2);
  }
  return out;
}

// Quoted fields may contain commas, doubled quotes and line breaks.
function* records(text) {
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { field += c; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(field.trim()); field = '';
      if (c === '\n') { yield row; row = []; }
    } else field += c;
  }
  if (quoted) throw Error('Unclosed CSV field');
  if (row.length || field) yield [...row, field.trim()];
}

export function squares(text) {
  const csv = records(text), head = csv.next().value;
  const columns = ['scientific_name', 'common_name', 'latitude_coordinate', 'longitude_coordinate', 'height_M', 'diameter_breast_height_CM', 'retired_date'].map(k => head.indexOf(k));
  if (columns.includes(-1)) throw Error('Missing tree survey columns');
  const rows = [];
  for (const row of csv) {
    const [latin, common, lat, lon, height, cm, retired] = columns.map(i => row[i]);
    if (!latin || latin === 'NA' || (retired && retired !== 'NA') || !(lat >= south && lat <= north && lon >= west && lon <= east)) continue;
    // Feet were converted the wrong way round.
    const h = height / 3.28084 / 3.28084, trunk = cm > 0 && cm < 1000 ? cm / 100 : 0;
    rows.push({ latin, name: group(latin, common), u: mx(+lon), v: my(+lat), h: h >= 1 && h <= 40 ? h : 0, trunk });
  }
  const measured = rows.filter(t => t.h), species = medians(measured, t => t.latin), groups = medians(measured, t => t.name);
  const near = new Near(4), tiles = new Map(), steps = STEPS / 8;
  for (const t of rows) {
    const h = t.h || species.get(t.latin) || groups.get(t.name);
    if (!h) throw Error(`No heights for ${t.name}`);
    // Check across square edges, both on the ground and after packing.
    const x = t.u * size, z = t.v * size, u = Math.round(t.u * steps) / steps, v = Math.round(t.v * steps) / steps;
    if (near.at(x, z).some(p => Math.hypot(x - p.ax, z - p.az) < 1 || Math.hypot(u - p.u, v - p.v) * size < 1)) continue;
    near.add({ ax: x, az: z, bx: x, bz: z, u, v }, 1.5);
    const tx = Math.floor(u), ty = Math.floor(v), file = fileOf(tx, ty);
    if (!tiles.has(file)) tiles.set(file, { tx, ty, trees: [] });
    tiles.get(file).trees.push({ x: (u - tx) * size, z: (v - ty) * size, name: t.name, h, r: crown(t.name, h), trunk: t.trunk });
  }
  return tiles;
}

// Where a crown reaches across a seam, the next square needs only its centre and radius, not another tree or another fetch.
export function packed({ tx, ty, trees }, tiles) {
  const pack = new Pack(size), edge = [];
  treeSpots(pack, trees);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (!i && !j) continue;
    for (const t of tiles.get(fileOf(tx + i, ty + j))?.trees ?? []) {
      const x = t.x + i * size, z = t.z + j * size;
      if (Math.hypot(x - clamp(x, 0, size), z - clamp(z, 0, size)) >= Math.max(8, t.r)) continue;
      edge.push([x, z]);
      pack.list('edge.r').push(Math.round(t.r * 10));
    }
  }
  if (edge.length) pack.shapes('edge', [edge]);
  return pack.done();
}

if (import.meta.main) {
  if (!process.argv[2]) throw Error('Usage: node tools/honolulu/trees.mjs <csv>');
  const tiles = squares(fs.readFileSync(process.argv[2], 'utf8')), dir = 'public/honolulu/';
  if (!tiles.size) throw Error('No trees in the survey');
  fs.mkdirSync(dir, { recursive: true });
  for (const [file, tile] of tiles) fs.writeFileSync(dir + file, packed(tile, tiles));
  for (const file of fs.readdirSync(dir)) if (/^s-trees-\d+-\d+\.bin$/.test(file) && !tiles.has(file)) fs.unlinkSync(dir + file);
  indexOfSquares(dir);
  const trees = [...tiles.values()].flatMap(tile => tile.trees);
  console.log(`${trees.length} trees in ${tiles.size} squares`, Object.fromEntries([...Map.groupBy(trees, t => t.name)].map(([name, list]) => [name, list.length])));
}
