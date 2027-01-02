// Runs in the page before the game: remembers every program that is linked, and what it was first drawn into.
(() => {
  const G = WebGL2RenderingContext.prototype, src = new WeakMap(), parts = new WeakMap(), rec = new WeakMap(), list = (window.__programs = []), t0 = performance.now();
  const wrap = (name, f) => { const was = G[name]; G[name] = function (...a) { return f.call(this, was, a); }; };
  let current = null, buffers = new WeakMap(), fb = null;
  wrap('shaderSource', function (was, a) { src.set(a[0], a[1]); return was.apply(this, a); });
  const types = new WeakMap(); // asking the card what kind of shader it is would make the page wait
  wrap('createShader', function (was, a) { const s = was.apply(this, a); types.set(s, a[0]); return s; });
  wrap('attachShader', function (was, a) { const p = parts.get(a[0]) ?? {}; p[types.get(a[1]) === this.VERTEX_SHADER ? 'vs' : 'fs'] = src.get(a[1]); parts.set(a[0], p); return was.apply(this, a); });
  wrap('bindAttribLocation', function (was, a) { const p = parts.get(a[0]) ?? {}; (p.bind ??= []).push([a[1], a[2]]); parts.set(a[0], p); return was.apply(this, a); });
  wrap('linkProgram', function (was, a) { const p = parts.get(a[0]) ?? {}, r = { ...p, at: Math.round(performance.now()), drawn: {} }; rec.set(a[0], r); list.push(r); return was.apply(this, a); });
  wrap('useProgram', function (was, a) { current = a[0]; return was.apply(this, a); });
  wrap('bindFramebuffer', function (was, a) { if (a[0] !== this.READ_FRAMEBUFFER) fb = a[1]; return was.apply(this, a); });
  wrap('drawBuffers', function (was, a) { if (fb) buffers.set(fb, a[0].map((x) => (x ? 1 : 0)).join('')); return was.apply(this, a); });
  for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) wrap(n, function (was, a) {
    const r = current && rec.get(current); if (r) { const k = fb ? buffers.get(fb) ?? '1' : 'page'; r.drawn[k] ??= Math.round(performance.now()); }
    return was.apply(this, a);
  });
})();
