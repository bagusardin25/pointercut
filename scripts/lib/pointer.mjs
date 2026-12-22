// Turns the pointer log of a take into the pointer the film draws. The recorder writes down where the real pointer was,
// when it pressed and what the page made of it (arrow, hand, text); nothing about it is in the pictures. So the film can
// draw it as a sharp vector at any zoom: evened out, leaning into its travel, a hand once it has landed, gone when idle.
// Only the look is added. Where it goes and when it presses is what really happened in the take.
const STEP = 1 / 120;

/** log: { move: [[t, x, y]], press: [[tDown, tUp, x, y]], shape: [[t, name]] } in footage seconds and page pixels. */
export function drawnPointer(log, { idle = 2.4, lean = 16, travelArrow = 160 } = {}) {
  const raw = (log?.move ?? []).filter((m, i, all) => !i || m[0] > all[i - 1][0]);
  const press = log?.press ?? [];
  if (raw.length < 2) return { keys: raw.map(([t, x, y]) => [t, x, y, 0]), show: [], shape: [[0, 'arrow']], press, moves: [] };

  // An even grid, then a light blur in time: no lag, because the blur looks ahead as much as back.
  const t0 = raw[0][0], n = Math.ceil((raw.at(-1)[0] - t0) / STEP) + 1;
  const xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const t = t0 + i * STEP;
    while (j + 1 < raw.length - 1 && raw[j + 1][0] <= t) j++;
    const [a, ax, ay] = raw[j], [b, bx, by] = raw[j + 1], held = b - a > 0.15;   // no event for a while: it stood still
    const k = Math.min(1, Math.max(0, held ? (t - b + 0.02) / 0.02 : (t - a) / (b - a)));
    xs[i] = ax + (bx - ax) * k; ys[i] = ay + (by - ay) * k;
  }
  const kernel = [];
  for (let i = -12; i <= 12; i++) kernel.push(Math.exp(-0.5 * ((i * STEP) / 0.03) ** 2));
  const total = kernel.reduce((a, b) => a + b, 0);
  const soft = (v) => v.map((_, i) => kernel.reduce((sum, w, k) => sum + w * v[Math.min(n - 1, Math.max(0, i + k - 12))], 0) / total);
  const x = soft(xs), y = soft(ys);

  // Travels: where it really moves. Short stops inside one travel do not split it.
  const speed = x.map((_, i) => (i ? Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]) / STEP : 0));
  const moves = [];
  for (let i = 0; i < n; i++) {
    if (speed[i] < 30) continue;
    const last = moves.at(-1);
    if (last && (i - last.b) * STEP < 0.12) last.b = i; else moves.push({ a: Math.max(0, i - 1), b: i });
  }
  const travels = moves.map((m) => ({ t0: t0 + m.a * STEP, t1: t0 + m.b * STEP, from: [x[m.a], y[m.a]], to: [x[m.b], y[m.b]] }))
    .map((m) => ({ ...m, far: Math.hypot(m.to[0] - m.from[0], m.to[1] - m.from[1]) })).filter((m) => m.far > 3);

  // It leans into the way it goes and swings back upright when it lands, like something with a little weight.
  const tilt = new Float64Array(n);
  let angle = 0, spin = 0;
  for (let i = 1; i < n; i++) {
    const want = Math.max(-1, Math.min(1, (x[i] - x[i - 1]) / STEP / 1500)) * lean;
    spin += ((want - angle) * 260 - spin * 23) * STEP;
    angle += spin * STEP;
    tilt[i] = angle;
  }

  // Keys only while something changes; between them the film holds the last one.
  const keys = [];
  for (let i = 0; i < n; i += 2) {
    const k = [t0 + i * STEP, x[i], y[i], tilt[i]], p = keys.at(-1), q = keys.at(-2);
    const same = (a, b) => Math.abs(a[1] - b[1]) < 0.05 && Math.abs(a[2] - b[2]) < 0.05 && Math.abs(a[3] - b[3]) < 0.05;
    if (p && q && same(p, k) && same(q, p)) keys[keys.length - 1] = k; else keys.push(k);
  }

  // Visible from a travel until it has stood idle; a press also counts as a sign of life.
  const busy = [...travels.map((m) => [m.t0, m.t1 + idle]), ...press.map((p) => [p[0] - 0.3, p[1] + idle])].sort((a, b) => a[0] - b[0]);
  const show = [];
  for (const [a, b] of busy) {
    const last = show.at(-1);
    if (last && a - last[1] < 0.8) last[1] = Math.max(last[1], b); else show.push([a, b]);
  }

  // An arrow on the way, whatever it passes over. What it becomes, it becomes on landing.
  const at = (t) => { let s = 'arrow'; for (const [q, name] of log.shape ?? []) { if (q > t) break; s = name; } return s; };
  const shape = [[0, at(t0)]];
  const set = (t, name) => { if (shape.at(-1)[1] !== name) shape.push([t, name]); };
  for (const m of travels) {
    if (m.far > travelArrow) set(m.t0 + (m.t1 - m.t0) * 0.12, 'arrow');
    set(m.t1 - Math.min(0.08, (m.t1 - m.t0) * 0.2), at(m.t1 + 0.05));
  }
  const r = (v) => +v.toFixed(2);
  return {
    keys: keys.map((k) => [+k[0].toFixed(3), r(k[1]), r(k[2]), r(k[3])]), show: show.map((s) => s.map((v) => +v.toFixed(3))),
    shape: shape.map(([t, s]) => [+t.toFixed(3), s]), press, moves: travels,
  };
}

/** A pointer log for a take that is not recorded yet: it travels to each planned press [t, x, y, shape] and lands 0.35 s before it. */
export function plannedPointer(presses, start = [1180, 640]) {
  const log = { move: [], press: [], shape: [] };
  let [x, y] = start;
  for (const [t, px, py, shape = 'hand'] of presses) {
    const d = Math.min(1.05, Math.max(0.43, 0.43 + Math.hypot(px - x, py - y) * 0.00045)), t0 = t - 0.35 - d;
    for (let i = 0; i <= 60; i++) { const k = 1 - (1 - i / 60) ** 3.4; log.move.push([t0 + d * i / 60, x + (px - x) * k, y + (py - y) * k]); }
    log.shape.push([t - 0.4, shape]);
    log.press.push([t, t + 0.07, px, py]);
    [x, y] = [px, py];
  }
  return log;
}

/** Where the drawn pointer is at footage second s: [x, y, lean], or null when the take has none. */
export function pointerAt(p, s) {
  if (!p?.keys.length) return null;
  const { keys } = p;
  if (s <= keys[0][0]) return keys[0].slice(1);
  if (s >= keys.at(-1)[0]) return keys.at(-1).slice(1);
  let a = 0, b = keys.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (keys[m][0] <= s) a = m; else b = m; }
  const k = (s - keys[a][0]) / (keys[b][0] - keys[a][0]);
  return [1, 2, 3].map((i) => keys[a][i] + (keys[b][i] - keys[a][i]) * k);
}
