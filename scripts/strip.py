"""Frames of a finished video, side by side and stamped with their time.

  dv strip [FILE] 12 40 107.6         these moments
  dv strip [FILE] --around 27.5       eight frames across a cut (--span 0.4 seconds by default)
  dv strip [FILE] --every 5           the whole film, one frame every 5 s
  options: --cols 4  --out .cache/qa/strip.jpg

Each frame is fetched on its own and joined with Pillow: ffmpeg's own tile/stack filters crash on large pictures here.
"""
import argparse
import os
import re
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FFMPEG = os.environ.get('DV_FFMPEG') or 'ffmpeg'
ap = argparse.ArgumentParser()
ap.add_argument('video')
ap.add_argument('--around', type=float)
ap.add_argument('--span', type=float, default=0.4)
ap.add_argument('--every', type=float)
ap.add_argument('--cols', type=int, default=4)
ap.add_argument('--out', default='.cache/qa/strip.jpg')
ap.add_argument('times', nargs='*', type=float)
A = ap.parse_intermixed_args()

info = subprocess.run([FFMPEG, '-hide_banner', '-i', A.video], capture_output=True, text=True, encoding='utf-8', errors='replace').stderr
h, m, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', info).groups()
length = int(h) * 3600 + int(m) * 60 + float(s)
vw, vh = map(int, re.search(r'Video:.*?, (\d{2,5})x(\d{2,5})', info).groups())
times = list(A.times)
if A.around is not None:
    times += [A.around - A.span / 2 + A.span * i / 7 for i in range(8)]
if A.every:
    times += [i * A.every for i in range(int(length / A.every) + 1)]
times = sorted(t for t in times if 0 <= t < length)
if not times:
    raise SystemExit(f'no times inside the video ({length:.2f} s)')

tw = 560 if vw >= vh else 300
th = round(tw * vh / vw / 2) * 2
try:
    font = ImageFont.truetype('arial.ttf', 20)
except OSError:
    font = ImageFont.load_default(20)
cols = min(A.cols, len(times))
gap = 6
rows = (len(times) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (tw + gap) - gap, rows * (th + gap) - gap), (40, 40, 40))
for i, t in enumerate(times):
    raw = subprocess.run([FFMPEG, '-hide_banner', '-loglevel', 'error', '-ss', f'{t:.3f}', '-i', A.video, '-frames:v', '1',
                          '-vf', f'scale={tw}:{th}:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'], capture_output=True).stdout
    if len(raw) != tw * th * 3:
        continue
    im = Image.frombytes('RGB', (tw, th), raw)
    d = ImageDraw.Draw(im)
    label = f'{t:.2f}s'
    box = d.textbbox((0, 0), label, font=font)
    d.rectangle((0, 0, box[2] + 14, box[3] + 10), fill=(0, 0, 0))
    d.text((7, 4), label, fill=(255, 255, 255), font=font)
    sheet.paste(im, ((i % cols) * (tw + gap), (i // cols) * (th + gap)))
out = Path(A.out)
out.parent.mkdir(parents=True, exist_ok=True)
sheet.save(out, quality=86)
print(f'{len(times)} frames of {A.video}\n{out.resolve()}')
