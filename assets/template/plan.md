# Demo video plan: __NAME__

> Working document, not committed. Write the notes in your own language. Narration and on-screen text are in English.

## 0. Rules and time

- Competition / platform:
- Length limit: (also set `maxDuration` in timeline.json)
- Language:
- Must be shown:
- Judging criterion → the scene that proves it:
- Upload to: YouTube Public / Unlisted
- Deadline: ___ · time left when this plan was made: ___ hours
- Live version being filmed: (URL, commit, same as the main branch?)

- Hook, two real numbers from the product: ___ and ___ (checked that the example is fair? yes / not yet)

## 1. Story (target ___ seconds)

| # | Scene | Time | Narration | Picture | Proof / criterion |
|---|---|---|---|---|---|
| 1 | Hook | 0:00–0:08 | | | |
| 2 | Problem → promise | | | | |
| 3 | Live demo (the climax) | | | | |
| 4 | Evidence | | | | |
| 5 | Under the hood | | | | |
| 6 | Close | | | | |

## 2. Exact inputs for the live demo (already tried on production)

1.
2.

## 3. Recording

- Path: A. automated on the live URL / B. your own phone or screen recording / C. a recording that already exists
- Shot list (path B), tick off while recording:
  - [ ] Shot A (±__ seconds): ...
- Must not be visible: keys/tokens, emails, other people's data, ...

## 4. Style

- Colour and font tokens from: (file in the repo)
- Music: calm / bright / score, ___ BPM
- Special wishes:

## 5. Production steps

- [ ] dv tts → dv asr → fix `say`
- [ ] recording → dv frames
- [ ] film.mjs (film template) or scenes.js (classic template) + dv stills (look at the sheet)
- [ ] dv music → dv mix → dv listen
- [ ] dv render --draft → dv check-motion
- [ ] dv render → dv finish --nomusic → dv captions → dv thumb
- [ ] publish.md
