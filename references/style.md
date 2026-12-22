# Story, pacing, look

## Contents
- The arc
- The hook: two real numbers
- Text on screen
- Pacing
- Motion grammar
- Look
- Subtitles
- Honesty
- Lessons from earlier videos

## The arc (fit it to the rules' length; 2:50 is a good target when the limit is 3:00)

| beat | share | job |
|---|---|---|
| Hook | 0–8 s | One sentence of pain or surprise in big type, or a cold open on the most impressive moment. No logo intro. |
| Problem → promise | ~10% | Who hurts and why existing tools fail. One concrete example, not a category. |
| Live demo (the climax) | ~45% | The product doing the real job on the live URL, in one continuous flow. The key result plays at 1× and the camera zooms in on it. |
| Receipts | ~15% | Evidence the judges can check: real metrics from logs, merged PRs, test counts, a second scenario, a failure handled honestly. |
| Under the hood | ~10% | Architecture in one animated diagram, the sponsor tech or rubric item named explicitly. |
| Close | 5–8 s | Name, one-line value, URL. Then the end card holds. |

Map each judging criterion to a scene and say it in the narration ("built on X", "works offline",
"every answer cites its source") so a judge scoring with a rubric can tick it. For short limits
(under 60 s), go hook → three feature beats → call to action, and cut faster.

## The hook: two real numbers

An opening that works: two numbers from the product itself that sit uneasily together, one after the
other, over the live app. "Here there are *many*. A short walk away there are *none*." Then one sentence
on what the wrong choice costs. The viewer asks the question before the product answers it.

- Both numbers are readable in the product at that moment, and the voice says exactly what they count
  ("on the map", "in this file"). Never round towards drama.
- Same kind of thing, same unit, one clear difference (place, day, version, before/after).
- One number on screen at a time, 350–400 px high, with two to four words under it.
- **Check that the example is fair before you build on it.** The extreme row in the data is often extreme
  for an innocent reason: a "crowded" street full of restaurants turned out to be a planned food street,
  so showing it as saturation would have been wrong, and a local judge would know. Look the place or
  case up, ask what else explains the number, and take a plainer example if there is any doubt.

## Text on screen

With a voice and subtitles, more text only competes. For a web app the default is: the two hook
numbers, the subtitle strip, the speed label, and the end card (name, one line, address). No
captions that repeat the voice, no feature lists, no "AI-powered" badges. To point at something, use the
camera or a ring. If a frame needs a sentence to be understood, change the shot or the narration.

## Pacing

- Narration runs at about 150 words a minute with Kokoro at speed 1.0. A 2:50 video holds roughly
  380–400 words, so leave breathing room. Lines of 1–3 sentences each.
- Change the picture every 2–4 s: a cut, a zoom, a card, a highlight. In a long footage stretch,
  move the camera instead of cutting.
- Shorten waits honestly (speed-up with a chip). Never cut out a failure the narration claims
  didn't happen.
- Let the end card breathe (3–5 s) and give the hook no dead air before it.

## Motion grammar

- **Frame footage:** a browser window, a phone, or a lens. Raw full-screen footage is OK for at
  most a beat or two, usually right after a zoom.
- **Zoom with purpose:** glide in on the element the voice is talking about (recorded with
  `rec.box`), hold while it talks, glide out before the next action. Use `inOut` easing over
  0.8–1.2 s.
- **Kinetic type:** headlines rise word by word (`rise`). Use one or two accent words. Keep type
  big: 90–150 px for headlines, 30–36 px minimum for body text.
- **Rings start on the word** that names the thing ("the map, the *score* and the target"), one per
  thing, and leave together. In a film: `ring(word('line', 'score'), …)`.
- **Callouts:** a ring or lens on the detail plus a short label. Use them sparingly, at most one
  at a time.
- **Rhythm:** whoosh on scene changes, pop or thud when cards land, chime for passed/verified,
  error for rejected or blocked. Keep effects quiet (gain 0.4–0.6) and line them up with the
  visual hit.
- **Transitions:** the default dip is enough. Avoid spins, page curls and glitches.

## Look

- Use the product's design tokens in `theme.css`: background, ink, one accent, its fonts, its
  radius. The video should feel like the product's own launch page.
- The default is a light warm paper background (#F4F0E6), ink (#191814) and one accent. A dark
  theme is fine if the product is dark, but keep it to one accent and no glow.
- Reads as "AI slop": dark navy (#020617) with radial glow, grid overlays, several neon
  accents (sky, amber, emerald, rose) on rounded slate cards. Also avoid particles, gradient
  blobs, lens flares and stock 3D.
- Green and red appear only for pass/fail meaning.
- Every frame should look deliberately designed. If a frame looks templated, simplify it.

## Subtitles

- Use a single line, centred near the bottom, ≤ 42 characters, in a pill (`--sub-bg`) at 28–32 px.
  Highlight the stressed words (*stars* in script.json) in `--sub-hl`.
- Never let subtitles collide with content. Move cards up, or set `--sub-size` smaller (22–24 px)
  for a restrained lower third if the spec asks for that.
- Always ship an `.srt` too (`dv captions`). YouTube auto-captions are worse.

## Honesty (non-negotiable for judged videos)

- Every number, score, timing or "X% better" on screen must appear in the recorded run, its logs
  or the repo. If the spec says "fabricating results = disqualification", treat it literally.
- Label speed-ups. Show real waits at 1× when the speed is the point.
- Say one real limit out loud near the end ("what we can't promise is…"). It makes the claims before it
  easier to believe.
- Show the live product, not mock UI. Any staged data (a sample CSV, a seeded account) is fine
  when it is the product working on it, and the description can say "sample data".
- If narration is AI voiced, say so in the description (and in README "Use of AI" if the rules
  ask).

## Lessons from earlier videos

- **A game on a phone, under 60 s:** phone footage in a 3D phone frame, lens callouts and cuts on the beat at
  120 BPM worked well, and the same pipeline took a new phone recording for the next version.
- **A developer tool, 3 min:** the palette came straight from the app's own stylesheet, in a five-act arc. Reviewers
  noticed a flat voice and misread terms ("SHA" as "shat"). That is why there is a Whisper check and `say`.
- **A dark navy neon look was rejected** and rebuilt on warm paper with one accent. Music and subtitles were asked for
  later, so they now belong in the first version.
- **A data product on a live site:** every prompt was rehearsed on production first. One planned input was dropped
  because it equalled the default and changed nothing on screen.
- **A tool for people who are not technical:** a real file upload was more convincing than the demo button. Music sat
  about 15 dB under the voice.
- People expect the finished edit, not raw takes.
