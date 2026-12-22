# The film template: one continuous film of a web app

`dv init --template film` scaffolds it. Use it when the product is a web app you can drive on its
live URL. The product stays on screen almost the whole time, inside one window whose camera, size
and footage are functions of time. There are no scene cards: the edit is a list of clips and camera
moves in `film.mjs`, and `comp/scenes.js` only draws the opening numbers and the closing name.

Use the classic template for phone footage, very short launches, or a story that
needs diagrams and type between the footage. How the camera and the pointer should move, and why, is in
`references/motion.md`: measured from launch films by Anthropic and OpenAI. Read it too. `references/engine.md` covers that one, and its helpers
(`el`, `at`, `show`, `headline`, `seg`, `ease`) also work here.

## Contents
- Order of work
- film.mjs: clips, camera, rings, voice, sound, sections
- The window and its states
- comp/scenes.js: what is drawn on top
- Camera craft
- The arranged score
- Checks before and after the render

## Order of work

```
dv init --template film [--no-exclude]
dv film -v && dv stills 2 9 15 22        # an animatic: takes that don't exist yet are drawn as a grey plan
dv tts --phonemes → dv tts → dv asr      # real line lengths replace the guesses
dv record check → dv record hook → dv frames take hook --name hook    (once per take)
dv sheet hook --marks                    # what is on screen at each mark, with page coordinates on the edges
dv film -v && dv stills …                # repeat until the cut is right
dv music → dv mix → dv listen
dv render --draft → dv finish → dv check-motion      then the full render
```

`film.mjs` runs by itself before `dv stills`, `render`, `music`, `score`, `mix` and `build`. It writes
`comp/film-data.js`, and in `timeline.json` the keys `duration`, `scenes`, `vo`, `sfx`, `sections`
and `cuts`. Change those in `film.mjs`, never in the JSON. The rest of `timeline.json` (name, title,
fps, fonts, maxDuration, music, subtitles) is yours to edit.

It ends with a list of problems. Fix every one before the full render: a take that is still a plan,
voice lines closer than 0.2 s, a clip that runs past the end of its take, a press outside the picture, a camera that
looks past a `rec.closeUp()`, a speed-up without a label,
`##` placeholders, a film longer than `maxDuration`.

## film.mjs

Three kinds of numbers. **Footage seconds** are inside one take. **Film seconds** are in the finished
video. **Page pixels** are the app's own CSS pixels (1920×1080), whatever size the take was recorded at.

| call | does |
|---|---|
| `mark('demo', 'typed')` | footage second of a `rec.mark()`; waits are `'wait:<id>:start'` and `'wait:<id>:end'` |
| `box('demo', 'result')` | the `{x, y, w, h}` that `rec.box()` measured, in page pixels |
| `clip(take, s0, s1, {rate, fade, push, chip})` | plays footage s0→s1 after the clip before it; returns `{t0, t1, …}` |
| `until(t)` | ends the last clip at film second t (shorter or longer) and returns t |
| `at(take, s)` | the film second at which footage second s is seen |
| `film.now` | the end of the last clip; set it to overlap or to leave a gap (the last picture holds) |
| `press('demo', 0)` | footage second of the first real press in a take |
| `follow(t0, t1, {width, hold})` | the camera takes itself to every real press between two film seconds, leaving with the pointer |
| `look(t, target, d, {pad})` | the camera glides to a view. Leave d out and it takes as long as the move needs; d = 0 is a cut |
| `look(t, {on: 'pointer', width, hold})` | a zoom into the pointer (or a box, or `[x, y]`), which keeps its place on screen |
| `through(target, {into, from})` | hides the cut into the last clip in motion: speeds up before it, slows down after it |
| `frame(t, 'full' or 'window', d)` | the window fills the screen, or sits framed on the background |
| `ring(t0, t1, rect, {pad})` | a highlight ring that shrinks onto a place |
| `say(id, t)` | speaks a script line at t; returns when it ends. Also `startOf(id)`, `endOf(id)`, `dur(id)` |
| `word(id, 'score', nth)`, `chunk(id, n)` | when a word or subtitle chunk of a spoken line begins |
| `fx(name, t, gain)`, `click(take, s)`, `typing(take, s0, s1)` | sounds: an effect, a real press, soft keys under real typing |
| `film.arrive(t)`, `film.away(t0, t1)` | the window swings in after the opening; steps back and blurs to make room for a card |
| `section(name, t, level)` | a new part of the film, for the score |
| `film.data.x = {…}` | anything `comp/scenes.js` needs (`window.FILM.data.x`) |
| `film.write({duration})` | checks the film and writes it; always the last line |

`createFilm({ stubs })` describes takes that are not recorded yet: `seconds`, `marks`, `boxes`, `presses` (`[second, x, y]`). Plan
the whole cut on them. A stub gives way to real footage of the same name by itself, so the same
`film.mjs` works before and after the recording.

**Tie times to marks and words, not to typed numbers.** `look(at('demo', mark('demo', 'result')) + 0.3, …)`
and `ring(word('update', 'score'), …)` survive a new take or a new voice. Typed numbers do not.

**Rings on spoken words.** One ring per named thing, starting on the word, all leaving together:

```js
const upd = say('update', t);                       // "The map, the score and the daily target…"
for (const [w, b] of [['map', 'map-badge'], ['score', 'score'], ['target', 'target']]) {
  ring(word('update', w), upd + 0.4, box('demo', b), { pad: 4 });
  fx('tick', word('update', w), 0.3);
}
```

`word()` is worked out from the sounds before the word and is good to about 0.2 s. Check it with
`dv strip --around <t>`.

**Waits.** `clip('demo', w0, w1, { rate: 4 })` plays a real wait faster and shows "4× speed" by itself:
in the window bar when framed, in the top right corner when full screen. If the app visibly swaps
something during the wait, split the clip there and give the second part `fade: 0.2`, or it reads as
a flicker. Answers and results play at 1×.

**Transitions.** `fade: 0.25–0.6` for a jump inside the same screen, `push: 0.42` between sibling
views (mode A, B, C) with `fx('whoosh', c.t0, 0.26)`, a plain cut everywhere else. Never two kinds
in a row for their own sake.

## The window and its states

- **Framed** (85% wide, address bar, background around it) is the resting state. The subtitle strip
  has the 100 px under the window to itself, so nothing on the page is ever covered.
- **Full** is for moments when the product is the picture: a map turning, the opening, the last shot.
  Subtitles then lie over the page, so keep its lower edge quiet.
- Go full with `frame(t, 'full', 1.2)` together with a `look()`, so size and camera move as one.
- The address in the bar is the real one (`film({ url })` in scenes.js).
- Record with the same shape as the stage (both 16:9), or a full window will not fill the screen.

## comp/scenes.js

`film({ url, layers(root, ctx) { …build DOM…; return (t, state) => {…} } })`. `t` is the film second.
`state.place(rect)` turns page pixels into stage pixels at this moment, for a label that has to stick to
something on the page; `state.win` and `state.full` say where the window is.

- `pop(node, t, t0, t1, dy)`: text or a card that rises into place and leaves the same way.
- `glide` (moves) and `settle` (arrivals) are the two easings. `subtitles(false)` hides the strip.
- All the engine helpers: `el`, `at`, `show`, `headline`/`rise`, `seg`, `lerp`, `count`, `Surf`.

**A page or document becomes a real object** (a printed plan, a certificate): save it as a picture
during the take (`await (await page.$('article')).screenshot({ path: '.cache/page1.png' })`), call
`film.away(t0, t1)`, and let the pictures rise over the blurred window with a slight turn:

```js
const a = settle(seg(t, t0 + 0.1, t0 + 1.2)), b = glide(seg(t, t1 - 0.6, t1));
sheet.style.transform = `translateY(${(1 - a) * 1050 - b * 1150}px) rotate(${3 * a}deg)`;
```

## Camera craft

- **Where there is a press, the camera follows the pointer** (`follow`, or `{ on: 'pointer' }`). Where there is none, it
  looks at what the voice names, about 0.3 s after the word starts, and rests there while it talks.
- Most moves take 1.0–1.6 s, and the engine picks the length. A slow push over a map takes 4–12 s.
- **A resting camera still creeps in** (about 0.9% per second in a close-up, 0.4% in a wide shot). It is built in. It keeps
  long shots alive, and `check-motion` flags stretches where nothing moves at all.
- **Views stay on the page.** A view that touches an edge stays flush with it while it creeps, so
  the page never drifts off its own margin. Nothing outside the page is ever shown.
- **How close:** pictures are 2880 px wide, so a framed view stays pixel-sharp down to about 1090 page
  pixels wide and a full-screen view down to 1280. Views down to about 700 still read well for text.
  Closer than that, use `rec.closeUp()` in the take: the same page, up to twice as sharp.
- Cut the camera (`d = 0`) only together with a cut in the footage, and start the new shot already
  moving: `look(t, a, 0); look(t + 0.05, b, 5)`. Between two shots of the interface, `through()` does both sides for you.
- 8–14 clips a minute is plenty. The camera does the rest.

## The arranged score

`"music": {"style": "score"}` makes `dv music` build a track around the film instead of one groove from
start to end. Give each part a level: `held` (opening), `light`, `mid`, `full`, `peak` (once or twice),
`thin` (somebody asks or explains), `calm` (evidence and limits), `end` (the name). The bar grid is
anchored on the first section with drums, so the beat enters exactly on that cut. Levels change at the
next bar line, so other sections can start up to a bar late in the drums. If one of them matters, move the
cut onto the grid (`dv score` prints the bar length). It also works in the classic template: add
`"sections": [["title", 0, "held"], …]` to timeline.json, or leave it out and the scenes are used.

## Checks before and after the render

| command | catches |
|---|---|
| `dv film -v` | gaps in the voice, footage that runs out, unlabelled speed-ups, placeholders |
| `dv stills` at every clip start, move end and ring | framing, text over text, subtitles over content |
| `dv listen` | a line that is late, cut off or buried under the music |
| `dv check-motion` on the draft | jumps nobody planned, one-frame flashes, frozen stretches |
| `dv moves` | each camera move as numbers, to hold against the table in motion.md |
| `dv strip --around <t>` | what a flagged moment really looks like |
| `dv strip --every 5` | the whole film at a glance: rhythm, variety, how much is product |
