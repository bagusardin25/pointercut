# Contributing to pointercut

Thanks for helping. Small fixes are as welcome as big ones: a typo, a clearer sentence, a path that fails on your system.
By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md).

**In short:** fork, clone, make a branch, change one thing, check it, open a pull request.

## Report a problem

Open an [issue](https://github.com/bagusardin25/pointercut/issues) with:

- what you ran, what you expected and what happened (the full error text)
- your system, and the output of `dv setup --check`
- for a picture problem, a still or a few seconds of video

Remove keys, emails and private data from logs and pictures first.

**Not yet tried by anyone:** macOS and Linux. A note that something works there helps just as much as a bug.

## From fork to pull request

1. **Fork** the repository with the Fork button on GitHub.
2. **Clone** your fork and connect it to the original, so you can get updates:

   ```
   git clone https://github.com/<your-name>/pointercut.git
   cd pointercut
   git remote add upstream https://github.com/bagusardin25/pointercut.git
   ```

3. **Install** the tools into one shared folder, `~/.cache/demo-video` (about 2 GB in all):

   ```
   node scripts/dv.mjs setup --download
   node scripts/dv.mjs setup --check
   ```

4. **Make a branch** from the newest `main`:

   ```
   git fetch upstream
   git switch -c fix/short-name upstream/main
   ```

5. **Change one thing, then check it** (see below).
6. **Commit** with a short message that says what changes, for example `fix(recorder): find Chrome on Fedora`. The first word is
   `feat`, `fix`, `docs`, `refactor` or `chore`.
7. **Push and open a pull request** against `main`. The template asks what changed, why, and what you ran.

   ```
   git push -u origin fix/short-name
   ```

You need Node 22 or newer, Chrome, and uv or Python 3.11–3.13. For the guides (`SKILL.md`, `references/`, this file) you need
nothing: edit them on GitHub and open a pull request from there.

To try your copy inside Claude Code, clone it to, or link it at, `~/.claude/skills/demo-video`. Below, `dv` means
`node <your clone>/scripts/dv.mjs`.

## Where things are

| Folder | What |
|---|---|
| `SKILL.md` | what Claude reads first: when to use the skill and the workflow |
| `references/` | the guides Claude opens when it needs them |
| `scripts/dv.mjs` | every command. `scripts/lib/` has the recorder, the cut list and the pointer |
| `scripts/*.py` | voice, music, sound effects, mix and picture checks |
| `assets/engine/` | what draws the video: `engine.js` (both templates), `film.js` and `camera.js` (film template) |
| `assets/template*/` | what `dv init` copies into a project |
| `bin/pointercut.mjs` | the installer behind `npx`. It must never overwrite a skill it did not install |
| `test/` | tests of the installer |
| `examples/harbor/` | a complete film to test with |

## Check your change

`npm test` checks the installer, in empty home folders of its own. The video tools have no test suite yet. Run what your change
touches and say in the pull request what you ran:

```
npm test
node --check <each .mjs or .js file you changed>
dv init /tmp/a --no-exclude && cd /tmp/a && dv stills 1 5                      # classic template
dv init /tmp/b --template film --no-exclude && cd /tmp/b && dv stills 2 9 15   # film template
```

For the recorder, camera or pointer, make the example (`examples/harbor`, commands in the README) and then:

```
dv film -v         # no PROBLEM lines
dv check-motion    # nothing unplanned
dv moves           # compare with references/motion.md
dv listen          # every line is heard
```

Record with nothing else running. A busy computer drops pictures, and the recorder says so.

## What a good change looks like

- **One thing per pull request**, with a sentence on why. For something big, open an issue first.
- **Everything on screen is a function of time.** No timers, CSS animations or `Date.now()` in the engine: any frame must
  render alone and come out the same every time.
- **Honest films.** Checks that catch unlabelled speed-ups, missing footage or presses outside the picture stay in.
- **Guides move with the code.** A new command or option also needs its line in `dv.mjs`, `SKILL.md` or `references/`.
- **Few dependencies.** A new package needs a good reason and a licence that fits.
- **No media, models or private data in git.** Recordings, renders and voices stay in `.cache` and `out`.
- Paths and commands should work on Windows, macOS and Linux.

Ideas that would help: tests for the video tools, voices and speech checks in other languages, more example films, a lighter
speech model.

## Licence

By contributing you agree that your work is published under the [MIT licence](LICENSE) of this project, and you confirm
that you have the right to contribute it.
