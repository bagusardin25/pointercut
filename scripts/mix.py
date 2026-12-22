"""The video's sound: narration on top, music that ducks under it, and sound effects on the cuts.

  dv mix

Reads timeline.json:
  "vo":    {"line_id": start_seconds, …}
  "sfx":   [[name, at, gain], …]  names from sfx.py: whoosh impact thud pop tick key sparkle chime error riser
           ["rec", at, gain, footage_name, src_start, length]  a piece of a footage's own sound
           ["file", at, gain, "path/to.wav"]                    any sound file (48 kHz wav)
  "music": {"gain_db": -8, "duck_db": -10} or false (no music). With "file": "path/to/track.mp3" that track plays
           (dv mix converts it to .cache/audio/music-file.wav first), otherwise the generated .cache/audio/bgm.wav.
Writes .cache/out/mix.wav (-14 LUFS, peaks under -1 dB: YouTube's level) and mix-nomusic.wav.
"""
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal

import sfx
from loudness import SR, db, limit, lufs
from sfx import pan, put

WORK = Path.cwd()
CACHE = WORK / '.cache'
timeline = json.loads((WORK / 'timeline.json').read_text(encoding='utf-8'))
meta = json.loads((CACHE / 'vo' / 'vo.json').read_text(encoding='utf-8')) if (CACHE / 'vo' / 'vo.json').exists() else {}
LENGTH = float(timeline['duration'])
N = int(LENGTH * SR)
MUSIC = timeline.get('music', {})
MUSIC = {} if MUSIC is None else MUSIC
TARGET = float(timeline.get('loudness', -14.0))
VOICE_RMS = 10 ** (-19.5 / 20)


def read48(path):
    audio, sr = sf.read(str(path), always_2d=False)
    if sr != SR:
        audio = signal.resample_poly(audio, SR, sr, axis=0)
    return audio


def voice():
    track = np.zeros((N, 2))
    windows = []
    for line, start in (timeline.get('vo') or {}).items():
        path = CACHE / 'vo' / f'{line}.wav'
        if not path.exists():
            print(f'  WARNING: no narration for "{line}" (run dv tts)')
            continue
        audio = read48(path)
        if audio.ndim == 2:
            audio = audio.mean(axis=1)
        audio = signal.sosfilt(signal.butter(2, 75, 'high', fs=SR, output='sos'), audio)
        # Soften S sounds: the band above 5.5 kHz is turned down a little, and further when it jumps out.
        hiss = signal.sosfiltfilt(signal.butter(4, 5500, 'high', fs=SR, output='sos'), audio)
        body = audio - hiss
        loud = np.sqrt(signal.sosfiltfilt(signal.butter(1, 60, 'low', fs=SR, output='sos'), hiss ** 2).clip(1e-12))
        ceiling = np.percentile(loud, 85) * 0.7
        audio = body + hiss * 0.7 * np.minimum(1.0, (ceiling / loud) ** 0.7)
        # Even out loud and quiet words (3:1 above the threshold), then set every line to one level.
        env = np.sqrt(signal.sosfilt(signal.butter(1, 12, 'low', fs=SR, output='sos'), audio ** 2).clip(1e-10))
        thresh = np.percentile(env, 90) * 0.55
        audio = audio * np.where(env > thresh, (thresh / env) ** (1 - 1 / 3), 1.0)
        active = np.abs(audio) > np.abs(audio).max() * 0.05
        audio *= VOICE_RMS / np.sqrt((audio[active] ** 2).mean())
        fade = int(0.008 * SR)
        audio[:fade] *= np.linspace(0, 1, fade)
        audio[-fade:] *= np.linspace(1, 0, fade)
        put(track, start, pan(audio, 0) * np.sqrt(2))
        end = start + len(audio) / SR
        windows.append((start, end))
        print(f'  voice {line:10s} {start:7.2f} - {end:7.2f}')
    windows.sort()
    for (a0, a1), (b0, b1) in zip(windows, windows[1:]):
        if b0 < a1 - 0.02:
            print(f'  WARNING: narration overlaps at {b0:.2f}s (previous line ends {a1:.2f}s)')
    if windows and windows[-1][1] > LENGTH:
        print(f'  WARNING: narration runs past the end ({windows[-1][1]:.2f}s > {LENGTH}s)')
    return track, windows


def duck_curve(windows, duck_db):
    """1 where the music plays freely, lower while a line is spoken, with soft slopes between."""
    speaking = np.zeros(N)
    for a, b in windows:
        speaking[max(0, int((a - 0.12) * SR)):min(N, int((b + 0.2) * SR))] = 1.0
    slope = signal.windows.hann(int(0.4 * SR))
    speaking = signal.oaconvolve(speaking, slope / slope.sum(), mode='same').clip(0, 1)
    duck = 10 ** (duck_db / 20)
    return 1.0 - (1.0 - duck) * speaking


def effects():
    track = np.zeros((N, 2))
    footage_dir = CACHE / 'footage'
    count = {}
    for cue in timeline.get('sfx', []):
        name, at, gain = cue[0], float(cue[1]), float(cue[2])
        if name == 'rec':
            src_name, src, length = cue[3], float(cue[4]), float(cue[5])
            rec = read48(footage_dir / src_name / 'audio.wav')
            if rec.ndim == 1:
                rec = np.stack([rec, rec], axis=1)
            part = rec[int(src * SR):int((src + length) * SR)].copy()
            part = signal.sosfilt(signal.butter(2, 140, 'high', fs=SR, output='sos'), part, axis=0)
            fade = int(0.02 * SR)
            part[:fade] *= np.linspace(0, 1, fade)[:, None]
            part[-fade * 6:] *= np.linspace(1, 0, fade * 6)[:, None]
            sound = part / max(np.abs(part).max(), 1e-6) * 0.5
        elif name == 'file':
            sound = read48(WORK / cue[3])
            if sound.ndim == 1:
                sound = np.stack([sound, sound], axis=1)
        elif name in sfx.EFFECTS:
            k = count.get(name, 0)
            count[name] = k + 1
            if name == 'whoosh':
                sound = sfx.whoosh(0.55, left_to_right=k % 2 == 0)
            elif name == 'pop':
                sound = sfx.pop((81, 84, 86, 88, 91)[k % 5])
            elif name == 'key':
                sound = sfx.key(k)
            else:
                sound = sfx.EFFECTS[name]()
        else:
            print(f'  WARNING: unknown sound effect "{name}"')
            continue
        put(track, at, sound, gain)
    return track


def master(mix, label):
    mix = limit(mix, report=f'{label}, first pass')
    for turn in range(2):
        mix *= 10 ** ((TARGET - lufs(mix)) / 20)
        mix = limit(mix, report=f'{label}, final' if turn else None)
    fade = int(0.02 * SR)
    mix[:fade] *= np.linspace(0, 1, fade)[:, None]
    mix[-int(0.4 * SR):] *= np.linspace(1, 0, int(0.4 * SR))[:, None]
    return mix


def main():
    print('voice')
    vo, windows = voice()
    print('effects')
    fx = effects()
    out = CACHE / 'out'
    out.mkdir(parents=True, exist_ok=True)
    plain = master(vo + fx * 0.55, 'no music')
    sf.write(str(out / 'mix-nomusic.wav'), plain.astype(np.float32), SR, subtype='PCM_24')
    own = bool(MUSIC) and bool(MUSIC.get('file'))
    bgm_path = CACHE / 'audio' / ('music-file.wav' if own else 'bgm.wav')
    if own and not bgm_path.exists():
        raise SystemExit('timeline music.file is not converted yet: run this through "dv mix"')
    if MUSIC is not False and bgm_path.exists():
        print(f'music: {MUSIC["file"] if own else "generated track"}')
        bgm = read48(bgm_path)
        if len(bgm) < N - SR:
            print(f'  WARNING: the music stops at {len(bgm) / SR:.1f}s, the video runs {LENGTH:.1f}s')
        if bgm.ndim == 1:
            bgm = np.stack([bgm, bgm], axis=1)
        bgm = np.pad(bgm, ((0, max(0, N - len(bgm))), (0, 0)))[:N]
        gain = 10 ** (float(MUSIC.get('gain_db', -8)) / 20)
        duck = duck_curve(windows, float(MUSIC.get('duck_db', -10)))
        mix = master(vo + bgm * (gain * duck)[:, None] + fx * 0.55, 'with music')
        print(f'  voice alone {lufs(vo):.1f} LUFS · music under voice {lufs(bgm * gain * 10 ** (MUSIC.get("duck_db", -10) / 20)):.1f} · music free {lufs(bgm * gain):.1f}')
    else:
        print('  no music (timeline "music": false, or run dv music)')
        mix = plain
    sf.write(str(out / 'mix.wav'), mix.astype(np.float32), SR, subtype='PCM_24')
    print(f'mix.wav {len(mix) / SR:.2f}s  loudness {lufs(mix):.1f} LUFS  peak {db(np.abs(mix).max()):.1f} dB')


main()
