// node game.mjs <url> <out folder> [seconds at most] [starts]: starts the real game on Direct3D 11 and writes down when the page stood still, which calls held it up and which shaders were late.
// The second start has the same profile, and with it the browser's shader cache.
import pw from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
// url: an address, or dist:<folder>#<place> for a build of this branch.
let [, , url, out, most = '240', starts = '2'] = process.argv; const rest = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
if (url.startsWith('dist:')) {
  const [dir, at = ''] = url.slice(5).split('#'), kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
  createServer((q, a) => { const f = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace('/jetpack-city', ''); try { const body = readFileSync(join(dir, f === '/' ? 'index.html' : f)); a.writeHead(200, { 'content-type': kinds[extname(f) || '.html'] ?? 'application/octet-stream' }).end(body); } catch { a.writeHead(404).end(); } }).listen(5601, '127.0.0.1');
  url = 'http://127.0.0.1:5601/jetpack-city/' + (at ? '#' + at : '');
}
const profile = join(process.env.RUNNER_TEMP ?? '/tmp', 'profile-' + process.pid), angle = process.env.ANGLE ?? 'd3d11-warp';
for (let n = 1; n <= +starts; n++) {
  const c = await pw.chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width: 480, height: 270 }, args: [`--use-angle=${angle}`, '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(600000);
  console.log('START', n);
  await p.route(/goatcounter/, (r) => r.abort());
  await p.addInitScript(readFileSync(new URL('./hook.js', import.meta.url), 'utf8'));
  await p.addInitScript(() => {
    const G = WebGL2RenderingContext.prototype, link = G.linkProgram, open = []; window.__stood = []; window.__held = []; window.__said = [];
    G.linkProgram = function (g) { const r = link.call(this, g); g.__no = window.__programs.length - 1; open.push({ gl: this, g, r: window.__programs.at(-1) }); return r; };
    // Which call waited for the card, and who made it.
    for (const k of Object.getOwnPropertyNames(G)) {
      const d = Object.getOwnPropertyDescriptor(G, k); if (typeof d.value !== 'function' || k === 'constructor') continue;
      const was = d.value; G[k] = function (...a) { const t = performance.now(), v = was.apply(this, a), ms = performance.now() - t; if (ms > 60) window.__held.push([k, Math.round(t), Math.round(ms), a[0] instanceof WebGLProgram ? a[0].__no : '', new Error().stack.split('\n').slice(2, 9).map((l) => l.trim().replace(/^at /, '').replace(/\(.*\//, '(').slice(0, 60)).join(' < ')]); return v; };
    }
    let last = performance.now(), said = '';
    setInterval(() => {
      const now = performance.now(); if (now - last > 400) window.__stood.push([Math.round(last), Math.round(now - last)]); last = now;
      const s = document.getElementById('status')?.textContent, gone = document.getElementById('cover')?.classList.contains('gone') ? 'GONE' : s + ' ' + (/[\d.]+/.exec(document.getElementById('gauge')?.style.transform ?? '')?.[0].slice(0, 4) ?? ''); if (gone !== said) window.__said.push([Math.round(now), said = gone]);
      for (let i = open.length - 1; i >= 0; i--) { const { gl, g, r } = open[i]; if (!gl.isProgram(g) || gl.getProgramParameter(g, 0x91b1)) { r.done = Math.round(performance.now()); open.splice(i, 1); } }
    }, 50);
    // How long the whole browser shows nothing new: the pictures of the page itself.
    window.__gaps = []; let pic = performance.now(); const tick = () => { const now = performance.now(); if (now - pic > 700) window.__gaps.push([Math.round(pic), Math.round(now - pic)]); pic = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  });
  p.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('page:', m.text().slice(0, 200)); });
  const t0 = Date.now(); await p.goto(url, { waitUntil: 'commit' });
  let riding = 0;
  while (Date.now() - t0 < +most * 1000) {
    const s = await p.evaluate(() => ({ mode: window.ride?.info().mode, now: Math.round(performance.now()), all: window.__programs.length, done: window.__programs.filter((r) => r.done).length, says: document.getElementById('status')?.textContent, failed: document.body.classList.contains('stuck') })).catch((e) => ({ mode: 'broken ' + e.message.slice(0, 80) }));
    console.log(Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(s));
    if (s.failed) break;
    if (s.mode === 'riding' && !riding) riding = Date.now(); if (riding && Date.now() - riding > 20000) break;
    await rest(5000);
  }
  const r = await p.evaluate(() => ({ stood: window.__stood, held: window.__held, said: window.__said, gaps: window.__gaps, marks: performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]), list: window.__programs.map((r, i) => ({ i, name: /#define SHADER_NAME (.*)/.exec(r.fs)?.[1] ?? '?', at: r.at, done: r.done, drawn: r.drawn, size: r.fs.length })) }));
  writeFileSync(`${out}/game${n}.json`, JSON.stringify(r));
  await p.screenshot({ path: `${out}/game${n}.png`, timeout: 60000 }).catch((e) => console.log('no picture', e.message.slice(0, 80)));
  console.log('MARKS', r.marks.map((m) => m.join(' ')).join(' | ')); console.log('STOOD STILL', r.stood.map((m) => `${m[1]} ms at ${m[0]}`).join(' | '));
  console.log('STOOD STILL pictures of the page', r.gaps.map((m) => `${m[1]} ms at ${m[0]}`).join(' | '));
  console.log('MARKS said', r.said.map((m) => `${m[0]} ${m[1]}`).join(' | '));
  for (const h of r.held.sort((a, b) => b[2] - a[2]).slice(0, 25)) console.log(`#0 HELD ${h[2]} ms at ${h[1]} by ${h[0]} ${h[3]}: ${h[4]}`);
  console.log('SLOWEST', r.list.filter((x) => (x.done ?? 1e9) - x.at > 1500).sort((x, y) => (y.done ?? 1e9) - y.at - ((x.done ?? 1e9) - x.at)).slice(0, 12).map((x) => `#${x.i} ${x.name} asked ${x.at} took ${x.done ? x.done - x.at : 'never'} drawn ${JSON.stringify(x.drawn)}`).join('\n'));
  await c.close();
}
process.exit(0);
