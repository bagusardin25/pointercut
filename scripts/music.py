"""An original background track for the video, synthesized from scratch (no downloads, nothing to license).

  dv music [--bpm 96] [--key D] [--scale major|minor] [--style calm|bright] [--seed 3] [--seconds N]

Defaults come from timeline.json "music" (bpm, key, scale, style, seed) and its duration.
Writes .cache/audio/bgm.wav (48 kHz stereo, about -16 LUFS); mix.py ducks it under the voice.

calm   = pad, sustained bass, slow bells, a soft kick from bar 5. For explainers and serious tools.
bright = pad, pulsing bass, plucked 8th-note arpeggio, kick/clap/hats. For games, consumer apps, launches.
The beat grid (60/bpm) is printed so cuts can land on beats; timeline.json "music.energy" =
[[t, 0..1], …] turns the drums and arpeggio down where the video needs calm (e.g. a key explanation).
"""
import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf

from sfx import SR, bass, bell, clap, hat, kick, lowpass, pad, pan, ping_pong, pluck, put, reverb, rng
from loudness import lufs

WORK = Path.cwd()
TL = json.loads((WORK / 'timeline.json').read_text(encoding='utf-8')) if (WORK / 'timeline.json').exists() else {}
M = TL.get('music') or {}

ap = argparse.ArgumentParser()
ap.add_argument('--bpm', type=float, default=M.get('bpm', 96))
ap.add_argument('--key', default=M.get('key', 'D'))
ap.add_argument('--scale', default=M.get('scale', 'major'), choices=['major', 'minor'])
ap.add_argument('--style', default=M.get('style', 'calm'), choices=['calm', 'bright'])
ap.add_argument('--seed', type=int, default=M.get('seed', 3))
ap.add_argument('--seconds', type=float, default=float(TL.get('duration', 60)) + 1.0)
A = ap.parse_args()
rng.bit_generator.state = np.random.default_rng(A.seed).bit_generator.state

NAMES = {'C': 0, 'C#': 1, 'DB': 1, 'D': 2, 'D#': 3, 'EB': 3, 'E': 4, 'F': 5, 'F#': 6, 'GB': 6, 'G': 7, 'G#': 8, 'AB': 8, 'A': 9, 'A#': 10, 'BB': 10, 'B': 11}
ROOT = 48 + NAMES[A.key.upper()]          # the key's root in octave 3
if ROOT > 53:
    ROOT -= 12
BEAT = 60 / A.bpm
BAR = 4 * BEAT
# Chord roots (semitones above the key) and whether each chord is minor.
PROG = [(0, False), (7, False), (9, True), (5, False)] if A.scale == 'major' else [(0, True), (8, False), (3, False), (10, False)]
CHORD_BARS = 2 if A.style == 'calm' else 1
N = int(A.seconds * SR)
bars = int(np.ceil(A.seconds / BAR)) + 1


def chord(i):
    off, minor = PROG[(i // CHORD_BARS) % len(PROG)]
    r = ROOT + off
    third = 3 if minor else 4
    return r, [r + 12, r + 12 + third, r + 19, r + 24 if A.style == 'calm' else r + 12 + third + 12]


def energy_at(t):
    keys = M.get('energy')
    if not keys:
        return 1.0
    if t <= keys[0][0]:
        return keys[0][1]
    for (a, va), (b, vb) in zip(keys, keys[1:]):
        if t <= b:
            return va + (vb - va) * (t - a) / max(b - a, 1e-6)
    return keys[-1][1]


def build():
    pads = np.zeros((N + 4 * SR, 2))
    low = np.zeros_like(pads)
    arp = np.zeros_like(pads)
    drums = np.zeros_like(pads)
    last_bar = int(A.seconds / BAR)
    for b in range(bars):
        t0 = b * BAR
        if t0 > A.seconds:
            break
        root, notes = chord(b)
        outro = b >= last_bar - 1
        # Pad: one long note per chord, overlapping the next a little.
        if b % CHORD_BARS == 0:
            length = BAR * CHORD_BARS + 0.8
            p = pad(notes[:3], length, warmth=0.8 if A.style == 'calm' else 1.1)
            env = np.minimum(1, np.arange(len(p)) / (0.5 * SR)) * np.minimum(1, (len(p) - np.arange(len(p))) / (0.8 * SR))
            put(pads, t0, p * env[:, None], 0.55)
            if b >= 1:
                put(low, t0, pan(bass(root, BAR * CHORD_BARS * 0.98), 0), 0.32 if A.style == 'calm' else 0.0)
        e = energy_at(t0)
        if A.style == 'bright' and b >= 1 and not outro:
            for k in (0, 1.5, 2, 3.5):
                put(low, t0 + k * BEAT, pan(bass(root, BEAT * 0.9), 0), 0.34)
        # Arpeggio / bells
        if b >= 2 and not outro:
            if A.style == 'calm':
                for k, idx in enumerate((0, 2, 1, 3)):
                    put(arp, t0 + k * BEAT, pan(bell(notes[idx] + 12, 1.2), (-0.3, 0.3)[k % 2]), 0.22 * e)
            else:
                pattern = (0, 1, 2, 1, 3, 2, 1, 2)
                for k, idx in enumerate(pattern):
                    put(arp, t0 + k * BEAT / 2, pan(pluck(notes[idx] + 12, 0.42, bright=1.2), (-0.35, 0.35)[k % 2]), 0.30 * e)
        # Drums
        if b >= 4 and not outro:
            if A.style == 'calm':
                put(drums, t0, pan(kick(0.7), 0), 0.30 * e)
                put(drums, t0 + 2 * BEAT, pan(kick(0.5), 0), 0.18 * e)
            else:
                for k in (0, 2, 2.5):
                    put(drums, t0 + k * BEAT, pan(kick(), 0), 0.55 * e)
                for k in (1, 3):
                    put(drums, t0 + k * BEAT, pan(clap(), 0.05), 0.30 * e)
                for k in range(4):
                    put(drums, t0 + k * BEAT + BEAT / 2, pan(hat(k == 3), (-0.25, 0.25)[k % 2]), 0.16 * e)
        if outro and b == last_bar - 1:
            put(arp, t0, pan(bell(ROOT + 24, 2.5), 0), 0.25)
    mix = pads + reverb(pads * 0.25) + low + arp + reverb(arp * 0.35) + ping_pong(arp, delay=BEAT * 0.75) * 0.5 + drums
    mix = lowpass(mix, 12000)[:N]
    # Fade in over the first beat and out over the last 1.5 s.
    mix[: int(BEAT * SR)] *= np.linspace(0, 1, int(BEAT * SR))[:, None]
    tail = int(1.5 * SR)
    mix[-tail:] *= np.linspace(1, 0, tail)[:, None] ** 1.5
    mix *= 10 ** ((-16.0 - lufs(mix)) / 20)
    peak = np.abs(mix).max()
    if peak > 0.89:
        mix *= 0.89 / peak
    return mix


out = WORK / '.cache' / 'audio'
out.mkdir(parents=True, exist_ok=True)
music = build()
sf.write(str(out / 'bgm.wav'), music.astype(np.float32), SR, subtype='FLOAT')
print(f'bgm.wav {len(music) / SR:.1f}s · {A.style} · {A.key} {A.scale} · {A.bpm:g} BPM (beat {BEAT:.3f}s, bar {BAR:.3f}s) · {lufs(music):.1f} LUFS')
