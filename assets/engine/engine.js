// Demo-video engine. The video is a web page that can draw any moment of itself:
// window.renderAt(seconds). Nothing runs on a clock: render.mjs asks for one frame after
// another and photographs each, so every render is identical and any second can be checked.
//
// A project adds comp/scenes.js, which registers scenes with scene(id, build, opts).
// The scene windows come from timeline.json ("scenes": {id: [t0, t1]}).
// See references/engine.md in the skill for the full API and examples.
'use strict';

let W = 1920, H = 1080;

// ── Time and motion ──
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
/** How far t is through [a, b], from 0 to 1. */
const seg = (t, a, b) => clamp((t - a) / (b - a));
const ease = {
  linear: (x) => x,
  out3: (x) => 1 - Math.pow(1 - x, 3),
  out5: (x) => 1 - Math.pow(1 - x, 5),
  outExpo: (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
  in3: (x) => x * x * x,
  inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  outBack: (x) => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2),
};
/** Piecewise-linear lookup: keys = [[t, value], …]. Speeds footage up and down (source time from scene time). */
function ramp(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], seg(t, keys[i - 1][0], keys[i][0]));
  }
  return keys[keys.length - 1][1];
}
/** Counts up from `from` to `to` as k goes 0→1 (eased). Only for numbers that really appear in the recording. */
const count = (from, to, k) => Math.round(lerp(from, to, ease.out3(clamp(k))));
/** A short shake that dies away, for an impact moment. Returns [dx, dy]. */
function shake(t, t0, power = 12, len = 0.35) {
  const k = seg(t, t0, t0 + len);
  if (t < t0 || k >= 1) return [0, 0];
  const d = (1 - k) * (1 - k) * power;
  return [Math.sin(t * 91) * d, Math.cos(t * 77) * d];
}

// ── DOM building blocks ──
function el(parent, cls = '', html = '', tag = 'div') {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html) n.innerHTML = html;
  parent.appendChild(n);
  return n;
}
function at(node, x, y, w, h) {
  node.style.left = x + 'px'; node.style.top = y + 'px';
  if (w != null) node.style.width = w + 'px';
  if (h != null) node.style.height = h + 'px';
  return node;
}

/**
 * A headline whose words rise out of a mask one after another.
 * In `text`, *stars* mark accent words, ~tildes~ mark the second accent, "|" starts a new line.
 * Shrinks to maxWidth if needed.
 */
function headline(parent, text, x, y, size, maxWidth, cls = '') {
  const node = el(parent, 'h ' + cls);
  at(node, x, y);
  node.style.fontSize = size + 'px';
  const parts = [];
  let tone = '';
  text.split('|').forEach((line, li) => {
    if (li) node.appendChild(document.createElement('br'));
    line.trim().split(/\s+/).forEach((word, wi) => {
      if (wi) el(node, 'sp', '', 'span');
      let cls2 = tone, clean = '';
      for (const ch of word) {
        if (ch === '*') tone = tone === 'acc' ? '' : 'acc';
        else if (ch === '~') tone = tone === 'acc2' ? '' : 'acc2';
        else { clean += ch; if (/[\p{L}\p{N}]/u.test(ch)) cls2 = tone || cls2; }
      }
      const w = el(node, 'w', '', 'span');
      const inner = el(w, 'wi' + (cls2 ? ' ' + cls2 : ''), '', 'span');
      inner.textContent = clean;
      parts.push(inner);
    });
  });
  if (maxWidth && node.offsetWidth > maxWidth) node.style.fontSize = Math.floor(size * maxWidth / node.offsetWidth) + 'px';
  return { node, parts };
}
/** Words of a headline rise in from t0; if t1 is given they sink away just before it. */
function rise(h, t, t0, t1 = Infinity, { stagger = 0.07, dur = 0.6, out = 0.22 } = {}) {
  const gone = t1 === Infinity ? 0 : ease.in3(seg(t, t1 - out, t1));
  h.parts.forEach((p, i) => {
    const k = ease.outExpo(seg(t, t0 + i * stagger, t0 + i * stagger + dur));
    p.style.transform = `translateY(${(1 - k) * 115 - gone * 115}%)`;
  });
  h.node.style.visibility = t < t0 || t >= t1 ? 'hidden' : 'visible';
}
/** Fades and slides a block in at t0, and out again just before t1. Returns the eased progress in. */
function show(node, t, t0, t1 = Infinity, { dx = 0, dy = 30, s0 = 1, dur = 0.55, out = 0.22, back = false, extra = '' } = {}) {
  const a = (back ? ease.outBack : ease.outExpo)(seg(t, t0, t0 + dur));
  const b = t1 === Infinity ? 0 : ease.in3(seg(t, t1 - out, t1));
  node.style.opacity = clamp(seg(t, t0, t0 + dur * 0.5)) * (1 - b);
  node.style.transform = `translate(${dx * (1 - a)}px, ${dy * (1 - a) - 16 * b}px) scale(${lerp(s0, 1, a)}) ${extra}`;
  node.style.visibility = t < t0 || t >= t1 ? 'hidden' : 'visible';
  return a;
}
/** Types `text` into node from t0 at `cps` characters per second, with a caret while typing. */
function typeOn(node, text, t, t0, cps = 28) {
  const n = clamp(Math.floor((t - t0) * cps), 0, text.length);
  node.textContent = text.slice(0, n);
  node.classList.toggle('typing', n > 0 && n < text.length);
}
/** A small pill label. Use it to say honestly that footage is sped up: chip(root, '4× speed'). */
function chip(parent, text, cls = '') { return el(parent, 'chip ' + cls, text); }

// ── Pictures ──
// Decoded footage is big: 8 MB for a 1920×1080 picture, 19 MB for 2880×1620, 33 MB for 4K, in every render worker.
// Only the last ones are kept, by size: about 15, 6 and 3 of them.
const PICTURE_BUDGET = 130e6;
const pictures = new Map();
const weights = new Map();
let held = 0;
let pending = [];
function weigh(url, img) {
  if (!url.includes('/footage/') || weights.has(url)) return;
  weights.set(url, img.naturalWidth * img.naturalHeight * 4);
  held += weights.get(url);
  for (const [old, size] of weights) {
    if (held <= PICTURE_BUDGET || weights.size <= 3) break;
    weights.delete(old); pictures.delete(old); held -= size;
  }
}
function load(url) {
  let p = pictures.get(url);
  if (p) return p;
  p = new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => { weigh(url, i); (i.decode ? i.decode().then(() => res(i), () => res(i)) : res(i)); };
    i.onerror = () => rej(new Error('missing picture ' + url));
    i.src = url;
  });
  pictures.set(url, p);
  return p;
}
/** A canvas showing part of a picture: surf.show(url, {x, y, w, h}). */
class Surf {
  constructor(parent, w, h, cls = '') {
    this.c = document.createElement('canvas');
    this.c.width = Math.round(w); this.c.height = Math.round(h);
    this.c.style.width = w + 'px'; this.c.style.height = h + 'px';
    if (cls) this.c.className = cls;
    parent.appendChild(this.c);
    this.g = this.c.getContext('2d');
    this.g.imageSmoothingQuality = 'high';
    this.key = '';
    this.w = this.c.width; this.h = this.c.height;
  }
  show(url, crop) {
    const key = `${url}|${crop.x.toFixed(1)},${crop.y.toFixed(1)},${crop.w.toFixed(1)},${crop.h.toFixed(1)}`;
    if (key === this.key) return;
    this.key = key;
    pending.push(load(url).then((img) => {
      if (this.key !== key) return;
      this.g.clearRect(0, 0, this.w, this.h);
      this.g.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, this.w, this.h);
    }));
  }
}
/** The part of `bounds` with the shape viewW:viewH that contains rect (grown to fit), centred on it. */
function fit(rect, viewW, viewH, bounds) {
  let cw = rect.w, ch = rect.w * viewH / viewW;
  if (ch < rect.h) { ch = rect.h; cw = rect.h * viewW / viewH; }
  if (cw > bounds.w) { cw = bounds.w; ch = cw * viewH / viewW; }
  if (ch > bounds.h) { ch = bounds.h; cw = ch * viewW / viewH; }
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  return {
    x: clamp(cx - cw / 2, bounds.x, bounds.x + bounds.w - cw),
    y: clamp(cy - ch / 2, bounds.y, bounds.y + bounds.h - ch),
    w: cw, h: ch,
  };
}
const mixRect = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k) });
/**
 * A camera move: keys = [[t, rect], …] with rects in footage pixels (or 'full').
 * Between keys the view glides with ease.inOut, so a zoom is just two keys.
 */
function cam(t, keys, ft) {
  const full = { x: 0, y: 0, w: ft.w, h: ft.h };
  const R = (r) => (r === 'full' || !r ? full : typeof r === 'string' ? ft.box(r) : r);
  if (t <= keys[0][0]) return R(keys[0][1]);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) return mixRect(R(keys[i - 1][1]), R(keys[i][1]), ease.inOut(seg(t, keys[i - 1][0], keys[i][0])));
  }
  return R(keys[keys.length - 1][1]);
}
/** Grows a rect by `pad` footage pixels on each side. */
const pad = (r, p) => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p });

// ── Footage (made by `dv frames`) ──
let FOOTAGE = {};
/** True once `dv frames … --name <name>` has been run, so scenes can show a placeholder before that. */
const hasFootage = (name) => !!FOOTAGE[name];
/**
 * footage('main') → { fps, frames, w, h, url(sec), frame(i), mark(name) → sec, box(name) → rect }.
 * Times are seconds into the footage; marks and boxes come from the live recorder.
 */
function footage(name) {
  const m = FOOTAGE[name];
  if (!m) throw new Error(`no footage "${name}" (run dv frames first)`);
  const frame = (i) => `/.cache/footage/${name}/f${String(clamp(Math.round(i), 0, m.frames - 1)).padStart(5, '0')}.jpg`;
  return {
    ...m,
    frame,
    url: (sec) => frame(sec * m.fps),
    mark(markName) {
      const hit = (m.marks || []).find((k) => k.name === markName);
      if (!hit) throw new Error(`footage "${name}" has no mark "${markName}"`);
      return hit.t;
    },
    box(boxName) {
      const hit = (m.marks || []).filter((k) => k.name === 'box:' + boxName).pop();
      if (!hit) throw new Error(`footage "${name}" has no box "${boxName}"`);
      return hit.rect;
    },
  };
}

// ── Frames for footage ──
/** A browser window with a title bar, showing footage. Returns { node, surf, set(ft, sec, rect) }. */
function browserWindow(parent, x, y, w, h, { url = '' } = {}) {
  const node = at(el(parent, 'bw'), x, y, w, h);
  const bar = el(node, 'bw-bar', '<i></i><i></i><i></i>');
  if (url) el(bar, 'bw-url', url);
  const surf = new Surf(node, w, h - 40, 'bw-screen');
  return { node, surf, x, y, w, h, set: (ft, sec, rect) => surf.show(ft.url(sec), fit(rect || { x: 0, y: 0, w: ft.w, h: ft.h }, surf.w, surf.h, { x: 0, y: 0, w: ft.w, h: ft.h })) };
}
/** A plain framed window (rounded, shadowed) showing footage. */
function windowOf(parent, x, y, w, h, cls = 'win') {
  const node = at(el(parent, cls), x, y, w, h);
  const surf = new Surf(node, w, h);
  return { node, surf, x, y, w, h, set: (ft, sec, rect) => surf.show(ft.url(sec), fit(rect || { x: 0, y: 0, w: ft.w, h: ft.h }, w, h, { x: 0, y: 0, w: ft.w, h: ft.h })) };
}
/** A phone showing part of portrait footage; `screenH` is the screen height in px. `crop` defaults to the whole frame. */
function phone(parent, x, y, screenH, ft, crop) {
  const c = crop || { x: 0, y: 0, w: ft.w, h: ft.h };
  const screenW = Math.round(screenH * c.w / c.h);
  const node = at(el(parent, 'phone'), x, y, screenW + 22, screenH + 22);
  const surf = new Surf(node, screenW, screenH);
  el(node, 'glare');
  /** An outline around part of the screen, given in footage pixels. */
  const mark = (r) => at(el(node, 'mark'), 11 + (r.x - c.x) / c.w * screenW, 11 + (r.y - c.y) / c.h * screenH, r.w / c.w * screenW, r.h / c.h * screenH);
  return { node, surf, crop: c, mark, w: screenW + 22, h: screenH + 22, x, y, set: (sec, rect) => surf.show(ft.url(sec), rect || c) };
}
/** A magnified detail with a line back to where it came from (see tie). */
function lens(parent, x, y, w, h) {
  const node = at(el(parent, 'lens'), x, y, w, h);
  const surf = new Surf(node, w, h);
  const link = el(parent, 'link');
  return { node, surf, link, x, y, w, h };
}
/** Draws the line from a lens to the outline it magnifies, growing from t0. */
function tie(l, markNode, t, t0, t1) {
  const k = ease.outExpo(seg(t, t0, t0 + 0.45)) * (t1 == null ? 1 : 1 - seg(t, t1 - 0.2, t1));
  const m = markNode.getBoundingClientRect();
  const fromLeft = m.left + m.width / 2 < l.x;
  const ax = fromLeft ? m.right : m.left, ay = m.top + m.height / 2;
  const bx = fromLeft ? l.x : l.x + l.w, by = l.y + l.h / 2;
  const len = Math.hypot(bx - ax, by - ay);
  l.link.style.left = ax + 'px'; l.link.style.top = ay - 1.5 + 'px';
  l.link.style.width = len * k + 'px';
  l.link.style.transform = `rotate(${Math.atan2(by - ay, bx - ax)}rad)`;
  l.link.style.opacity = k > 0 ? 1 : 0;
  markNode.style.opacity = k;
}
/** A highlight ring drawn over a window, around a rect given in footage pixels. */
function ring(win, ft, view, rect) {
  const node = el(win.node, 'ring');
  const place = (v) => {
    const sx = win.surf.w / v.w, sy = win.surf.h / v.h;
    const top = win.node.classList.contains('bw') ? 40 : 0;
    at(node, (rect.x - v.x) * sx, top + (rect.y - v.y) * sy, rect.w * sx, rect.h * sy);
  };
  place(view);
  return { node, place };
}

// ── Scenes ──
const scenes = [];
/** Registers a scene. build(root, ctx) makes its DOM and returns update(t, T): t = scene time, T = video time. */
function scene(id, build, opts = {}) { scenes.push({ id, build, opts }); }
let overlays = [];
/** Registers something drawn above every scene (a logo, a chapter rail): fn(stage, ctx) → update(T). */
function overlay(build) { overlays.push({ build }); }

// ── Subtitles: one line at a time, from the narration's own timings ──
function buildSubtitles(stage, timeline, vo) {
  const cues = [];
  for (const [id, start] of Object.entries(timeline.vo || {})) {
    const line = vo[id];
    if (!line) continue;
    for (const c of line.chunks) cues.push({ t0: start + c.start, t1: start + c.end, words: c.words });
  }
  cues.sort((a, b) => a.t0 - b.t0);
  // Hold each cue until the next one starts if the gap is short, so the strip does not flicker.
  cues.forEach((c, i) => { const n = cues[i + 1]; c.hold = n && n.t0 - c.t1 < 0.6 ? n.t0 : c.t1 + 0.25; });
  const box = el(stage, 'subs');
  const line = el(box, 'sub');
  let current = null;
  return (T) => {
    const cue = cues.find((c) => T >= c.t0 - 0.05 && T < c.hold) || null;
    if (cue !== current) {
      current = cue;
      line.innerHTML = '';
      if (cue) cue.words.forEach((w, i) => { if (i) line.appendChild(document.createTextNode(' ')); el(line, w.hl ? 'hl' : '', '', 'span').textContent = w.t; });
    }
    const k = cue ? clamp(seg(T, cue.t0 - 0.05, cue.t0 + 0.1)) * (1 - seg(T, cue.hold - 0.1, cue.hold)) : 0;
    box.style.opacity = k;
  };
}

let ctx = null;
async function boot() {
  const get = (url, fallback) => fetch(url).then((r) => (r.ok ? r.json() : fallback), () => fallback);
  const [timeline, vo, foot] = await Promise.all([
    get('/timeline.json', null), get('/.cache/vo/vo.json', {}), get('/.cache/footage/index.json', {}),
  ]);
  if (!timeline) throw new Error('timeline.json not found');
  FOOTAGE = foot;
  W = timeline.width || 1920; H = timeline.height || 1080;
  const stage = document.getElementById('stage');
  stage.style.width = W + 'px'; stage.style.height = H + 'px';
  for (const f of timeline.fonts || []) await document.fonts.load(f);
  await document.fonts.ready;
  ctx = { timeline, vo, W, H, footage, line: (id) => ({ start: timeline.vo?.[id], ...(vo[id] || {}) }) };
  for (const s of scenes) {
    const span = timeline.scenes?.[s.id];
    if (!span) throw new Error(`scene "${s.id}" has no [t0, t1] in timeline.json`);
    [s.t0, s.t1] = span;
    s.root = el(stage, 'scene ' + (s.opts.cls || ''));
    s.root.dataset.scene = s.id;
    s.update = s.build(s.root, { ...ctx, len: s.t1 - s.t0 });
    s.root.style.display = 'none';
  }
  const ups = overlays.map((o) => o.build(stage, ctx));
  const params = new URLSearchParams(location.search);
  if (timeline.subtitles !== false && !params.has('nosubs')) ups.push(buildSubtitles(stage, timeline, vo));
  overlays = ups;
  window.DV = { timeline, vo, footage: FOOTAGE, scenes: scenes.map((s) => [s.id, s.t0, s.t1]) };
}

window.renderAt = async (T) => {
  pending = [];
  for (const s of scenes) {
    const on = T >= s.t0 && T < s.t1;
    s.root.style.display = on ? 'block' : 'none';
    if (!on) continue;
    s.update(T - s.t0, T);
    // Scenes arrive and leave with a short dip, unless they cut hard (opts.hardIn / hardOut).
    const a = s.opts.hardIn ? 1 : ease.out3(seg(T, s.t0, s.t0 + 0.24));
    const b = s.opts.hardOut ? 0 : ease.in3(seg(T, s.t1 - 0.15, s.t1));
    s.root.style.opacity = a * (1 - b);
    s.root.style.transform = 'scale(' + (lerp(1.03, 1, a) - 0.015 * b) + ')';
  }
  for (const up of overlays) up(T);
  await Promise.all(pending);
  return true;
};
window.painted = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
window.ready = new Promise((res, rej) => window.addEventListener('load', () => boot().then(res, rej)));
