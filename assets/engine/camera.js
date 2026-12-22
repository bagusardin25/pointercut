// Camera maths of the film template. One copy, used twice: film.js draws with it in the page, and scripts/lib/film.mjs
// loads the same file to check the cut before anything is rendered (is the pointer in the picture when it presses?).
// Views are [centreX, centreY, width] in page pixels. No DOM in here. The numbers come from references/motion.md.
'use strict';

function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let u = x;
    for (let i = 0; i < 8; i++) {
      const e = ((ax * u + bx) * u + cx) * u - x, d = (3 * ax * u + 2 * bx) * u + cx;
      if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break;
      u -= e / d;
    }
    return ((ay * u + by) * u + cy) * u;
  };
}
/** Camera moves, pushes, exits: a soft start and a long, calm landing. */
const glide = bezier(0.6, 0.02, 0.12, 1);
/** Things that arrive: quick at first, then a long settle. */
const settle = bezier(0.16, 1, 0.3, 1);

/**
 * The two halves of a move that is cut in the middle, at full speed: `lead` speeds up into the cut, `land` slows down
 * after it. Speed grows and fades by a constant factor per second, so the eye carries the motion across the cut.
 */
const RUSH = 2.9, CALM = 4.6;
const rush = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : (Math.exp(RUSH * x) - 1) / (Math.exp(RUSH) - 1));
const calm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : (1 - Math.exp(-CALM * x) - x * CALM * Math.exp(-CALM)) / (1 - Math.exp(-CALM) - CALM * Math.exp(-CALM)));
const CURVES = { glide, lead: rush, land: calm };

function makeCamera({ w: PW, h: PH }, cam) {
  /**
   * A resting camera still creeps in, slower and slower. A close-up creeps about 1% per second, a wide shot a third of
   * that. A view that touches an edge of the page stays flush with it instead of drifting off it.
   */
  function creep(v, dt) {
    const close = Math.min(1, Math.max(0, (0.95 - v[2] / PW) / 0.35));
    const speed = 0.0036 + 0.0059 * close, most = 0.03 + 0.03 * close;
    const w = v[2] * (1 - most * (1 - Math.exp(-Math.max(0, dt) * speed / most))), h = w * PH / PW, h0 = v[2] * PH / PW;
    const keep = (c, half0, half, size) => {
      const low = c - half0 < 1, high = c + half0 > size - 1;
      return low && !high ? half : high && !low ? size - half : c;
    };
    return [keep(v[0], v[2] / 2, w / 2, PW), keep(v[1], h0 / 2, h / 2, PH), w];
  }
  function mixView(a, b, k) {
    const w = Math.exp(Math.log(a[2]) + (Math.log(b[2]) - Math.log(a[2])) * k);
    // The centre moves in step with the width, like a zoom around one fixed point: a target that starts inside the
    // picture stays inside it all the way, instead of being cut by the frame halfway through the move.
    const m = Math.abs(b[2] - a[2]) < 1 ? k : (w - a[2]) / (b[2] - a[2]);
    return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, w];
  }
  /** The view at film second t. Moves are { t, d, to, curve }; a move with d = 0 is a cut. */
  function viewAt(t, moves = cam) {
    let v = moves[0].to;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (m.t > t && i > 0) break;
      const until = Math.min(t, moves[i + 1]?.t ?? Infinity);
      v = until > m.t + m.d ? creep(m.to, until - m.t - m.d) : mixView(v, m.to, m.d <= 0.02 ? 1 : CURVES[m.curve ?? 'glide']((until - m.t) / m.d));
    }
    return v;
  }
  /** The visible part of the page as a rect, kept inside it. */
  function viewRect(v) {
    const w = Math.min(PW, v[2]), h = w * PH / PW;
    return { x: Math.min(PW - w, Math.max(0, v[0] - w / 2)), y: Math.min(PH - h, Math.max(0, v[1] - h / 2)), w, h };
  }
  /**
   * The view of the given width in which the page point p sits at the same place of the picture as it does in view v
   * (hold = 1), or nearer to the middle (hold = 0: exactly in the middle). This is what makes a zoom go INTO the
   * pointer: the pointer hardly moves on screen while everything grows around it. A point that is outside view v, or near its edge,
   * is brought in to at least `margin` of the picture from the edge (0 = leave it exactly where it is).
   */
  function around(v, p, width, hold = 0.75, margin = 0.2) {
    const r = viewRect(v), h = width * PH / PW;
    const place = (x) => { const u = 0.5 + (x - 0.5) * hold; return margin ? Math.min(1 - margin, Math.max(margin, u)) : u; };
    const u = place((p[0] - r.x) / r.w), q = place((p[1] - r.y) / r.h);
    const put = (c, half, size) => Math.min(size - half, Math.max(half, c));
    return [put(p[0] + width * (0.5 - u), width / 2, PW), put(p[1] + h * (0.5 - q), h / 2, PH), width];
  }
  return { creep, mixView, viewAt, viewRect, around };
}
