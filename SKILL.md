---
name: demo-video
description: Produce a finished demo, launch or pitch video for a software project, end to end, with one local toolchain (dv). It covers the plan and storyboard, a screen capture (an automated take on the live URL, the user's own phone or screen recording, or a recording that already exists), an AI voice-over checked by speech recognition, original generated music, an edit written as code with a camera that zooms into the pointer, kinetic type and burned-in subtitles, a mix at -14 LUFS, SRT and transcript, a thumbnail and YouTube/Devpost copy. Use this whenever the user wants to make, remake, re-cut or polish a demo video, pitch video, hackathon submission video, launch trailer or product walkthrough, in any language; when they hand over a screen recording and ask for a video made from it; or when they ask to add voice-over, music, subtitles or a thumbnail to such a video. Use it even if the request only mentions recording the app for judges.
---

# Demo video

This skill turns a project into a finished demo video with the `dv` toolkit in `scripts/`. A video here is a
web page that can draw any moment of itself (`comp/scenes.js`). `dv` photographs it frame by frame in headless
Chrome, so every render is identical and any second can be checked as a still. After the first setup everything
runs on the user's own computer, without an account or API key. (The templates load their fonts from Google
Fonts; put local font files in `comp/fonts/` to be fully offline.)

Run the toolkit as `node <this skill's folder>/scripts/dv.mjs <command>` (below: `dv`). That is the folder this file is
in, usually `~/.claude/skills/demo-video` or `~/.agents/skills/demo-video`. Run it from the project's `demo-video/` folder, from the repo root, or with `--dir`.

**First use on a computer:** run `dv setup --check`. If anything is `false`, see "First run" at the end.

**Two templates.** `film` is one continuous film of a web app: a single window over live footage, a camera that
follows the pointer and glides to what the voice names, the cut as data in `film.mjs`. It is the default choice
when the product runs on a URL you can drive. `classic` (plain `dv init`) is a set of scenes with type, cards,
phone and lens: for phone footage, very short launches, and stories that need diagrams.

## Defaults that hold up

Use these unless the user, their brief or the rules say otherwise. Each one was learned from rework.

- **Never plain.** A raw screen recording with caption cards looks unfinished. Aim for the feel of a good product
  launch: footage framed in a window or phone, zooms on the moments that matter, cuts on the beat.
- **Restrained, product-true look.** Take colours and fonts from the product's own tokens and use one accent.
  Dark navy with neon glow, grids and several bright accents reads as generic AI output. Elegant, not loud.
- **The product is the picture.** For a web app about 90% of the film is the live app, with very little text on
  screen: the hook's two numbers, the end card, the subtitles. The voice explains.
- **Smooth, easy to follow.** The bar is the launch films of the large AI companies: zooms into the pointer, nothing
  stiff (`references/motion.md` has the measurements and the calls that do it).
- **Voice:** Kokoro `af_heart`, in English. The voice and the speech check are set up for English only. For another
  language, say so early, and use a recorded human voice or subtitles over music.
- **The first version already has** background music, burned-in subtitles, an `.srt` and a transcript. Ship a
  no-music copy next to it as well.
- **Truth.** Every number, result and claim on screen comes from the real run or the repo. Many competitions
  disqualify fabricated demo results. Label speed-ups ("4× speed") and play the key result at 1×. Never stage an
  interface the product doesn't have.
- **Git hygiene.** Media, takes and tooling stay out of git (`dv init` adds the folder to `.git/info/exclude`; with
  `--no-exclude` it leaves `.git` alone and the folder ignores itself). Commit only when asked. Keep the old
  video, and replace a public link only once the new upload plays.
- **Always deliver:** thumbnail, YouTube title and description (with chapters), and the upload steps.

When the user hands you a brief or storyboard, follow it over these defaults, and say so where the two conflict.
Talk to the user, and write the plan and upload notes, in the language they use with you.

## Workflow

### 0. Pre-flight (a few minutes, before any creative work)

- **Clock:** run `date`. If there is a deadline, state how many hours are left. This decides how ambitious the
  edit can be.
- **Rules:** find the length limit, language, required content, where to upload (YouTube Public/Unlisted), and
  the judging criteria. Put `maxDuration` in timeline.json.
- **Live build:** make sure the version you will film is the latest one. Check the deploy against the main branch.
  Don't redeploy without asking: some platforms punish repeated uploads, and some builds are frozen for judging.
- **Read what exists:** earlier plans, scripts, footage, a previous `demo-video/` folder. Reuse a working
  pipeline before you build a new one.

### 1. Plan

Run `dv init --template film` (web app) or `dv init` (classic). It scaffolds `demo-video/`, see the layout below.
In auto mode add `--no-exclude`, because editing `.git/info/exclude` may be blocked. Then fill `plan.md`: the story
arc, one row per scene with timecodes and the narration line, the exact inputs you will type on the live app (try
them on production first), and what must stay off camera (keys, emails, other people's data).
`references/style.md` has the arc, pacing and motion grammar. Show the plan to the user if they asked for one or if
a choice really is theirs. Otherwise proceed.

### 2. Narration first

Write `script.json` (one line per beat, chunks of 42 characters or fewer, *stars* on stressed words), then:

```
dv tts --phonemes     # cheap: read the phonemes for names, acronyms and numbers
dv tts                # .cache/vo/<id>.wav + vo.json with each subtitle's timing
dv asr                # Whisper listens and flags words it heard differently
```

Fix mishearings with `"say"` in script.json, then run `dv tts <id>` again. Known offenders: SQL ("sequel"), SHA
("shat"), rowsets ("rosés"), PostgreSQL, the adjective "live", and names from other languages (use `/IPA/`). A name
that is said right but that Whisper spells its own way goes under `"hear"` (`{"Acme": "akmi"}`), so it stops being
flagged. The narration's durations drive the timeline and the pacing of the live take, so do this before recording.

### 3. Capture: pick one path (details in `references/recording.md`)

- **Live URL, automated** (the default for web apps):
  - *film:* one short take per part (`dv record check`, `dv record hook`, `dv record demo`, …), at 2880×1620, each
    turned into footage of its own name (`dv frames take hook --name hook`). `dv sheet hook --marks` shows what is
    where.
  - *classic:* edit `record.mjs` (real clicks and typing, one `pace.beat()` per narration line, `rec.box()` on
    things to zoom to, `pace.wait()` around AI or network waits), then `dv record take1` and
    `dv frames take take1 --name main`.
- **The user's own recording** (phone apps, native apps, anything you can't drive): give them a shot list from
  `plan.md`. When the file arrives, run `dv probe <file>` and `dv frames video <file> --name phone`. Write the
  narration to fit the footage.
- **Existing recording** (the user said not to re-record): `dv frames video` it and edit around it.

### 4. Edit

**Film template:** the cut, camera, rings, voice times and sounds are calls in `film.mjs`; read
`references/film.md` and `references/motion.md` first. `dv film -v` lists the cut and its problems. Before anything
is recorded it draws missing takes as a grey plan, so try the timing first. `comp/scenes.js` holds only the opening
numbers and the end card.

**Classic template:**

- `timeline.json` sets scene windows, narration start times, sound effects, music, fonts and `maxDuration`.
- `comp/theme.css` holds the product's tokens.
- `comp/scenes.js` is one `scene(id, build)` per beat. `references/engine.md` has the API and ready patterns: a
  zoom on a recorded box, a speed ramp with an honest chip, a phone frame, a lens, a headline rise, a count-up and
  an end card.

Either way, check your work as stills, constantly:

```
dv stills 0.8 4.2 9.5 15 22     # renders those frames + .cache/qa/sheet.jpg
```

Open `sheet.jpg` with Read and look at it. Check framing, overlaps, subtitle collisions, legible text and the right
moment of the footage. Do this at every scene start and end and at each key moment before any full render.

### 5. Sound

Run `dv music`. The style follows the product: `calm` for tools and explainers, `bright` for games and consumer
launches, `score` for a track that follows the film's sections (the film template's default). To use a finished
track instead, set `music.file` (make sure the user has the right to use it). Run `dv mix` and read its warnings
(overlapping lines, narration past the end). Then run `dv listen`: Whisper checks that every line is heard over the
music at its time. The ducking is set in timeline.json `music.gain_db` / `duck_db`. You cannot hear the result, so
loudness numbers are all you can verify. Say so, and name the moments the user should listen to.

### 6. Render and finish

```
dv render [--draft]      # draft = half size, 30 fps, quick; then the full 1080p60 render
dv finish --nomusic      # out/<name>.mp4 (+ -nomusic), prints length, LUFS and true peak
dv check-motion          # unplanned jumps, flashes, frozen stretches (run it on the draft too)
dv moves                 # each camera move as numbers, to compare with references/motion.md
dv strip --around 27.5   # look at a flagged moment; --every 5 shows the whole film at a glance
dv captions              # out/<name>.srt + out/transcript.md
dv thumb                 # out/thumbnail.png/.jpg from comp/thumb.html (1280×720)
dv phone                 # out/<name>-phone.mp4, under 28 MB, easy to send to a phone
dv build [--voice] [--sound] [--draft]   # the whole chain; --sound = audio-only remake
```

A full render of 3 minutes takes several minutes. Run it in the background and don't start other heavy jobs while it
runs (see `references/pitfalls.md`).

### 7. QA and delivery

Before reporting, check all of the following:

- the length is within the rules
- loudness is about -14 LUFS with true peak at -1 dBFS or below
- subtitles match the voice (spot-check stills at cue times)
- `dv listen` hears every line, and `dv check-motion` lists nothing you cannot explain
- no private data is in any frame
- every number on screen appears in the recording or the repo
- the hook's example is fair (see "The hook" in style.md)
- speed-ups are labelled
- the end card shows the real URL

Fill `publish.md` (see `references/deliverables.md`): title, description with chapters and links, tags, an AI-voice
disclosure line, and upload steps. Then report to the user:

- where the mp4, srt, transcript and thumbnail are
- the length and loudness
- what to listen for (pronunciation, music level)
- what you could not verify
- the next step (upload, check that it plays, then swap the link)

## Iterating on feedback

Re-run only what changed:

| Change | Command |
|---|---|
| words or voice | `dv tts <ids>`, `dv asr <ids>`, then `dv build --sound` (or adjust `vo` times first) |
| music level or style | timeline `music`, then `dv music && dv mix && dv finish` |
| cut, camera, rings (film) | edit `film.mjs`, `dv film -v`, `dv stills …`, then `dv mix` and `dv render` |
| visuals | edit `scenes.js`, `dv stills …`, then `dv render --from 40 --to 55 --draft` to check a stretch, then a full `dv render && dv finish` |

Map the user's words to the change. "Transcript" often means burned-in subtitles plus `transcript.md`, so do both.
"Too plain" means more framing, zoom and type (see style.md). After a retime, check that the `vo` starts still fall
inside their scenes, and run `dv mix` for overlap warnings.

## Layout of a project's video folder

```
demo-video/                 (kept out of git)
  plan.md  publish.md       the plan and the upload copy
  script.json               narration lines → dv tts
  timeline.json             scenes, vo starts, sfx, music, fonts, maxDuration
  record.mjs                the live-URL take (dv record)
  film.mjs                  film template only: the cut list; writes comp/film-data.js and most of timeline.json
  comp/index.html theme.css scenes.js thumb.html
  .cache/                   vo/, footage/, takes/, audio/, out/, qa/ (sheet.jpg)
  out/                      <name>.mp4, <name>-nomusic.mp4, .srt, transcript.md, thumbnail.png
```

## First run on a new computer

Needed: Node 22 or newer, Chrome (or Chromium/Edge), and uv or Python 3.11–3.13.

`dv setup --check` shows what is present. `dv setup --download` installs the rest into one shared folder:
npm and Python packages (about 730 MB) and the Kokoro voice (about 350 MB). Whisper (about 930 MB) is fetched by the
first `dv asr` or `dv listen`. **Ask the user before downloading**, and tell them the size: about 2 GB in all.

The folder is `~/.cache/demo-video`. To put it on another drive, run `dv setup --cache <folder>` first. If the models
are already on the computer: `dv setup --models-from <folder with kokoro-v1.0.onnx> --whisper-from <Xenova/whisper-small.en folder>`.

Environment variables, if something is not found: `CHROME_PATH`, `FFMPEG_PATH`, `DEMO_VIDEO_CACHE`, `DV_CHROME_ARGS`.

## References

- `references/film.md`: the film template: film.mjs calls, camera craft, score, checks. Read before editing a film.
- `references/motion.md`: how polished launch films move (measured), and the calls that do the same: zooms into the
  pointer, cuts hidden in motion, sharp close-ups. Read before editing a film.
- `references/engine.md`: scenes.js API, timeline.json fields, ready patterns. Read before editing.
- `references/style.md`: story arc, pacing, motion grammar, look, subtitles, honesty. Read while planning.
- `references/recording.md`: the three capture paths, record.mjs helpers, the phone shot list.
- `references/deliverables.md`: thumbnail, YouTube/Devpost copy, upload checklist.
- `references/pitfalls.md`: traps seen in past videos. Skim it before the first render.
