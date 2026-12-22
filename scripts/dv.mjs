#!/usr/bin/env node
// dv: the demo-video toolkit. Run from the project's video folder (the one with timeline.json),
// from the repo root (it finds ./demo-video), or pass --dir <folder>.
//
//   dv setup [--cache DIR] [--models-from DIR] [--whisper-from DIR] [--download] [--check]
//   dv init [DIR] [--template classic|film] [--name NAME] [--no-exclude]
//                                        scaffold DIR (default ./demo-video). film = one continuous film of a web app.
//                                        --no-exclude leaves .git alone and ignores the folder from inside
//   dv record [TAKE]                     run the project's record.mjs (live-URL take)
//   dv frames take TAKE --name NAME [--fps 60]
//   dv frames video FILE --name NAME [--fps 60] [--from S] [--to S]
//   dv tts [IDS…] [--phonemes]           Kokoro narration → .cache/vo
//   dv asr [IDS…]                        Whisper listens to the narration and flags misheard words
//   dv film [-v]                         film template: film.mjs → comp/film-data.js + timeline.json (-v lists the cut)
//   dv music [--bpm 96] [--key D] [--scale major|minor] [--style calm|bright|score] [--seed N]
//   dv score                             the arranged track: follows timeline "sections" (same as style "score")
//   dv mix                               voice + ducked music (or music.file) + sfx → .cache/out/mix.wav (-14 LUFS)
//   dv listen [FILE]                     Whisper checks that every line is heard over the music (default: the mix)
//   dv sheet FOOTAGE T…|--marks [--crop x,y,w,h]   moments of the footage side by side → .cache/qa
//   dv stills T… [--nosubs]              render single frames → .cache/qa, plus a contact sheet
//   dv render [--draft] [--workers N] [--from S] [--to S]
//   dv finish [--nomusic]                video + mix → out/<name>.mp4, then a loudness report
//   dv check-motion [FILE]               every frame of a render: unplanned jumps, flashes, frozen stretches
//   dv moves [FILE] [--from S] [--to S]  every camera move as numbers: length, zoom, where it peaks, drift at rest
//   dv strip [FILE] T…|--around T|--every S        frames of a render side by side → .cache/qa/strip.jpg
//   dv phone [FILE] [--max-mb 28]        a small 720p copy that is easy to send to a phone
//   dv captions                          out/<name>.srt and out/transcript.md
//   dv thumb [PAGE…]                     comp/thumb.html → out/thumbnail.png/.jpg (1280×720)
//   dv probe FILE                        duration, size, fps and loudness of any media file
//   dv build [--voice] [--draft] [--sound] [--no-render]
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CACHE, NODE_DIR, chromePath, PY, SKILL, ffmpegPath, flag, imageSize, importShared, openComp, opt, python, readJSON, run, serve, sleep, workDir, launch,
} from './lib/core.mjs';
import { canonical } from './lib/words.mjs';

const [cmd, ...args] = process.argv.slice(2);
const T0 = Date.now();
const secs = () => ((Date.now() - T0) / 1000).toFixed(0) + 's';

async function updateFootageIndex(work, name, meta) {
  const p = join(work, '.cache/footage/index.json');
  const index = await readJSON(p, {});
  index[name] = meta;
  await mkdir(dirname(p), { recursive: true });
  // Readable, but the pointer log is thousands of numbers: one line per take.
  const lines = Object.entries(index).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v, (q, x) => (q === 'pointer' ? undefined : x), 1).replaceAll('\n', '\n ').replace(/\n \}$/, v.pointer ? `,\n  "pointer": ${JSON.stringify(v.pointer)}\n }` : '\n }')}`);
  await writeFile(p, `{\n${lines.join(',\n')}\n}\n`);
}

// ── setup ──
/** A Python the voice library supports, as [command, ...arguments]. */
function findPython() {
  const names = process.platform === 'win32' ? [['py', '-3.12'], ['py', '-3.11'], ['py', '-3.13'], ['python']] : [['python3.12'], ['python3.11'], ['python3.13'], ['python3'], ['python']];
  return names.find(([cmd, ...rest]) => {
    const v = spawnSync(cmd, [...rest, '-c', 'import sys; print(sys.version_info[0] * 100 + sys.version_info[1])'], { stdio: 'pipe', encoding: 'utf8' });
    return v.status === 0 && [311, 312, 313].includes(Number(v.stdout));
  });
}
async function setup() {
  const cacheArg = opt(args, '--cache');
  const modelsFrom = opt(args, '--models-from');
  const whisperFrom = opt(args, '--whisper-from');
  const download = flag(args, '--download');
  const checkOnly = flag(args, '--check');
  if (cacheArg) {
    writeFileSync(join(SKILL, 'config.json'), JSON.stringify({ cache: resolve(cacheArg).replaceAll('\\', '/') }, null, 2));
    console.log(`cache set to ${resolve(cacheArg)}; run "dv setup" again (without --cache) to fill it`);
    return;
  }
  const models = join(CACHE, 'models');
  const status = () => ({
    cache: CACHE,
    nodeVersion: process.version,
    chrome: (() => { try { return chromePath(); } catch { return false; } })(),
    node: existsSync(join(NODE_DIR, 'node_modules/puppeteer-core')) && existsSync(join(NODE_DIR, 'node_modules/ffmpeg-static')),
    whisperLib: existsSync(join(NODE_DIR, 'node_modules/@huggingface/transformers')),
    python: existsSync(PY),
    kokoro: existsSync(join(models, 'kokoro-v1.0.onnx')) && existsSync(join(models, 'voices-v1.0.bin')),
    whisperModel: existsSync(join(CACHE, 'hf/Xenova/whisper-small.en/onnx/decoder_model_merged.onnx')),
  });
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error(`Node 22 or newer is needed, this is ${process.version}`);
  /** What is there, and in plain words what is not. */
  const tell = () => {
    const s = status();
    console.log(s);
    const todo = [
      !s.chrome && 'Chrome, Chromium or Edge: install one, or set CHROME_PATH',
      !(s.node && s.whisperLib && s.python) && 'packages: dv setup',
      !s.kokoro && 'the voice (about 350 MB): dv setup --download, or --models-from <folder>',
    ].filter(Boolean);
    console.log(todo.length ? `still missing:\n  ${todo.join('\n  ')}` : 'ready');
    if (!s.whisperModel) console.log('Whisper (about 930 MB) is downloaded by the first "dv asr" or "dv listen", or: dv setup --whisper-from <folder>');
  };
  if (checkOnly) { tell(); return; }
  mkdirSync(CACHE, { recursive: true });

  console.log('── node packages (ffmpeg-static, puppeteer-core, @huggingface/transformers)');
  mkdirSync(NODE_DIR, { recursive: true });
  writeFileSync(join(NODE_DIR, 'package.json'), JSON.stringify({
    name: 'demo-video-shared', private: true, type: 'module',
    dependencies: { 'ffmpeg-static': '^5.3.0', 'puppeteer-core': '^25.19.0', '@huggingface/transformers': '^3.8.1' },
  }, null, 2));
  const npm = spawnSync('npm install --prefer-offline --no-audit --no-fund', { cwd: NODE_DIR, stdio: 'inherit', shell: true });
  if (npm.status !== 0) throw new Error('npm install failed (see above). Check the internet connection, then run "dv setup" again');

  console.log('── python venv (kokoro-onnx, soundfile, numpy, scipy, pillow)');
  if (!existsSync(PY)) {
    const uv = spawnSync('uv --version', { shell: true, stdio: 'pipe' }).status === 0;
    if (uv) run('uv', ['venv', '--python', '3.11', join(CACHE, 'venv')]);
    else {
      const found = findPython();
      if (!found) throw new Error('Python 3.11, 3.12 or 3.13 not found. Install one, or install uv (https://docs.astral.sh/uv/), then run "dv setup" again');
      run(found[0], [...found.slice(1), '-m', 'venv', join(CACHE, 'venv')]);
    }
  }
  const pkgs = ['kokoro-onnx>=0.6.1,<0.7', 'soundfile>=0.13', 'numpy>=2,<3', 'scipy>=1.15,<2', 'pillow>=11'];   // tested with 0.6.1, 0.14.0, 2.4.6, 1.17.1, 13.0.0
  const uv = spawnSync('uv --version', { shell: true, stdio: 'pipe' }).status === 0;
  if (uv) run('uv', ['pip', 'install', '--python', PY, ...pkgs]);
  else run(PY, ['-m', 'pip', 'install', ...pkgs]);

  console.log('── Kokoro model');
  mkdirSync(models, { recursive: true });
  for (const f of ['kokoro-v1.0.onnx', 'voices-v1.0.bin']) {
    if (existsSync(join(models, f))) continue;
    if (modelsFrom && existsSync(join(modelsFrom, f))) { copyFileSync(join(modelsFrom, f), join(models, f)); console.log(`copied ${f}`); continue; }
    const url = `https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/${f}`;
    if (!download) { console.log(`missing ${f}: rerun with --models-from <dir holding it>, or --download to fetch ${url} (${f.endsWith('onnx') ? '~325' : '~28'} MB)`); continue; }
    console.log(`downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download failed: ${res.status}`);
    writeFileSync(join(models, f), Buffer.from(await res.arrayBuffer()));
  }

  console.log('── Whisper model (for dv asr)');
  const wdest = join(CACHE, 'hf/Xenova/whisper-small.en');
  if (!existsSync(join(wdest, 'onnx/decoder_model_merged.onnx'))) {
    if (whisperFrom && existsSync(join(whisperFrom, 'onnx'))) { cpSync(whisperFrom, wdest, { recursive: true }); console.log('copied whisper-small.en'); }
    else console.log('not present: "dv asr" will download Xenova/whisper-small.en (~970 MB) on first use, or rerun with --whisper-from <dir>');
  }
  tell();
}

// ── init ──
function init() {
  const name = opt(args, '--name');
  const template = opt(args, '--template', 'classic');
  const noExclude = flag(args, '--no-exclude');
  const folders = { classic: ['template'], film: ['template-film', 'template'] };
  if (!folders[template]) throw new Error(`unknown template "${template}": use ${Object.keys(folders).join(' or ')}`);
  const dest = resolve(args[0] ?? 'demo-video');
  // The film template only holds what differs; these files come from the classic one.
  const shared = ['plan.md', 'publish.md', 'comp', 'thumb.html'];
  mkdirSync(dest, { recursive: true });
  const copied = [];
  const walk = (from, to, only) => {
    for (const e of readdirSync(from, { withFileTypes: true })) {
      if (only && !only.includes(e.name)) continue;
      const a = join(from, e.name), b = join(to, e.name);
      if (e.isDirectory()) { mkdirSync(b, { recursive: true }); walk(a, b, only); continue; }
      if (existsSync(b)) continue;
      let text = readFileSync(a, 'utf8');
      text = text.replaceAll('__SKILL_URL__', pathToFileURL(join(SKILL, 'scripts/lib/recorder.mjs')).href)
        .replaceAll('__FILM_URL__', pathToFileURL(join(SKILL, 'scripts/lib/film.mjs')).href)
        .replaceAll('__NAME__', name ?? basename(dirname(dest)).toLowerCase().replace(/[^a-z0-9]+/g, '-'));
      writeFileSync(b, text);
      copied.push(b.slice(dest.length + 1));
    }
  };
  folders[template].forEach((f, i) => walk(join(SKILL, 'assets', f), dest, i ? shared : null));
  for (const d of ['.cache', 'out', 'footage-src']) mkdirSync(join(dest, d), { recursive: true });
  // Keep the whole folder out of git without touching the tracked .gitignore.
  let dir = dest;
  while (dir && !existsSync(join(dir, '.git')) && dirname(dir) !== dir) dir = dirname(dir);
  if (noExclude) {
    const own = join(dest, '.gitignore');
    if (!existsSync(own)) { writeFileSync(own, '# Media, takes and tooling stay out of git (this file included).\n*\n'); copied.push('.gitignore'); }
    console.log('left .git/info/exclude alone; the folder ignores itself through its own .gitignore');
  } else if (existsSync(join(dir, '.git', 'info'))) {
    const ex = join(dir, '.git/info/exclude');
    const rel = dest.slice(dir.length + 1).replaceAll('\\', '/') + '/';
    const cur = existsSync(ex) ? readFileSync(ex, 'utf8') : '';
    if (!cur.split(/\r?\n/).includes(rel)) { writeFileSync(ex, cur + (cur.endsWith('\n') || !cur ? '' : '\n') + rel + '\n'); console.log(`added ${rel} to .git/info/exclude`); }
  }
  console.log(`scaffolded ${dest} (${template} template)\n  new: ${copied.join(', ') || '(nothing, all files existed)'}`);
}

// ── frames ──
async function frames(work) {
  const kind = args.shift();
  const name = opt(args, '--name', 'main');
  const fps = Number(opt(args, '--fps', '60'));
  const out = join(work, '.cache/footage', name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const FF = ffmpegPath();
  if (kind === 'video') {
    const file = resolve(work, args.shift());
    const from = opt(args, '--from'), to = opt(args, '--to');
    const range = [...(from ? ['-ss', from] : []), ...(to ? ['-to', to] : [])];
    run(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...range, '-i', file, '-vf', `fps=${fps}`, '-q:v', '2', '-start_number', '0', join(out, 'f%05d.jpg')]);
    spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...range, '-i', file, '-vn', '-ac', '2', '-ar', '48000', join(out, 'audio.wav')]);
    const n = readdirSync(out).filter((f) => f.endsWith('.jpg')).length;
    const { w, h } = imageSize(readFileSync(join(out, 'f00000.jpg')));
    await updateFootageIndex(work, name, { fps, frames: n, w, h, source: file, offset: Number(from ?? 0), audio: existsSync(join(out, 'audio.wav')), marks: [] });
    console.log(`${name}: ${n} frames (${(n / fps).toFixed(2)}s) ${w}×${h} -> .cache/footage/${name}`);
  } else if (kind === 'take') {
    const take = args.shift();
    const dir = join(work, '.cache/takes', take);
    const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
    const fr = index.frames;
    if (!fr.length) throw new Error('the take has no frames');
    // Chrome only sends a frame when the page changes, so hold the first and last pictures to cover
    // the whole take from its start mark to its end mark.
    const markT = (name) => index.marks.find((m) => m.name === name)?.t;
    const first = Math.min(fr[0].ts, markT('start') ?? Infinity);
    const last = Math.max(fr.at(-1).ts, markT('end') ?? -Infinity);
    const n = Math.floor((last - first) * fps) + 1;
    let j = 0;
    const changes = [...(index.regions ?? [])], regions = [];
    for (let i = 0; i < n; i++) {
      const t = first + i / fps;
      while (j + 1 < fr.length && fr[j + 1].ts <= t) j++;
      // rec.closeUp(): the new part of the page counts from the first picture that shows it, not from the clock. Half a
      // frame early, because the film shows the picture nearest to its second.
      while (changes.length && fr[j].ts >= changes[0].t) regions.push({ ...changes.shift(), t: +Math.max(0, (i - 0.5) / fps).toFixed(4) });
      const dst = join(out, `f${String(i).padStart(5, '0')}.jpg`);
      try { linkSync(join(dir, fr[j].file), dst); } catch { copyFileSync(join(dir, fr[j].file), dst); }
    }
    const { w, h } = imageSize(readFileSync(join(dir, fr[0].file)));
    const scale = index.view?.width ? w / index.view.width : 1;
    const marks = index.marks.map((m) => ({ ...m, t: +(m.t - first).toFixed(3), ...(m.rect ? { rect: { x: m.rect.x * scale, y: m.rect.y * scale, w: m.rect.w * scale, h: m.rect.h * scale } } : {}) }));
    // The pointer log and the captured parts of the page keep page pixels; only their clock changes.
    const clock = (t) => +(t - first).toFixed(3), p = index.pointer;
    const pointer = p && { move: p.move.map(([t, x, y]) => [clock(t), +x.toFixed(1), +y.toFixed(1)]), press: p.press.map(([a, b, x, y]) => [clock(a), clock(b), x, y]), shape: p.shape.map(([t, s]) => [clock(t), s]) };
    await updateFootageIndex(work, name, { fps, frames: n, w, h, source: `take:${take}`, scale, marks, ...(pointer ? { pointer } : {}), ...(regions.length ? { regions } : {}) });
    console.log(`${name}: ${n} frames (${(n / fps).toFixed(2)}s) ${w}×${h}, ${marks.length} marks -> .cache/footage/${name}`);
    for (const m of marks.filter((k) => k.name.startsWith('vo:') || k.name.startsWith('wait'))) console.log(`  ${m.t.toFixed(2).padStart(7)}  ${m.name}${m.id ? ' ' + m.id : ''}${m.real ? ` (real ${m.real.toFixed(1)}s)` : ''}`);
  } else throw new Error('usage: dv frames video FILE --name NAME | dv frames take TAKE --name NAME');
}

// ── the film template's cut list ──
/** Runs film.mjs (cut list → comp/film-data.js + timeline.json). Commands that draw or mix call it first, so the two never drift apart. */
function cutList(work, extra = []) {
  const file = join(work, 'film.mjs');
  if (existsSync(file) && readFileSync(file, 'utf8').includes('createFilm(')) run(process.execPath, [file, ...extra], { cwd: work });
}

// ── sound ──
async function music(work, extra) {
  const tl = await readJSON(join(work, 'timeline.json'));
  if (tl.music?.file) console.log(`note: timeline music.file is set (${tl.music.file}), so dv mix plays that file and not this track`);
  const style = extra.includes('--style') ? extra[extra.indexOf('--style') + 1] : tl.music?.style;
  if (style === 'score') { opt(extra, '--style'); python(work, 'score.py', extra); } else python(work, 'music.py', extra);
}
/** timeline music.file (any format, any place) becomes 48 kHz stereo beside the generated track, which stays as it is. */
async function mix(work) {
  const tl = await readJSON(join(work, 'timeline.json'));
  if (tl.music?.file) {
    const src = resolve(work, tl.music.file), out = join(work, '.cache/audio/music-file.wav');
    if (!existsSync(src)) throw new Error(`timeline music.file not found: ${src}`);
    mkdirSync(dirname(out), { recursive: true });
    if (src !== out) run(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_f32le', out]);
  }
  python(work, 'mix.py');
}

// ── render ──
async function stills(work) {
  const nosubs = flag(args, '--nosubs');
  const times = args.map(Number).filter((n) => !Number.isNaN(n));
  if (!times.length) throw new Error('usage: dv stills 1.5 12 30.2');
  const tl = await readJSON(join(work, 'timeline.json'));
  const server = await serve(work);
  const chrome = await openComp(work, server, 'comp/index.html', { width: tl.width ?? 1920, height: tl.height ?? 1080, query: nosubs ? '?nosubs' : '' });
  await mkdir(join(work, '.cache/qa'), { recursive: true });
  const files = [];
  for (const T of times) {
    await chrome.js(`window.renderAt(${T}).then(() => window.painted()).then(() => true)`);
    const f = join(work, '.cache/qa', `still_${T.toFixed(2).padStart(7, '0')}.jpg`);
    await writeFile(f, await chrome.shot('jpeg', 90));
    files.push(f);
  }
  if (chrome.errors.length) console.log('page errors:', [...new Set(chrome.errors)].slice(0, 8));
  await chrome.close();
  server.close();
  python(work, 'sheet.py', ['.cache/qa/sheet.jpg', ...files]);
}

async function render(work) {
  const draft = flag(args, '--draft');
  const tl = await readJSON(join(work, 'timeline.json'));
  const W = tl.width ?? 1920, H = tl.height ?? 1080;
  const fps = draft ? Math.min(30, tl.fps ?? 60) : (tl.fps ?? 60);
  const total = Math.round(tl.duration * fps);
  const from = Math.round(Number(opt(args, '--from', '0')) * fps);
  const to = Math.min(total, Math.round(Number(opt(args, '--to', String(tl.duration))) * fps));
  const workers = Number(opt(args, '--workers', String(Math.max(2, Math.min(6, Math.floor(cpus().length / 2))))));
  const scale = draft ? 0.5 : 1;
  const FF = ffmpegPath();
  const outDir = join(work, '.cache/out');
  await mkdir(outDir, { recursive: true });
  const server = await serve(work);
  const per = Math.ceil((to - from) / workers);
  let done = 0;
  console.log(`rendering ${to - from} frames at ${fps} fps, ${W * scale}×${H * scale}, ${workers} workers${draft ? ' (draft)' : ''}`);
  const parts = await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const a = from + w * per, b = Math.min(to, a + per);
    if (a >= b) return null;
    const out = join(outDir, `part${w}.mp4`);
    const chrome = await openComp(work, server, 'comp/index.html', { width: W, height: H, scale });
    const ff = spawn(FF, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', 'pipe:0',
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', draft ? 'veryfast' : 'medium', '-crf', draft ? '24' : '16',
      '-x264-params', `open-gop=0:keyint=${fps * 2}`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
      '-r', String(fps), out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = new Promise((r) => ff.on('close', r));
    for (let f = a; f < b; f++) {
      await chrome.js(`window.renderAt(${f / fps}).then(() => window.painted()).then(() => true)`);
      const png = await chrome.shot('png');
      if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
      if (++done % 300 === 0) console.log(`  ${done}/${to - from} frames, ${secs()}`);
    }
    ff.stdin.end();
    await closed;
    if (chrome.errors.length) console.log(`worker ${w} page errors:`, [...new Set(chrome.errors)].slice(0, 5));
    await chrome.close();
    return out;
  }));
  server.close();
  const list = join(outDir, 'parts.txt');
  writeFileSync(list, parts.filter(Boolean).map((p) => `file '${p.replaceAll('\\', '/')}'`).join('\n'));
  run(FF, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', join(outDir, 'video.mp4')]);
  for (const p of parts.filter(Boolean)) rmSync(p, { force: true });
  writeFileSync(join(outDir, 'video.json'), JSON.stringify({ draft, fps, from: from / fps, to: to / fps, width: W * scale, height: H * scale }));
  console.log(`video.mp4 written in ${secs()}`);
}

// ── finish ──
function loudness(file) {
  const r = spawnSync(ffmpegPath(), ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'));
  const I = s.match(/I:\s+(-?[\d.]+) LUFS/)?.[1], peak = s.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1];
  return { lufs: I ? Number(I) : null, truePeak: peak ? Number(peak) : null };
}
function probeInfo(file) {
  const r = spawnSync(ffmpegPath(), ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const e = r.stderr;
  const d = e.match(/Duration: (\d+):(\d+):([\d.]+)/);
  const v = e.match(/Video: ([^,]+).*?, (\d{2,5})x(\d{2,5})[^,]*,.*?([\d.]+) fps/);
  return {
    duration: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : null,
    video: v ? { codec: v[1].split(' ')[0], width: +v[2], height: +v[3], fps: +v[4] } : null,
    audio: /Audio:/.test(e),
    rotation: e.match(/rotation of (-?[\d.]+)/)?.[1] ?? e.match(/displaymatrix: rotation of (-?[\d.]+)/)?.[1] ?? null,
    sizeMB: +(statSync(file).size / 1e6).toFixed(1),
  };
}
async function finish(work) {
  const nomusic = flag(args, '--nomusic');
  const tl = await readJSON(join(work, 'timeline.json'));
  const meta = await readJSON(join(work, '.cache/out/video.json'), {});
  const name = tl.name ?? 'demo';
  const FF = ffmpegPath();
  await mkdir(join(work, 'out'), { recursive: true });
  const variants = [['mix.wav', `${name}${meta.draft ? '-draft' : ''}.mp4`]];
  if (nomusic && existsSync(join(work, '.cache/out/mix-nomusic.wav'))) variants.push(['mix-nomusic.wav', `${name}-nomusic.mp4`]);
  for (const [mix, file] of variants) {
    const out = join(work, 'out', file);
    const ss = meta.from ? ['-ss', String(meta.from)] : [];
    run(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-i', join(work, '.cache/out/video.mp4'), ...ss, '-i', join(work, '.cache/out', mix),
      '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart', '-shortest', out]);
    const info = probeInfo(out), loud = loudness(out);
    console.log(`${out}\n  ${info.duration?.toFixed(2)}s · ${info.video?.width}×${info.video?.height} @ ${info.video?.fps} fps · ${info.sizeMB} MB · ${loud.lufs} LUFS · true peak ${loud.truePeak} dBFS`);
    if (tl.maxDuration && info.duration > tl.maxDuration) console.log(`  WARNING: longer than maxDuration (${tl.maxDuration}s) from the rules`);
    if (loud.lufs != null && Math.abs(loud.lufs + 14) > 1.0) console.log('  WARNING: loudness is not near -14 LUFS');
  }
}

// ── thumbnail ──
async function thumb(work) {
  // The picture inside the thumbnail: --shot footage:seconds, else the 'result' mark of "main", else 60% in.
  const shotArg = opt(args, '--shot');
  const shotFile = join(work, '.cache/qa/thumb-shot.jpg');
  const index = await readJSON(join(work, '.cache/footage/index.json'), {});
  if (shotArg || !existsSync(shotFile)) {
    const [fname, sec] = shotArg ? shotArg.split(':') : ['main', null];
    const m = index[fname];
    if (m) {
      const t = sec != null ? Number(sec) : (m.marks?.find((k) => k.name === 'result')?.t ?? (m.frames / m.fps) * 0.6) + (sec != null ? 0 : 0.5);
      const i = Math.max(0, Math.min(m.frames - 1, Math.round(t * m.fps)));
      mkdirSync(dirname(shotFile), { recursive: true });
      copyFileSync(join(work, '.cache/footage', fname, `f${String(i).padStart(5, '0')}.jpg`), shotFile);
      console.log(`thumbnail picture: ${fname} at ${(i / m.fps).toFixed(2)}s`);
    }
  }
  const pages = args.length ? args : ['comp/thumb.html'];
  const server = await serve(work);
  await mkdir(join(work, 'out'), { recursive: true });
  for (const page of pages) {
    const chrome = await launch({ width: 1280, height: 720, scale: 1 });
    await chrome.send('Page.navigate', { url: `http://127.0.0.1:${server.port}/${page}` });
    for (let i = 0; i < 100; i++) { try { if (await chrome.js('document.readyState === "complete"')) break; } catch { /* loading */ } await sleep(100); }
    await chrome.js('document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {})))).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).then(() => true)');
    const base = page === 'comp/thumb.html' ? 'thumbnail' : basename(page, '.html');
    writeFileSync(join(work, 'out', `${base}.png`), await chrome.shot('png'));
    writeFileSync(join(work, 'out', `${base}.jpg`), await chrome.shot('jpeg', 92));
    if (chrome.errors.length) console.log('page errors:', chrome.errors.slice(0, 5));
    await chrome.close();
    console.log(`out/${base}.png and .jpg (1280×720)`);
  }
  server.close();
}

// ── listening: does the narration say what the script says, and is it heard in the mix? ──
/** Returns hear(file, from, seconds) → what Whisper understands. */
async function ear() {
  const { pipeline, env } = await importShared('@huggingface/transformers');
  env.cacheDir = join(CACHE, 'hf');
  env.localModelPath = join(CACHE, 'hf');
  const recognise = await pipeline('automatic-speech-recognition', 'Xenova/whisper-small.en', { dtype: 'fp32' });
  return async (file, from, seconds) => {
    const range = from == null ? [] : ['-ss', String(Math.max(0, from)), '-t', String(seconds)];
    const pcm = spawnSync(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', ...range, '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1'], { maxBuffer: 1 << 28 }).stdout;
    if (!pcm?.byteLength) return '';
    return (await recognise(new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength / 4))).text.trim();
  };
}
/** Words of `want` that are not in `heard`. "hear" in script.json lists names Whisper spells its own way. */
function notHeard(want, heard, aliases) {
  const got = new Set(canonical(heard));
  const also = Object.fromEntries(Object.entries(aliases ?? {}).map(([k, v]) => [canonical(k).join(' '), canonical(v)]));
  return [...new Set(canonical(want))].filter((w) => !got.has(w) && !(also[w] && also[w].every((x) => got.has(x))));
}
const readVo = async (work) => {
  const vo = await readJSON(join(work, '.cache/vo/vo.json'), null);
  if (!vo) throw new Error('no .cache/vo/vo.json: run dv tts first');
  return vo;
};
async function asr(work) {
  const vo = await readVo(work);
  const { hear: aliases } = await readJSON(join(work, 'script.json'), {});
  const hear = await ear();
  const only = args.filter((a) => !a.startsWith('--'));
  let flagged = 0;
  for (const [id, line] of Object.entries(vo)) {
    if (only.length && !only.includes(id)) continue;
    const heard = await hear(join(work, '.cache/vo', `${id}.wav`));
    const missing = notHeard(line.text ?? '', heard, aliases);
    console.log(`${id.padEnd(10)} heard: ${heard}`);
    if (missing.length) { flagged++; console.log(`${''.padEnd(10)} CHECK: ${missing.join(', ')}`); }
  }
  console.log(flagged ? `\n${flagged} line(s) to check. Names often differ harmlessly (list them under "hear" in script.json); real mishearings need a "say" respelling.` : '\nEvery line was heard as written.');
}
/** Listens to the finished sound, music and effects included, at the moments the timeline says a line is spoken. */
async function listen(work) {
  const vo = await readVo(work);
  const tl = await readJSON(join(work, 'timeline.json'));
  const { hear: aliases } = await readJSON(join(work, 'script.json'), {});
  const file = args[0] ? resolve(work, args[0]) : join(work, '.cache/out/mix.wav');
  if (!existsSync(file)) throw new Error(`nothing to listen to at ${file}: run dv mix, or name a file`);
  const hear = await ear();
  console.log(`listening to ${file}`);
  let odd = 0;
  for (const [id, t] of Object.entries(tl.vo ?? {}).sort((a, b) => a[1] - b[1])) {
    if (!vo[id]) { odd++; console.log(`${t.toFixed(2).padStart(7)} ${id.padEnd(10)} NO NARRATION (run dv tts ${id})`); continue; }
    const heard = await hear(file, t - 0.15, vo[id].dur + 0.35);
    const missing = notHeard(vo[id].text ?? '', heard, aliases);
    if (missing.length) odd++;
    console.log(`${t.toFixed(2).padStart(7)} ${id.padEnd(10)} ${missing.length ? `MISSING ${missing.join(', ')} | heard: ${heard}` : 'ok'}`);
  }
  console.log(odd ? `\n${odd} line(s) to look at: late, cut off, or buried under the music.` : '\nEvery line is heard over the music, at its planned time.');
}

// ── looking at a finished render ──
/** A file named on the command line, else the finished video, its draft, or the silent render. */
async function rendered(work, named) {
  if (named) { const f = existsSync(named) ? resolve(named) : resolve(work, named); if (!existsSync(f)) throw new Error('no such file: ' + named); return f; }
  const { name = 'demo' } = await readJSON(join(work, 'timeline.json'));
  const hits = [`out/${name}.mp4`, `out/${name}-draft.mp4`, '.cache/out/video.mp4'].map((f) => join(work, f)).filter((f) => existsSync(f));
  if (!hits.length) throw new Error('no render yet: run dv render, or name a file');
  return hits.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}
const isTime = (a) => /^\d*\.?\d+$/.test(a);
async function strip(work) {
  const opts = ['--around', '--span', '--every', '--out', '--cols'].flatMap((k) => { const v = opt(args, k); return v == null ? [] : [k, v]; });
  python(work, 'strip.py', [await rendered(work, args.find((a) => !isTime(a))), ...opts, ...args.filter(isTime)]);
}
async function phoneCopy(work) {
  const maxMB = Number(opt(args, '--max-mb', '28'));
  const src = await rendered(work, args[0]);
  const out = join(work, 'out', `${basename(src, extname(src))}-phone.mp4`);
  mkdirSync(dirname(out), { recursive: true });
  const { duration } = probeInfo(src);
  let kbps = Math.min(3500, (maxMB * 8000 * 0.94) / duration - 128);
  if (kbps < 150) throw new Error(`${duration.toFixed(0)} s does not fit in ${maxMB} MB at a watchable quality`);
  for (let turn = 0; turn < 3; turn++, kbps *= 0.88) {
    run(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-vf', 'scale=-2:min(720\\,ih),fps=30', '-c:v', 'libx264', '-preset', 'medium', '-pix_fmt', 'yuv420p',
      '-crf', '24', '-maxrate', `${Math.round(kbps)}k`, '-bufsize', `${Math.round(kbps * 2)}k`, '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out]);
    if (statSync(out).size / 1e6 <= maxMB) break;
  }
  const { sizeMB } = probeInfo(out);
  console.log(`${out}\n  ${sizeMB} MB (limit ${maxMB})${sizeMB > maxMB ? '  WARNING: still too big' : ''}`);
}

// ── build: the whole chain ──
async function build(work) {
  const voice = flag(args, '--voice'), draft = flag(args, '--draft'), sound = flag(args, '--sound'), noRender = flag(args, '--no-render');
  const step = (s) => console.log(`\n── ${s} (${secs()})`);
  if (voice || !existsSync(join(work, '.cache/vo/vo.json'))) { step('narration'); python(work, 'tts.py'); }
  cutList(work);
  const tl = await readJSON(join(work, 'timeline.json'));
  if (tl.music !== false && !tl.music?.file) { step('music'); await music(work, []); }
  step('mix'); await mix(work);
  if (!sound && !noRender) { step('pictures'); if (draft) args.push('--draft'); await render(work); }
  if (!noRender) { step('finish'); await finish(work); }
  step('captions'); python(work, 'captions.py');
  console.log(`\nbuild done in ${secs()}`);
}

const COMMANDS = {
  setup: () => setup(),
  init: () => init(),
  record: (w) => run(process.execPath, [join(w, 'record.mjs'), ...args], { cwd: w }),
  frames,
  tts: (w) => python(w, 'tts.py', args),
  film: (w) => cutList(w, args),
  music: (w) => { cutList(w); return music(w, args); },
  score: (w) => { cutList(w); python(w, 'score.py', args); },
  mix: (w) => { cutList(w); return mix(w); },
  listen,
  sheet: (w) => python(w, 'footage_sheet.py', args),
  'check-motion': async (w) => python(w, 'check_motion.py', [await rendered(w, args[0])]),
  moves: async (w) => {
    const from = Number(opt(args, '--from', '0')), to = opt(args, '--to');
    const { moves, report } = await import('./moves.mjs');
    console.log(report(await moves(await rendered(w, args[0]), { from, to: to ? Number(to) : undefined })));
  },
  strip,
  phone: phoneCopy,
  captions: (w) => python(w, 'captions.py', args),
  stills: (w) => { cutList(w); return stills(w); },
  render: (w) => { cutList(w); return render(w); },
  finish,
  thumb,
  asr,
  build,
  probe: () => { const f = resolve(args[0]); console.log({ ...probeInfo(f), ...(probeInfo(f).audio ? loudness(f) : {}) }); },
};

try {
  if (!COMMANDS[cmd]) {
    const lines = readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1);
    console.log(lines.slice(0, lines.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(cmd ? 1 : 0);
  }
  const needsWork = !['setup', 'init', 'probe'].includes(cmd);
  await COMMANDS[cmd](needsWork ? workDir(args) : null);
  process.exit(0);
} catch (e) {
  console.error(`dv ${cmd}: ${e.message}`);
  process.exit(1);
}
