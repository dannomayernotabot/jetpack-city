// node game.mjs <url> <out folder> [seconds at most] [starts]: starts the real game on Direct3D 11 and writes down when the page stood still, which calls held it up and which shaders were late.
// The second start has the same profile, and with it the browser's shader cache. SLOW=1 ANGLE=metal plays Direct3D on a Mac, see slow.js.
import pw from 'playwright-core';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
// url: an address, or dist:<folder>#<place> for a build of this branch.
let [, , url, out, most = '240', starts = '2'] = process.argv; const rest = (ms) => new Promise((r) => setTimeout(r, ms)), slow = process.env.SLOW; mkdirSync(out, { recursive: true });
if (url.startsWith('dist:')) {
  const [dir, at = ''] = url.slice(5).split('#'), kinds = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json' };
  createServer((q, a) => { const f = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace('/jetpack-city', ''); try { const body = readFileSync(join(dir, f === '/' ? 'index.html' : f)); a.writeHead(200, { 'content-type': kinds[extname(f) || '.html'] ?? 'application/octet-stream' }).end(body); } catch { a.writeHead(404).end(); } }).listen(5601, '127.0.0.1');
  url = 'http://127.0.0.1:5601/jetpack-city/' + (at ? '#' + at : '');
}
const profile = join(process.env.RUNNER_TEMP ?? tmpdir(), 'jetpack-profile-' + process.pid), angle = process.env.ANGLE ?? 'd3d11-warp';
for (let n = 1; n <= +starts; n++) {
  const c = await pw.chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width: 480, height: 270 }, ...(slow && { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' }), args: [`--use-angle=${angle}`, '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(600000);
  console.log('START', n);
  await p.route(/goatcounter/, (r) => r.abort());
  if (slow) { await p.addInitScript(`window.__slow = ${+slow}`); await p.addInitScript(readFileSync(new URL('./slow.js', import.meta.url), 'utf8')); }
  await p.addInitScript(readFileSync(new URL('./hook.js', import.meta.url), 'utf8'));
  await p.addInitScript(() => {
    const G = WebGL2RenderingContext.prototype, link = G.linkProgram, fence = G.fenceSync, look = G.clientWaitSync, away = G.deleteSync, flush = G.flush, ask = G.getProgramParameter, open = []; window.__stood = []; window.__held = []; window.__said = []; window.__card = []; window.__gaps = [];
    G.linkProgram = function (g) { const r = link.call(this, g); g.__no = window.__programs.length - 1; open.push({ gl: this, g, r: window.__programs.at(-1) }); return r; };
    // Which call waited for the card, and who made it.
    for (const k of Object.getOwnPropertyNames(G)) {
      const d = Object.getOwnPropertyDescriptor(G, k); if (typeof d.value !== 'function' || k === 'constructor') continue;
      const was = d.value; G[k] = function (...a) { const t = performance.now(), v = was.apply(this, a), ms = performance.now() - t; if (ms > 60) window.__held.push([k, Math.round(t), Math.round(ms), a[0] instanceof WebGLProgram ? a[0].__no : '', new Error().stack.split('\n').slice(2, 8).map((l) => l.trim().replace(/^at /, '').replace(/\(.*\//, '(').slice(0, 50)).join(' < ')]); return v; };
    }
    let last = performance.now(), said = '';
    setInterval(() => {
      const now = performance.now(); if (now - last > 400) window.__stood.push([Math.round(last), Math.round(now - last)]); last = now;
      const s = document.getElementById('status')?.textContent, far = +(/[\d.]+/.exec(document.getElementById('gauge')?.style.transform ?? '')?.[0] ?? 0), gone = document.getElementById('cover')?.classList.contains('gone') ? 'GONE' : s; if (gone !== said || far - (window.__said.at(-1)?.[2] ?? 0) > 0.09) window.__said.push([Math.round(now), said = gone, +far.toFixed(2)]);
      for (let i = open.length - 1; i >= 0; i--) { const { gl, g, r } = open[i]; if (ask.call(gl, g, 0x91b1)) { r.done = Math.round(performance.now()); open.splice(i, 1); } }
    }, 50);
    // How long the card's own thread does not answer. A fence can be looked at without waiting for it.
    let gl = null, f = null, sent = 0; const made = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...a) { const c = made.apply(this, a); if (a[0] === 'webgl2' && this.id === 'view') gl = c; return c; };
    setInterval(() => {
      if (!gl || gl.isContextLost()) return; const now = performance.now();
      if (f) { if (look.call(gl, f, 0, 0) === gl.TIMEOUT_EXPIRED) return; if (now - sent > 400) window.__card.push([Math.round(sent), Math.round(now - sent)]); away.call(gl, f); }
      f = fence.call(gl, gl.SYNC_GPU_COMMANDS_COMPLETE, 0); flush.call(gl); sent = now;
    }, 30);
    // How long the whole browser shows nothing new: the pictures of the page itself.
    let pic = performance.now(); const tick = () => { const now = performance.now(); if (now - pic > 700) window.__gaps.push([Math.round(pic), Math.round(now - pic)]); pic = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  });
  p.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 200)));
  p.on('console', (m) => { if (/error|warning/.test(m.type()) && !/404/.test(m.text())) console.log('page:', m.text().slice(0, 200)); });
  const cdp = await c.newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 5000 }); await cdp.send('Profiler.start');
  // What the whole browser does once the cover is about to go, up to the end.
  if (n === 1 && !slow) { const parts = []; cdp.on('Tracing.dataCollected', ({ value }) => parts.push(...value.filter((e) => e.ph === 'M' || (e.dur ?? 0) > 20000))); cdp.once('Tracing.tracingComplete', () => writeFileSync(`${out}/trace.json.gz`, gzipSync(JSON.stringify(parts))));
    setTimeout(() => cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'gpu', 'viz', 'base', 'gpu.angle', 'disabled-by-default-gpu.angle', 'blink.user_timing'] } }).catch(() => {}), 50000); setTimeout(() => cdp.send('Tracing.end').catch(() => {}), 92000); }
  const t0 = Date.now(); await p.goto(url, { waitUntil: 'commit' });
  let riding = 0, flying = 0;
  while (Date.now() - t0 < +most * 1000) {
    const s = await p.evaluate(() => ({ mode: window.ride?.info().mode, now: Math.round(performance.now()), all: window.__programs.length, done: window.__programs.filter((r) => r.done).length, fly: window.ride?.info().fly.toFixed(2), failed: document.body.classList.contains('stuck') })).catch((e) => ({ mode: 'broken ' + e.message.slice(0, 80) }));
    console.log(Math.round((Date.now() - t0) / 1000) + ' s', JSON.stringify(s));
    if (s.failed) break;
    if (s.mode === 'flying' && !flying) flying = Date.now(); if (flying && !slow && angle !== 'metal' && Date.now() - flying > 30000) break;
    if (s.mode === 'riding' && !riding) riding = Date.now(); if (riding && Date.now() - riding > 10000) break;
    await rest(5000);
  }
  const r = await p.evaluate(() => ({ now: performance.now(), stood: window.__stood, held: window.__held, said: window.__said, gaps: window.__gaps, card: window.__card, marks: performance.getEntriesByType('mark').map((m) => [m.name, Math.round(m.startTime)]), list: window.__programs.map((r, i) => ({ i, name: [/#define SHADER_NAME (.+)/.exec(r.fs)?.[1] ?? '', /#define SHADER_TYPE (\w+)/.exec(r.fs)?.[1] ?? '', ...['MOVES', 'MIRROR', 'OPAQUE', 'ALPHA_TO_COVERAGE'].filter((d) => new RegExp('#define ' + d + '\\b').test(r.fs))].join(' '), at: r.at, done: r.done, drawn: r.drawn, size: r.fs.length })) }));
  writeFileSync(`${out}/game${n}.json`, JSON.stringify(r));
  await Promise.race([cdp.send('Profiler.stop').then(({ profile }) => writeFileSync(`${out}/game${n}.cpuprofile`, JSON.stringify(profile))), rest(60000)]).catch((e) => console.log('no profile', e.message));
  await p.screenshot({ path: `${out}/game${n}.png`, timeout: 60000 }).catch((e) => console.log('no picture', e.message.slice(0, 80)));
  // Only until somebody rides away: without a graphics card each picture of the flight takes a second there.
  const ready = (r.marks.find((m) => m[0] === 'city: ready')?.[1] ?? 1e9) + 3000, list = (a) => a.filter((m) => m[0] < ready).map((m) => `${m[1]} ms at ${m[0]}`).join(' | ') + `, and ${a.filter((m) => m[0] >= ready).length} in the flight`;
  console.log('MARKS', r.marks.map((m) => m.join(' ')).join(' | '));
  console.log('STOOD STILL page:', list(r.stood)); console.log('STOOD STILL its pictures:', list(r.gaps)); console.log('STOOD STILL card:', list(r.card));
  console.log('MARKS said', r.said.map((m) => m.join(' ')).join(' | '));
  for (const h of r.held.filter((h) => h[1] < ready).sort((a, b) => b[2] - a[2]).slice(0, 12)) console.log(`#0 HELD ${h[2]} ms at ${h[1]} by ${h[0]} ${h[3]}: ${h[4]}`);
  // Direct3D builds whatever fills two pictures a second time at its first draw.
  const twice = r.list.filter((x) => x.drawn['11']); console.log('MARKS built twice:', twice.length, 'of', r.list.length, twice.map((x) => `#${x.i} ${x.name} ${x.size} characters, drawn at ${x.drawn['11']}`).join(' | '));
  console.log('SLOWEST', r.list.filter((x) => (x.done ?? 1e9) - x.at > 1500).sort((x, y) => (y.done ?? 1e9) - y.at - ((x.done ?? 1e9) - x.at)).slice(0, 12).map((x) => `#${x.i} ${x.name} asked ${x.at} took ${x.done ? x.done - x.at : 'never'} drawn ${JSON.stringify(x.drawn)}`).join('\n'));
  await c.close();
  // The browser keeps what was built only up to a certain size for each shader: the largest pieces that it kept.
  for (const d of readdirSync(profile, { recursive: true, withFileTypes: true }).filter((d) => d.isDirectory() && /GPUCache|ShaderCache|GpuCache/i.test(d.name))) { const at = join(d.parentPath, d.name), l = readdirSync(at).map((f) => statSync(join(at, f)).size).sort((a, b) => b - a); console.log('MARKS kept in', d.name, l.length, 'files,', l.reduce((a, b) => a + b, 0), 'bytes, the largest', l.slice(0, 12).join(' ')); }
}
process.exit(0);
