// dv moves [FILE] [--from S] [--to S] [--fps 24]: every camera move of a finished video, as numbers. Same ruler as the
// films in references/motion.md (24 pictures a second, 192×108, grey), so the two can be compared line by line.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { ffmpegPath } from './lib/core.mjs';

const Probe = new Function(`${readFileSync(new URL('./motion_probe.js', import.meta.url), 'utf8')}\nreturn MotionProbe;`)();
const { GW, GH } = Probe, SIZE = GW * GH;

if (!isMainThread) {
  const { pixels, from, to, fps, t0 } = workerData, all = new Uint8Array(pixels);
  const at = (i) => Probe.blur(all.subarray(i * SIZE, (i + 1) * SIZE));
  const out = [];
  for (let i = from, last = at(from); i < to; i++) { const next = at(i + 1); out.push(Probe.step(last, next, t0 + (i + 1) / fps, 1 / fps, out.at(-1)?.raw)); last = next; }
  parentPort.postMessage(out);
}

export async function moves(file, { from = 0, to, fps = 24 } = {}) {
  const ff = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-ss', String(from), ...(to ? ['-t', String(to - from)] : []), '-i', file,
    '-an', '-vf', `fps=${fps},scale=${GW}:${GH}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const parts = [];
  for await (const p of ff.stdout) parts.push(p);
  const raw = Buffer.concat(parts), n = Math.floor(raw.length / SIZE);
  if (n < 3) throw new Error('no pictures in ' + file);
  const pixels = new SharedArrayBuffer(n * SIZE);
  new Uint8Array(pixels).set(raw.subarray(0, n * SIZE));
  const crew = Math.max(1, Math.min(6, cpus().length - 2, Math.ceil(n / 60))), share = Math.ceil((n - 1) / crew);
  const done = await Promise.all(Array.from({ length: crew }, (_, k) => new Promise((ok, no) => {
    const a = k * share, b = Math.min(n - 1, a + share);
    if (a >= b) { ok([]); return; }
    new Worker(new URL(import.meta.url), { workerData: { pixels, from: a, to: b, fps, t0: from } }).once('message', ok).once('error', no);
  })));
  return done.flat();
}
export const report = (path) => Probe.report(path);
