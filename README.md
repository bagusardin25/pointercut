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

One command puts the skill where your agents look for it:

```
npx github:bagusardin25/pointercut
```

It fills `~/.agents/skills`, the folder that Codex, Cursor, Gemini CLI, GitHub Copilot, OpenCode, Windsurf and many others read, and
adds Claude Code, Antigravity, Continue, Trae and a few more if they are on your computer. It shows the list first and never
overwrites a skill it did not install.

Then, once per computer, the video tools (they go into one shared folder, `~/.cache/demo-video`):

```
npx github:bagusardin25/pointercut setup
```

| Add | To |
|---|---|
| `--agent claude-code,codex` | choose the agents |
| `--project` | install into the current folder only, for a team that shares a repository |
| `--dry-run` | see what would happen |
| `list`, `remove` | see or take out what is installed |

Run the first command again to update. **Tested with Claude Code only.** In other agents the skill installs the same way, but nobody has
made a film with them yet.

<details>
<summary>Without npx</summary>

```
git clone https://github.com/bagusardin25/pointercut.git ~/.claude/skills/demo-video
node ~/.claude/skills/demo-video/scripts/dv.mjs setup --download
```

</details>

The npm and Python packages take about 730 MB on disk and the voice 350 MB. Whisper (930 MB) follows the first time a
voice-over is checked. To use another drive, run `npx github:bagusardin25/pointercut setup --cache D:/somewhere` first.

## Use

In your project, tell Claude what you want:

> Make a two-minute demo video of this app. It runs at https://my-app.example. The hackathon wants the problem, a live
> demo and the tech stack, at most 3 minutes.

> Here is a screen recording from my phone. Turn it into a 45-second launch video.

> Slow down the part where I press Export, and make the music quieter.

Or work by hand. `dv` below stands for `node ~/.claude/skills/demo-video/scripts/dv.mjs` (or `~/.agents/skills/…`):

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

## Licences

pointercut is open source under the [MIT licence](LICENSE): use it, change it and share it, also commercially, as long as the
licence text stays with it. It comes without warranty. `dv setup` downloads these separately, each under its own terms:
[kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) and the Kokoro voice model,
[Whisper small.en](https://huggingface.co/Xenova/whisper-small.en), Transformers.js and puppeteer-core (Apache-2.0),
ffmpeg-static and phonemizer (GPL-3.0), NumPy, SciPy, SoundFile and Pillow. None of them is included here. Check their
terms if you want to bundle them with something of your own.

Not affiliated with Anthropic, OpenAI or the makers of these tools.
