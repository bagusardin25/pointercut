// The cut of the example film. See references/film.md for the calls and references/motion.md for the camera.
import { createFilm } from '../../../scripts/lib/film.mjs';
const film = createFilm({ pointer: { size: 50 } });
const { clip, until, at, mark, box, press, look, through, frame, ring, say, startOf, endOf, word, fx, click, typing, section } = film;

// ── 1. Two numbers over the sea: 48 at sea, 9 late
clip('hook', 0.2, 9.4);
frame(0, 'full', 0);
look(0, [930, 545, 1240], 0);
look(0.05, [905, 530, 1130], 7);
say('h1', 0.5);
const second = endOf('h1') + 0.55;
say('h2', second);
const landing = until(endOf('h2') + 0.55);
film.data.hook = {
  one: { number: '48', label: 'ships at sea', t0: startOf('h1') + 0.15, t1: second - 0.05 },
  two: { number: '9', label: 'running late', t0: word('h2', 'nine') - 0.12, t1: landing - 0.05 },
  out: landing,
};
fx('impact', film.data.hook.one.t0, 0.4);
fx('impact', film.data.hook.two.t0, 0.46);
section('hook', 0, 'held');

// ── 2. The question: the camera goes in with the pointer
film.arrive(landing);
frame(landing - 0.001, 'window', 0);
const p0 = mark('demo', 'typing'), asked = mark('demo', 'asked');
clip('demo', press('demo', 0) - 1.75, asked + 0.02);
look(landing, 'full', 0);
const inT = at('demo', press('demo', 0)) - 1.0;
look(inT, [912, 818, 890], 1.3);
frame(inT, 'full', 1.3);
click('demo', press('demo', 0)); click('demo', press('demo', 1));
typing('demo', p0 + 0.05, mark('demo', 'typed'));
fx('whoosh', landing - 0.3, 0.26);
say('ask', landing + 0.62);
section('ask', landing, 'light');

// ── 3. The routes bend around the storm
const draw = clip('demo', asked + 0.02, mark('demo', 'applied') - 0.02);
look(draw.t0 + 0.05, [1010, 520, 1500], 1.35);
fx('riser', draw.t0 - 0.1, 0.14);
say('plan', draw.t0 + 0.75);
const toPanel = at('demo', mark('demo', 'drawn')) + 0.1;
look(toPanel, [1512, 236, 800], 1.4);
const h = word('plan', 'hours');
ring(Math.max(h, toPanel + 1.2), at('demo', press('demo', 2)) - 0.25, box('demo', 'hours'), { pad: 5 });
fx('tick', Math.max(h, toPanel + 1.2), 0.3);
section('routes', draw.t0, 'full');

// ── 4. One click: nine becomes one, with the cut hidden in the move
const pressT = at('demo', press('demo', 2));
click('demo', press('demo', 2));
say('apply', pressT - 0.45);
clip('demo', mark('demo', 'applied') + 0.01, mark('demo', 'wide') - 0.02);
const after = film.now - (mark('demo', 'wide') - mark('demo', 'applied') - 0.03);
through([338, 292, 690], { into: 1.1, from: 1.13, lead: 0.32 });
fx('whoosh', after - 0.2, 0.3);
fx('chime', after + 1.0, 0.34);
section('result', after, 'peak');

// ── 5. Back out over the new routes, then the name
const last = clip('demo', mark('demo', 'wide') + 0.01, mark('demo', 'wide') + 7.8);
look(last.t0 + 0.02, 'full', 1.7);
look(last.t0 + 2.1, [985, 520, 1560], 6);
film.data.end = { t0: last.t0 + 2.3 };
fx('riser', film.data.end.t0 - 1.1, 0.16);
fx('impact', film.data.end.t0 + 0.05, 0.42);
say('end', film.data.end.t0 + 0.55);
section('end', film.data.end.t0, 'end');
film.write({ duration: endOf('end') + 2.0 });
