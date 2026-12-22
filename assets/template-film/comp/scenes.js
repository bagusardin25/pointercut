// What is drawn over the app window: the opening numbers and the name at the end. Nothing else by default. The cut,
// the camera, the rings and the voice live in ../film.mjs; the window itself is /__engine/film.js.
// Everything is a function of t (seconds of the film): no timers, no CSS animations.
// Helpers: pop, show, headline/rise, settle, glide, seg, el, at, subtitles. See references/film.md.
'use strict';

film({
  url: '__NAME__.app',
  layers(root) {
    const { hook, end } = window.FILM.data;

    // The opening: two real numbers, one after the other.
    const veil = el(root, 'veil');
    const numbers = [hook.one, hook.two].map((n, i) => ({ ...n, big: el(root, 'big' + (i ? ' second' : ''), n.number), what: el(root, 'what', n.label) }));

    // The name. Swap the dot for the product's logo: '<img src="/comp/logo.svg" width="120">'
    const close = el(root, 'close');
    const lockup = el(root, 'lockup', '<span class="dot"></span>__NAME__');
    const tag = el(root, 'tag', end.tagline);
    const addr = el(root, 'addr', `<span>${end.url}</span>`);

    return (t) => {
      veil.style.display = t < hook.out ? 'block' : 'none';
      veil.style.opacity = seg(t, 0, 0.8) * (1 - seg(t, hook.out - 0.35, hook.out));
      for (const n of numbers) {
        pop(n.big, t, n.t0, n.t1, 110);
        pop(n.what, t, n.t0 + 0.17, n.t1, 40);
      }

      // The strip would only repeat the tagline here.
      subtitles(t < end.t0);
      const k = seg(t, end.t0, end.t0 + 0.7);
      close.style.display = k > 0 ? 'block' : 'none';
      close.style.opacity = 0.92 * ease.inOut(k);
      show(lockup, t, end.t0 + 0.1, Infinity, { dy: 50, dur: 0.9 });
      show(tag, t, end.t0 + 0.55, Infinity, { dy: 34, dur: 0.9 });
      show(addr, t, end.t0 + 1.0, Infinity, { dy: 34, dur: 0.9 });
    };
  },
});
