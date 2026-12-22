# Capture: three paths

## Contents
- A. Live URL, automated (record.mjs)
- Sharp takes: 2880×1620 through the fast graphics card
- B. The user's own recording (phone or screen)
- C. A recording that already exists
- Before any take: what must not be on screen

## A. Live URL, automated

The default for web apps. A separate Chrome (its own profile in `.cache/chrome-profile`) opens the
live site. Real mouse and keyboard events drive it, and Chrome's screencast saves every painted
frame with a timestamp. Nothing is staged: the app does the real work, AI calls included.

```
dv tts                              # narration first: beats wait as long as their lines
dv record take1                     # runs demo-video/record.mjs
dv frames take take1 --name main    # constant-fps footage + marks + boxes (in footage pixels)
```

The helpers, from `scripts/lib/recorder.mjs` and already imported in the template:

- `openBrowser({url, width, height, scale, headless, hideScrollbars})` starts the recording Chrome
  (visible by default) and sets the page size. Use `scale: 2` for sharp close-ups (frames come out
  3840×2160 and renders slow down). Use `headless: true` for a background take with no window. A
  visible window is better when the user must sign in first or wants to watch. Sign-ins made in
  the recording profile persist between takes.
- `new Recorder(page, '.cache/takes/<take>', view)` has `.start()`, `.mark(name)`,
  `.box(name, selector, pad)` and `.stop()`.
- `new Pacer(rec)` provides three calls:
  - `beat(id, fn)` marks `vo:<id>`, runs the actions, then waits out the line's spoken length.
  - `at(sec)` waits until `sec` seconds into the beat.
  - `wait(id, cut, fn)` wraps a real wait that the edit will play faster.
- `new Hand(page, start)` has `.hover(sel)`, `.click(sel)` and `.type(text)`, with human-like curved
  movement and typing jitter. A drawn cursor with a click ring is in the footage, because a tab
  recording has no system cursor. The film template does it differently, see "The pointer" below.
- `byText(page, 'button', /Analyze/)`, `bodyHas(page, /Result/)` and `smoothScroll(page, y)` are
  also available.

Tips that saved takes before:

- **Reset state before rolling:** clear localStorage and IndexedDB, and log into a clean demo
  account. Check that the reset worked, for example that no "Continue with…" banner shows.
- **Warm up first:** load the AI model, prime the caches, and run one request off camera so the
  first on-camera call isn't the slow cold one. Lazy-initialized services (Firebase App Check,
  for example) can hang if the first call fails.
- **Rehearse the exact inputs on production first** and write them into plan.md. Pick inputs
  that visibly change the screen (a value equal to the default changes nothing).
- Long AI answers vary. Wrap them in `pace.wait()` with a generous timeout and record again if an
  answer is wrong or empty. Never edit a wrong answer into a right one.
- **Mark everything the edit will need:** `rec.box()` the element at the moment it is on screen
  (after a scroll, measure again) and `rec.mark()` when results appear.
- A page with `scroll-behavior: smooth` breaks scripted scrolls. `smoothScroll` already passes
  `behavior: 'instant'` per step.
- Watch for white flashes on navigation and hover tooltips showing up late. Note their times in
  plan.md so the edit can cut around them.
- Run `dv stills` on a few footage moments, or open `.cache/footage/main/f0xxxx.jpg`, to check the
  take before you build the edit on it.

## Sharp takes: 2880×1620 through the fast graphics card

The film template records this way; the classic one can (`openBrowser({ url, ...hires() })`).

- `hires()` opens a background Chrome at 1.5× with `--force_high_performance_gpu` and
  `--force-device-scale-factor=1.5`, on its own port and profile. On a Windows laptop with two graphics cards that
  made the difference between about 60 pictures a second and about 3. Use
  `hires({ headless: false })` once if somebody has to sign in.
- **Check before every session:** `dv record check` (`checkCapture()`) prints the real JPEG size, the
  real rate and the card's name, and warns when one is wrong. Give it the take's heaviest motion as
  `during`, because an idle page always looks fast. A `dv tts` or a render running beside it is
  enough to drop the rate to 6 pictures a second, so record with nothing else running.
- **The pointer** (film template): `openBrowser({ …, pointer: 'film' })` keeps it out of the pictures and logs where it goes,
  when it presses and whether the page shows a hand or a text cursor. The film draws it, sharp at any zoom.
  `new Hand(page, start, { style: 'film' })` travels quicker, lands softer, rests 0.3 s before the press and aims a little
  below the middle, so the big hand does not cover the label.
- **`rec.closeUp(element or {x, y, w, h}, { pad })`** fills the pictures with one part of the page, for zooms deeper than about 850
  page pixels; `rec.wide()` goes back. Layout and clicks stay as they are. Wait until the film's camera would have
  arrived (about 1.5 s after the press) before calling it. `dv film` checks that the two fit.
- **Read the line after a take.** It warns about seconds with under 24 pictures. A test run in another window is enough.
- **`keepPainting(page)`** before `rec.start()`. The screencast only sends a picture when something
  repaints, so slow label fades and still moments go missing. It changes one nearly invisible
  pixel per frame, which keeps the pictures coming, and it survives page loads.
- **No pointer resting on a map or chart.** Its tooltip appears and stays in the shot. Park the pointer
  on empty page after each click (`hand.moveTo`), or `hideCursor(page)` when nobody is at the mouse.
- **Start motion before the camera rolls.** A turn that begins on the first frame looks like a
  machine starting. `const turn = await startTurn(page, { x, y, vx: 13 })`, wait 0.5–0.7 s,
  `rec.start()`, and `await turn.stop()` at the end. About 13 page px per second is a calm turn for a
  3D map, 30–35 a lively one.
- **One take per part of the film** (hook, question, plan, proof, outro) instead of one long one. A
  mistake or a wrong AI answer then costs one take, and every take starts from a clean, prepared state.
- Leave 5–9 s of stillness after each result. The voice needs it, and a clip cannot run past its take.
- `rec.wait(id, fn)` marks a real wait without pacing the take. `byLabel(page, sel, /re/)` finds icon
  buttons by title or aria-label, `smallest(page, /re/)` finds the element that holds a text, and
  `glideTo(handle, top, ms)` scrolls whatever panel holds the element.
- Look at the take before you edit on it: `dv sheet demo --marks`, or `dv sheet demo 11.2 --crop x,y,w,h`.
  The page coordinates along the edges are the ones `look()` and `ring()` use.
- If a take spends money (AI turns), put those turns in a take of their own and record the rest without.

## B. The user's own recording

For mobile apps, native apps, embedded apps, or anything that needs the user's own account.

Write the shot list in plan.md as a checklist the user can tick off while recording, in their
language. Each shot needs a rough length and what it proves. Settings to include:

- Do Not Disturb on, notifications off, battery and clock tidy, no personal chats or emails.
- One app theme (dark or light) for every shot, and the app language the narration assumes.
- 60 fps screen recording, portrait, and a few seconds of stillness before and after each action.
- More takes than needed. Mistakes are fine and get cut.
- Platform limits that bound the number of takes (for example "3 scored flights a day") and
  daily resets that change the content, so the user records in the
  right window.

When the file arrives:

```
dv probe "<file>"                             # length, size, fps, rotation, loudness
dv frames video "<file>" --name phone --fps 60 [--from 12 --to 95]
```

Then extract a few frames to see what is where, and note the screen-area rects (status bar, app
area) for `phone(…, crop)`. Write the narration to fit the footage's real moments, not the other
way round. The footage's own sound is in `.cache/footage/phone/audio.wav`. Use it for real game
sounds with `["rec", at, gain, "phone", src, len]` in `sfx`.

## C. A recording that already exists

When the user says not to re-record, run
`dv frames video` on it, reuse any marks file it came with (`demo/logs/marks.json`) to place
cuts, and spend the effort on the edit, narration and evidence cards.

## Before any take: what must not be on screen

- API keys, tokens and session URLs: in the address bar, the status bar, pasted fields, devtools.
  A login key can show up in several places at once, so look at the whole take, not only the address bar.
- Email addresses, account pickers, other people's names and data, private repos.
- Anything else the user keeps out of public material (a school, a client, an employer). Ask if unsure.

If a raw recording contains any of these, keep it out of git and out of every upload, and censor
or crop those parts in the edit. Tell the user which secret was exposed, so they can rotate it.
