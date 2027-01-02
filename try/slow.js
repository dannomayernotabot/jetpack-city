// Runs in the page before the game and plays Direct3D on any other computer: four workers build the shaders, each takes its time, and one that fills two pictures
// is built again by the card's own thread when it is first drawn. Whatever asks the card for an answer waits for that thread. window.__slow: how slow, 1 is about GitHub's Windows machine.
(() => {
  const G = WebGL2RenderingContext.prototype, slow = window.__slow ?? 1, now = () => performance.now(), src = new WeakMap(), kinds = new WeakMap(), rec = new WeakMap(), workers = [0, 0, 0, 0], fences = new WeakMap();
  const cost = (n) => slow * (n > 140000 ? 64000 : n > 120000 ? 9000 : n > 90000 ? 1800 : n > 70000 ? 300 : n > 8000 ? 120 : 25);
  let free = 0, program = null, fb = null; const two = new WeakMap(), card = () => Math.max(free, now());
  const rest = (until) => { while (now() < until); };
  const wrap = (name, f) => { const was = G[name]; G[name] = function (...a) { return f.call(this, was, a); }; };
  wrap('createShader', function (was, a) { const s = was.apply(this, a); kinds.set(s, a[0]); return s; });
  wrap('shaderSource', function (was, a) { src.set(a[0], a[1]); return was.apply(this, a); });
  wrap('attachShader', function (was, a) { if (kinds.get(a[1]) === this.FRAGMENT_SHADER) { const s = src.get(a[1]); rec.set(a[0], { cost: cost(s.length), two: /out highp vec4 gMark/.test(s), drawn: new Set() }); } return was.apply(this, a); });
  wrap('linkProgram', function (was, a) { const r = rec.get(a[0]), i = workers.indexOf(Math.min(...workers)); r.done = workers[i] = Math.max(workers[i], now()) + r.cost; return was.apply(this, a); });
  wrap('useProgram', function (was, a) { program = a[0]; return was.apply(this, a); });
  wrap('bindFramebuffer', function (was, a) { if (a[0] !== this.READ_FRAMEBUFFER) fb = a[1]; return was.apply(this, a); });
  wrap('drawBuffers', function (was, a) { if (fb) two.set(fb, a[0].filter((x) => x).length > 1); return was.apply(this, a); });
  for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) wrap(n, function (was, a) {
    const r = program && rec.get(program), k = !!(r?.two && two.get(fb)); if (r && !r.drawn.has(k)) { r.drawn.add(k); free = Math.max(card(), r.done) + (k ? r.cost : 0); }
    return was.apply(this, a);
  });
  wrap('getProgramParameter', function (was, a) { const r = rec.get(a[0]); if (a[1] === 0x91b1) return now() >= r.done && was.apply(this, a); rest(Math.max(card(), r.done)); return was.apply(this, a); });
  for (const n of ['getProgramInfoLog', 'getShaderInfoLog', 'readPixels', 'getError', 'getActiveUniform', 'checkFramebufferStatus']) wrap(n, function (was, a) { const r = n === 'getProgramInfoLog' && rec.get(a[0]); rest(r ? Math.max(card(), r.done) : free); return was.apply(this, a); });
  wrap('fenceSync', function (was, a) { const f = was.apply(this, a); fences.set(f, free); return f; });
  wrap('clientWaitSync', function (was, a) { return now() < (fences.get(a[0]) ?? 0) ? this.TIMEOUT_EXPIRED : was.apply(this, a); });
})();
