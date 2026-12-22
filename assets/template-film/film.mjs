// The edit as data. dv film (also run by dv stills / render / mix / build) turns this into comp/film-data.js and
// timeline.json, so change times here and never there. dv film -v lists every clip and line with its time.
//   clip()    which footage plays        look()    where the camera goes      frame()   framed window or full screen
//   follow()  zoom into every press      through() a cut hidden in motion     section() what the music does
//   say()     when a line is spoken      ring()    a highlight on a word
// Footage times are seconds in a take; places are the app's own page pixels. See references/film.md.
import { createFilm } from '__FILM_URL__';

const film = createFilm({
  // A plan of the takes, used only until they are recorded: timing and camera can be tried on it with dv stills.
  stubs: {
    hook: { seconds: 14, marks: { first: 0.6, second: 5.6 } },
    demo: {
      seconds: 28, marks: { typing: 2.4, typed: 5.2, 'wait:answer:start': 5.8, 'wait:answer:end': 14.2, result: 14.4 },
      presses: [[2.0, 700, 468, 'text']],
      boxes: { ask: [440, 420, 600, 96], result: [1120, 250, 680, 460], number: [1160, 330, 260, 110] },
    },
  },
});
const { clip, until, at, mark, box, press, look, through, follow, frame, ring, say, startOf, endOf, word, fx, click, typing, section } = film;

// ── 1. The hook: two real numbers, over the product at work
clip('hook', mark('hook', 'first') - 0.4, mark('hook', 'second') + 5);
const second = at('hook', mark('hook', 'second'));
frame(0, 'full', 0);
look(0, [880, 520, 1240], 0);
look(0.05, [840, 540, 1120], 5);
look(second, [1100, 540, 1180], 2.4);
say('hook1', 0.55);
say('hook2', Math.max(endOf('hook1') + 0.4, second));
const landing = until(Math.max(endOf('hook2') + 0.6, second + 3));
film.data.hook = {
  // Both numbers must be readable in the product itself. Two to four words under each.
  one: { number: '##', label: 'first real number', t0: startOf('hook1') + 0.9, t1: second - 0.1 },
  two: { number: '##', label: 'second real number', t0: startOf('hook2') + 0.5, t1: landing - 0.05 },
  out: landing,
};
fx('impact', film.data.hook.one.t0, 0.4);
fx('whoosh', second, 0.35);
fx('impact', film.data.hook.two.t0, 0.4);
section('hook', 0, 'held');

// ── 2. Somebody asks
film.arrive(landing);
frame(landing - 0.001, 'window', 0);
const asked = mark('demo', 'wait:answer:start'), answered = mark('demo', 'wait:answer:end');
clip('demo', mark('demo', 'typing') - 2, asked);
look(landing, 'full', 0);
follow(landing, at('demo', asked), { width: 900 });      // the camera leaves with the pointer and zooms into the place it presses
click('demo', press('demo', 0));
say('ask', landing + 0.5);
typing('demo', mark('demo', 'typing') + 0.1, mark('demo', 'typed'));
fx('whoosh', landing - 0.25, 0.4);
section('question', landing, 'light');

// The real wait, played faster. The label ("5× speed") appears by itself whenever rate is not 1.
const wait = clip('demo', asked, answered, { rate: Math.max(1, Math.round((answered - asked) / 1.6)) });
fx('pop', wait.t0, 0.36);
look(wait.t0, 'full');

// ── 3. The answer, at its own speed
clip('demo', answered, mark('demo', 'result') + 9);
const result = at('demo', mark('demo', 'result'));
fx('chime', result, 0.3);
look(result + 0.3, box('demo', 'result'));
say('answer', Math.max(result + 0.2, endOf('ask') + 0.4));
const shown = word('answer', 'number');
ring(shown, shown + 2.4, box('demo', 'number'), { pad: 6 });
fx('tick', shown, 0.3);
until(Math.max(endOf('answer') + 0.7, shown + 2.6));
section('answer', result, 'full');

// ── 4. The name, over a last slow look at the product
const last = clip('hook', mark('hook', 'first'), mark('hook', 'first') + 7, { fade: 0.6 });
frame(last.t0 - 0.2, 'full', 1.4);
look(last.t0, [1000, 540, 1300], 0);
look(last.t0 + 0.05, [1000, 540, 1150], 8);
film.data.end = { t0: last.t0 + 0.9, tagline: '## one line that says why it exists', url: '__NAME__.app' };
fx('riser', film.data.end.t0 - 1.1, 0.16);
fx('impact', film.data.end.t0 + 0.05, 0.4);
say('end', film.data.end.t0 + 0.4);
section('end', film.data.end.t0, 'end');

film.write({ duration: endOf('end') + 3 });
