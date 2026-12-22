"""Looks at every frame of a render for what the eye would trip over.

  dv check-motion [FILE]       default: the newest of out/<name>.mp4, its draft, .cache/out/video.mp4

jump    a sudden change of the whole picture. "planned" when timeline.json "cuts" (film template) or a scene edge
        explains it, "app" when the recorded app itself changed there (one of the take's own marks)
FLASH   one or two frames much brighter or darker than their neighbours
frozen  more than 1.6 s without any movement (a resting camera should still creep a little)

Look at anything not planned with: dv strip --around <seconds>
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

W, H = 240, 135
FFMPEG = os.environ.get('DV_FFMPEG') or 'ffmpeg'
video = Path(sys.argv[1])
tl = json.loads(Path('timeline.json').read_text(encoding='utf-8')) if Path('timeline.json').exists() else {}
cuts = [(float(t), what) for t, what in tl.get('cuts', [])]
if not cuts:
    cuts = [(float(t), f'cut {name}') for name, span in (tl.get('scenes') or {}).items() for t in span]

info = subprocess.run([FFMPEG, '-hide_banner', '-i', str(video)], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr
fps = float(re.search(r'([\d.]+) fps', info).group(1))
# One small grey picture per frame, straight from ffmpeg: nothing is written to disk.
proc = subprocess.Popen([FFMPEG, '-hide_banner', '-loglevel', 'error', '-i', str(video), '-an', '-vf', f'scale={W}:{H}:flags=area,format=gray',
                         '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], stdout=subprocess.PIPE)
prev, diffs, light = None, [], []
while len(raw := proc.stdout.read(W * H)) == W * H:
    g = np.frombuffer(raw, np.uint8).astype(np.float32)
    diffs.append(0.0 if prev is None else float(np.abs(g - prev).mean()))
    light.append(float(g.mean()))
    prev = g
proc.wait()
d, b = np.array(diffs), np.array(light)
# A partial render (dv render --from 40) starts later in the film.
offset = 0.0
meta_path = Path('.cache/out/video.json')
if meta_path.exists():
    meta = json.loads(meta_path.read_text(encoding='utf-8'))
    if meta.get('from') and abs(len(d) / fps - (meta['to'] - meta['from'])) < 0.2:
        offset = float(meta['from'])
print(f'{video}: {len(d)} frames, {len(d) / fps:.2f} s, {fps:g} fps' + (f', starting at {offset:.2f} s of the film' if offset else ''))


def explain(t):
    """What the edit knows about this moment: a planned cut, or the app's own change just after one of its marks."""
    cut = min((c for c in cuts if c[1].startswith('cut')), key=lambda c: abs(c[0] - t), default=None)
    if cut and abs(cut[0] - t) < 0.12:
        return 'planned', cut
    app = max((c for c in cuts if not c[1].startswith('cut') and -0.1 <= t - c[0] < 1.2), default=None)
    return ('app', app) if app else ('odd', cut)


odd = 0
for i in range(2, len(d) - 2):
    t = i / fps + offset
    around = np.median(np.r_[d[max(0, i - 8):i], d[i + 1:i + 9]])
    if d[i] > 9 and d[i] > around * 5:
        kind, near = explain(t)
        if kind == 'odd':
            odd += 1
        words = f'{kind}: {near[1]}' if kind != 'odd' else 'NOT PLANNED' + (f' (nearest cut {near[0]:.2f} s)' if near else '')
        print(f'  jump   {t:7.2f} s  size {d[i]:5.1f}  {words}')
    if abs(b[i] - (b[i - 2] + b[i + 2]) / 2) > 14 and abs(b[i - 2] - b[i + 2]) < 6:
        odd += 1
        print(f'  FLASH  {t:7.2f} s')
still = 0
for i, v in enumerate(np.r_[d, 99.0]):
    if v < 0.02:
        still += 1
        continue
    if still / fps > 1.6:
        odd += 1
        print(f'  frozen {(i - still) / fps + offset:7.2f} to {i / fps + offset:.2f} s')
    still = 0
print(f'{odd} thing(s) to look at' if odd else 'nothing unplanned: no odd jumps, flashes or frozen stretches')
