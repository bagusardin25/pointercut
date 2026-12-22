"""Loudness (ITU-R BS.1770 / EBU R128) and a look-ahead peak limiter, for 48 kHz stereo float arrays."""
import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d, minimum_filter1d, uniform_filter1d

SR = 48000


def db(x):
    return 20 * np.log10(max(float(x), 1e-9))


def k_weighted(x):
    """The two filters of ITU-R BS.1770, for 48 kHz."""
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585], x, axis=0)
    return signal.lfilter([1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621], y, axis=0)


def lufs(x):
    """Integrated loudness with the standard's two gates. x: (n, 2) or (n,)."""
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    y = k_weighted(x)
    block, hop = int(0.4 * SR), int(0.1 * SR)
    if len(y) <= block:
        return -70.0
    sq = np.cumsum(np.concatenate([np.zeros((1, y.shape[1])), y ** 2]), axis=0)
    starts = np.arange(0, len(y) - block, hop)
    power = ((sq[starts + block] - sq[starts]) / block).sum(axis=1)
    loud = -0.691 + 10 * np.log10(power + 1e-12)
    kept = power[loud > -70]
    if not len(kept):
        return -70.0
    gate = -0.691 + 10 * np.log10(kept.mean()) - 10
    return float(-0.691 + 10 * np.log10(power[loud > gate].mean()))


def limit(x, ceiling_db=-1.2, report=None):
    """Turns the loudest instants down, a few milliseconds ahead of time, and nothing else."""
    ceiling = 10 ** (ceiling_db / 20)
    peak = np.abs(x).max(axis=1)
    ahead = int(0.005 * SR)
    held = maximum_filter1d(peak, size=2 * ahead + 1)
    gain = np.minimum(1.0, ceiling / np.maximum(held, 1e-9))
    # Recover gently: hold the deepest cut of the last 80 ms, smooth it, and never let the result
    # rise above what the ceiling needs right now.
    R = int(0.08 * SR) | 1
    past_min = minimum_filter1d(gain, size=R, origin=(R - 1) // 2)
    out = np.minimum(uniform_filter1d(past_min, size=R // 2), gain)
    if report:
        print(f'  limiter ({report}): active {100 * (out < 0.94).mean():.1f}% of the time, deepest cut {db(out.min()):.1f} dB')
    return x * out[:, None]
