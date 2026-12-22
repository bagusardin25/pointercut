// Records a real, unstaged take of a live site: Chrome's own screencast of the page (the pixels
// the tab paints), saved frame by frame with timestamps, plus named marks and element boxes so the
// edit can line narration up with what happens and point the camera at the right place.
// Input is real mouse and keyboard events, so the app reacts exactly as it would to a person.
//
// Used from a project's record.mjs (made by `dv init`). See references/recording.md.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromeArgs, chromePath, imageSize, importShared, sleep } from './core.mjs';

export { sleep };

/** A pointer drawn inside the page, because a tab recording does not include the system cursor. */
const CURSOR_SCRIPT = `(() => {
  if (window.__demoCursor) return;
  const make = () => {
    if (document.getElementById('__demo_cursor')) return;
    const el = document.createElement('div');
    el.id = '__demo_cursor';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none;will-change:transform;transform:translate(-100px,-100px);';
    el.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M5 3.2 L5 22.2 L10.3 17.4 L13.7 25 L17.1 23.5 L13.7 16 L20.8 15.6 Z" fill="#111113" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const ring = document.createElement('div');
    ring.id = '__demo_cursor_ring';
    ring.style.cssText = 'position:fixed;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:999px;z-index:2147483646;pointer-events:none;border:2px solid rgba(31,63,208,.9);background:rgba(31,63,208,.14);opacity:0;transform:translate(-100px,-100px) scale(.3);';
    document.documentElement.appendChild(ring);
    document.documentElement.appendChild(el);
    window.__demoCursor = { el, ring, x: -100, y: -100 };
  };
  const place = (x, y) => {
    const c = window.__demoCursor;
    if (!c) return;
    c.x = x; c.y = y;
    c.el.style.transform = 'translate(' + (x - 5) + 'px,' + (y - 3) + 'px)';
  };
  const pulse = () => {
    const c = window.__demoCursor;
    if (!c) return;
    c.ring.animate([
      { transform: 'translate(' + c.x + 'px,' + c.y + 'px) scale(.3)', opacity: 0.95 },
      { transform: 'translate(' + c.x + 'px,' + c.y + 'px) scale(1.15)', opacity: 0 },
    ], { duration: 520, easing: 'cubic-bezier(.2,.7,.2,1)' });
  };
  const boot = () => {
    make();
    const saved = sessionStorage.getItem('__demo_cursor_pos');
    if (saved) { const [x, y] = saved.split(',').map(Number); place(x, y); }
  };
  if (document.documentElement) boot();
  document.addEventListener('DOMContentLoaded', boot);
  window.addEventListener('mousemove', (e) => { make(); place(e.clientX, e.clientY); sessionStorage.setItem('__demo_cursor_pos', e.clientX + ',' + e.clientY); }, true);
  window.addEventListener('mousedown', () => pulse(), true);
})();`;

/**
 * The other way: nothing is drawn, the page only tells where the pointer is, when it presses and what it looks like
 * there. The film draws it afterwards, sharp at any zoom (openBrowser({ pointer: 'film' })).
 */
const POINTER_LOG = `(() => {
  if (window.__demoPointerOn) return;
  window.__demoPointerOn = true;
  let shape = '';
  const say = (kind, e, extra) => window.__demoPointer && !window.__demoPointerMute && window.__demoPointer(JSON.stringify([kind, Date.now() / 1000, e.clientX, e.clientY, extra]));
  addEventListener('mousemove', (e) => {
    say('move', e);
    const c = e.target instanceof Element ? getComputedStyle(e.target).cursor : 'auto';
    const typed = e.target instanceof Element && e.target.matches('textarea, input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]):not([type=range]), [contenteditable=true]');
    const now = c === 'pointer' ? 'hand' : c === 'text' || (c === 'auto' && typed) ? 'text' : 'arrow';
    if (now !== shape) say('shape', e, shape = now);
  }, true);
  addEventListener('mousedown', (e) => say('down', e), true);
  addEventListener('mouseup', (e) => say('up', e), true);
})();`;

/** Scrollbars look unfinished on video; hiding them changes nothing else about the page. */
const NO_SCROLLBARS = `(() => {
  const add = () => {
    if (document.getElementById('__demo_noscroll')) return;
    const s = document.createElement('style');
    s.id = '__demo_noscroll';
    s.textContent = 'html{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}';
    (document.head || document.documentElement).appendChild(s);
  };
  if (document.documentElement) add();
  document.addEventListener('DOMContentLoaded', add);
})();`;

/**
 * Starts a separate, visible Chrome for recording (its own profile in .cache/chrome-profile, so the
 * user's everyday profile is never touched; sign-ins made there persist between takes) and opens url.
 * width/height are CSS pixels; scale 2 records sharp 2× frames (3840×2160 for 1920×1080).
 * pointer: 'page' draws the pointer into the pictures; 'film' only logs it, and the film template draws it.
 */
export async function openBrowser({ url, width = 1920, height = 1080, scale = 1, port = 9333, profile = '.cache/chrome-profile', headless = false, hideScrollbars = true, pointer = 'page', args = [] } = {}) {
  const puppeteer = await importShared('puppeteer-core');
  const up = async () => { try { return (await fetch(`http://127.0.0.1:${port}/json/version`)).ok; } catch { return false; } };
  if (!(await up())) {
    mkdirSync(profile, { recursive: true });
    spawn(chromePath(), [...(headless ? ['--headless=new'] : []), `--remote-debugging-port=${port}`, `--user-data-dir=${path.resolve(profile)}`, '--no-first-run',
      '--no-default-browser-check', '--disable-features=Translate', `--window-size=${Math.min(width, 1680) + 40},${Math.min(height, 1000) + 140}`,
      ...args, ...chromeArgs(), 'about:blank'], { stdio: 'ignore', detached: true }).unref();
    for (let i = 0; i < 100 && !(await up()); i++) await sleep(150);
  }
  const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null });
  const pages = await browser.pages();
  const page = pages.find((p) => url && p.url().startsWith(new URL(url).origin)) ?? pages[0] ?? (await browser.newPage());
  const cdp = await page.createCDPSession();
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  const script = pointer === 'film' ? POINTER_LOG : CURSOR_SCRIPT;
  await page.evaluateOnNewDocument(script);
  if (hideScrollbars) await page.evaluateOnNewDocument(NO_SCROLLBARS);
  if (url && !page.url().startsWith(url)) await page.goto(url, { waitUntil: 'networkidle2', timeout: 90_000 });
  await page.evaluate(script);
  if (hideScrollbars) await page.evaluate(NO_SCROLLBARS);
  await page.bringToFront();
  // After the take: a headless Chrome is closed; a visible one stays open (sign-ins, next take).
  const release = () => (headless ? browser.close() : browser.disconnect());
  const view = { width, height, scale, pointer };
  Object.defineProperty(view, 'cdp', { value: cdp, enumerable: false });   // closeUp() has to change the size in the session that set it
  return { browser, page, cdp, view, release };
}

/**
 * openBrowser options for sharp takes: openBrowser({ url, ...hires() }).
 * 1920×1080 CSS px drawn at 1.5× (2880×1620 pictures, close-ups stay sharp) in a background Chrome that asks for the
 * faster graphics card, if there are two. An integrated card can drop to a few pictures a second, so run
 * checkCapture() before every take. Own port and profile, so a Chrome started without these flags is never reused.
 */
export function hires({ width = 1920, height = 1080, scale = 1.5, headless = true, lang = 'en-US' } = {}) {
  return {
    width, height, scale, headless, port: 9444, profile: '.cache/chrome-hires',
    args: [...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--enable-gpu', '--force_high_performance_gpu',
      `--force-device-scale-factor=${scale}`, '--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--lang=${lang}`],
  };
}

/**
 * Chrome's screencast only sends a picture when something on the page repaints. A slow label fade or a still
 * moment then goes missing. One nearly transparent pixel that changes every frame keeps the pictures coming.
 * Survives page loads. Returns a function that stops it.
 */
export async function keepPainting(page) {
  const start = () => {
    const go = () => {
      if (window.__demoPaint || !document.body) return;
      const dot = document.createElement('div');
      dot.setAttribute('aria-hidden', 'true');
      const [x, y] = window.__demoPaintAt || [innerWidth - 1, innerHeight - 1];   // inside the part that is captured
      dot.style.cssText = 'position:fixed;left:' + x + 'px;top:' + y + 'px;width:1px;height:1px;z-index:2147483645;pointer-events:none';
      document.body.appendChild(dot);
      window.__demoPaint = dot;
      let k = 0;
      const tick = () => {
        if (window.__demoPaint !== dot) return;
        dot.style.background = ++k % 2 ? 'rgba(127,127,127,.01)' : 'rgba(127,127,127,.02)';
        requestAnimationFrame(tick);
      };
      tick();
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  };
  const { identifier } = await page.evaluateOnNewDocument(start);
  await page.evaluate(start);
  return async () => {
    await page.removeScriptToEvaluateOnNewDocument(identifier);
    await page.evaluate(() => { window.__demoPaint?.remove(); window.__demoPaint = null; });
  };
}

/**
 * A short trial capture on the loaded page: the real size of the pictures, the real rate (after a second of warm-up),
 * and which graphics card draws them. `during` is something to do meanwhile (turn the map, scroll); give it the heaviest motion of the
 * take, because an idle page always looks fast. Returns { ok, w, h, fps, gpu } and prints it.
 */
export async function checkCapture(page, view, { seconds = 3, minFps = 24, quality = 93, during } = {}) {
  const cdp = await page.createCDPSession();
  const times = [];
  let last = null;
  cdp.on('Page.screencastFrame', (e) => {
    times.push(e.metadata.timestamp);
    last = e.data;
    cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {});
  });
  const rest = await keepPainting(page);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality, everyNthFrame: 1 });
  await Promise.all([sleep(seconds * 1000), during?.()]);
  await cdp.send('Page.stopScreencast').catch(() => {});
  await rest();
  await cdp.detach().catch(() => {});
  if (!last) throw new Error('no pictures arrived: is the page visible?');
  const bytes = Buffer.from(last, 'base64');
  const { w, h } = imageSize(bytes);
  const warm = times.filter((t) => t >= times[0] + 1);
  const fps = warm.length > 1 ? (warm.length - 1) / (warm.at(-1) - warm[0]) : 0;
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'no WebGL';
  });
  const want = { w: Math.round(view.width * view.scale), h: Math.round(view.height * view.scale) };
  const sized = Math.abs(w - want.w) <= 2 && Math.abs(h - want.h) <= 2;
  const ok = sized && fps >= minFps;
  console.log(`capture check: ${w}×${h} (want ${want.w}×${want.h}), ${fps.toFixed(0)} pictures/s, ${(bytes.length / 1e3).toFixed(0)} kB each, ${gpu}`);
  if (!sized) console.log('  WARNING: wrong picture size. Close-ups will be soft; start the browser with ...hires()');
  if (fps < minFps) console.log(`  WARNING: under ${minFps} pictures/s. Stop other heavy jobs (dv tts, renders) and check that the fast graphics card is used`);
  return { ok, w, h, fps, gpu };
}

/**
 * Which part of the page fills the pictures. The page itself notices nothing: same layout, same places, clicks land where
 * they should. Half the width gives twice the pixels per letter, which is what a deep zoom needs.
 */
async function capture(cdp, view, region) {
  const { width, height, scale } = view;
  const viewport = region ? { x: region.x * scale, y: region.y * scale, width: region.w, height: region.h, scale: width / region.w } : undefined;
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false, ...(viewport ? { viewport } : {}) });
}

/** Hides (or shows) the drawn pointer, for shots with nobody at the mouse. A page load brings it back. */
export const hideCursor = (page, hidden = true) => page.evaluate((off) => {
  window.__demoPointerMute = off;
  for (const id of ['__demo_cursor', '__demo_cursor_ring']) { const e = document.getElementById(id); if (e) e.style.display = off ? 'none' : ''; }
}, hidden);

/**
 * A slow, even drag that runs in the background (turning a 3D map or model), so the camera can start rolling while
 * the motion is already under way: const turn = await startTurn(page, {…}); await sleep(700); await rec.start(); …
 * await turn.stop(). vx/vy are page pixels per second. Leave the Hand alone while it runs. hold(vx, vy) changes speed.
 */
export async function startTurn(page, { x, y, vx = 13, vy = 0, button = 'right' }) {
  let speed = [vx, vy], live = true, px = x, py = y;
  await page.mouse.move(x, y);
  await page.mouse.down({ button });
  const loop = (async () => {
    let t = Date.now();
    while (live) {
      const now = Date.now();
      px += speed[0] * (now - t) / 1000; py += speed[1] * (now - t) / 1000; t = now;
      await page.mouse.move(px, py);
      await sleep(8);
    }
  })();
  return {
    hold: (a, b = 0) => { speed = [a, b]; },
    stop: async () => { live = false; await loop; await page.mouse.up({ button }); return { x: px, y: py }; },
  };
}

export class Recorder {
  /** dir: .cache/takes/<take>. view: { width, height, scale } from openBrowser. */
  constructor(page, dir, view, { quality = 92 } = {}) {
    this.page = page;
    this.dir = dir;
    this.view = view;
    this.quality = quality;
    this.frames = [];
    this.marks = [];
    this.pending = [];
    this.pointer = { move: [], press: [], shape: [] };
    this.regions = [];
    this.unsure = [];
    this.seq = 0;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
  }

  async start() {
    this.cdp = await this.page.createCDPSession();
    if (this.view.pointer === 'film') {
      const down = [];
      const hear = (json) => {
        const [kind, t, x, y, extra] = JSON.parse(json);
        if (kind === 'move') this.pointer.move.push([t, x, y]);
        else if (kind === 'shape') this.pointer.shape.push([t, extra]);
        else if (kind === 'down') down.push([t, x, y]);
        else if (down.length) { const d = down.pop(); this.pointer.press.push([d[0], t, d[1], d[2]]); }
      };
      await this.page.exposeFunction('__demoPointer', hear).catch(() => { throw new Error('one Recorder per page: open the browser again for the next take'); });
    }
    this.cdp.on('Page.screencastFrame', (event) => {
      const seq = this.seq++;
      const file = `f${String(seq).padStart(6, '0')}.jpg`;
      this.frames.push({ file, ts: event.metadata.timestamp });
      this.pending.push(writeFile(path.join(this.dir, file), Buffer.from(event.data, 'base64')));
      this.cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
    });
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: this.quality, everyNthFrame: 1 });
    this.startedAt = Date.now() / 1000;
    this.mark('start');
  }

  /** Names this moment ("vo:hook", "result-shown"), so the edit can line things up with it. */
  mark(name, extra = {}) {
    const t = Date.now() / 1000;
    this.marks.push({ name, t, ...extra });
    console.log(`  [mark] ${name} @ ${(t - (this.startedAt ?? t)).toFixed(2)}s`);
  }

  /** Remembers where an element is on screen now (CSS px), so the edit can zoom to it: ft.box(name). */
  async box(name, target, padding = 0) {
    const handle = typeof target === 'string' ? await this.page.$(target) : target;
    const b = handle ? await handle.boundingBox() : null;
    if (!b) { console.log('  [box] MISSING ' + name); return; }
    this.marks.push({ name: 'box:' + name, t: Date.now() / 1000, rect: { x: b.x - padding, y: b.y - padding, w: b.width + padding * 2, h: b.height + padding * 2 } });
  }

  /** Wraps a real wait of the app in marks ("wait:start"/"wait:end" with this id), so the edit can speed it up with a label. */
  async wait(id, fn) {
    const t0 = Date.now() / 1000;
    this.marks.push({ name: 'wait:start', id, t: t0 });
    const result = await fn();
    const t = Date.now() / 1000;
    this.marks.push({ name: 'wait:end', id, real: t - t0, t });
    console.log(`  wait ${id}: real ${(t - t0).toFixed(1)}s`);
    return result;
  }

  /**
   * From now on the pictures show only this part of the page, sharper: closeUp(element or {x, y, w, h}, { pad }). The part
   * always has the shape of the page. The film knows about it; its camera has to be inside that part by then.
   * Call it at a quiet moment (0.1 s of pictures around the switch is dropped), and wide() before the camera leaves.
   */
  async closeUp(target, { pad = 60, width } = {}) {
    const { width: W, height: H } = this.view;
    let r = target;
    if (typeof target === 'string') r = await this.page.$(target);
    if (r?.boundingBox) { const b = await r.boundingBox(); if (!b) throw new Error('closeUp: the element has no box'); r = { x: b.x, y: b.y, w: b.width, h: b.height }; }
    const w = Math.min(W, Math.ceil(width ?? Math.max(r.w + pad * 2, (r.h + pad * 2) * W / H))), h = w * H / W;
    const put = (c, size, all) => Math.round(Math.min(all - size, Math.max(0, c - size / 2)));
    return this.region({ x: put(r.x + r.w / 2, w, W), y: put(r.y + r.h / 2, h, H), w, h });
  }
  async wide() { return this.region(null); }
  async region(region) {
    const { width: W, height: H } = this.view, now = region ?? { x: 0, y: 0, w: W, h: H };
    const t0 = Date.now() / 1000;
    await capture(this.view.cdp, this.view, region);
    await this.page.evaluate(([x, y]) => {
      window.__demoPaintAt = [x, y];
      if (window.__demoPaint) { window.__demoPaint.style.left = x + 'px'; window.__demoPaint.style.top = y + 'px'; }
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, [Math.floor(now.x + now.w) - 2, Math.floor(now.y + now.h) - 2]);
    await sleep(60);
    const t = Date.now() / 1000;
    this.unsure.push([t0, t]);                                 // pictures from in between may show either part
    this.regions.push({ t, ...now });
    console.log(`  [picture] ${region ? `only ${Math.round(now.w)}×${Math.round(now.h)} at ${now.x},${now.y}` : 'the whole page'} @ ${this.startedAt ? (t - this.startedAt).toFixed(2) + 's' : 'before the start'}`);
    return now;
  }

  async stop() {
    this.mark('end');
    await sleep(400);
    await this.cdp.send('Page.stopScreencast').catch(() => {});
    await Promise.all(this.pending);
    if (this.regions.length) await capture(this.view.cdp, this.view, null).catch(() => {});
    this.frames = this.frames.filter((f) => !this.unsure.some(([a, b]) => f.ts >= a && f.ts <= b));
    const index = {
      startedAt: this.startedAt, view: this.view, frames: this.frames, marks: this.marks,
      ...(this.pointer.move.length ? { pointer: this.pointer } : {}), ...(this.regions.length ? { regions: this.regions } : {}),
    };
    writeFileSync(path.join(this.dir, 'index.json'), JSON.stringify(index));
    const span = this.frames.length > 1 ? this.frames.at(-1).ts - this.frames[0].ts : 0;
    console.log(`recorded ${this.frames.length} frames over ${span.toFixed(1)}s -> ${this.dir}`);
    // A take can start fast and stall later (a test run, a render, a page at work): say which seconds are thin.
    if (this.view.pointer === 'film' && span > 2) {
      const per = Array.from({ length: Math.floor(span) }, (_, i) => this.frames.filter((f) => f.ts >= this.frames[0].ts + i && f.ts < this.frames[0].ts + i + 1).length);
      const thin = per.map((n, i) => [i, n]).filter(([, n]) => n < 24);
      if (thin.length) console.log(`  WARNING: under 24 pictures/s in second ${thin.map(([i, n]) => `${i} (${n})`).join(', ')}. Motion there will stutter: close other heavy jobs and take it again`);
    }
    await this.cdp.detach().catch(() => {});
    return index;
  }
}

/**
 * Paces a take to the narration. beat(id, fn) marks "vo:<id>", runs the actions, then waits until
 * the line's spoken length (from .cache/vo/vo.json) has passed, so the footage already fits the voice.
 * wait(id, cut, fn) wraps a real wait for the app (AI thinking, upload) and records it, so the edit
 * can speed it up to `cut` seconds and label the speed-up honestly.
 */
export class Pacer {
  constructor(rec, { voFile = '.cache/vo/vo.json', pad = 0.45 } = {}) {
    this.rec = rec;
    this.vo = existsSync(voFile) ? JSON.parse(readFileSync(voFile, 'utf8')) : {};
    this.pad = pad;
    this.credit = 0;
    this.beatStart = 0;
  }
  now() { return Date.now() / 1000; }
  /** Waits until `sec` seconds into the current beat (counting sped-up waits at their edited length). */
  async at(sec) {
    const eff = this.now() - this.beatStart - this.credit;
    if (sec > eff) await sleep((sec - eff) * 1000);
  }
  async beat(id, fn, { seconds, pad = this.pad } = {}) {
    const len = seconds ?? this.vo[id]?.dur ?? 3;
    this.rec.mark(`vo:${id}`);
    this.beatStart = this.now();
    this.credit = 0;
    console.log(`▶ ${id} (${len.toFixed(2)}s)`);
    await fn();
    await this.at(len + pad);
    this.rec.mark(`end:${id}`);
  }
  async wait(id, cut, fn) {
    const t0 = this.now();
    this.rec.marks.push({ name: 'wait:start', id, cut, t: t0 });
    const result = await fn();
    const real = this.now() - t0;
    this.rec.marks.push({ name: 'wait:end', id, real, t: this.now() });
    if (real > cut) this.credit += real - cut;
    console.log(`  wait ${id}: real ${real.toFixed(1)}s -> plays in ${Math.min(real, cut).toFixed(1)}s`);
    return result;
  }
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Quick to leave, long to land: the travel seen in polished product films. */
const easeFilm = (t) => { const k = 1 - Math.pow(1 - t, 3.4); return t < 0.22 ? k * Math.sin((t / 0.22) * Math.PI / 2) : k; };

/**
 * Moves the pointer the way a hand does: eased, slightly curved, at a speed that depends on distance.
 * style 'film' travels faster, lands softer and rests a moment before it presses, so the eye gets there first.
 */
export class Hand {
  constructor(page, start = { x: 760, y: 420 }, { style = 'plain' } = {}) {
    this.page = page;
    this.film = style === 'film';
    this.x = start.x;
    this.y = start.y;
  }
  async init() { await this.page.mouse.move(this.x, this.y); }

  async moveTo(x, y, { duration } = {}) {
    const dx = x - this.x, dy = y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) return;
    const ms = duration ?? (this.film ? Math.min(1050, Math.max(430, 430 + dist * 0.45)) : Math.min(1100, Math.max(320, 260 + dist * 0.75)));
    const bend = Math.min(60, dist * (this.film ? 0.08 : 0.12)) * (dx >= 0 ? -1 : 1);
    const nx = -dy / dist, ny = dx / dist;
    const from = { x: this.x, y: this.y };
    const t0 = Date.now();
    for (;;) {
      const raw = Math.min(1, (Date.now() - t0) / ms);
      const t = this.film ? easeFilm(raw) : easeInOut(raw);
      const arc = Math.sin(Math.PI * t) * bend;
      await this.page.mouse.move(from.x + dx * t + nx * arc, from.y + dy * t + ny * arc);
      if (raw >= 1) break;
      await sleep(8);
    }
    this.x = x; this.y = y;
  }

  /** A point inside an element (fractions of its box). Scrolls it into view first if something covers it. */
  async pointOf(target, { fx = this.film ? 0.56 : 0.5, fy = this.film ? 0.68 : 0.5 } = {}) {   // the big film pointer must not cover the label
    const handle = typeof target === 'string' ? await this.page.waitForSelector(target, { visible: true, timeout: 30_000 }) : target;
    const measure = async () => {
      const box = await handle.boundingBox();
      if (!box) throw new Error('element has no box');
      const x = box.x + box.width * fx, y = box.y + box.height * fy;
      const clear = await handle.evaluate((el, px, py) => {
        if (px < 0 || py < 0 || px > innerWidth || py > innerHeight) return false;
        const top = document.elementFromPoint(px, py);
        return !!top && (el.contains(top) || top.contains(el) || top.id === '__demo_cursor');
      }, x, y);
      return { x, y, box, clear };
    };
    let p = await measure();
    if (!p.clear) {
      await handle.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
      await sleep(150);
      p = await measure();
    }
    return { ...p, handle };
  }

  async hover(target, opts = {}) {
    const p = await this.pointOf(target, opts);
    await this.moveTo(p.x, p.y, opts);
    return p;
  }

  async click(target, opts = {}) {
    let p = await this.hover(target, opts);
    await sleep(opts.settle ?? (this.film ? 320 : 180));
    const again = await this.pointOf(p.handle, opts);
    if (Math.hypot(again.x - p.x, again.y - p.y) > 2) { await this.moveTo(again.x, again.y, { duration: 200 }); p = again; }
    await this.page.mouse.down();
    await sleep(70);
    await this.page.mouse.up();
    await sleep(opts.after ?? 250);
    return p;
  }

  /** Types like a person: a little irregular, slower on spaces. */
  async type(text, { delay = 55 } = {}) {
    for (const ch of text) {
      await this.page.keyboard.type(ch);
      await sleep(delay + Math.random() * 45 + (ch === ' ' ? 30 : 0));
    }
  }
}

/** Finds a visible element by its text: await byText(page, 'button', /Analyze/). */
export async function byText(page, selector, pattern, { timeout = 30_000 } = {}) {
  const source = pattern instanceof RegExp ? pattern.source : pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = pattern instanceof RegExp ? pattern.flags : 'i';
  const handle = await page.waitForFunction((sel, src, fl) => {
    const re = new RegExp(src, fl);
    return [...document.querySelectorAll(sel)].find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && re.test((el.innerText || el.textContent || '').trim());
    });
  }, { timeout }, selector, source, flags);
  return handle.asElement();
}

/** Like byText, but also matches aria-label, title and placeholder (icon buttons, inputs). last: the last match instead of the first. */
export async function byLabel(page, selector, pattern, { timeout = 30_000, last = false } = {}) {
  const handle = await page.waitForFunction((sel, src, fl, wantLast) => {
    const re = new RegExp(src, fl);
    const hits = [...document.querySelectorAll(sel)].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && [e.innerText, e.getAttribute('aria-label'), e.title, e.placeholder].some((t) => t && re.test(t.trim()));
    });
    return (wantLast ? hits.at(-1) : hits[0]) ?? null;
  }, { timeout }, selector, pattern.source, pattern.flags, last);
  return handle.asElement();
}

/** The smallest visible element whose text matches: a heading, a number, a table cell to box or scroll to. */
export async function smallest(page, pattern, { timeout = 30_000 } = {}) {
  const handle = await page.waitForFunction((src, fl) => {
    const re = new RegExp(src, fl);
    let best = null;
    for (const e of document.querySelectorAll('body *')) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || !re.test((e.innerText || '').trim())) continue;
      if (!best || e.innerText.length <= best.innerText.length) best = e;
    }
    return best;
  }, { timeout }, pattern.source, pattern.flags);
  return handle.asElement();
}

/** Glides whatever scrolls around the element (a panel or the page) until its top edge sits `top` px down the window. */
export async function glideTo(handle, top, ms = 900) {
  await handle.evaluate((el, wantTop, duration) => new Promise((done) => {
    let box = el.parentElement;
    while (box && box !== document.body) {
      if (/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 4) break;
      box = box.parentElement;
    }
    const page = !box || box === document.body;
    const from = page ? window.scrollY : box.scrollTop, delta = el.getBoundingClientRect().top - wantTop, t0 = performance.now();
    const step = (now) => {
      const x = Math.min(1, (now - t0) / Math.max(1, duration));
      const to = from + delta * (x < 0.5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2);
      if (page) window.scrollTo({ top: to, behavior: 'instant' }); else box.scrollTo({ top: to, behavior: 'instant' });
      if (x < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }), top, ms);
}

/** Waits until the page's text matches a pattern (an AI answer arrived, a result appeared). */
export const bodyHas = (page, re, timeout = 120_000) =>
  page.waitForFunction((src, fl) => new RegExp(src, fl).test(document.body.innerText), { timeout }, re.source, re.flags);

/** Smooth page scroll, as with a mouse wheel. Uses behavior:'instant' per step: CSS smooth scrolling would keep gliding. */
export async function smoothScroll(page, top, ms = 700) {
  await page.evaluate((target, duration) => new Promise((done) => {
    const start = window.scrollY, delta = target - start, t0 = performance.now();
    const step = (now) => {
      const raw = Math.min(1, (now - t0) / duration);
      const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      window.scrollTo({ top: start + delta * t, behavior: 'instant' });
      if (raw < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  }), top, ms);
}
