# pointercut

**A skill for Claude Code and other AI agents that turns your live app into a finished demo video.** Ask for one and get the plan, voice-over,
recording, edit, music, subtitles, thumbnail and upload text. The edit is code, so a changed sentence or a new take is
one command away instead of an evening in a video editor.

https://github.com/user-attachments/assets/757ab105-16c8-4be7-9527-311c992dc597

*29 seconds, made with this skill: real clicks in a real browser, an AI voice, generated music. Harbor is a sample app
written for the film. Its source and the whole edit are in [`examples/harbor`](examples/harbor).*

- **A camera that follows the pointer.** It leaves with the pointer, zooms into the place it presses and hides cuts in
  motion. The pointer is drawn separately from the recording, so it stays sharp at any zoom.
- **Your real product.** A script drives the live site with real clicks and typing. Sped-up waits get a label by
  themselves.
- **Sound included.** Voice-over (Kokoro), checked by speech recognition (Whisper), over music generated for the
  length and structure of the film, mixed to -14 LUFS.
- **Checked, not hoped.** It reports presses outside the picture, voice lines that overlap, unplanned jumps, frozen
  stretches and missing labels before you upload anything.

Everything runs on your own computer. No account, no API key, no cost per video.

## Needs

- [Claude Code](https://claude.com/claude-code), or another agent that reads skills, can run commands and can look at pictures
- Node 22 or newer, Google Chrome (or Chromium/Edge), and [uv](https://docs.astral.sh/uv/) or Python 3.11–3.13
- About 2 GB of disk for the tools, plus a few GB per video while you work on it
- 16 GB of memory is comfortable. A dedicated graphics card helps with recording

Built and tested on Windows 11. The code has paths for macOS and Linux, but **nobody has tried them yet**. Reports are
welcome.

## Install

There are two ways. Both end with the same skill in the same place, so pick one.

### Way 1: one terminal command (recommended)

```
npx pointercut
```

It puts the skill where your agents look for it: `~/.agents/skills` (read by Codex, Cursor, Gemini CLI, GitHub Copilot, OpenCode,
Windsurf and many others), plus Claude Code, Antigravity, Continue, Trae and a few more if they are on your computer. It shows the
list first and never overwrites a skill it did not install.

Then, once per computer, the video tools:

```
npx pointercut setup
```

Open your agent again, and it knows the skill.

**If `npx` does not work on your computer**, use one of these. `setup`, `list` and `remove` go at the end in the same way.

| Your case | Command |
|---|---|
| PowerShell says "running scripts is disabled on this system" | `npx.cmd pointercut` |
| You have npm, but no npx | `npm exec pointercut` |
| You want to install it as a normal program | `npm install -g pointercut`, then `pointercut` (or `pointercut.cmd` in the PowerShell case above) |
| You use Bun | `bun x pointercut` |
| You want the newest code from GitHub | `npx github:bagusardin25/pointercut` |

| Add | To |
|---|---|
| `--agent claude-code,codex` | choose the agents |
| `--project` | install into the current folder only, for a team that shares a repository |
| `--dry-run` | see what would happen |

With `npm exec`, write `--` before options: `npm exec pointercut -- --dry-run`. To update, run the first command again.

### Way 2: clone the repository

For people who want to read or change the code. Clone it straight into the skills folder of your agent:

```
git clone https://github.com/bagusardin25/pointercut.git "$HOME/.claude/skills/demo-video"
```

For Codex, Cursor, Gemini CLI and the others, use `"$HOME/.agents/skills/demo-video"` instead. Then install the video tools:

```
node "$HOME/.claude/skills/demo-video/scripts/dv.mjs" setup --download
```

To update, run `git pull` in that folder. These lines work in PowerShell, macOS and Linux terminals; in the old Windows Command
Prompt write `%USERPROFILE%` instead of `$HOME`. To send changes back, start from [your own fork](CONTRIBUTING.md).

### What gets downloaded

The skill itself is small (120 kB). The video tools go into one shared folder, `~/.cache/demo-video`: about 730 MB of npm and Python
packages and 350 MB for the voice. Whisper (930 MB) follows the first time a voice-over is checked. To use another drive, run
`npx pointercut setup --cache D:/somewhere` first.

**Tested with Claude Code only.** In other agents the skill installs the same way, but nobody has made a film with them yet.

## Use

In your project, tell Claude what you want:

> Make a two-minute demo video of this app. It runs at https://my-app.example. The hackathon wants the problem, a live
> demo and the tech stack, at most 3 minutes.

> Here is a screen recording from my phone. Turn it into a 45-second launch video.

> Slow down the part where I press Export, and make the music quieter.

Or work by hand. `dv` below stands for `node "$HOME/.claude/skills/demo-video/scripts/dv.mjs"` (or `.agents` instead of `.claude`):

```
dv init --template film          # scaffolds ./demo-video; plain "dv init" is the classic template
dv film -v && dv stills 2 9 15   # try the timing before anything is recorded
dv tts && dv asr                 # speak the script, then check what was heard
dv record hook && dv frames take hook --name hook
dv music && dv mix && dv listen
dv render --draft && dv finish && dv check-motion
```

`node …/dv.mjs help` lists every command. The guides in [`references/`](references/) are written for Claude, and read well for
people too. [`motion.md`](references/motion.md) shows how launch films by Anthropic and OpenAI move, with measured numbers.

## Two templates

| | `film` | `classic` |
|---|---|---|
| For | web apps you can open in a browser | phone recordings, short launches, stories that need diagrams |
| Picture | one app window from start to end, the camera follows the pointer | scenes with titles, cards, a phone frame, a lens |
| You edit | `film.mjs` | `timeline.json` and `comp/scenes.js` |

## Example

[`examples/harbor`](examples/harbor) is the film above: the sample app, the take, the cut and the script. To make it yourself:

```
git clone https://github.com/bagusardin25/pointercut.git && cd pointercut/examples/harbor/demo-video
dv tts
dv record hook && dv frames take hook --name hook
dv record demo && dv frames take demo --name demo
dv music && dv mix && dv render && dv finish
```

## Under the hood

The video is a web page that can draw any moment of itself. Everything on screen is a function of time, so every frame can be made
alone, in any order, and comes out the same each time.

1. **Record.** A script drives Chrome over the DevTools protocol with real mouse and keyboard events. Chrome's own screencast delivers the
   pictures at 2880×1620. The pointer is not in them: its path and presses are written down next to them.
2. **Speak.** Kokoro reads the script, sentence by sentence, and Whisper listens to check every word.
3. **Cut.** `film.mjs` is the edit as data: which take plays when, where the camera looks, on which word a ring appears. It tells you
   when a press would fall outside the picture or a line overlaps the next.
4. **Draw.** Several headless Chromes photograph the page frame by frame, and ffmpeg joins the pictures to 1080p60 H.264.
5. **Score.** Music and effects are calculated with NumPy and SciPy, follow the parts of the film, make room for the voice and
   end at -14 LUFS.
6. **Check.** Every frame is compared with the one before it to find jumps, flashes and frozen stretches.

Written in JavaScript (Node, no framework, no build step) and Python. [CONTRIBUTING.md](CONTRIBUTING.md#where-things-are) shows which file does what.

## Dependencies

The npm package `pointercut` has **none**. `setup` installs these into the shared folder:

| Tool | Version | What for | Licence |
|---|---|---|---|
| [puppeteer-core](https://pptr.dev) | ^25.19 | drives Chrome while recording | Apache-2.0 |
| [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) | ^5.3 | video and audio encoding (ffmpeg 6.1) | GPL-3.0 |
| [Transformers.js](https://huggingface.co/docs/transformers.js) | ^3.8 | runs Whisper | Apache-2.0 |
| [Whisper small.en](https://huggingface.co/Xenova/whisper-small.en) | model | checks what the voice says | Apache-2.0 |
| [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | 0.6 | runs the voice | MIT |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | model v1.0 | the voice | Apache-2.0 |
| [phonemizer](https://github.com/bootphon/phonemizer), eSpeak NG | with kokoro-onnx | turn words into sounds | GPL-3.0 |
| [NumPy](https://numpy.org), [SciPy](https://scipy.org) | 2, 1.15 or newer | music, effects, mix, picture checks | BSD-3-Clause |
| [SoundFile](https://github.com/bastibe/python-soundfile) | 0.13 or newer | reads and writes WAV | BSD-3-Clause |
| [Pillow](https://python-pillow.org) | 11 or newer | contact sheets | MIT-CMU |

You bring these yourself:

| Tool | Version |
|---|---|
| [Node.js](https://nodejs.org) | 22 or newer |
| Google Chrome, Chromium or Edge | a current one |
| [uv](https://docs.astral.sh/uv/) or [Python](https://www.python.org) | Python 3.11–3.13 |

The templates load the typefaces Inter, Newsreader and JetBrains Mono from Google Fonts while drawing.

## Limits

- The voice and the speech check are set up for English.
- Claude cannot hear. It checks loudness and what Whisper understands. Listen to the result yourself before you publish it.
- Fonts come from Google Fonts unless you put your own in `comp/fonts/`.
- Say in the video description that the narration is an AI voice. The template for the upload text already does.

## Use it honestly

A polished film is easy to believe, so please:

- show what your product really does. No staged screens, no invented numbers, and keep the labels on sped-up parts
- say that the voice is an AI voice, and don't make it speak as a real person
- record only sites, accounts and data you are allowed to show, and follow the terms of the site you automate
- blur or leave out keys, emails and other people's data

This is a request, not a condition of the licence. What you publish is your responsibility.

## Contributing

Fork it, change it, send it back. Bug reports, fixes and ideas are welcome, above all from macOS and Linux.

```
git clone https://github.com/<your-name>/pointercut.git && cd pointercut
node scripts/dv.mjs setup --download
git switch -c fix/short-name
```

[CONTRIBUTING.md](CONTRIBUTING.md) walks through it step by step: fork, set up, where things are, what to check, pull request. Found
a bug? [Open an issue](https://github.com/bagusardin25/pointercut/issues/new/choose).

## Licence

pointercut is open source under the [MIT licence](LICENSE): use it, change it and share it, also commercially, as long as the
licence text stays with it. It comes without warranty.

The tools under [Dependencies](#dependencies) are downloaded separately, each under its own terms. None of them is included here. Check
those terms, above all the GPL ones, if you want to bundle them with something of your own.

Not affiliated with Anthropic, OpenAI or the makers of these tools.
