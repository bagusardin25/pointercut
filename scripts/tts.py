"""Narration spoken by Kokoro, offline (default voice af_heart).

  dv tts                 every line in script.json -> .cache/vo/<id>.wav and .cache/vo/vo.json
  dv tts hook cta        only these lines
  dv tts --phonemes      only print what will be said, sound by sound (cheap; do this first)

script.json:
  {"voice": "af_heart", "speed": 1.0,
   "say": {"SQL": "S Q L", "PostgreSQL": "/pˈoʊstɡɹɛs kjˌuː ˈɛl/"},
   "lines": [{"id": "hook", "chunks": ["Every migration *looks* safe.", "Until it locks a table."]},
             {"id": "cta", "text": "Try it today at example dot com."}]}

A chunk is one subtitle line (keep it under ~42 characters). "text" is split into chunks for you.
*stars* mark words the subtitle highlights. "say" fixes pronunciation without changing the subtitle:
a plain respelling ("S Q L") or IPA between slashes. {word|ipa} does the same inline for one word.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

import os

WORK = Path.cwd()
CACHE = Path(os.environ.get('DV_CACHE', Path.home() / '.cache' / 'demo-video'))
OUT = WORK / '.cache' / 'vo'
script = json.loads((WORK / 'script.json').read_text(encoding='utf-8'))
kokoro = Kokoro(str(CACHE / 'models' / 'kokoro-v1.0.onnx'), str(CACHE / 'models' / 'voices-v1.0.bin'))
tok = kokoro.tokenizer
SAY = script.get('say', {})
MARK = re.compile(r'\{([^|}]*)\|([^}]*)\}')
EDGE = re.compile(r'^([^\w]*)(.*?)([^\w]*)$', re.UNICODE)


def split_text(text, limit=42):
    """Splits running text into subtitle-sized chunks, preferring breaks after punctuation."""
    words, chunks, cur = text.split(), [], []
    for w in words:
        trial = ' '.join(cur + [w]).replace('*', '')
        if cur and len(trial) > limit:
            # Move back to the last punctuation in the chunk if that leaves both parts reasonable.
            cut = max((i for i, x in enumerate(cur) if x[-1] in ',;:.!?—'), default=-1)
            if 2 <= cut + 1 < len(cur):
                chunks.append(' '.join(cur[:cut + 1]))
                cur = cur[cut + 1:]
            else:
                chunks.append(' '.join(cur))
                cur = []
        cur.append(w)
    if cur:
        chunks.append(' '.join(cur))
    return chunks


def chunk_words(chunk):
    """The words a subtitle shows, [(text, highlighted)], and each word's own sounds (IPA or respelling)."""
    shown, sounds = [], []
    lit = False
    for raw in chunk.split():
        m = MARK.search(raw)
        display = MARK.sub(lambda k: k.group(1), raw)
        word_lit, clean = False, ''
        for ch in display:
            if ch == '*':
                lit = not lit
            else:
                clean += ch
                word_lit = word_lit or (lit and ch.isalnum())
        shown.append((clean, word_lit))
        if m:
            sounds.append(('ipa', m.group(2)))
        else:
            lead, core, trail = EDGE.match(clean).groups()
            rule = SAY.get(core) or SAY.get(core.lower()) if core else None
            if rule and rule.startswith('/') and rule.endswith('/'):
                sounds.append(('ipa', rule[1:-1] + trail))
            elif rule:
                sounds.append(('say', lead + rule + trail))
            else:
                sounds.append(None)
    return shown, sounds


def phonemes_of(chunk):
    shown, sounds = chunk_words(chunk)
    # Runs of ordinary words go to espeak together, so small words keep their natural weak forms.
    parts, run = [], []

    def flush():
        if run:
            parts.append(tok.phonemize(' '.join(run)))
            run.clear()

    for (text, _), own in zip(shown, sounds):
        if own is None:
            run.append(text)
        elif own[0] == 'say':
            run.append(own[1])
        else:
            flush()
            parts.append(''.join(p for p in own[1] if p in tok.vocab))
    flush()
    return ' '.join(parts), shown


PAUSE = {',': 3.0, ':': 4.0, ';': 4.0, '.': 5.0, '!': 5.0, '?': 5.0}


def weight(ph):
    """Roughly how long a run of sounds takes to say, in sounds."""
    return sum(PAUSE.get(c, 0.0 if c in ' ˈˌ' else 1.0) for c in ph)


def place(chunks, audio, sr):
    """Finds where each chunk starts and ends in the spoken line.

    The model reports no timings, so each boundary starts from a guess (the share of sounds before it)
    and is moved to the quietest moment nearby: the pause the voice left there.
    """
    hop = int(sr * 0.01)
    n = len(audio) // hop
    rms = np.sqrt((audio[:n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)
    db = 20 * np.log10(rms / rms.max())
    smooth = np.convolve(db, np.ones(5) / 5, mode='same')
    dur = len(audio) / sr
    t0 = 0.0
    weights = [weight(c['ph']) for c in chunks]
    for i, chunk in enumerate(chunks):
        chunk['start'] = round(t0, 3)
        if i == len(chunks) - 1:
            chunk['end'] = round(dur, 3)
            break
        guess = t0 + (dur - t0) * weights[i] / max(sum(weights[i:]), 1e-6)
        paused = chunk['ph'].rstrip()[-1:] in PAUSE
        reach = 0.5 if paused else 0.12
        lo = max(int((t0 + 0.15) * 100), int((guess - reach) * 100))
        hi = min(n - 1, int((guess + reach) * 100))
        at = lo + int(np.argmin(smooth[lo:hi + 1])) if hi > lo else int(guess * 100)
        a = b = at
        if paused and db[at] < -30:
            while a > 0 and db[a - 1] < -30:
                a -= 1
            while b < n - 1 and db[b + 1] < -30:
                b += 1
        chunk['end'] = round(a / 100, 3)
        t0 = (b + 1) / 100


def main():
    only = '--phonemes' in sys.argv
    wanted = [a for a in sys.argv[1:] if not a.startswith('--')]
    OUT.mkdir(parents=True, exist_ok=True)
    meta_path = OUT / 'vo.json'
    meta = json.loads(meta_path.read_text(encoding='utf-8')) if meta_path.exists() else {}
    ids = [line['id'] for line in script['lines']]
    meta = {k: v for k, v in meta.items() if k in ids}
    for line in script['lines']:
        if wanted and line['id'] not in wanted:
            continue
        raw_chunks = line.get('chunks') or split_text(line['text'])
        spans, text, chunks, plain = [], '', [], []
        for chunk in raw_chunks:
            ph, shown = phonemes_of(chunk)
            if text:
                text += ' '
            spans.append((len(text), len(text) + len(ph)))
            text += ph
            plain.append(' '.join(w for w, _ in shown))
            chunks.append({'words': [{'t': w, 'hl': bool(h)} for w, h in shown], 'ph': ph})
        long_ones = [c for c in plain if len(c) > 48]
        print(f"{line['id']:10s} {text}")
        if long_ones:
            print(f"           (long subtitle: {long_ones[0]!r})")
        if only:
            continue
        voice = line.get('voice', script.get('voice', 'af_heart'))
        speed = line.get('speed', script.get('speed', 1.0))
        audio, sr = kokoro.create(text, voice, speed=speed, lang='en-us', is_phonemes=True, trim=True)
        audio = np.asarray(audio, dtype=np.float32)
        place(chunks, audio, sr)
        dur = len(audio) / sr
        sf.write(str(OUT / f"{line['id']}.wav"), audio, sr, subtype='FLOAT')
        meta[line['id']] = {'dur': round(dur, 3), 'text': ' '.join(plain), 'voice': voice, 'chunks': chunks}
        print(f"           {dur:.2f}s  " + ' | '.join(f"{c['start']}-{c['end']}" for c in chunks))
    if not only:
        meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding='utf-8')
        print(f"total speech {sum(v['dur'] for v in meta.values()):.2f}s over {len(meta)} lines")


main()
