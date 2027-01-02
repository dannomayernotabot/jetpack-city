// node replay.mjs <programs.json.gz> <shard> <shards> <out.json>: builds each program by itself in Chrome on Direct3D 11 and says how long that takes.
import pw from 'playwright-core';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
const [, , file, shard, shards, out] = process.argv, { list, rounds } = JSON.parse(gunzipSync(readFileSync(file)).toString()), seen = new Set();
// With rounds every machine builds all of them that many times, in another order each time: the machines differ by half. One constant changes each time, so that nothing comes from a cache.
const again = rounds && Array.from({ length: rounds }, (_, k) => list.map((r, i) => ({ ...r, k, sort: Math.sin((i + 1) * (k + 1 + 7 * +shard) * 12.9898), fs: r.fs.replace('#define EPSILON 1e-6', `#define EPSILON 1.0${k}${shard}e-6`) })).sort((a, b) => a.sort - b.sort)).flat();
const mine = again || list.filter((r) => { const k = r.vs + r.fs; if (seen.has(k)) return false; seen.add(k); return true; }).filter((r, i) => i % +shards === +shard);
const server = createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end('<canvas id=c width=64 height=64></canvas>'); }).listen(5599, '127.0.0.1');
const b = await pw.chromium.launch({ channel: 'chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'd3d11-warp'}`, '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-shader-disk-cache', '--disable-gpu-watchdog', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); p.setDefaultTimeout(600000);
p.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
await p.goto('http://127.0.0.1:5599/');
console.log(await p.evaluate(() => {
  const gl = (window.gl = document.getElementById('c').getContext('webgl2', { antialias: false })); window.dbg = gl.getExtension('WEBGL_debug_shaders'); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear'); const e = gl.getExtension('WEBGL_debug_renderer_info');
  const fb = (n) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); const at = []; for (let i = 0; i < n; i++) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 4, 4); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); at.push(gl.COLOR_ATTACHMENT0 + i); } gl.drawBuffers(at); gl.bindTexture(gl.TEXTURE_2D, null); return f; };
  window.fbs = { 1: fb(1), 2: fb(2) }; return gl.getParameter(e.UNMASKED_RENDERER_WEBGL) + ' | parallel ' + !!gl.getExtension('KHR_parallel_shader_compile');
}));
const all = [];
for (const r of mine) {
  const o = await p.evaluate((r) => {
    const gl = window.gl, now = () => performance.now(), sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.getShaderParameter(x, gl.COMPILE_STATUS); return x; };
    const t0 = now(), v = sh(gl.VERTEX_SHADER, r.vs), f = sh(gl.FRAGMENT_SHADER, r.fs), t1 = now(), g = gl.createProgram();
    gl.attachShader(g, v); gl.attachShader(g, f); for (const [i, n] of r.bind ?? []) gl.bindAttribLocation(g, i, n);
    gl.linkProgram(g); const ok = gl.getProgramParameter(g, gl.LINK_STATUS), t2 = now(), log = ok ? '' : (gl.getProgramInfoLog(g) || gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v) || '').slice(0, 300);
    const draws = {}; let hlsl = [0, 0];
    if (ok) {
      gl.useProgram(g); let unit = 0; const n = gl.getProgramParameter(g, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(g, i), big = [gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_3D, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW, gl.INT_SAMPLER_2D_ARRAY, gl.UNSIGNED_INT_SAMPLER_2D_ARRAY].includes(u.type); if (big) gl.uniform1iv(gl.getUniformLocation(g, u.name), Array.from({ length: u.size }, () => unit++)); }
      const px = new Float32Array(4);
      for (const k of Object.keys(r.drawn).length ? Object.keys(r.drawn) : ['11']) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, k === 'page' ? null : window.fbs[k.length > 1 ? 2 : 1]); if (k.length === 2) gl.drawBuffers([gl.COLOR_ATTACHMENT0, k[1] === '1' ? gl.COLOR_ATTACHMENT1 : gl.NONE]);
        gl.viewport(0, 0, 4, 4); const a = now(); gl.drawArrays(gl.TRIANGLES, 0, 3); const e = gl.getError(); if (k === 'page') gl.finish(); else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px); draws[k] = Math.round(now() - a); if (e) draws[k] += ' e' + e;
      }
      hlsl = [v, f].map((x) => (window.dbg?.getTranslatedShaderSource(x) ?? '').length);
      if (t2 - t1 > 1500 || r.keep) window.slow = [v, f].map((x) => window.dbg?.getTranslatedShaderSource(x) ?? '');
    }
    const slow = window.slow; window.slow = undefined; gl.deleteProgram(g); gl.deleteShader(v); gl.deleteShader(f);
    return { compile: Math.round(t1 - t0), link: Math.round(t2 - t1), draws, ok, log, hlsl, slow };
  }, r);
  all.push({ k: r.k, i: r.i, name: r.name, at: r.at, drawn: r.drawn, glsl: [r.vs.length, r.fs.length], ...o });
  if (o.link > 700 || !o.ok) console.log(`#${r.i} ${r.name} compile ${o.compile} link ${o.link} draws ${JSON.stringify(o.draws)} ${o.ok ? '' : 'FAILED ' + o.log}`);
}
// What Microsoft's own compiler makes of the kept ones, with the line of the HLSL before each instruction.
const kits = 'C:/Program Files (x86)/Windows Kits/10/bin', fxc = existsSync(kits) ? readdirSync(kits).map((d) => `${kits}/${d}/x64/fxc.exe`).filter((f) => existsSync(f)).at(-1) : null;
if (fxc && +shard === 0) for (const k of list.filter((r) => r.keep)) {
  const r = all.find((q) => q.i === k.i && q.slow); if (!r) continue; r.hlslText = /\/\/ COMPILER INPUT HLSL BEGIN([\s\S]*)\/\/ COMPILER INPUT HLSL END/.exec(r.slow[1])?.[1] ?? ''; writeFileSync('a.hlsl', r.hlslText);
  const t = performance.now(), o = spawnSync(fxc, ['/nologo', '/T', 'ps_5_0', '/O2', '/Zi', '/E', 'main', '/Fc', 'a.asm', 'a.hlsl'], { encoding: 'utf8' }); r.fxc = Math.round(performance.now() - t); r.said = String(o.stderr).slice(0, 2000);
  try { r.asm = readFileSync('a.asm', 'utf8'); } catch { r.asm = r.said; }
}
for (const r of all) delete r.slow;
writeFileSync(out, JSON.stringify(all));
console.log('TOTAL', all.length, 'programs; compile', all.reduce((s, r) => s + r.compile, 0), 'link', all.reduce((s, r) => s + r.link, 0), 'draws', all.reduce((s, r) => s + Object.values(r.draws).reduce((q, d) => q + parseInt(d), 0), 0), 'ms');
await b.close(); server.close(); process.exit(0);
