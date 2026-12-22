# How the big product films move, and how to get the same

Studied in December 2026, because these launch films are what people have in mind when they ask for "smooth zooms on the
pointer, nothing stiff". The numbers below were measured from the pictures of the films (zoom and shift between
neighbouring frames), not guessed. This skill is not affiliated with the companies that made them. `dv moves` measures your own renders with the same ruler.

## The films

| Film | Watch it for |
|---|---|
| [Meet Claude Slides, Claude Design and Claude Docs](https://www.youtube.com/watch?v=To5nrYqvR44) (1:34) | the clearest example of the style: no presenter, a big pointer, deep zooms into it, cuts hidden in motion |
| [Introducing ChatGPT for Sales](https://www.youtube.com/watch?v=pmOJIq7Ah00) (0:50) | window on a colour field, one calm zoom in, one press, one zoom out |
| [Introducing Businesses in ChatGPT](https://www.youtube.com/watch?v=Z9k5oI3Paoc) (0:48) | single cards of the interface on white, one short title before each |
| [Introducing Claude Dashboards and Claude Motion](https://www.youtube.com/watch?v=en0GuyhieQk) (1:21) | a presenter inside the same visual world as the product |

These films seem to be built from a redrawn interface in motion software: letters stay perfectly sharp at a 3× zoom
and menus open in slow, designed steps. That is a reading of the pictures, not something the makers have said. We
film the real product, so the sharpness has to come from the recording (`rec.closeUp`).

## What was measured

| | Claude film | ChatGPT for Sales | in our template |
|---|---|---|---|
| Deep zoom in | ×3.4 in 1.3 s, 80% of it within 0.6 s | ×2.2 in 1.0 s | `glide`, 1.0–1.6 s, longer when deeper |
| Zoom out | ×0.44–0.7 in about 1.1 s | ×0.46 in 1.0 s | the same |
| Fastest moment | 35–45% of the way | 45–60% | about 35% |
| At rest, wide | still | still | creeps 0.4%/s |
| At rest, close | creeps in, about 1%/s | still | creeps 0.9%/s |
| Motion blur | none, letters are sharp mid-move | none | none |
| Pointer height | about 4–8% of the picture, up to 17% in close-ups | about 8% in the close-up | 46 page px: 4% wide, 11% at a 760 px view |

**The easing curve is rarely the problem.** The `glide` curve here follows the ×3.4 zoom within 1.4% on average, and films
made with it could still look stiff. What makes the difference is everything around it:

1. **The zoom goes into the pointer, not to the middle of a box.** In the ×3.4 zoom the pointer moves by about 4% of the
   picture while everything grows around it. The eye is already there, so it never has to search.
2. **The camera leaves with the pointer**, not after it has landed. Pointer and camera arrive within 0.3 s of each other,
   then the press comes 0.1–0.6 s later. Move, stop, zoom, stop, click is what reads as stiff.
3. **The pointer is an actor.** Big, drawn as a clean shape, and it grows with the zoom. It leans up to about 25° into its
   travel and swings back upright on landing. It is an arrow on the way and a hand once it is on something to press.
   It travels for 0.4–0.6 s, quick at first and with a long soft landing. It is gone while nothing needs it.
4. **Cuts are hidden in motion.** The camera speeds up for 0.4 s (×1.12–1.18), the cut falls at full speed, and the next shot
   starts just as fast in the same direction and slows down for 0.7 s (×1.1–1.4). The Claude film does this about ten times.
   It is how the film jumps from a whole window to one toolbar without a jolt, and how it skips waiting time.
5. **Close means close.** One toolbar, one menu, one field fills the picture. A view half the page wide is a normal shot.
6. **One thing at a time.** One press per shot, 1.5–3 s of rest on what it did, then the next move.

## Doing it

Record with `openBrowser({ …, pointer: 'film' })` and `new Hand(page, start, { style: 'film' })`, as the film template
does. The pointer is then not in the pictures: the take keeps a log of where the real one went and when it pressed,
and the film draws it. Then, in `film.mjs`:

```js
clip('demo', 0.5, mark('demo', 'chosen'));
look(0, 'full', 0);
follow(0, at('demo', press('demo', 1)), { width: 760 });     // leaves with the pointer, zooms into each real press
click('demo', press('demo', 0));

const plan = clip('demo', mark('demo', 'plan') - 0.4, mark('demo', 'done') + 3);
through({ on: 'pointer', width: 900 });                      // the cut into this clip, hidden in motion
look(at('demo', mark('demo', 'done')) + 0.1, { on: box('demo', 'total'), width: 820, hold: 0.3 });
look(at('demo', mark('demo', 'done')) + 2.2, 'full');        // no length given: it takes as long as it needs
```

- **`follow(t0, t1, { width, hold })`** is the one to start with. It skips a move when the next press is already well
  inside the picture, so a menu and its item share one shot.
- **`{ on, width, hold }`** is a zoom into a place: the pointer, a box or a point. `hold: 1` keeps the place exactly where it
  was on screen, `0` brings it to the middle, 0.7 is a good default. Use a low hold when the result matters more than the
  pointer.
- **`through(target, { into, from })`** belongs right after the `clip()` it leads into. Values below 1 back off instead of
  closing in. Three or four per minute; use a plain cut when nothing moves on either side.
- **Widths:** 700–900 for a press, 900–1200 for a result to read, `'full'` to show where we are. Below about 850 the
  picture gets soft unless the take used `rec.closeUp()`. `dv film` says so.
- **`rec.closeUp(element or {x, y, w, h}, { pad })`** makes Chrome fill the 2880×1620 pictures with that part of the page. The
  page notices nothing and clicks land where they should. Call it once the film's camera rests inside that part, and
  `rec.wide()` before it leaves; `dv film` reports a PROBLEM with the second if the two do not fit.
  To cut straight into a close-up, set a mark right after the call (`await rec.closeUp(…); rec.mark('near')`) and start the
  new clip at that mark: `clip('demo', mark('demo', 'near') + 0.01, …); through(…)`.
- **Window or full screen:** go to `'full'` together with the zoom in and back to `'window'` with the zoom out.
- **Pointer look:** `createFilm({ pointer: { size: 46 } })`, `pointer: false` for none, `--pointer` and `--pointer-line` in
  theme.css for its colours. `hideCursor(page)` in the take keeps it out of a shot.
- The drawn pointer only gets a cleaner shape and a smoother line. Where it goes and what it presses is the take's own.

## Checking it

`dv film -v` lists every camera move and press, and reports presses that happen outside the picture. After a render,
`dv moves` prints what the camera really does. Healthy numbers for this style: zooms of ×1.5 to ×3.4 in 1.0–1.6 s, peak at
35–60%, close-ups drifting 0.5–1%/s, no move under 0.4 s except into and out of a cut.

How far to trust it: on a render whose camera is known, a ×2.53 zoom read as ×2.52, and small ones were within 0.01. When the
window grows to full screen during the zoom, two things move at once and it reads low (×2.25 for a true ×2.97).

To measure another film the same way, paste `scripts/motion_probe.js` into the console of a page that plays it (the
usage is at its top). It watches the player and downloads nothing.
