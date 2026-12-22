# Engine: timeline.json and comp/scenes.js

This is the classic template's guide. In the film template (`film.mjs`) most of timeline.json is written
for you; see film.md. The helpers below work in both.

The composition is `comp/index.html`, which loads `/__engine/engine.css`, `comp/theme.css`,
`/__engine/engine.js` and `comp/scenes.js`. `dv stills` and `dv render` serve the project's video
folder on localhost, call `window.renderAt(T)` for each frame and photograph it.

**The one rule:** everything on screen is a pure function of time. Don't use `setTimeout`, CSS
transitions or animations, `<video>` elements, or `Date.now()`. Compute every style from `t` in
the update function. Then any frame renders alone and identically, which is what makes stills,
partial renders and parallel workers possible.

## Contents
- timeline.json fields
- Scenes and overlays
- Helper API (motion, text, footage, frames, camera)
- Patterns (copy and adapt)
- Gotchas

## timeline.json

| field | meaning |
|---|---|
| `name` | output file stem (`out/<name>.mp4`) |
| `title` | used in transcript.md |
| `fps`, `width`, `height`, `duration` | 60, 1920, 1080 and seconds. `duration` is the exact length |
| `maxDuration` | the rules' limit; `dv finish` warns past it |
| `fonts` | CSS font shorthands to load before the first frame, e.g. `"600 100px Newsreader"` |
| `scenes` | `{id: [t0, t1]}`, one per `scene(id, …)`. Windows may touch but should not overlap |
| `vo` | `{line_id: start}`: when each narration line starts (seconds into the video) |
| `sfx` | `[[name, at, gain], …]`: `whoosh impact thud pop tick key sparkle chime error riser`; `["rec", at, gain, footage, src, len]` for the footage's own sound; `["file", at, gain, "x.wav"]` |
| `music` | `{style, bpm, key, scale, seed, gain_db (-8), duck_db (-10), energy: [[t, 0..1]…], file}`, or `false`. `style`: `calm`, `bright` or `score`. `file` plays a provided track (any format, path from the video folder) instead of the generated one, in `dv mix` and `dv build` alike |
| `sections` | `[[name, start, level], …]` for `style: "score"`: `held calm thin light mid full peak end`. Without it the scenes are used |
| `cuts` | written by film.mjs, read by `dv check-motion` |
| `subtitles` | `false` turns off the burned-in strip (also `?nosubs`) |
| `loudness` | target LUFS, default -14 |

Laying out time: run `dv tts` first, read each line's `dur` from `.cache/vo/vo.json`, and give each
line a scene a little longer than its voice (+0.4 to 1.2 s of air). Start a line about 0.3–0.5 s
after its scene starts. Cut on the music's beat when you can: `dv music` prints the beat length.

## Scenes and overlays

```js
scene('id', (root, ctx) => {
  // build once: make DOM under root. ctx = { timeline, vo, W, H, len, footage, line(id) }
  return (t, T) => { /* every frame: t = seconds into the scene, T = into the video */ };
}, { hardIn: false, hardOut: false, cls: '' });

overlay((stage, ctx) => (T) => { /* drawn above all scenes: logo, chapter rail */ });
```

Scenes dip in and out by default: a 0.24 s fade with a slight scale. `hardIn`/`hardOut` cut
instead. Subtitles are built automatically from `vo` + `.cache/vo/vo.json` and sit above
everything.

## Helper API (globals from engine.js)

**Motion:**
- `seg(t, a, b)` returns 0→1 across [a, b].
- `ease.out3 | out5 | outExpo | in3 | inOut | outBack | linear`.
- `lerp`, `clamp`.
- `ramp(t, [[t, v], …])` is a piecewise-linear map. Use it for footage time (speed changes).
- `count(from, to, k)`: an eased integer.
- `shake(t, t0, power, len)` returns `[dx, dy]`.

**DOM:**
- `el(parent, cls, html, tag)`.
- `at(node, x, y, w, h)` positions absolutely, in stage pixels.

**Text:**
- `headline(parent, 'Ship *fast*.|Review ~faster~.', x, y, size, maxWidth)`. `*…*` is the accent,
  `~…~` the second accent, `|` a line break. It shrinks to fit maxWidth.
- `rise(h, t, t0, t1?, {stagger, dur, out})`: words rise out of masks, and sink before t1.
- `show(node, t, t0, t1?, {dx, dy, s0, dur, out, back})`: fade and slide in, then out before t1.
  Returns the eased progress.
- `typeOn(node, text, t, t0, cps)`: typing with a caret.
- `chip(parent, '4× speed')`: a pill label.
- CSS classes: `.kicker`, `.body`, `.card`, `.stat`, `.mono`, `.acc`, `.acc2`.

**Footage** (from `dv frames`):
- `hasFootage('main')`.
- `footage('main')` returns `{fps, frames, w, h, url(sec), frame(i), mark(name) → sec, box(name) → rect}`.
- Marks come from the recorder: `vo:<id>`, `end:<id>`, `wait:start` / `wait:end`, your own
  `rec.mark('x')`.
- Boxes come from `rec.box('x', selector)` and are in footage pixels.

**Frames for footage:**
- `browserWindow(parent, x, y, w, h, {url})`.
- `windowOf(parent, x, y, w, h)`.
- `phone(parent, x, y, screenH, ft, crop?)`.

The first two have `.set(ft, sec, viewRect)`. `phone` has `.set(sec, rect?)` and `.mark(rect)` (an
outline on the screen).

**Camera:**
- `cam(t, [[t, rect|'full'|'boxName'], …], ft)` glides between views with `inOut` easing.
- `pad(rect, px)` grows a rect.
- `fit(rect, viewW, viewH, bounds)` gives the view-shaped crop around a rect. `.set()` already
  applies it.

**Detail:**
- `lens(parent, x, y, w, h)` + `tie(lens, markNode, t, t0, t1)`: a magnified detail with a line
  back to its source.
- `ring(win, ft, view, rect)`: a highlight ring over a window.

**Low level:**
- `new Surf(parent, w, h)` with `.show(url, crop)` is a canvas that shows part of a picture.
- `load(url)`.

## Patterns

**Zoom on the moment that matters** (box recorded during the take):
```js
const r = pad(ft.box('result'), 140);
const keys = [[0, 'full'], [4.0, 'full'], [5.0, r], [9.0, r], [9.9, 'full']];
return (t) => win.set(ft, src(t), cam(t, keys, ft));
```

**Honest speed ramp through a wait** (marks from `pace.wait()`):
```js
const a = ft.mark('vo:demo'), w0 = ft.mark('wait:start'), w1 = ft.mark('wait:end');
const fast = 1.4, s0 = w0 - a, s1 = s0 + fast;
const src = (t) => ramp(t, [[0, a], [s0, w0], [s1, w1], [len, w1 + (len - s1)]]);
chip.textContent = `${Math.round((w1 - w0) / fast)}× speed`;   // show(chip, t, s0, s1 + 0.2)
```

**Phone footage** (portrait recording, e.g. 1206×2622): place the phone at the left third and
put type on the right. For a detail, outline it on the phone and magnify it in a lens:
```js
const p = phone(root, 180, 60, 960, ft, { x: 0, y: 176, w: 1206, h: 2364 });
const m = p.mark({ x: 80, y: 1500, w: 1040, h: 300 });
const L = lens(root, 980, 420, 760, 220);
return (t) => { p.set(t + 12.4); L.surf.show(ft.url(t + 12.4), { x: 80, y: 1500, w: 1040, h: 300 }); tie(L, m, t, 2.0); };
```

**Kinetic title, then a fact that lands:**
```js
const h = headline(root, 'Every migration *looks* safe.', 160, 380, 120, 1600);
const n = at(el(root, 'stat'), 160, 600);
return (t) => { rise(h, t, 0.3, 3.4); show(n, t, 3.6); n.textContent = count(0, 37, seg(t, 3.6, 4.6)) + '/38 valid'; };
```
Only count to a number that exists in the run's own logs.

**Split: claim on the left, proof on the right**: a `headline` at x=120, w≈700, and a
`windowOf`/`browserWindow` at x≈880, w≈920 zooming on the proof.

**End card:** product name, one line of value, the real URL, the team or brand mark. Hold 3–5 s with
no subtitles over it. Use `hardOut: true` so the video ends on it.

**Card with a real screenshot** (a merged PR, a Devpost page, a terminal):
`new Surf(card, w, h).show('/assets/pr810.png', {x:0,y:0,w:W0,h:H0})`. Put images in the video
folder and reference them from its root.

## Gotchas

- Image and font URLs are rooted at the video folder (`/assets/x.png`, `/.cache/footage/...`).
  The engine is at `/__engine/`.
- Fonts: list every weight you use in `timeline.fonts`, or the first frames render in a fallback
  font. Google Fonts via `@import` in theme.css works. Local `@font-face` files are safer when
  offline.
- A thrown error in `build` stops the whole composition. `dv stills` prints `page errors` and the
  failing mark or box name, so read them.
- `footage().mark()` returns the *first* mark of that name. Use unique names (`result-1`,
  `result-2`).
- Don't read layout (`getBoundingClientRect`) in update functions except via `tie`/`ring`. It is
  slow, and it is only correct after the scene is displayed.
- Footage frames are JPEGs on disk. Decoded, one is 8 MB at 1920×1080, 19 MB at 2880×1620 and 33 MB
  at 4K, in every render worker. The engine keeps about 130 MB of them (15, 6 or 3 pictures), so
  a scene that shows more different moments than that at once will load slowly.
