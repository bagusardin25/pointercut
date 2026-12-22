// How a camera moves in a finished video, measured from its pictures: for every pair of neighbouring frames, how much the
// picture grew and shifted. Used in two places, so that an own film and a film to learn from are held to the same ruler:
//   dv moves [FILE]             scripts/moves.mjs runs it on a rendered file
//   in a browser console        paste this file on a page that is playing a video, then:
//                               MotionProbe.record(0, 60); …wait…; await MotionProbe.track(); MotionProbe.report()
//                               (it looks at the player on the page; nothing is downloaded or saved)
const MotionProbe = (() => {
  const GW = 192, GH = 108;
  const soften = (f, w, h) => {
    const o = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      o[i] = (f[i] * 4 + (f[i - 1] + f[i + 1] + f[i - w] + f[i + w]) * 2 + f[i - w - 1] + f[i - w + 1] + f[i + w - 1] + f[i + w + 1]) / 16;
    }
    return o;
  };
  const half = (f, w, h) => {
    const W = w >> 1, H = h >> 1, o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; o[y * W + x] = (f[i] + f[i + 1] + f[i + w] + f[i + w + 1]) / 4; }
    return o;
  };
  /** A picture in two sizes: the small soft one finds the rough answer, the full one refines it. */
  const blur = (f) => { const fine = soften(f, GW, GH); let c = half(fine, GW, GH); for (let i = 0; i < 2; i++) c = soften(c, GW >> 1, GH >> 1); return { fine, coarse: c }; };

  /** Gauss-Newton from a first guess: zoom (log) and shift that turn a into b, and the mean difference left over. */
  function solve(a, b, W, H, [ls, dx, dy], rounds) {
    let err = 0, n = 0;
    for (let it = 0; it < rounds; it++) {
      const s = Math.exp(ls);
      let m0 = 0, m1 = 0, m2 = 0, m3 = 0, m4 = 0, m5 = 0, r0 = 0, r1 = 0, r2 = 0;
      err = 0; n = 0;
      for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
        const X = x - W / 2, Y = y - H / 2, u = X / s - dx + W / 2, w = Y / s - dy + H / 2;
        if (u < 2 || w < 2 || u >= W - 3 || w >= H - 3) continue;
        const ix = u | 0, iy = w | 0, fx = u - ix, fy = w - iy, i = iy * W + ix;
        const p00 = a[i], p10 = a[i + 1], p01 = a[i + W], p11 = a[i + W + 1];
        const val = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
        const gx = (p10 - p00) * (1 - fy) + (p11 - p01) * fy, gy = (p01 - p00) * (1 - fx) + (p11 - p10) * fx;
        const e = b[y * W + x] - val, k = Math.abs(e) > 24 ? 24 / Math.abs(e) : 1;
        err += Math.abs(e); n++;
        const J0 = -(gx * X + gy * Y) / s;
        m0 += k * J0 * J0; m1 -= k * J0 * gx; m2 -= k * J0 * gy; m3 += k * gx * gx; m4 += k * gx * gy; m5 += k * gy * gy;
        r0 += k * J0 * e; r1 -= k * gx * e; r2 -= k * gy * e;
      }
      const det = m0 * (m3 * m5 - m4 * m4) - m1 * (m1 * m5 - m4 * m2) + m2 * (m1 * m4 - m3 * m2);
      if (n < W * H * 0.3 || Math.abs(det) < 1e-3) return { ls, dx, dy, err: n < W * H * 0.3 ? 99 : err / n };
      const q0 = (r0 * (m3 * m5 - m4 * m4) - m1 * (r1 * m5 - m4 * r2) + m2 * (r1 * m4 - m3 * r2)) / det;
      const q1 = (m0 * (r1 * m5 - m4 * r2) - r0 * (m1 * m5 - m4 * m2) + m2 * (m1 * r2 - r1 * m2)) / det;
      const q2 = (m0 * (m3 * r2 - r1 * m4) - m1 * (m1 * r2 - r1 * m2) + r0 * (m1 * m4 - m3 * m2)) / det;
      ls += q0; dx += q1; dy += q2;
      if (Math.abs(q0) < 1e-5 && Math.abs(q1) < 1e-3 && Math.abs(q2) < 1e-3) break;
    }
    return { ls, dx, dy, err: err / n };
  }
  /**
   * Zoom and shift that turn picture a into picture b. Thin text on white has many wrong answers near the start, so it
   * is tried from several zooms and from the speed of the step before (`last`), and the best fit wins.
   */
  function pair(a, b, last) {
    const flat = solve(a.fine, b.fine, GW, GH, [0, 0, 0], 14);
    if (flat.err < 0.35) return { zoom: flat.ls, dx: flat.dx, dy: flat.dy, err: flat.err };
    const W = GW >> 1, H = GH >> 1, starts = [-0.14, -0.09, -0.045, 0, 0.045, 0.09, 0.14].map((z) => [z, 0, 0]);
    if (last) starts.push([last.zoom, last.dx / 2, last.dy / 2]);
    const rough = starts.map((q) => solve(a.coarse, b.coarse, W, H, q, 12)).filter((q) => Math.abs(q.ls) < 0.3).sort((p, q) => p.err - q.err).slice(0, 2);
    const best = [flat, ...rough.map((q) => solve(a.fine, b.fine, GW, GH, [q.ls, q.dx * 2, q.dy * 2], 12))].filter((q) => Math.abs(q.ls) < 0.3).sort((p, q) => p.err - q.err)[0] ?? flat;
    return { zoom: best.ls, dx: best.dx, dy: best.dy, err: best.err };
  }
  /** path: [{ t, dt, zoom, px, py, err }], speeds per second (zoom in log units, shifts in picture widths). */
  const step = (A, B, t, dt, last) => { const q = pair(A, B, last); return { t, dt, zoom: q.zoom / dt, px: q.dx / GW / dt, py: q.dy / GW / dt, err: q.err, raw: q }; };

  /** The moves (faster than `slow`, at least 0.25 s) and the resting stretches between them. */
  function read(path, { slow = 0.06, cut = 14 } = {}) {
    const speed = path.map((q) => Math.hypot(q.zoom, q.px, q.py));
    const even = speed.map((_, i) => speed.slice(Math.max(0, i - 1), i + 2).sort((a, b) => a - b)[1] ?? speed[i]);
    const moves = [], rests = [];
    for (let i = 0; i < path.length;) {
      if (even[i] < slow || path[i].err > cut) { i++; continue; }
      let j = i;
      while (j + 1 < path.length && (even[j + 1] >= slow || (even[j + 2] ?? 0) >= slow) && path[j + 1].err <= cut) j++;
      const part = path.slice(i, j + 1), t = part[0].t - part[0].dt, d = part.at(-1).t - t;
      let z = 0, x = 0, y = 0, top = 0, peak = 0;
      for (const q of part) { z += q.zoom * q.dt; x += q.px * q.dt; y += q.py * q.dt; const v = Math.hypot(q.zoom, q.px, q.py); if (v > top) { top = v; peak = (q.t - t) / d; } }
      if (d >= 0.25 && (Math.abs(z) > 0.05 || Math.hypot(x, y) > 0.05)) moves.push({ t, d, zoom: Math.exp(z), x, y, top, peak, cutIn: (path[i - 1]?.err ?? 0) > cut, cutOut: (path[j + 1]?.err ?? 0) > cut });
      i = j + 1;
    }
    const edges = [path[0].t, ...moves.flatMap((m) => [m.t, m.t + m.d]), path.at(-1).t];
    for (let k = 0; k < edges.length; k += 2) {
      const part = path.filter((q) => q.t > edges[k] + 0.1 && q.t < edges[k + 1] - 0.1 && q.err < 3);
      const len = part.reduce((a, q) => a + q.dt, 0);
      if (len > 0.7) rests.push({ t: edges[k], d: len, drift: part.reduce((a, q) => a + q.zoom * q.dt, 0) / len });
    }
    return { moves, rests };
  }
  function report(path) {
    const { moves, rests } = read(path), f = (v, n = 2) => v.toFixed(n).padStart(n ? 6 : 4);
    return [
      '  start  length   zoom   shift    top  peak at',
      ...moves.map((m) => `${f(m.t)} ${f(m.d)}s ×${f(m.zoom)} ${f(Math.hypot(m.x, m.y))} ${f(m.top)}  ${f(m.peak * 100, 0)}%${m.cutOut ? '  runs into a cut' : m.cutIn ? '  comes out of a cut' : ''}`),
      '  resting: ' + (rests.map((r) => `${r.t.toFixed(1)}s ${(r.drift * 100).toFixed(1)}%/s`).join(', ') || 'none'),
    ].join('\n');
  }

  const P = { GW, GH, blur, pair, step, read, report: (path) => report(path ?? P.path), frames: [], path: [], state: 'idle' };
  if (typeof document !== 'undefined') {
    /** Plays the page's video, muted, from t0 to t1 and keeps a small grey copy of every frame it shows. */
    P.record = (t0, t1, video = document.querySelector('video')) => {
      const c = Object.assign(document.createElement('canvas'), { width: GW, height: GH }), g = c.getContext('2d', { willReadFrequently: true });
      P.frames = []; P.state = 'recording'; video.muted = true; video.currentTime = t0;
      const take = (_, m) => {
        g.drawImage(video, 0, 0, GW, GH);
        const d = g.getImageData(0, 0, GW, GH).data, f = new Uint8Array(GW * GH);
        for (let i = 0, j = 0; i < f.length; i++, j += 4) f[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
        P.frames.push({ t: m.mediaTime, f });
        if (m.mediaTime >= t1 || video.ended) { video.pause(); P.state = 'recorded'; } else video.requestVideoFrameCallback(take);
      };
      video.requestVideoFrameCallback(take);
      video.play();
    };
    P.track = async () => {
      P.state = 'tracking'; P.path = [];
      let last = blur(P.frames[0].f);
      for (let i = 1; i < P.frames.length; i++) {
        const next = blur(P.frames[i].f);
        P.path.push(step(last, next, P.frames[i].t, P.frames[i].t - P.frames[i - 1].t, P.path.at(-1)?.raw));
        last = next;
        if (i % 40 === 0) await new Promise((r) => setTimeout(r));
      }
      P.state = 'tracked';
    };
    window.MotionProbe = P;
  }
  return P;
})();
