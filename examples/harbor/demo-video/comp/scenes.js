'use strict';
film({
  url: 'harbor.example',
  layers(root) {
    const { hook, end } = window.FILM.data;
    const veil = el(root, 'veil');
    const numbers = [hook.one, hook.two].map((n, i) => ({ ...n, big: el(root, 'big' + (i ? ' second' : ''), n.number), what: el(root, 'what', n.label) }));
    const close = el(root, 'close');
    const lockup = el(root, 'lockup', 'demo-video');
    const tag = el(root, 'tag', 'A skill for Claude Code');
    const note = el(root, 'note', 'Harbor is a sample app, built for this film');
    return (t) => {
      veil.style.display = t < hook.out ? 'block' : 'none';
      veil.style.opacity = seg(t, 0, 0.6) * (1 - seg(t, hook.out - 0.35, hook.out));
      for (const n of numbers) { pop(n.big, t, n.t0, n.t1, 110); pop(n.what, t, n.t0 + 0.17, n.t1, 40); }
      subtitles(t < end.t0);
      const k = seg(t, end.t0, end.t0 + 0.8);
      close.style.display = k > 0 ? 'block' : 'none';
      close.style.opacity = ease.inOut(k);
      show(lockup, t, end.t0 + 0.15, Infinity, { dy: 50, dur: 0.9 });
      show(tag, t, end.t0 + 0.6, Infinity, { dy: 34, dur: 0.9 });
      show(note, t, end.t0 + 1.2, Infinity, { dy: 24, dur: 0.9 });
    };
  },
});
