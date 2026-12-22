"""Moments of a piece of footage side by side, to choose cuts and camera targets.

  dv sheet demo 2.5 6 11.2                      these seconds of the footage "demo"
  dv sheet demo --marks                         one picture per mark the recorder left (rec.mark), named
  dv sheet demo 11.2 --crop 1000,340,900,300    only this part of the page, in page pixels (as film.look and ring use)
  options: --out .cache/qa/sheet-demo.jpg

A thin grid with page coordinates is drawn along the edges, so a target can be read off the picture.
"""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument('footage')
ap.add_argument('times', nargs='*', type=float)
ap.add_argument('--marks', action='store_true')
ap.add_argument('--crop')
ap.add_argument('--out')
A = ap.parse_intermixed_args()

index = json.loads(Path('.cache/footage/index.json').read_text(encoding='utf-8'))
if A.footage not in index:
    raise SystemExit(f'no footage "{A.footage}". There is: {", ".join(index) or "none"}')
m = index[A.footage]
scale = m.get('scale') or 1
shots = [(t, '') for t in A.times]
if A.marks:
    shots += [(k['t'], ' '.join(filter(None, (k['name'], k.get('id'))))) for k in m['marks'] if not k['name'].startswith('box:')]
if not shots:
    raise SystemExit('name some seconds, or use --marks')
pw, ph = m['w'] / scale, m['h'] / scale
x, y, w, h = map(float, A.crop.split(',')) if A.crop else (0, 0, pw, ph)

cols = 1 if len(shots) == 1 else 2 if len(shots) <= 8 else 3
tw = {1: 1600, 2: 1000, 3: 700}[cols]
th = round(tw * h / w)
try:
    font = ImageFont.truetype('arial.ttf', 20)
    small = ImageFont.truetype('arial.ttf', 13)
except OSError:
    font, small = ImageFont.load_default(20), ImageFont.load_default(13)
step = next(s for s in (20, 50, 100, 200, 400, 1000) if w / s <= 14)
gap = 8
rows = (len(shots) + cols - 1) // cols
sheet = Image.new('RGB', (cols * (tw + gap) - gap, rows * (th + gap) - gap), (40, 40, 40))
for i, (t, name) in enumerate(shots):
    n = max(0, min(m['frames'] - 1, round(t * m['fps'])))
    im = Image.open(f'.cache/footage/{A.footage}/f{n:05d}.jpg').convert('RGB')
    # rec.closeUp() fills the picture with one part of the page: put it back where it belongs, the rest stays grey.
    part = next((r for r in reversed(m.get('regions') or []) if r['t'] <= t + 1e-6), None)
    if part and part['w'] < pw - 1:
        z = im.width / part['w']
        im = im.transform((tw, th), Image.AFFINE, (w / tw * z, 0, (x - part['x']) * z, 0, h / th * z, (y - part['y']) * z), Image.BICUBIC, fillcolor=(120, 120, 120))
    else:
        im = im.crop([round(v * scale) for v in (x, y, x + w, y + h)]).resize((tw, th), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    k = tw / w
    for px in range(int(x // step + 1) * step, int(x + w), step):
        d.line(((px - x) * k, 0, (px - x) * k, 8), fill=(255, 0, 90), width=2)
        d.text(((px - x) * k + 3, 0), str(px), fill=(255, 0, 90), font=small)
    for py in range(int(y // step + 1) * step, int(y + h), step):
        d.line((0, (py - y) * k, 8, (py - y) * k), fill=(255, 0, 90), width=2)
        d.text((10, (py - y) * k - 7), str(py), fill=(255, 0, 90), font=small)
    label = f'{t:.2f}s  {name}'.strip()
    box = d.textbbox((0, 0), label, font=font)
    d.rectangle((0, th - box[3] - 12, box[2] + 16, th), fill=(0, 0, 0))
    d.text((8, th - box[3] - 7), label, fill=(255, 255, 255), font=font)
    sheet.paste(im, ((i % cols) * (tw + gap), (i // cols) * (th + gap)))
out = Path(A.out or f'.cache/qa/sheet-{A.footage}.jpg')
out.parent.mkdir(parents=True, exist_ok=True)
sheet.save(out, quality=88)
print(f'{A.footage}: {len(shots)} moments, page {pw:.0f}×{ph:.0f}, {m["w"]}×{m["h"]} px pictures\n{out.resolve()}')
