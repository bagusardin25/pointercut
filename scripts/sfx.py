"""Sound building blocks made from scratch with numpy: no samples, nothing to license.

Shared by music.py (the instruments) and mix.py (the sound effects named in timeline.json "sfx").
Effects: whoosh, impact, thud, pop, tick, key (a typed key), sparkle, riser, chime (a soft "verified" two-note), error
(a low two-note "rejected").
"""
import numpy as np
from scipy import signal

SR = 48000
rng = np.random.default_rng(21)


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def tline(seconds):
    return np.arange(int(seconds * SR)) / SR


def pan(mono, where):
    """where: -1 left, 0 middle, 1 right (equal power)."""
    a = (where + 1) * np.pi / 4
    return np.stack([mono * np.cos(a), mono * np.sin(a)], axis=1)


def put(track, at, sound, gain=1.0):
    """Adds sound into track starting at `at` seconds (clipped to the track)."""
    i = int(round(at * SR))
    if i >= len(track) or i + len(sound) <= 0:
        return
    if i < 0:
        sound, i = sound[-i:], 0
    n = min(len(sound), len(track) - i)
    track[i:i + n] += sound[:n] * gain


def lowpass(x, cutoff, order=2):
    return signal.sosfilt(signal.butter(order, cutoff, 'low', fs=SR, output='sos'), x, axis=0)


def highpass(x, cutoff, order=2):
    return signal.sosfilt(signal.butter(order, cutoff, 'high', fs=SR, output='sos'), x, axis=0)


def bandpass(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, hi], 'band', fs=SR, output='sos'), x, axis=0)


def swept(noise, f_from, f_to, q=1.2, curve=1.0):
    """Noise through a band-pass filter whose centre glides from one pitch to another."""
    n = len(noise)
    out = np.empty(n)
    low = band = 0.0
    pos = np.linspace(0, 1, n) ** curve
    freqs = f_from * (f_to / f_from) ** pos
    fs = (2 * np.sin(np.pi * np.minimum(freqs, SR / 6.5) / SR)).tolist()
    damp = 1 / q
    src = noise.tolist()
    for i in range(n):
        f = fs[i]
        low += f * band
        high = src[i] - low - damp * band
        band += f * high
        out[i] = band
    return out


def reverb_ir(seconds=1.8, bright=5000, seed=5):
    r = np.random.default_rng(seed)
    t = tline(seconds)
    ir = r.standard_normal((len(t), 2)) * np.exp(-t / (seconds / 6.2))[:, None]
    ir = lowpass(ir, bright)
    ir[: int(0.004 * SR)] *= 0.0
    return ir / np.sqrt((ir ** 2).sum(axis=0)).max()


IR = reverb_ir()


def reverb(x, wet=1.0):
    out = np.stack([signal.fftconvolve(x[:, c], IR[:, c])[: len(x)] for c in (0, 1)], axis=1)
    return out * wet


def ping_pong(x, delay=0.375, feedback=0.38, taps=5):
    out = np.zeros_like(x)
    d = int(delay * SR)
    mono = x.mean(axis=1)
    for k in range(1, taps + 1):
        g = feedback ** k
        side = 0 if k % 2 else 1
        if k * d < len(x):
            out[k * d:, side] += mono[: len(x) - k * d] * g
    return lowpass(out, 3500)


# ── Instruments (music.py) ──

def kick(power=1.0):
    t = tline(0.42)
    pitch = 46 + 95 * np.exp(-t / 0.028)
    body = np.sin(2 * np.pi * np.cumsum(pitch) / SR) * np.exp(-t / 0.13)
    click = highpass(rng.standard_normal(len(t)), 2500) * np.exp(-t / 0.004) * 0.22
    return np.tanh((body + click) * 1.6) * 0.8 * power


def hat(open_=False):
    t = tline(0.22 if open_ else 0.06)
    n = highpass(rng.standard_normal(len(t)), 7500, 4)
    return n * np.exp(-t / (0.07 if open_ else 0.014)) * 0.3


def clap():
    t = tline(0.32)
    n = bandpass(rng.standard_normal(len(t)), 900, 4200)
    env = np.zeros(len(t))
    for start in (0.0, 0.011, 0.023):
        k = int(start * SR)
        env[k:] = np.maximum(env[k:], np.exp(-(t[: len(t) - k]) / 0.012))
    env = np.maximum(env * 0.7, np.where(t > 0.03, np.exp(-(t - 0.03) / 0.085), 0))
    return n * env * 0.5


def pluck(midi, seconds=0.5, bright=1.0, harmonics=10):
    """A plucked string: every overtone fades faster than the one below it."""
    f = hz(midi)
    t = tline(seconds)
    out = np.zeros(len(t))
    for k in range(1, harmonics + 1):
        if f * k > SR * 0.45:
            break
        out += np.sin(2 * np.pi * f * k * t + k) * np.exp(-t * (5.5 + 2.1 * k * k / bright)) / k
    return out * np.minimum(1, t / 0.003) * 0.5


def bell(midi, seconds=1.4):
    """A soft kalimba-like bell."""
    f = hz(midi)
    t = tline(seconds)
    out = (np.sin(2 * np.pi * f * t) * np.exp(-t / 0.42)
           + 0.32 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t / 0.09)
           + 0.14 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t / 0.035)
           + 0.2 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / 0.22))
    return out * np.minimum(1, t / 0.002) * 0.4


def bass(midi, seconds):
    f = hz(midi)
    t = tline(seconds)
    saw = sum(np.sin(2 * np.pi * f * k * t) / k for k in range(1, 7))
    env = np.minimum(1, t / 0.006) * np.exp(-t / (seconds * 0.9)) * np.minimum(1, (seconds - t) / 0.02)
    return np.tanh((np.sin(2 * np.pi * f * t) * 0.9 + saw * 0.35) * env * 1.5) * 0.5


def pad(notes, seconds, warmth=1.0):
    """Five slightly detuned saw waves per note, left and right not quite alike, softened."""
    t = tline(seconds)
    out = np.zeros((len(t), 2))
    for midi in notes:
        f = hz(midi)
        for cents, side in ((-9, -0.8), (0, 0.0), (8, 0.8), (-4, 0.5), (5, -0.5)):
            ff = f * 2 ** (cents / 1200)
            saw = 2 * ((ff * t + rng.uniform(0, 1)) % 1) - 1
            out += pan(saw, side)
    out = lowpass(out / (len(notes) * 5), 1400 * warmth + 300, 2)
    return out


# ── Sound effects (mix.py) ──

def whoosh(seconds=0.5, low=250, high=5200, left_to_right=True):
    n = int(seconds * SR)
    up = swept(rng.standard_normal(n), low, high, q=1.4, curve=0.8)
    pos = np.linspace(0, 1, n)
    env = np.sin(np.pi * pos) ** 2.2
    where = (pos * 2 - 1) * (0.7 if left_to_right else -0.7)
    a = (where + 1) * np.pi / 4
    out = np.stack([up * env * np.cos(a), up * env * np.sin(a)], axis=1)
    return out / (np.abs(out).max() + 1e-9) * 0.5


def impact(size=1.0):
    """A deep hit with a short bright edge and a room around it."""
    t = tline(1.6)
    pitch = 34 + 70 * np.exp(-t / 0.07)
    sub = np.tanh(np.sin(2 * np.pi * np.cumsum(pitch) / SR) * np.exp(-t / 0.33) * 1.8)
    thump = lowpass(rng.standard_normal(len(t)), 420) * np.exp(-t / 0.09) * 0.9
    edge = highpass(rng.standard_normal(len(t)), 3000) * np.exp(-t / 0.02) * 0.25
    crash = bandpass(rng.standard_normal(len(t)), 2500, 9000) * np.exp(-t / 0.35) * 0.12
    dry = pan(sub * 0.9 + thump + edge + crash, 0)
    out = dry + reverb(dry * 0.35)
    return out / np.abs(out).max() * 0.85 * size


def thud():
    """A short low knock, for words or cards that land."""
    t = tline(0.3)
    pitch = 52 + 60 * np.exp(-t / 0.03)
    body = np.sin(2 * np.pi * np.cumsum(pitch) / SR) * np.exp(-t / 0.07)
    edge = highpass(rng.standard_normal(len(t)), 2000) * np.exp(-t / 0.006) * 0.2
    return pan(np.tanh((body + edge) * 1.5) * 0.6, 0)


def pop(midi=81):
    """A tiny rising blip, for a card or a number popping in."""
    t = tline(0.09)
    f = hz(midi) * (1 + 0.5 * np.minimum(1, t / 0.05))
    out = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.028) * np.minimum(1, t / 0.002)
    return pan(out * 0.3, 0)


def tick():
    """A small click, for a cursor press or a typed key."""
    t = tline(0.03)
    return pan(np.sin(2 * np.pi * 2600 * t) * np.exp(-t / 0.006) * 0.2, 0)


def key(n=0):
    """A soft typed key: a short felt knock. n varies pitch, place and strength a little, so a typed line does not rattle."""
    t = tline(0.07)
    f = 190 + 46 * np.sin(n * 2.4)
    body = np.sin(2 * np.pi * f * t) * np.exp(-t / 0.011)
    edge = bandpass(np.random.default_rng(100 + n % 9).standard_normal(len(t)), 1400, 4200) * np.exp(-t / 0.005) * 0.55
    return pan((body * 0.6 + edge) * np.minimum(1, t / 0.001) * (0.30 + 0.07 * np.sin(n * 1.7)), 0.15 * np.sin(n * 1.3))


def sparkle(root=77):
    """Four quick bells going up: a reward."""
    out = np.zeros((int(1.6 * SR), 2))
    for i, step in enumerate((0, 4, 7, 12)):
        put(out, i * 0.055, pan(bell(root + step, 1.0), (-0.4, 0.4, -0.2, 0.2)[i]), 0.5)
    return out + reverb(out * 0.4)


def chime():
    """Two soft bells a fifth apart: verified, passed, done."""
    out = np.zeros((int(1.4 * SR), 2))
    put(out, 0.0, pan(bell(79, 1.2), -0.2), 0.55)
    put(out, 0.09, pan(bell(86, 1.2), 0.2), 0.45)
    return out + reverb(out * 0.35)


def error():
    """A low falling two-note: rejected, blocked, failed. Muted, not a buzzer."""
    out = np.zeros((int(0.9 * SR), 2))
    put(out, 0.0, pan(pluck(57, 0.5, bright=0.6), 0), 0.8)
    put(out, 0.12, pan(pluck(52, 0.6, bright=0.6), 0), 0.8)
    return lowpass(out + reverb(out * 0.25), 2500)


def riser(seconds=1.2, low=300, high=9000):
    """Noise and tone rising into a cut."""
    n = int(seconds * SR)
    pos = np.linspace(0, 1, n)
    noise = swept(rng.standard_normal(n), low, high, q=1.6, curve=1.6) * pos ** 2.4
    tone = np.sin(2 * np.pi * np.cumsum(hz(53) * 2 ** (pos * 2)) / SR) * pos ** 3 * 0.12
    out = pan(noise, 0) * 0.5
    out[:, 0] += tone
    out[:, 1] += tone
    return out / np.abs(out).max() * 0.5


EFFECTS = {
    'whoosh': whoosh, 'impact': impact, 'thud': thud, 'pop': pop, 'tick': tick, 'key': key,
    'sparkle': sparkle, 'chime': chime, 'error': error, 'riser': riser,
}
