"""Puts stills side by side with their timecodes, for one quick look: sheet.py OUT.jpg still1.jpg still2.jpg …

Used by `dv stills`. Open the sheet with the Read tool to check framing, text and subtitles.
"""
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

out, files = Path(sys.argv[1]), [Path(f) for f in sys.argv[2:]]
cols = 1 if len(files) == 1 else 2 if len(files) <= 4 else 3
tw, th = (1920, 1080) if cols == 1 else (960, 540) if cols == 2 else (640, 360)
rows = (len(files) + cols - 1) // cols
gap = 8
sheet = Image.new('RGB', (cols * tw + (cols - 1) * gap, rows * th + (rows - 1) * gap), (40, 40, 40))
try:
    font = ImageFont.truetype('arial.ttf', 26)
except OSError:
    font = ImageFont.load_default(26)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB').resize((tw, th), Image.LANCZOS)
    m = re.search(r'still_0*([\d.]+)', f.stem)
    label = f'{float(m.group(1)):.2f}s' if m else f.stem
    d = ImageDraw.Draw(im)
    box = d.textbbox((0, 0), label, font=font)
    d.rectangle((8, 8, box[2] + 24, box[3] + 20), fill=(0, 0, 0))
    d.text((16, 12), label, fill=(255, 255, 255), font=font)
    sheet.paste(im, ((i % cols) * (tw + gap), (i // cols) * (th + gap)))
out.parent.mkdir(parents=True, exist_ok=True)
sheet.save(out, quality=88)
print(out.resolve())
