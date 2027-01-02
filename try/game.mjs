// node game.mjs <url> <out folder> [seconds at most]: starts the real game on Direct3D 11 and writes down when the page stood still and which shaders were late.
import pw from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
// url: an address, or dist:<folder>#<place> for a build of this branch.
let [, , url, out, most = '240'] = process.argv; const rest = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
if (url.startsWith('dist:')) {
  const [dir, at = ''] = url.slice(5).split('#'), kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
  createServer((q, a) => { const f = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace('/jetpack-city', ''); try { const body = readFileSync(join(dir, f === '/' ? 'index.html' : f)); a.writeHead(200, { 'content-type': kinds[extname(f) || '.html'] ?? 'application/octet-stream' }).end(body); } catch { a.writeHead(404).end(); } }).listen(5601, '127.0.0.1');
  url = 'http://127.0.0.1:5601/jetpack-city/' + (at ? '#' + at : '');
}
const b = await pw.chromium.launch({ channel: 'chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'd3d11-warp'}`, '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-shader-disk-cache', '--disable-gpu-watchdog'] });
const c = await b.newContext({ viewport: { width: 480, height: 270 } }), p = await c.newPage(); p.setDefaultTimeout(600000);
await p.route(/goatcounter/, (r) => r.abort());
await p.addInitScript(readFileSync(new URL('./hook.js', import.meta.url), 'utf8'));
await p.addInitScript(() => {
  const G = WebGL2RenderingContext.prototype, link = G.linkProgram, open = []; window.__stood = []; window.__late = [];
  G.linkProgram = function (g) { const r = link.call(this, g); open.push({ gl: this, g, r: window.__programs.at(-1) }); return r; };
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(); if (now - last > 400) window.__stood.push([Math.round(last), Math.round(now - last)]); last = now;
    for (let i = open.length - 1; i >= 0; i--) { const { gl, g, r } = open[i]; if (!gl.isProgram(g) || gl.getProgramParameter(g, 0x91b1)) { r.done = Math.round(performance.now()); open.splice(i, 1); } }
  }, 50);
});
p.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 200)));
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('page:', m.text().slice(0, 200)); });
const t0 = Date.now(); await p.goto(url, { waitUntil: 'commit' });
let riding = 0;
while (Date.now() - t0 < +most * 1000) {
  const s = await p.evaluate(() => ({ mode: window.ride?.info().mode, now: Math.round(performance.now()), all: window.__programs.length, done: window.__programs.filter((r) => r.done).length })).catch((e) => ({ mode: 'broken ' + e.message.slice(0, 80) }));
  console.log(Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(s));
  if (s.mode === 'riding' && !riding) riding = Date.now(); if (riding && Date.now() - riding > 30000) break;
  await rest(5000);
}
const r = await p.evaluate(() => ({ stood: window.__stood, marks: performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]), list: window.__programs.map((r, i) => ({ i, name: /#define SHADER_NAME (.*)/.exec(r.fs)?.[1] ?? '?', at: r.at, done: r.done, drawn: r.drawn, size: r.fs.length })) }));
writeFileSync(out + '/game.json', JSON.stringify(r));
await p.screenshot({ path: out + '/game.png', timeout: 60000 }).catch((e) => console.log('no picture', e.message.slice(0, 80)));
console.log('MARKS', r.marks.map((m) => m.join(' ')).join(' | ')); console.log('STOOD STILL', r.stood.map((m) => `${m[1]} ms at ${m[0]}`).join(' | '));
console.log('SLOWEST', r.list.filter((x) => (x.done ?? 1e9) - x.at > 1500).sort((x, y) => (y.done ?? 1e9) - y.at - ((x.done ?? 1e9) - x.at)).slice(0, 50).map((x) => `#${x.i} ${x.name} asked ${x.at} took ${x.done ? x.done - x.at : 'never'} drawn ${JSON.stringify(x.drawn)}`).join('\n'));
await b.close(); process.exit(0);
