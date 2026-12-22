"""An original track arranged around the edit, synthesized from scratch (no samples, nothing to license).

  dv score        (or "music": {"style": "score"} in timeline.json, then dv music / dv build)

music.py plays one groove from start to end. This one follows the film: it reads timeline.json
  "sections": [["hook", 0, "held"], ["demo", 11.7, "mid"], ["proof", 80, "calm"], ["end", 150, "end"]]
as [name, start in seconds, level]. The bar grid is anchored on the first section with drums, so the beat enters
exactly on that cut. Levels, from quiet to full:

  held   a held chord and a slow heartbeat: an opening that waits
  calm   chords, bass and a few notes, no drums: evidence, limits, anything that must be believed
  thin   the motif over a light bass, no drums: somebody asks, somebody explains
  light  a soft beat enters
  mid    the normal walking pace of the demo
  full   the product at its best
  peak   everything, for one or two moments only
  end    one last wide chord that rings out under the name

A level can also be four numbers, [beat, motif, bass, pad], each 0 to 1. Without "sections" the scenes are used:
the first is held, the last is the end, the rest are mid. "music" may set bpm (100), key (D), scale, seed.
Writes .cache/audio/bgm.wav (48 kHz stereo, about -16 LUFS); dv mix ducks it under the voice.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

from loudness import lufs
from sfx import SR, clap, hat, highpass, hz, kick, lowpass, pan, ping_pong, put, reverb, tline

WORK = Path.cwd()
TL = json.loads((WORK / 'timeline.json').read_text(encoding='utf-8'))
M = TL.get('music') or {}
ap = argparse.ArgumentParser()
ap.add_argument('--bpm', type=float, default=M.get('bpm', 100))
ap.add_argument('--key', default=M.get('key', 'D'))
ap.add_argument('--scale', default=M.get('scale', 'major'), choices=['major', 'minor'])
ap.add_argument('--seed', type=int, default=M.get('seed', 11))
A = ap.parse_args()

LEVELS = {  # beat, motif, bass, pad
    'held': (0.0, 0.0, 0.0, 0.8),
    'calm': (0.0, 0.35, 0.6, 0.8),
    'thin': (0.0, 0.6, 0.55, 0.7),
    'light': (0.5, 0.7, 0.8, 0.7),
    'mid': (0.7, 0.8, 0.9, 0.75),
    'full': (0.95, 1.0, 1.0, 0.9),
    'peak': (1.0, 1.0, 1.0, 1.0),
    'end': (0.0, 0.0, 0.0, 0.0),
}
DUR = float(TL['duration'])


def read_sections():
    rows = TL.get('sections')
    if not rows:
        scenes = sorted((TL.get('scenes') or {}).items(), key=lambda kv: kv[1][0])
        last = len(scenes) - 1
        rows = [[name, span[0], 'held' if i == 0 else 'end' if i == last else 'mid'] for i, (name, span) in enumerate(scenes)]
    if len(rows) < 2:
        rows = [['opening', 0, 'light'], ['end', max(DUR - 6, DUR * 0.8), 'end']]
    out = []
    for name, start, level in sorted(rows, key=lambda r: r[1]):
        if isinstance(level, str) and level not in LEVELS:
            raise SystemExit(f'section "{name}": unknown level "{level}" (use {", ".join(LEVELS)}, or four numbers)')
        out.append((name, float(start), LEVELS[level] if isinstance(level, str) else tuple(level), level))
    return out


SECTIONS = read_sections()
END = next((t for _, t, _, label in SECTIONS if label == 'end'), DUR - 5)
ANCHOR = next((t for _, t, level, _ in SECTIONS if level[0] > 0), 0.0)
N = int((DUR + 3) * SR)
BEAT = 60 / A.bpm
BAR = 4 * BEAT
rng = np.random.default_rng(A.seed)

NAMES = {'C': 0, 'C#': 1, 'DB': 1, 'D': 2, 'D#': 3, 'EB': 3, 'E': 4, 'F': 5, 'F#': 6, 'GB': 6, 'G': 7, 'G#': 8, 'AB': 8, 'A': 9, 'A#': 10, 'BB': 10, 'B': 11}
SHIFT = (NAMES[A.key.upper()] - 2 + 5) % 12 - 5   # written in D, moved by the shortest way
# The bass root, then an open voicing for the pad and the motif (midi).
CHORDS = {
    'major': [(38, [57, 61, 64, 66]), (35, [57, 61, 62, 66]), (43, [55, 59, 62, 66]), (45, [57, 59, 62, 64])],
    'minor': [(38, [57, 60, 64, 65]), (34, [57, 58, 62, 65]), (41, [55, 57, 60, 64]), (36, [55, 57, 60, 64])],
}[A.scale]
CHORDS = [(root + SHIFT, [n + SHIFT for n in notes]) for root, notes in CHORDS]
THIRD = 0 if A.scale == 'major' else -1


def level(t):
    """How full the arrangement is at t. A section that starts just after a bar line already owns that bar."""
    out = SECTIONS[0][2]
    for _, start, value, _ in SECTIONS:
        if t >= start - BEAT * 0.6:
            out = value
    return out


def env(n, attack, release):
    e = np.ones(n)
    a, r = min(n, int(attack * SR)), min(n, int(release * SR))
    e[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    e[-r:] *= np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    return e


def warm_pad(notes, seconds):
    t = tline(seconds)
    out = np.zeros((len(t), 2))
    for i, m in enumerate(notes):
        for side, cents in ((0, -5), (1, 6), (0, 3), (1, -3)):
            f = hz(m) * 2 ** (cents / 1200)
            phase = rng.uniform(0, 2 * np.pi)
            wobble = 1 + 0.0009 * np.sin(2 * np.pi * 0.23 * t + i)
            out[:, side] += sum(np.sin(2 * np.pi * f * k * t * wobble + phase * k) / k ** 1.75 for k in range(1, 9))
    out = lowpass(out, 1500)
    swell = 0.8 + 0.2 * np.sin(2 * np.pi * t / seconds - np.pi / 2)
    return out / (len(notes) * 4) * (env(len(t), 0.9, 1.0) * swell)[:, None]


_keys = {}


def felt(midi, seconds=1.6, vel=1.0):
    """A soft electric-piano note: a sine bent by a quickly fading second one, with a little felt noise at the start."""
    name = (midi, round(vel, 1))
    if name not in _keys:
        t = tline(seconds)
        f = hz(midi)
        bend = 1.5 * vel * np.exp(-t / 0.16) + 0.22 * np.exp(-t / 0.9)
        x = np.sin(2 * np.pi * f * t + bend * np.sin(2 * np.pi * f * t)) * np.exp(-t / 0.62)
        x += 0.22 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.28)
        x += 0.05 * lowpass(rng.standard_normal(len(t)), 2200) * np.exp(-t / 0.012)
        _keys[name] = x * env(len(t), 0.004, 0.25)
    return _keys[name]


def sub(midi, seconds):
    t = tline(seconds)
    f = hz(midi)
    x = np.sin(2 * np.pi * f * t) + 0.32 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)
    return x * env(len(t), 0.012, 0.09) * (0.75 + 0.25 * np.exp(-t / 0.18))


def air_rise(seconds):
    """Filtered noise that opens up into a cut."""
    n = int(seconds * SR)
    x = lowpass(highpass(rng.standard_normal((n, 2)), 1200), 7500)
    return x * (np.linspace(0, 1, n) ** 3)[:, None]


# The motif: eighth notes over two bars, chord steps (None = rest). The second half answers the first.
MOTIF = [0, None, 2, 3, None, 2, 1, None, 3, None, 2, None, 1, 2, None, None]
VEL = [1.0, 0, 0.7, 0.95, 0, 0.6, 0.8, 0, 0.9, 0, 0.6, 0, 0.75, 0.6, 0, 0]

pads, low, keys, drums, air = (np.zeros((N, 2)) for _ in range(5))
kicks = []
first_bar, last_bar = int(np.floor(-ANCHOR / BAR)), int(np.floor((END - ANCHOR) / BAR))
for b in range(first_bar, last_bar + 1):
    t0 = ANCHOR + b * BAR
    root, notes = CHORDS[(b // 2) % 4]
    beat, motif, bass, chords = level(t0)
    if (b % 2 == 0 or b == first_bar) and t0 < END - 0.5:
        put(pads, t0, warm_pad(notes, min(BAR * 2 + 1.1, END - t0 + 0.8)), 0.9 * chords)
    if bass:
        for step, length, gain in ((0, 1.4, 1.0), (1.5, 0.9, 0.75), (2.5, 1.35, 0.9)):
            if t0 + step * BEAT < END - 0.15:
                put(low, t0 + step * BEAT, pan(sub(root, length * BEAT), 0), 0.34 * bass)
    if motif:
        half = (b % 2) * 8
        for k in range(8):
            step, vel = MOTIF[half + k], VEL[half + k]
            t = t0 + k * BEAT / 2 + (0.012 if k % 2 else 0)
            if step is not None and t < END - 0.2:
                put(keys, t, pan(felt(notes[step] + 12, vel=vel), (-0.32, 0.28)[k % 2]), 0.30 * motif * vel)
    if beat:
        for step, power in ((0, 1.0), (1.75, 0.45), (2, 0.9)):
            t = t0 + step * BEAT
            if t < END - 0.2:
                put(drums, t, pan(kick(0.9), 0), 0.42 * beat * power)
                kicks.append((t, power * beat))
        for step in (1, 3):
            if t0 + step * BEAT < END - 0.2:
                put(drums, t0 + step * BEAT, pan(lowpass(clap(), 3800), 0.06), 0.17 * beat)
        for k in range(8):
            t = t0 + k * BEAT / 2 + (0.02 if k % 2 else 0)
            if t < END - 0.2:
                put(drums, t, pan(hat(k == 7 and b % 2 == 1), (-0.3, 0.3)[k % 2]), (0.05, 0.11)[k % 2] * beat)

# The opening: a slow heartbeat under the held chord, landing on the first beat.
t = ANCHOR - 2 * BEAT
while t >= 0:
    put(drums, t, pan(lowpass(kick(0.8), 160), 0), 0.34)
    put(drums, t + 0.27, pan(lowpass(kick(0.6), 160), 0), 0.17)
    t -= 2 * BEAT

# Air into the cuts that open up: the first beat, every step up to full or peak, and the name.
before = 0.0
for i, (_, start, value, _) in enumerate(SECTIONS):
    if 0 < start < END and (start == ANCHOR or (value[0] >= 0.9 and value[0] > before)):
        length = min(2.2 if start == ANCHOR else 1.2, start)
        put(air, start - length, air_rise(length), 0.10 if start == ANCHOR else 0.07)
    before = value[0]
if END > 3:
    put(air, END - 2.6, air_rise(2.6), 0.11)

# The name: one wide chord that rings out.
put(pads, END, warm_pad([n + SHIFT for n in (50, 57, 62, 66 + THIRD, 69)], 6.4), 1.5)
put(low, END, pan(sub(38 + SHIFT, 3.4) * np.exp(-tline(3.4) / 1.5), 0), 0.5)
put(drums, END, pan(kick(1.0), 0), 0.5)
for i, m in enumerate((62, 66 + THIRD, 69, 74, 78 + THIRD)):
    put(keys, END + i * 0.085, pan(felt(m + SHIFT, vel=0.8), -0.4 + i * 0.2), 0.36)
for i, m in enumerate((81, 78 + THIRD, 86)):
    put(keys, END + 1.8 + i * BEAT / 2, pan(felt(m + SHIFT, vel=0.5), (-0.4, 0.4, 0)[i]), 0.15)

# The chords and bass breathe with the kick.
duck = np.ones(N)
shape = 1 - 0.42 * np.exp(-tline(0.42) / 0.11)
for t, power in kicks:
    i = max(0, int(t * SR))
    part = duck[i:i + len(shape)]
    part[:] = np.minimum(part, 1 - (1 - shape[: len(part)]) * min(1, power))
pads *= duck[:, None]
low *= (0.35 + 0.65 * duck)[:, None]

mix = (pads * 1.15 + reverb(pads * 0.22) + low + keys + reverb(keys * 0.42) + ping_pong(keys, delay=BEAT * 0.75) * 0.42
       + drums + reverb(drums * 0.05) + air)
mix = highpass(mix, 28)[: int((DUR + 1) * SR)]
# Leave room for the voice: a gentle dip where speech lives.
mix = mix - 0.28 * signal.sosfiltfilt(signal.butter(1, [900, 3200], 'band', fs=SR, output='sos'), mix, axis=0)
start, tail, stop = int(0.35 * SR), int(min(1.6, DUR / 4) * SR), int(DUR * SR)
mix[:start] *= np.linspace(0, 1, start)[:, None]
mix[stop - tail:stop] *= (np.cos(np.linspace(0, np.pi / 2, tail)) ** 2)[:, None]
mix[stop:] = 0
mix *= 10 ** ((-16.0 - lufs(mix)) / 20)
peak = np.abs(mix).max()
if peak > 0.89:
    mix = np.tanh(mix / peak * 1.25) / np.tanh(1.25) * 0.89
    mix *= 10 ** ((-16.0 - lufs(mix)) / 20)   # rounding the peaks made it louder; back to the level music.py uses
out = WORK / '.cache' / 'audio'
out.mkdir(parents=True, exist_ok=True)
sf.write(str(out / 'bgm.wav'), mix.astype(np.float32), SR, subtype='FLOAT')

# What can be checked without ears: how loud each section is.
for (name, a, _, label), z in zip(SECTIONS, [s[1] for s in SECTIONS[1:]] + [DUR]):
    part = mix[int(a * SR):int(z * SR)]
    if len(part) > SR // 2:
        print(f'  {name:12} {a:7.2f}  {label if isinstance(label, str) else "custom":7} {20 * np.log10(np.sqrt((part ** 2).mean()) + 1e-9):6.1f} dB rms')
print(f'bgm.wav {len(mix) / SR:.1f}s · score · {A.key} {A.scale} · {A.bpm:g} BPM (beat {BEAT:.3f}s, bar {BAR:.3f}s) · '
      f'{lufs(mix):.1f} LUFS · the beat enters at {ANCHOR:.2f}s')
