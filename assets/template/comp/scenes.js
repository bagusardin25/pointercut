// The edit, scene by scene. Each scene gets its [t0, t1] from timeline.json "scenes".
// build(root, ctx) runs once and makes the DOM; it returns update(t, T), called for every frame
// with t = seconds into the scene and T = seconds into the video. Never use timers or CSS animations:
// everything must be a function of t, so any frame can be rendered on its own.
// Helpers (engine.js): headline/rise, show, typeOn, chip, browserWindow, windowOf, phone, lens/tie,
// cam/fit/pad, footage/hasFootage, ramp, count, ease, seg, lerp, el/at. See references/engine.md.
'use strict';

// ── 1. Title: the hook in big type ──
scene('title', (root, { W, H }) => {
  const kicker = at(el(root, 'kicker', 'A demo of __NAME__'), 160, 300);
  const h = headline(root, 'Ship *fast*.|Review *faster*.', 160, 360, 150, 1500);
  const brand = at(el(root, 'brand', '<span class="dot"></span>__NAME__'), 160, 900);
  return (t) => {
    show(kicker, t, 0.2);
    rise(h, t, 0.45, 4.9);
    show(brand, t, 1.2);
  };
});

// ── 2. The product working: real footage in a window, with a zoom on the moment that matters ──
scene('demo', (root, { len }) => {
  const win = browserWindow(root, 160, 70, 1600, 940, { url: '__NAME__.app' });
  const speed = chip(root, '2× speed');
  at(speed, 1580, 40);
  if (!hasFootage('main')) {
    win.node.remove();
    speed.remove();
    const ph = at(el(root, 'placeholder', '<div>No footage yet.<br>Run <b>dv record</b>, then <b>dv frames take take1 --name main</b>.</div>'), 160, 70, 1600, 940);
    return (t) => show(ph, t, 0);
  }
  const ft = footage('main');
  // Footage time for each scene time, built from the recorder's marks: real time up to the app's
  // wait, the wait squeezed into `fast` seconds (labelled with the chip), then real time again.
  // The result itself always plays at 1×.
  const a = ft.mark('vo:demo');
  const w0 = ft.mark('wait:start'), w1 = ft.mark('wait:end');
  const fast = 1.4;
  const s0 = w0 - a, s1 = s0 + fast;            // scene times where the speed-up starts and ends
  const src = (t) => ramp(t, [[0, a], [s0, w0], [s1, w1], [len, w1 + (len - s1)]]);
  const factor = Math.round((w1 - w0) / fast);
  speed.textContent = `${factor}× speed`;
  // Camera: whole page, then glide in on the result box, hold while the voice talks about it, back out.
  const result = pad(ft.box('result'), 140);
  const keys = [[0, 'full'], [s1 + 0.3, 'full'], [s1 + 1.3, result], [len - 1.6, result], [len - 0.5, 'full']];
  return (t) => {
    win.set(ft, src(t), cam(t, keys, ft));
    show(win.node, t, 0, Infinity, { dy: 40, s0: 0.97 });
    show(speed, t, s0, s1 + 0.2);
  };
});

// ── 3. End card: name, link, one line of why ──
scene('end', (root, { W }) => {
  const h = headline(root, 'Try *__NAME__* today.', 160, 380, 140, 1500);
  const url = at(el(root, 'url', 'https://__NAME__.app'), 165, 600);
  const brand = at(el(root, 'brand', '<span class="dot"></span>__NAME__'), 160, 900);
  return (t) => {
    rise(h, t, 0.2);
    show(url, t, 0.9);
    show(brand, t, 1.4);
  };
}, { hardOut: true });
