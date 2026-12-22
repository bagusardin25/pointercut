# Pitfalls seen before

## The computer

- **One heavy job at a time.** While `dv render` runs, don't start another render, a big ffmpeg
  encode or a batch of stills. A render can die out of memory when an encode starts beside it. Small jobs
  (reading files, a short `dv stills`, editing text) are fine. If memory is tight, use `--workers 3`.
- **Heredocs can eat backslashes** (seen in Git Bash on Windows): `\\` inside `cat <<'EOF'` arrives as `\`,
  silently breaking regexes and `"\n"`. Write files containing backslashes with the Write/Edit
  tools, not with a shell heredoc.
- **Disk:** footage frames, takes and renders live in each project's `demo-video/.cache` and grow to several GB.
  Delete `.cache/takes` and old `.cache/footage/*` after delivery if space runs low. The mp4 files in `out/` are what
  matter. The shared cache can sit on another drive: `dv setup --cache <folder>`.
- **ffmpeg need not be installed.** `dv` uses the shared `ffmpeg-static` and finds it itself. To call it by hand, look in
  `<shared cache>/node/node_modules/ffmpeg-static/`. That build reads stdin with `-i pipe:0`, not `-i -`.
- **ffmpeg crashes on big stacked pictures.** The bundled build dies when `hstack`, `vstack` or `tile`
  joins large JPEGs (2880×1620). Contact sheets are made with Pillow instead: `dv sheet` for footage,
  `dv strip` for a render, `dv stills` for the composition. Don't write new ffmpeg filter graphs for this.
- **`dv init` and auto mode.** It adds the video folder to `.git/info/exclude`, and auto mode may block
  that edit. Run `dv init --no-exclude`: `.git` is left alone and the folder gets its own `.gitignore` with
  `*`, so it still stays out of git.
- **Sending the video to a phone:** many chat and remote tools refuse files above about 30 MB. `dv phone`
  makes a 720p copy under 28 MB. A full 1080p60 render of three minutes is usually bigger.
- **Chrome** is found by itself, or through `CHROME_PATH`. The recording profile is per project
  (`.cache/chrome-profile`), never the user's everyday profile.

## Audio

- **You cannot hear.** Verify with numbers (`dv finish` prints LUFS and true peak) and with
  `dv asr`. Tell the user exactly which lines to listen to.
- Raw Kokoro is quiet (about -26 LUFS) with tall peaks. `dv mix` levels each line, and the master
  lands at -14 LUFS with a -1.2 dB ceiling.
- Kokoro misreads acronyms and some words: SQL, SHA, PostgreSQL, PGlite, rowsets, "live"
  (adjective), "contract" (verb), and most names from other languages. Fix them with `"say"` (a respelling
  or `/IPA/`) and run `dv asr` again.
- `dv mix` plays timeline `music.file` when it is set, and the generated `.cache/audio/bgm.wav`
  otherwise. `dv music` and `dv score` both write that same `bgm.wav`, so the last one run wins.
- After changing a line's length, move the following `vo` starts. `dv mix` warns about overlaps
  and about narration past the end.

## Pictures

- Fonts: if the first frames show a fallback font, the weight is missing from `timeline.fonts`.
- A raw screencast holds the last frame when nothing changes. `dv frames take` already pads the
  footage to the take's end mark.
- Recorded pages with a sticky header can hide the element being clicked. `Hand.pointOf` scrolls
  it clear, but measure `rec.box()` again after scrolling.
- White page-load flashes and late hover tooltips: note their footage times and keep the camera
  or the cut off them.
- **Memory.** A decoded 2880×1620 picture is 19 MB, in every render worker. The engine used to keep up to
  90 of them, which fills a 16–20 GB computer; it now keeps about 6 at that size. If you write your own
  picture cache, keep it that small, and use `--workers 4` or fewer for 2880×1620 footage.
- **Flicker during a sped-up wait** is usually the app swapping a layer once. At 4× it reads as a flash.
  Find it with `dv check-motion`, then split the clip there with a 0.2 s fade.
- 2× recordings (`scale: 2`) make 3840×2160 JPEGs. A long take produces many GB of frames, so use
  scale 2 only when you will zoom in hard.

## Process

- Don't deploy, redeploy, publish to a platform, or commit without the user's go-ahead.
  Some platforms punish repeated uploads, and some builds are frozen for judging.
- Don't present raw takes as the deliverable. People expect the finished edit.
- Don't remove or overwrite the previous final video. Name new versions `-v2`, `-v3`.
- If a request conflicts with the rules (length, language, required content), say so before
  editing.
