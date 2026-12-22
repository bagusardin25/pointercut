// Shared by every dv command: where things live, a tiny file server, a headless Chrome over CDP,
// and a way to run the Python tools.
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const ENGINE = join(SKILL, 'assets', 'engine');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The shared cache (models, Python venv, node packages). Set once by `dv setup --cache <dir>`. */
function cacheDir() {
  if (process.env.DEMO_VIDEO_CACHE) return process.env.DEMO_VIDEO_CACHE;
  const cfg = join(SKILL, 'config.json');
  if (existsSync(cfg)) {
    const c = JSON.parse(readFileSync(cfg, 'utf8'));
    if (c.cache) return c.cache;
  }
  return join(homedir(), '.cache', 'demo-video');
}
export const CACHE = cacheDir();
export const NODE_DIR = join(CACHE, 'node');
export const PY = join(CACHE, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

/** require() rooted in the shared node folder, so tools need no node_modules of their own. */
export const sharedRequire = createRequire(join(NODE_DIR, 'package.json'));
export async function importShared(name) {
  let path;
  try { path = sharedRequire.resolve(name); } catch { throw new Error(`${name} is not installed: run "dv setup"`); }
  const mod = await import(pathToFileURL(path).href);
  return mod.default ?? mod;
}
export function ffmpegPath() {
  try { const p = sharedRequire('ffmpeg-static'); if (p && existsSync(p)) return p; } catch { /* not installed */ }
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  throw new Error('ffmpeg not found: run "dv setup"');
}
const ffmpegOrNothing = () => { try { return ffmpegPath(); } catch { return ''; } };
export function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge',
  ].filter(Boolean);
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) throw new Error('Chrome not found; set CHROME_PATH');
  return hit;
}

/** Extra Chrome flags: DV_CHROME_ARGS="--flag --other". As root (containers) Chrome only starts without its sandbox. */
export const chromeArgs = () => [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(process.env.DV_CHROME_ARGS?.split(/\s+/).filter(Boolean) ?? [])];

/**
 * The project's video folder (holds timeline.json). Order: --dir, the cwd, ./demo-video.
 * Returns an absolute path.
 */
export function workDir(args) {
  const i = args.indexOf('--dir');
  if (i >= 0) { const d = resolve(args[i + 1]); args.splice(i, 2); return d; }
  if (existsSync('timeline.json')) return resolve('.');
  if (existsSync('demo-video/timeline.json')) return resolve('demo-video');
  throw new Error('No timeline.json here or in ./demo-video. Run "dv init" first or pass --dir.');
}
export const readJSON = async (p, fallback) => (existsSync(p) ? JSON.parse(await readFile(p, 'utf8')) : fallback);

/** Pulls "--name value" out of args. */
export function opt(args, name, fallback) {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}
export function flag(args, name) {
  const i = args.indexOf(name);
  if (i < 0) return false;
  args.splice(i, 1);
  return true;
}

/** Width and height of a JPEG or PNG, read from its header. Takes the bytes. */
export function imageSize(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  throw new Error('not a JPEG or PNG');
}

/** Runs a command, streaming its output. Throws on a non-zero exit. */
export function run(cmd, args, { cwd, env, quiet } = {}) {
  const r = spawnSync(cmd, args, {
    cwd, stdio: quiet ? 'pipe' : 'inherit', shell: false,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', DV_CACHE: CACHE, DV_SKILL: SKILL, ...env },
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 2).join(' ')} … failed (exit ${r.status})`);
  return r;
}
/** Runs one of the skill's Python tools with the shared venv, in the work folder. */
export function python(work, script, args = []) {
  if (!existsSync(PY)) throw new Error('Python venv missing: run "dv setup"');
  return run(PY, [join(SKILL, 'scripts', script), ...args], { cwd: work, env: { DV_FFMPEG: ffmpegOrNothing() } });
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.gif': 'image/gif',
};
/** Serves the work folder on 127.0.0.1, plus the engine under /__engine/. Returns { port, close }. */
export function serve(work) {
  const root = normalize(work);
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const base = pathname.startsWith('/__engine/') ? ENGINE : root;
    const rel = pathname.startsWith('/__engine/') ? pathname.slice('/__engine'.length) : pathname;
    const path = normalize(join(base, rel));
    if (!path.startsWith(normalize(base)) || !existsSync(path) || !statSync(path).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(path).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ port: server.address().port, close: () => server.close() })));
}

/** A headless Chrome with one page of the given CSS size, driven over the DevTools protocol. */
export async function launch({ width = 1920, height = 1080, scale = 1 } = {}) {
  const profile = join(tmpdir(), `dv-chrome-${process.pid}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(profile, { recursive: true });
  const proc = spawn(chromePath(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-extensions',
    '--font-render-hinting=none', `--window-size=${width},${height}`, ...chromeArgs(), 'about:blank',
  ], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 160 && !port; i++) {
    const f = join(profile, 'DevToolsActivePort');
    if (existsSync(f)) port = Number(readFileSync(f, 'utf8').split('\n')[0]);
    if (!port) await sleep(100);
  }
  if (!port) throw new Error('Chrome did not start');
  let page;
  for (let i = 0; i < 80 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
    if (!page) await sleep(100);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const waiting = new Map();
  const errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { const done = waiting.get(m.id); waiting.delete(m.id); done(m.result ?? { error: m.error }); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  const shot = async (format = 'png', quality) => {
    const r = await send('Page.captureScreenshot', { format, quality, optimizeForSpeed: true, captureBeyondViewport: false });
    if (!r.data) throw new Error('screenshot failed: ' + JSON.stringify(r.error ?? r));
    return Buffer.from(r.data, 'base64');
  };
  const close = async () => {
    try { ws.close(); } catch { /* closed */ }
    proc.kill();
    await sleep(300);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  };
  return { send, js, shot, close, errors };
}

/** Opens a page of the work folder in a headless Chrome and waits for window.ready (the engine's boot). */
export async function openComp(work, server, page = 'comp/index.html', { width = 1920, height = 1080, scale = 1, query = '' } = {}) {
  const chrome = await launch({ width, height, scale });
  await chrome.send('Page.navigate', { url: `http://127.0.0.1:${server.port}/${page}${query}` });
  for (let i = 0; i < 300; i++) {
    try { if (await chrome.js('typeof window.ready === "object"')) break; } catch { /* still loading */ }
    await sleep(100);
  }
  try { await chrome.js('window.ready.then(() => true)'); } catch (e) {
    await chrome.close();
    throw new Error(`the composition failed to start: ${e.message}`);
  }
  return chrome;
}
