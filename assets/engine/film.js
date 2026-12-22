// One continuous film: a single app window whose camera, size and footage are all functions of time.
// Loaded after engine.js by the film template. The cut list comes from film.mjs (window.FILM in comp/film-data.js);
// comp/scenes.js calls film({ url, layers }) and draws its own opening, cards and ending on top.
// See references/film.md.
'use strict';

// The camera maths and the easings (glide, settle) live in camera.js, loaded before this file.
if (typeof makeCamera === 'undefined') throw new Error('comp/index.html must load /__engine/camera.js before /__engine/film.js');
/** Text or a card that rises into place at t0 and leaves the same way before t1. */
function pop(node, t, t0, t1 = Infinity, dy = 60) {
  const a = settle(seg(t, t0, t0 + 0.7)), b = t1 === Infinity ? 0 : glide(seg(t, t1 - 0.4, t1));
  node.style.opacity = seg(t, t0, t0 + 0.18) * (1 - b);
  node.style.transform = `translateY(${(1 - a) * dy - b * dy * 0.7}px)`;
  node.style.visibility = t < t0 || t >= t1 ? 'hidden' : 'visible';
}

const PAGE = () => window.FILM.view;
/** How full-screen the window is: 0 framed, 1 fills the stage. */
function fullAt(t) {
  const { full } = window.FILM;
  let k = full[0][1];
  for (const [t0, to, d] of full) {
    if (t0 > t) break;
    k = lerp(k, to, d <= 0.02 ? 1 : glide((t - t0) / d));
  }
  return k;
}

// ── The pointer: drawn here, from the log of the take, so it stays sharp and grows with the zoom ──
// [x, y] is the place inside the 32×32 drawing that points. White with a dark line reads on any page.
const POINTERS = {
  arrow: { tip: [6, 4], svg: '<path d="M6 4v19.2l5-4.6 3.5 7.9 3.9-1.7-3.5-7.8 6.8-.6z"/>' },
  hand: { tip: [12, 3], svg: '<path d="M12 2.8c1.4 0 2.5 1.1 2.5 2.5v7c.4-.5 1-.8 1.7-.8 1.1 0 2 .7 2.3 1.7.4-.3.9-.5 1.5-.5 1.1 0 2 .8 2.3 1.8.4-.2.8-.3 1.2-.3 1.4 0 2.5 1.1 2.5 2.5v4.6c0 4.6-3 7.7-7.7 7.7h-1.9c-3 0-5-1.2-6.6-3.6l-4.4-6.6c-.8-1.1-.5-2.6.6-3.4 1-.7 2.4-.6 3.2.3l.8.9V5.3c0-1.4 1.1-2.5 2.5-2.5z"/><path d="M16.2 18.4v3.8M20 18.4v3.8M23.6 19v3" class="line"/>' },
  text: { tip: [16, 16], svg: '<path d="M12 6.5c2 0 3.2.6 4 1.7.8-1.1 2-1.7 4-1.7M12 25.5c2 0 3.2-.6 4-1.7.8 1.1 2 1.7 4 1.7M16 8.2v15.6" class="beam"/><path d="M12 6.5c2 0 3.2.6 4 1.7.8-1.1 2-1.7 4-1.7M12 25.5c2 0 3.2-.6 4-1.7.8 1.1 2 1.7 4 1.7M16 8.2v15.6" class="line"/>' },
};
/** The value of a stepwise list [[t, value], …] at t. */
const stepAt = (list, t) => { let v = list[0][1]; for (const [q, x] of list) { if (q > t) break; v = x; } return v; };
/** Where it is at footage second s: [x, y, lean in degrees]. */
function pointerAt({ keys }, s) {
  if (s <= keys[0][0]) return keys[0].slice(1);
  if (s >= keys[keys.length - 1][0]) return keys[keys.length - 1].slice(1);
  let a = 0, b = keys.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (keys[m][0] <= s) a = m; else b = m; }
  const k = (s - keys[a][0]) / (keys[b][0] - keys[a][0]);
  return [1, 2, 3].map((i) => lerp(keys[a][i], keys[b][i], k));
}
function drawPointer(node, shapes, p, s, size, place) {
  const [px, py, lean] = pointerAt(p, s);
  let on = 0;
  for (const [a, b] of p.show) on = Math.max(on, Math.min(seg(s, a - 0.02, a + 0.12), 1 - seg(s, b, b + 0.3)));
  node.style.display = on > 0 ? 'block' : 'none';
  if (on <= 0) return;
  let down = 0;
  for (const [a, b] of p.press) if (s >= a - 0.07 && s < b + 0.4) down = Math.max(down, seg(s, a - 0.07, a) * (1 - settle(seg(s, b + 0.03, b + 0.4))));
  const name = stepAt(p.shape, s), { tip } = POINTERS[name], unit = size / 24;       // 24 of the 32 units are the drawing itself
  for (const [k, n] of Object.entries(shapes)) n.style.display = k === name ? 'block' : 'none';
  const at = place(px, py);
  node.style.opacity = on;
  node.style.transformOrigin = `${tip[0] * unit}px ${tip[1] * unit}px`;
  node.style.transform = `translate(${at[0] - tip[0] * unit}px, ${at[1] - tip[1] * unit}px) rotate(${name === 'text' ? 0 : lean}deg) scale(${1 - 0.13 * down})`;
  node.style.width = node.style.height = 32 * unit + 'px';
}

/** Draws a take that is not recorded yet: a grey plan with its name, its clock and its boxes, so camera and timing can be judged. */
function drawStub(g, name, m, sec, r, x, W2, H2) {
  const { w: PW, h: PH } = PAGE(), s = W2 / r.w;
  g.save();
  g.beginPath(); g.rect(x, 0, W2, H2); g.clip();
  g.translate(x - r.x * s, -r.y * s); g.scale(s, s);
  g.fillStyle = '#f2f2f0'; g.fillRect(0, 0, PW, PH);
  g.fillStyle = '#e4e4e0'; g.fillRect(0, 0, PW, 72);
  g.strokeStyle = '#dcdcd8'; g.lineWidth = 1;
  for (let i = 120; i < PW; i += 120) { g.beginPath(); g.moveTo(i, 72); g.lineTo(i, PH); g.stroke(); }
  for (let i = 192; i < PH; i += 120) { g.beginPath(); g.moveTo(0, i); g.lineTo(PW, i); g.stroke(); }
  g.fillStyle = '#7a7a74'; g.font = '600 30px sans-serif'; g.textBaseline = 'middle';
  g.fillText(`${name}  ${sec.toFixed(1)} s  (not recorded yet)`, 32, 37);
  for (const [label, b] of m.boxes ?? []) {
    g.fillStyle = '#ffffff'; g.fillRect(b.x, b.y, b.w, b.h);
    g.strokeStyle = '#a3a39c'; g.lineWidth = 3; g.strokeRect(b.x, b.y, b.w, b.h);
    g.fillStyle = '#7a7a74'; g.font = '500 24px sans-serif'; g.fillText(label, b.x + 16, b.y + 26);
  }
  g.restore();
}

/**
 * Registers the film. url: the address in the window bar (use the real one).
 * framed: the window's width as a share of the stage, top: its distance from the top edge, in px.
 * layers(root, ctx) builds what is drawn over the window and returns update(t, state); state = { full, win: {x, y, w, h},
 * place(rect) } where place turns page pixels into stage pixels at this moment.
 */
function film({ url = '', framed = 0.85, top: gap = 24, bar: bh = 38, layers } = {}) {
  if (!window.FILM) throw new Error('comp/film-data.js is missing: run dv film');
  scene('film', (root, ctx) => {
    const { clips, rings, arrive, away, footage: takes, pointer } = window.FILM;
    const { w: PW, h: PH } = PAGE();
    const { viewAt, viewRect } = makeCamera(PAGE(), window.FILM.cam);
    const app = el(root, 'fw');
    const canvas = el(app, '', '', 'canvas');
    const bar = el(app, 'fw-bar', '<i></i><i></i><i></i>');
    bar.style.height = bh + 'px';
    if (url) el(bar, 'fw-url', url);
    canvas.style.top = bh + 'px';
    const g = canvas.getContext('2d');
    const ringNodes = rings.map((r) => ({ ...r, node: el(app, 'fw-ring') }));
    const hand = el(app, 'fw-pointer');
    const shapes = Object.fromEntries(Object.entries(POINTERS).map(([k, v]) => [k, el(hand, '', `<svg viewBox="0 0 32 32">${v.svg}</svg>`)]));
    const speed = el(root, 'fw-speed');
    const over = layers?.(root, ctx);
    const images = Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    const frameUrl = (f, s) => `/.cache/footage/${f}/f${String(clamp(Math.round(s * takes[f].fps), 0, takes[f].frames - 1)).padStart(5, '0')}.jpg`;

    /** The part of the page a picture shows: all of it, or what rec.closeUp() asked for. */
    const partAt = (f, s) => {
      let part = { x: 0, y: 0, w: PW, h: PH };
      for (const r of takes[f].regions ?? []) { if (r.t > s + 1e-6) break; part = r; }
      return part;
    };
    let job = 0;
    return (t) => {
      pending.push(images);

      // ── where the window is ──
      const k = fullAt(t);
      const cw = lerp(W * framed, W, k), ch = cw * PH / PW;
      const x = (W - cw) / 2, y = lerp(gap + bh, 0, k);
      const landed = arrive.filter((a) => a <= t).pop();
      const come = landed == null ? 1 : settle((t - landed) / 1.1);
      let gone = 0;
      for (const [a, b] of away) {
        if (t < a || t > b + 0.4) continue;
        gone = t < (a + b) / 2 ? glide(seg(t, a, a + 0.55)) : 1 - settle(seg(t, b - 0.45, b + 0.35));
      }
      app.style.left = x + 'px';
      app.style.top = y - bh + 'px';
      app.style.width = cw + 'px';
      app.style.height = ch + bh + 'px';
      app.style.borderRadius = lerp(14, 0, k) + 'px';
      app.style.boxShadow = `0 40px 100px -40px rgba(20,20,18,${0.5 * (1 - k)}), 0 0 0 1px rgba(20,20,18,${0.12 * (1 - k)})`;
      app.style.transform = `perspective(2200px) translateY(${(1 - come) * 190 - gone * 40}px) rotateX(${(1 - come) * 16}deg) scale(${lerp(0.94, 1, come) * lerp(1, 0.9, gone)})`;
      app.style.opacity = Math.min(landed == null ? 1 : seg(t, landed, landed + 0.3), 1 - gone * 0.94);
      app.style.filter = gone > 0.01 ? `blur(${gone * 10}px)` : 'none';

      // ── what it shows ──
      const W2 = Math.round(cw), H2 = Math.round(ch);
      if (canvas.width !== W2 || canvas.height !== H2) { canvas.width = W2; canvas.height = H2; }
      let i = clips.findIndex((c) => t < c.t1);
      if (i < 0) i = clips.length - 1;
      if (t < clips[i].t0 && i > 0) i--;                     // a gap between clips holds the clip before it
      const c = clips[i], p = clips[i - 1];
      const src = (q) => q.s0 + (t - q.t0) * q.rate;
      const r = viewRect(viewAt(t));
      const fade = c.fade && p ? seg(t, c.t0, c.t0 + c.fade) : 1;
      const push = c.push && p ? glide(seg(t, c.t0, c.t0 + c.push)) : 1;
      const shown = [];
      // The clip before keeps playing, seen by the camera as it was at the cut, while the new one comes over it.
      if (fade < 1 || push < 1) shown.push({ f: p.f, s: src(p), r: viewRect(viewAt(c.t0 - 0.001)), a: 1, x: c.push ? -push : 0 });
      shown.push({ f: c.f, s: src(c), r, a: fade, x: 1 - push });
      const mine = ++job;
      pending.push(Promise.all(shown.map((l) => (takes[l.f].stub ? null : load(frameUrl(l.f, l.s))))).then((imgs) => {
        if (mine !== job) return;
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        shown.forEach((l, n) => {
          g.globalAlpha = l.a;
          if (!imgs[n]) { drawStub(g, l.f, takes[l.f], l.s, l.r, l.x * W2, W2, H2); return; }
          const part = partAt(l.f, l.s), z = imgs[n].naturalWidth / part.w;
          g.drawImage(imgs[n], (l.r.x - part.x) * z, (l.r.y - part.y) * z, l.r.w * z, l.r.h * z, l.x * W2, 0, W2, H2);
        });
        g.globalAlpha = 1;
      }));

      // ── rings, on the words that name them ──
      const s = cw / r.w;
      for (const q of ringNodes) {
        const a = settle(seg(t, q.t0, q.t0 + 0.5)), b = seg(t, q.t1 - 0.3, q.t1);
        const grow = lerp(26, 8, a);
        q.node.style.display = a > 0 && b < 1 ? 'block' : 'none';
        q.node.style.opacity = a * (1 - b);
        at(q.node, (q.r[0] - r.x) * s - grow, bh + (q.r[1] - r.y) * s - grow, q.r[2] * s + grow * 2, q.r[3] * s + grow * 2);
      }

      // ── the pointer ──
      if (pointer && takes[c.f].pointer) drawPointer(hand, shapes, takes[c.f].pointer, src(c), pointer.size * s, (px, py) => [(px - r.x) * s, bh + (py - r.y) * s]);
      else hand.style.display = 'none';

      // ── an honest label whenever footage does not play at its own speed: in the bar, or in the corner of a full screen ──
      const fast = clips.find((q) => q.chip && t >= q.t0 && t < q.t1), chip = fast ?? clips.find((q) => q.chip && t >= q.t1 && t < q.t1 + 0.15);
      speed.style.display = chip ? 'block' : 'none';
      if (chip) {
        const joined = clips.some((q) => q.chip && Math.abs(q.t1 - chip.t0) < 0.01);   // two fast clips in a row: no blink between them
        speed.textContent = chip.chip;
        speed.style.opacity = fast ? (joined ? 1 : seg(t, chip.t0, chip.t0 + 0.15)) : 1 - seg(t, chip.t1, chip.t1 + 0.15);
        speed.style.right = lerp(x + 12, 28, k) + 'px';
        speed.style.top = lerp(y - bh + 5, 24, k) + 'px';
      }

      over?.(t, { full: k, win: { x, y, w: cw, h: ch }, place: (q) => ({ x: x + (q.x - r.x) * s, y: y + (q.y - r.y) * s, w: q.w * s, h: q.h * s }) });
    };
  }, { hardIn: true, hardOut: true });
}
/** Hides the burned-in subtitle strip (an end card that already shows the same words). */
function subtitles(on) {
  const strip = document.querySelector('.subs');
  if (strip) strip.style.visibility = on ? 'visible' : 'hidden';
}
