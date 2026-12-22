"""Subtitles and transcript from the narration's own timings.

  dv captions    -> out/<name>.srt (one cue per subtitle chunk, ≤ 2 lines of ≤ 42 chars)
                    out/transcript.md (the narration as paragraphs with timecodes, for YouTube/Devpost)
"""
import json
import textwrap
from pathlib import Path

WORK = Path.cwd()
timeline = json.loads((WORK / 'timeline.json').read_text(encoding='utf-8'))
vo = json.loads((WORK / '.cache' / 'vo' / 'vo.json').read_text(encoding='utf-8'))
name = timeline.get('name', 'demo')


def stamp(t, sep=','):
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f'{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}'


def short(t):
    m, s = divmod(int(t), 60)
    return f'{m}:{s:02d}'


cues, paragraphs = [], []
for line_id, start in sorted((timeline.get('vo') or {}).items(), key=lambda kv: kv[1]):
    line = vo.get(line_id)
    if not line:
        continue
    words = []
    for c in line['chunks']:
        text = ' '.join(w['t'] for w in c['words'])
        words.append(text)
        cues.append((start + c['start'], start + c['end'], text))
    paragraphs.append((start, line_id, ' '.join(words)))

# Hold each cue until just before the next when the gap is short (matches the burned-in strip).
srt = []
for i, (a, b, text) in enumerate(cues):
    nxt = cues[i + 1][0] if i + 1 < len(cues) else None
    end = nxt - 0.02 if nxt is not None and nxt - b < 0.6 else b + 0.25
    end = max(end, a + 0.9)
    if nxt is not None:
        end = min(end, nxt - 0.02)
    lines = textwrap.wrap(text, 42) or [text]
    if len(lines) > 2:
        lines = textwrap.wrap(text, (len(text) + 1) // 2 + 4)[:2]
    srt.append(f'{i + 1}\n{stamp(a)} --> {stamp(end)}\n' + '\n'.join(lines) + '\n')

out = WORK / 'out'
out.mkdir(exist_ok=True)
(out / f'{name}.srt').write_text('\n'.join(srt), encoding='utf-8')
md = [f'# Transcript: {timeline.get("title", name)}', '']
md += [f'**[{short(t)}]** {text}' + '\n' for t, _, text in paragraphs]
(out / 'transcript.md').write_text('\n'.join(md), encoding='utf-8')
print(f'out/{name}.srt ({len(srt)} cues) and out/transcript.md ({len(paragraphs)} paragraphs)')
