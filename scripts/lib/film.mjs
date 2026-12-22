// The edit as data, for the film template: which footage plays when, where the camera looks, when each line is spoken.
// A project's film.mjs calls createFilm(), lists its cuts, and ends with film.write(), which makes
//   comp/film-data.js   what the page draws (window.FILM, read by /__engine/film.js)
//   timeline.json       length, voice, effects, sections (for dv score) and cuts (for dv check-motion)
//
// Times: "footage seconds" are seconds inside one take; "film seconds" are seconds of the finished video.
// Places: page pixels, the app's own CSS pixels (1920×1080), whatever resolution the take was recorded at.
// See references/film.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { drawnPointer, plannedPointer, pointerAt } from './pointer.mjs';

// The same camera maths the page draws with (a classic script there, so it is evaluated here).
const makeCamera = new Function(`${readFileSync(new URL('../../assets/engine/camera.js', import.meta.url), 'utf8')}\nreturn makeCamera;`)();

const readJSON = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const round = (n) => +n.toFixed(3);
const plainWord = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** A line that is not spoken yet: length from its words, so the cut can be planned before dv tts. */
function guessLine(line) {
  const chunks = (line.chunks ?? [line.text ?? '']).map((c) => c.replace(/\{([^|}]*)\|[^}]*\}/g, '$1').replaceAll('*', ''));
  let t = 0;
  const out = chunks.map((text) => {
    const words = text.split(/\s+/).filter(Boolean);
    const start = t;
    t += words.length / 2.6 + (/[.!?]$/.test(text) ? 0.35 : 0.1);
    return { start: round(start), end: round(t - 0.1), words: words.map((w) => ({ t: w })) };
  });
  return { dur: round(t), chunks: out, guessed: true };
}

/**
 * stubs: { name: { seconds, marks: { name: sec }, boxes: { name: [x, y, w, h] }, presses: [[sec, x, y]] } } stands in for
 * takes that are not recorded yet, so timing and camera can be tried first (the page draws a grey plan of them). Real
 * footage replaces a stub of the same name by itself.
 * pointer: { size } is the height of the drawn pointer in page pixels (it grows with the zoom), or false for none.
 */
export function createFilm({ stubs = {}, view, pointer = {} } = {}) {
  const index = readJSON('.cache/footage/index.json', {});
  const vo = readJSON('.cache/vo/vo.json', {});
  const script = readJSON('script.json', { lines: [] });
  const tl = readJSON('timeline.json', {});
  const real = Object.values(index)[0];
  const page = view ?? (real ? { w: Math.round(real.w / (real.scale || 1)), h: Math.round(real.h / (real.scale || 1)) } : { w: tl.width ?? 1920, h: tl.height ?? 1080 });

  const problems = [], notes = [], stubbed = new Set(), guessed = new Set();
  const clips = [], shots = [], full = [], rings = [], arrive = [], away = [], sections = [], sfx = [], extraCuts = [];
  const spoken = {};
  const data = {};
  let T = 0;

  // ── takes ──
  const footage = {};
  function take(name) {
    if (footage[name]) return footage[name];
    const m = index[name];
    if (m) return (footage[name] = { ...m, seconds: m.frames / m.fps, k: m.w / page.w, drawn: drawnPointer(m.pointer) });
    const s = stubs[name];
    if (!s) throw new Error(`no footage "${name}": run dv record ${name}, then dv frames take ${name} --name ${name} (or describe it under stubs)`);
    stubbed.add(name);
    const marks = Object.entries(s.marks ?? {}).map(([full, t]) => {
      const wait = full.match(/^wait:(.+):(start|end)$/);
      return wait ? { name: `wait:${wait[2]}`, id: wait[1], t } : { name: full, t };
    }).concat(Object.entries(s.boxes ?? {}).map(([b, [x, y, w, h]]) => ({ name: 'box:' + b, t: 0, rect: { x, y, w, h } })));
    return (footage[name] = { stub: true, fps: 60, frames: Math.round(s.seconds * 60), seconds: s.seconds, w: page.w, h: page.h, k: 1, marks, drawn: drawnPointer(plannedPointer(s.presses ?? [])) });
  }
  /** Footage seconds of a mark. A wait is 'wait:<id>:start' / 'wait:<id>:end'. */
  function mark(name, markName) {
    const wait = markName.match(/^wait:(.+):(start|end)$/);
    const all = take(name).marks;
    const hit = all.find((k) => k.name === markName) ?? (wait && all.find((k) => k.name === `wait:${wait[2]}` && k.id === wait[1]));
    if (!hit) throw new Error(`"${name}" has no mark "${markName}". It has: ${all.filter((k) => !k.name.startsWith('box:')).map((k) => (k.id ? k.name.replace(':', `:${k.id}:`) : k.name)).join(', ')}`);
    return hit.t;
  }
  /** Where an element was when the take called rec.box(name): { x, y, w, h } in page pixels. */
  function box(name, boxName) {
    const { marks, k } = take(name);
    const hit = marks.filter((m) => m.name === 'box:' + boxName).pop();
    if (!hit) throw new Error(`"${name}" has no box "${boxName}". It has: ${marks.filter((m) => m.name.startsWith('box:')).map((m) => m.name.slice(4)).join(', ') || 'none'}`);
    const r = hit.rect;
    return { x: r.x / k, y: r.y / k, w: r.w / k, h: r.h / k };
  }
  /** Press number n of a take (0 = the first): the footage second at which the button really went down. */
  function press(name, n = 0) {
    const all = take(name).drawn.press;
    if (!all[n]) throw new Error(`"${name}" has ${all.length} press(es), there is no number ${n}. Takes need openBrowser({ pointer: 'film' })`);
    return all[n][0];
  }
  const rectOf = (r) => (Array.isArray(r) ? { x: r[0], y: r[1], w: r[2], h: r[3] } : r);

  // ── pictures ──
  /**
   * Plays footage from second s0 to s1, right after the clip before it.
   * rate: speed (anything but 1 gets an honest label by itself) · fade / push: transition in, seconds · chip: own label text.
   */
  function clip(name, s0, s1, { rate = 1, fade = 0, push = 0, chip } = {}) {
    const m = take(name);
    if (!(s1 > s0)) throw new Error(`clip ${name}: the end (${s1}) is not after the start (${s0})`);
    if (s0 < 0) { problems.push(`${name}: a clip starts before the take does (${s0.toFixed(2)} s)`); s0 = 0; }
    const timed = Math.abs(rate - 1) > 0.02;
    if (timed && chip === false) problems.push(`${name}@${s0.toFixed(1)}: plays at ${rate}× without a label. Say it on screen`);
    const c = { f: name, s0, s1, rate, t0: T, t1: T + (s1 - s0) / rate, fade, push, chip: chip || (timed ? `${+rate.toFixed(1)}× speed` : null), seconds: m.seconds };
    clips.push(c);
    T = c.t1;
    return c;
  }
  /** Ends the last clip at film second t: earlier cuts it short, later lets its footage run on. */
  function until(t) {
    const c = clips.at(-1);
    if (t <= c.t0) throw new Error(`until(${t.toFixed(2)}): the last clip starts at ${c.t0.toFixed(2)}`);
    c.t1 = T = t;
    c.s1 = c.s0 + (t - c.t0) * c.rate;
    return t;
  }
  /** The film second at which second s of a take is seen. */
  function at(name, s) {
    const c = clips.find((k) => k.f === name && s >= k.s0 - 1e-6 && s <= k.s1 + 1e-6);
    if (!c) throw new Error(`${name}@${s.toFixed(2)} is not in the edit. Clips of it: ${clips.filter((k) => k.f === name).map((k) => `${k.s0.toFixed(2)}-${k.s1.toFixed(2)}`).join(', ') || 'none yet'}`);
    return c.t0 + (s - c.s0) / c.rate;
  }

  // ── camera ── (views are worked out in write(), in order: a zoom into the pointer depends on the view before it)
  /**
   * From film second t the camera glides to a view in d seconds (0 = a cut; left out = as long as the move needs), then
   * creeps in until the next look(). target:
   *   'full'                       the whole page
   *   [centreX, centreY, width]    a view in page pixels
   *   box('demo', 'answer')        a rect, with `pad` page pixels around it
   *   { on: 'pointer', width }     a zoom INTO the pointer: it keeps its place on screen while the page grows around it.
   *                                on can also be a rect or [x, y]; hold: 1 keeps its place exactly, 0 brings it to the middle
   */
  const look = (t, target, d, { pad = 90 } = {}) => { shots.push({ t, d, target, pad }); };
  /**
   * A cut hidden in motion, at the start of the last clip (or at film second t): the camera speeds up into the cut and
   * slows down after it, landing on target. Both halves zoom the same way, so the eye takes them for one move.
   * into: how much closer it gets before the cut · from: how much closer after it · below 1 = backing off instead.
   */
  const through = (target, { t, pad = 90, into = 1.16, from = 1.22, lead = 0.42, land = 1 } = {}) => {
    shots.push({ t: t ?? clips.at(-1).t0, target, pad, through: { into, from, lead, land } });
  };
  /**
   * The camera takes itself to every real press between film seconds t0 and t1: it leaves with the pointer, zooms into the
   * place of the press, and stays put while the next press is well inside the picture. End it with look(t1, 'full').
   */
  const follow = (t0, t1, { width = 860, hold = 0.7 } = {}) => { follows.push({ t0, t1, width, hold }); };
  const follows = [];
  /** Film second → [clip, footage second] of what is on screen. */
  const onScreen = (t) => {
    let i = clips.findIndex((c) => t < c.t1);
    if (i < 0) i = clips.length - 1;
    if (t < clips[i].t0 && i > 0) i--;
    return [clips[i], clips[i].s0 + (t - clips[i].t0) * clips[i].rate];
  };
  /** Every press that is seen: { t (film second), p: [x, y], leave: when the pointer set off for it }. */
  const pressesSeen = () => clips.flatMap((c) => footage[c.f].drawn.press.filter(([s]) => s >= c.s0 && s < c.s0 + (c.t1 - c.t0) * c.rate).map(([s, , x, y]) => {
    const go = footage[c.f].drawn.moves.filter((m) => m.t0 < s && s - m.t1 < 1.2).pop();
    return { t: c.t0 + (s - c.s0) / c.rate, s, p: [x, y], leave: c.t0 + (Math.max(c.s0, go ? go.t0 : s - 0.6) - c.s0) / c.rate, f: c.f };
  })).sort((a, b) => a.t - b.t);

  function resolveCamera() {
    const { viewAt, viewRect, around } = makeCamera(page, []);
    const cam = [], seen = pressesSeen();
    const inside = (v) => {
      const w = Math.min(page.w, v[2]), h = w * page.h / page.w, put = (c, half, size) => Math.min(size - half, Math.max(half, c));
      return [put(v[0], w / 2, page.w), put(v[1], h / 2, page.h), w].map(round);
    };
    /** Where the pointer is (or is about to press) around film second t, during a move of about d seconds. */
    const pointerNear = (t, d) => {
      const next = seen.find((q) => q.t >= t + d * 0.3 && q.t < t + d + 1.6 && onScreen(q.t)[0] === onScreen(t + d * 0.3)[0]);
      if (next) return next.p;
      const [c, s] = onScreen(t + d), p = pointerAt(footage[c.f].drawn, s);
      return p ? [p[0], p[1]] : null;
    };
    const viewFor = (shot, before, t, d) => {
      const { target, pad } = shot;
      if (target === 'full') return [page.w / 2, page.h / 2, page.w];
      if (Array.isArray(target)) return inside(target);
      if (target.on) {
        const r = target.on;
        const p = r === 'pointer' ? pointerNear(t, d) : Array.isArray(r) && r.length === 2 ? r : (({ x, y, w, h }) => [x + w / 2, y + h / 2])(rectOf(r));
        if (!p) { problems.push(`look at ${t.toFixed(2)}: this take has no pointer to zoom into`); return before; }
        return around(before, p, Math.min(page.w, target.width ?? before[2] / 2), target.hold ?? 0.75).map(round);
      }
      return inside([target.x + target.w / 2, target.y + target.h / 2, Math.max(target.w + pad * 2, (target.h + pad * 2) * page.w / page.h)]);
    };
    for (const f of follows) {
      for (const q of seen) {
        if (q.t < f.t0 || q.t > f.t1) continue;
        shots.push({ t: Math.max(f.t0, Math.min(q.leave + 0.1, q.t - 0.85)), target: { on: q.p, width: f.width, hold: f.hold }, pad: 0, press: q, auto: f });
      }
    }
    shots.sort((a, b) => a.t - b.t);
    if (!shots.length || shots[0].t > 0 || shots[0].through) shots.unshift({ t: 0, d: 0, target: 'full' });
    for (const shot of shots) {
      const now = (t) => (cam.length ? viewAt(t, cam) : [page.w / 2, page.h / 2, page.w]);
      if (shot.through) {
        const { into, from, lead, land } = shot.through, T = shot.t, v = now(T - lead), old = onScreen(T - 0.01), start = pointerAt(footage[old[0].f].drawn, old[1]);
        const a = viewRect(v), p = start && start[0] > a.x && start[0] < a.x + a.w && start[1] > a.y && start[1] < a.y + a.h ? start : [v[0], v[1]];
        cam.push({ t: round(T - lead), d: lead, to: around(v, p, Math.min(page.w, v[2] / into), 1, 0).map(round), curve: 'lead' });
        const to = viewFor(shot, now(T), T, land), focus = pointerNear(T, land * 0.4) ?? [to[0], to[1]];
        cam.push({ t: round(T), d: 0, to: around(to, focus, Math.min(page.w, to[2] * from), 1, 0).map(round) }, { t: round(T), d: land, to, curve: 'land' });
        continue;
      }
      const before = now(shot.t);
      if (shot.auto) {
        const r = viewRect(before), u = (shot.press.p[0] - r.x) / r.w, q = (shot.press.p[1] - r.y) / r.h;
        const same = Math.abs(Math.log(before[2] / shot.auto.width)) < 0.12;
        if (same && u > 0.16 && u < 0.84 && q > 0.18 && q < 0.78) continue;       // already well inside the picture: hold still
      }
      const to = viewFor(shot, before, shot.t, shot.d ?? 1.2);
      // Deep zooms and long pans get more time: 1.0 to 1.6 s, as measured in references/motion.md.
      const zoom = Math.abs(Math.log(to[2] / before[2])), pan = Math.hypot(to[0] - before[0], to[1] - before[1]) / Math.max(to[2], before[2]);
      const d = shot.d ?? round(Math.min(1.6, Math.max(0.95, 0.95 + 0.42 * zoom + 0.3 * pan)));
      cam.push({ t: round(shot.t), d, to: to.map(round) });
    }
    return cam;
  }

  /** What the camera does to the pointer, the presses and the sharp close-ups, checked with the maths that draws it. */
  function checkCamera(cam, duration) {
    const { viewAt, viewRect } = makeCamera(page, cam);
    for (const q of pressesSeen()) {
      if (q.t > duration) continue;
      const r = viewRect(viewAt(q.t)), u = (q.p[0] - r.x) / r.w, v = (q.p[1] - r.y) / r.h;
      if (u < 0.03 || u > 0.97 || v < 0.04 || v > 0.96) problems.push(`camera: the press at ${q.t.toFixed(2)} (${q.f}@${q.s.toFixed(2)}, page ${q.p.map(Math.round)}) happens outside the picture`);
    }
    let cut = null, soft = null;
    const flush = () => {
      if (cut) problems.push(`camera: from ${cut.a.toFixed(2)} to ${cut.b.toFixed(2)} it looks past the part that rec.closeUp() recorded (${cut.f}). Zoom in earlier, or call rec.wide() sooner`);
      if (soft) notes.push(`soft picture from ${soft.a.toFixed(1)} to ${soft.b.toFixed(1)} (${soft.f} enlarged ${soft.z.toFixed(1)}×): record that moment with rec.closeUp()`);
      cut = soft = null;
    };
    for (let t = 0; t < duration; t += 0.05) {
      const [c, s] = onScreen(t), m = footage[c.f], r = viewRect(viewAt(t)), g = regionAt(m, s);
      const past = r.x < g.x - 2 || r.y < g.y - 2 || r.x + r.w > g.x + g.w + 2 || r.y + r.h > g.y + g.h + 2;
      const z = (tl.width ?? 1920) / r.w / (m.w / g.w);
      if (past && cut?.f === c.f && t - cut.b < 0.12) cut.b = t; else if (past) { if (cut) flush(); cut = { a: t, b: t, f: c.f }; }
      if (!m.stub && z > 1.7) { if (soft?.f === c.f && t - soft.b < 0.3) { soft.b = t; soft.z = Math.max(soft.z, z); } else { if (soft) flush(); soft = { a: t, b: t, f: c.f, z }; } }
    }
    flush();
  }
  const regionAt = (m, s) => (m.regions ?? []).filter((r) => r.t <= s + 1e-6).pop() ?? { x: 0, y: 0, w: page.w, h: page.h };
  /** The window fills the whole screen ('full') or sits framed on the background ('window'), changing over d seconds. */
  const frame = (t, how, d = 1.2) => { full.push([t, how === 'full' ? 1 : 0, d]); };
  /** A highlight ring around a rect ([x, y, w, h] or box()) from t0 to t1. Start it on the word that names the thing: word(). */
  function ring(t0, t1, rect, { pad = 0 } = {}) {
    const r = rectOf(rect);
    rings.push({ t0, t1, r: [r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2].map(round) });
  }

  // ── voice ──
  function line(id) {
    if (vo[id]) return vo[id];
    const l = script.lines.find((k) => k.id === id);
    if (!l) throw new Error(`script.json has no line "${id}"`);
    guessed.add(id);
    return guessLine(l);
  }
  const dur = (id) => line(id).dur;
  /** Speaks a line from film second t. Returns the second it ends. */
  const say = (id, t) => { spoken[id] = round(Math.max(0, t)); return spoken[id] + dur(id); };
  const startOf = (id) => { if (spoken[id] == null) throw new Error(`say("${id}", …) comes first`); return spoken[id]; };
  const endOf = (id) => startOf(id) + dur(id);
  /**
   * The film second at which a word of a spoken line begins (nth: 2 = the second time it occurs). The voice reports
   * when each subtitle chunk starts; the place inside the chunk is worked out from the sounds, good to about 0.2 s.
   */
  function word(id, text, nth = 1) {
    const want = plainWord(text);
    let seen = 0;
    for (const c of line(id).chunks) {
      const i = c.words.findIndex((w) => plainWord(w.t) === want && ++seen === nth);
      if (i < 0) continue;
      const sounds = c.ph?.trim().split(/\s+/);
      const parts = sounds?.length === c.words.length ? sounds : c.words.map((w) => w.t);
      const size = parts.map((p) => [...p].reduce((n, ch) => n + ('ˈˌ'.includes(ch) ? 0 : ',;:'.includes(ch) ? 3 : '.!?'.includes(ch) ? 5 : 1), 0));
      const before = size.slice(0, i).reduce((a, b) => a + b, 0), all = size.reduce((a, b) => a + b, 0);
      return startOf(id) + c.start + (c.end - c.start) * before / all;
    }
    throw new Error(`"${text}" is not said in line "${id}"`);
  }
  /** The film second at which subtitle chunk n (0 = the first) of a spoken line begins. */
  const chunk = (id, n) => startOf(id) + line(id).chunks[n].start;

  // ── sound ──
  const fx = (name, t, gain, ...rest) => { sfx.push([name, round(Math.max(0, t)), gain, ...rest]); };
  /** The small click of a real press at footage second s. */
  const click = (name, s) => fx('tick', at(name, s), 0.34);
  /** Soft key sounds while text is typed, from footage second s0 to s1. */
  function typing(name, s0, s1) {
    for (let s = s0, i = 0; s < s1; s += 0.105 + 0.03 * Math.sin(i * 2.3), i++) fx('key', at(name, s), round(0.3 + 0.06 * Math.sin(i * 1.7)));
  }
  /** A new part of the film, for dv score: level is held, calm, thin, light, mid, full, peak, end, or [beat, motif, bass, pad]. */
  const section = (name, t, level = 'mid') => { sections.push([name, round(t), level]); };

  // ── the window's entrance and exit ──
  /** Before the first arrive() the window is only backdrop (the opening numbers); at t it swings in framed. */
  const arriveAt = (t) => { arrive.push(t); extraCuts.push([t, 'cut arrive']); };
  /** The window steps back and blurs between t0 and t1, to make room for a card, a document, a phone. */
  const awayFor = (t0, t1) => { away.push([t0, t1]); extraCuts.push([t0, 'cut away'], [t1, 'cut back']); };

  // ── checks and output ──
  function write({ duration = T } = {}) {
    duration = +duration.toFixed(2);
    if (!clips.length) throw new Error('the film has no clips');
    if (duration > clips.at(-1).t1 + 1e-6) until(duration);
    if (!full.length) frame(0, 'window', 0);
    const cam = resolveCamera();
    full.sort((a, b) => a[0] - b[0]);
    sfx.sort((a, b) => a[1] - b[1]);
    sections.sort((a, b) => a[1] - b[1]);

    const order = Object.entries(spoken).sort((a, b) => a[1] - b[1]);
    order.forEach(([id, t], i) => {
      const next = order[i + 1], end = t + dur(id);
      if (next && next[1] - end < 0.2) problems.push(`voice: "${id}" to "${next[0]}" has ${(next[1] - end).toFixed(2)} s of air (0.2 or more)`);
      if (end > duration - 0.3) problems.push(`voice: "${id}" ends at ${end.toFixed(2)}, the film at ${duration.toFixed(2)}`);
    });
    for (const l of script.lines) if (spoken[l.id] == null) notes.push(`line "${l.id}" is in script.json but not in the film`);
    for (const c of clips) {
      const last = c.s0 + (Math.min(c.t1, duration) - c.t0) * c.rate;
      if (last > c.seconds + 0.05) problems.push(`${c.f}: the film needs second ${last.toFixed(2)}, the take ends at ${c.seconds.toFixed(2)} (its last picture would freeze)`);
    }
    checkCamera(cam, duration);
    for (const r of rings) if (!(r.t1 > r.t0)) problems.push(`a ring ends (${r.t1.toFixed(2)}) before it starts (${r.t0.toFixed(2)})`);
    if (tl.maxDuration && duration > tl.maxDuration) problems.push(`the film is ${duration} s, the rules allow ${tl.maxDuration} s`);
    if (JSON.stringify(data).includes('##')) problems.push('film.data still holds ## placeholders: put real numbers and names from the product there');
    if (stubbed.size) problems.push(`not recorded yet: ${[...stubbed].join(', ')} (drawn as a grey plan)`);
    if (guessed.size) notes.push(`voice lengths are guesses for: ${[...guessed].join(', ')} (run dv tts)`);

    const film = {
      duration, view: page, data, cam, full, rings, arrive, away, pointer: pointer === false ? null : { size: 46, ...pointer },
      clips: clips.map(({ seconds, ...c }) => c),
      footage: Object.fromEntries(Object.entries(footage).map(([name, m]) => [name, {
        fps: m.fps, frames: m.frames, w: m.w, h: m.h,
        ...(m.drawn.keys.length ? { pointer: { keys: m.drawn.keys, show: m.drawn.show, shape: m.drawn.shape, press: m.drawn.press.map((q) => q.slice(0, 2)) } } : {}),
        ...(m.regions ? { regions: m.regions } : {}),
        ...(m.stub ? { stub: true, boxes: m.marks.filter((k) => k.rect).map((k) => [k.name.slice(4), k.rect]) } : {}),
      }])),
    };
    writeFileSync('comp/film-data.js', `// Written by film.mjs. Change the cut there.\nwindow.FILM = ${JSON.stringify(film)};\n`);

    // What check-motion may expect to see: every cut, and the app's own changes at the take's marks.
    const seen = [];
    for (const c of clips) for (const m of footage[c.f].marks) if (!m.rect && m.t >= c.s0 && m.t < c.s0 + (c.t1 - c.t0) * c.rate) seen.push([round(c.t0 + (m.t - c.s0) / c.rate), `${c.f} mark ${m.name}${m.id ? ' ' + m.id : ''}`]);
    for (const q of pressesSeen()) seen.push([round(q.t), `${q.f} press`]);
    const cuts = [...clips.map((c) => [round(c.t0), `cut ${c.f}`]), ...extraCuts.map(([t, what]) => [round(t), what]), ...seen].sort((a, b) => a[0] - b[0]);
    const out = { ...tl, duration, scenes: { film: [0, duration] }, vo: Object.fromEntries(order), sfx, sections, cuts };
    const rows = (v) => (Array.isArray(v) && Array.isArray(v[0]) ? `[\n  ${v.map((r) => JSON.stringify(r)).join(',\n  ')}\n ]` : JSON.stringify(v));
    writeFileSync('timeline.json', `{\n${Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${rows(v)}`).join(',\n')}\n}\n`);

    if (process.argv.includes('-v')) {
      for (const c of clips) console.log(`${c.t0.toFixed(2).padStart(7)} ${c.t1.toFixed(2).padStart(7)}  ${c.f} from ${c.s0.toFixed(2)}${c.rate === 1 ? '' : ` at ${c.rate}×`}${c.fade ? ' fade' : ''}${c.push ? ' push' : ''}`);
      for (const m of cam) if (m.d > 0) console.log(`  look ${m.t.toFixed(2).padStart(7)} ${(m.t + m.d).toFixed(2).padStart(7)}  ${m.to.map(Math.round).join(', ')}${m.curve ? ' (' + m.curve + ')' : ''}`);
      for (const q of pressesSeen()) console.log(`  press ${q.t.toFixed(2).padStart(6)}  ${q.f}@${q.s.toFixed(2)} at ${q.p.map(Math.round).join(', ')}`);
      for (const [id, t] of order) console.log(`  say ${t.toFixed(2).padStart(7)} ${(t + dur(id)).toFixed(2).padStart(7)}  ${id}`);
      for (const [name, t, level] of sections) console.log(`  section ${t.toFixed(2).padStart(7)}  ${name} (${level})`);
    }
    console.log(`film: ${duration.toFixed(1)} s (${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}), ${clips.length} clips, ${cam.length} camera moves, ${order.length} lines, ${problems.length} problem(s)`);
    for (const p of problems) console.log(`  PROBLEM ${p}`);
    for (const n of notes) console.log(`  note: ${n}`);
    return film;
  }

  return {
    page, data, clip, until, at, mark, box, press, look, through, follow, frame, ring, say, dur, startOf, endOf, word, chunk,
    fx, click, typing, section, arrive: arriveAt, away: awayFor, write,
    /** The film second reached so far: the end of the last clip. Set it to overlap or leave room before the next one. */
    get now() { return T; },
    set now(t) { T = t; },
  };
}
