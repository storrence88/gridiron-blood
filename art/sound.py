"""Makes every sound in the game from arithmetic: the crowd, the hits and the music. No recordings.

    pip install numpy scipy      (and ffmpeg, for the mp3 files)
    python art/sound.py          writes art/out/sound/*.mp3
    python art/sound.py hit      only the ones whose names start with "hit"

The crowd is hundreds of synthetic voices. A voice is a buzz with some breath in it, shaped by the
resonances of a mouth saying a vowel. The band is built from brass, strings and drums made the same
way, and it plays the tunes at the bottom of this file, which were written for this game.
"""
import subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

R = 44100
OUT = Path(__file__).parent / "out" / "sound"
rng = np.random.default_rng(7)

# --- small tools ---------------------------------------------------------------------------------

def secs(t): return int(t * R)
def times(t): return np.arange(secs(t)) / R
def noise(t): return rng.standard_normal(secs(t))
def band(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], "bandpass", fs=R, output="sos"), x)
def low(x, f, order=2): return sosfilt(butter(order, f, "lowpass", fs=R, output="sos"), x)
def high(x, f, order=2): return sosfilt(butter(order, f, "highpass", fs=R, output="sos"), x)
def fall(t, half): return np.exp(-times(t) * 0.693 / half)
def shape(t, rise, hold, drop):
    """An envelope: up over `rise`, level for `hold`, then away over about `drop`."""
    u = times(t); return np.minimum(1, u / max(rise, 1e-4)) * np.where(u < rise + hold, 1, np.exp(-(u - rise - hold) * 3 / drop))
def ring(x, f, wide):
    """One resonance, `wide` hertz across."""
    r = np.exp(-np.pi * wide / R); return lfilter([1 - r], [1, -2 * r * np.cos(2 * np.pi * f / R), r * r], x)
def buzz(freq, bright=1.0):
    """A pulse train that follows `freq`, one value per sample."""
    p = np.cumsum(freq) / R; q = p % 1.0; d = np.maximum(freq / R, 1e-6)
    s = 2 * q - 1; a = q < d; s[a] -= (2 * q[a] / d[a] - (q[a] / d[a]) ** 2 - 1); b = q > 1 - d; u = (q[b] - 1) / d[b]; s[b] -= u * u + 2 * u + 1
    return s
def mix(length, parts):
    """Adds (start second, stereo or mono sound, level, pan) onto one stereo track."""
    out = np.zeros((secs(length), 2))
    for at, x, g, pan in parts:
        i = secs(at); x = x if x.ndim == 2 else np.stack([x * np.sqrt((1 - pan) / 2), x * np.sqrt((1 + pan) / 2)], 1)
        n = min(len(x), len(out) - i)
        if n > 0 and i >= 0: out[i:i + n] += x[:n] * g
    return out
def room(length, half, dark, seed=1):
    """The echo of a place: how long it takes to halve, and how dull it is."""
    g = np.random.default_rng(seed); n = secs(length); e = np.exp(-np.arange(n) / R * 0.693 / half)[:, None]
    x = low(g.standard_normal((n, 2)).T, dark).T * e; return x / np.sqrt((x ** 2).sum(0))
STADIUM, HALL = room(2.6, 0.42, 2600), room(1.6, 0.24, 5200, 2)
def echo(x, ir, wet):
    x = x if x.ndim == 2 else np.stack([x, x], 1) * 0.707
    y = np.stack([fftconvolve(x[:, c], ir[:, c]) for c in (0, 1)], 1); y[:len(x)] += x / max(wet, 1e-3) * 1.0; return y * wet
def looped(x, period, lead=0.0):
    """Folds the tail of a sound back onto its start so it can go around forever."""
    n = secs(period); out = np.zeros((n, 2)); x = x[secs(lead):]
    for i in range(0, len(x), n): p = x[i:i + n]; out[:len(p)] += p
    return out

# --- voices ----------------------------------------------------------------------------------------

VOWELS = {"a": (760, 1220, 2600), "o": (520, 880, 2500), "u": (330, 780, 2300), "e": (560, 1800, 2550), "i": (310, 2250, 3000), "uh": (640, 1180, 2500), "ae": (690, 1680, 2500)}
def voice(t, start, end, vowel, to=None, high_voice=False, breath=0.12, rough=0.02, rise=0.05, hold=None, drop=0.3, push=0.0):
    """Somebody shouting one syllable. Pitch and vowel can slide from one to another."""
    n = secs(t); u = np.linspace(0, 1, n); wob = low(rng.standard_normal(n), 9) * 26 * rough
    f = start * (end / start) ** (u ** 0.8) * (1 + wob + push * np.sin(np.pi * np.minimum(u * 1.6, 1)))
    src = low(buzz(f), 3400, 1) + noise(t) * breath
    k = (1.17 if high_voice else 1.0) * rng.uniform(0.94, 1.07); a, b = VOWELS[vowel], VOWELS[to or vowel]
    def mouth(v): return sum(ring(src, fr * k, w) * g for fr, w, g in zip(v, (90, 120, 190), (1.0, 0.75, 0.42)))
    y = mouth(a) if a == b else mouth(a) * (1 - u) + mouth(b) * u
    y *= shape(t, rise, t * 0.55 if hold is None else hold, drop); return y / (np.sqrt((y ** 2).mean()) + 1e-9) * 0.1
def someone(): h = rng.random() < 0.36; return h, (rng.uniform(215, 390) if h else rng.uniform(115, 235))
def people(length, count, make, spread=0.95, far=True):
    """Many voices scattered around the stands."""
    parts = []
    for _ in range(count):
        at, x = make(); d = rng.uniform(0.25, 1) ** 1.6
        if far: x = low(x, 1500 + 5000 * d, 1)
        parts.append((at, x, d, rng.uniform(-spread, spread)))
    return mix(length, parts)

def murmur(period=11.0):
    def one():
        h, f = someone(); t = rng.uniform(0.12, 0.42); return rng.uniform(0, period + 2), voice(t, f * 0.8, f * rng.uniform(0.62, 0.95), rng.choice(list(VOWELS)), rng.choice(list(VOWELS)), h, drop=0.1)
    x = people(period + 4, 1100, one) + mix(period + 4, [(0, band(noise(period + 4), 180, 900), 0.05, 0)]); return looped(echo(x, STADIUM, 0.5), period, 1)
def roar(period=9.0):
    def one():
        h, f = someone(); t = rng.uniform(0.8, 2.4); v = rng.choice(["a", "ae", "o", "a", "e"])
        return rng.uniform(0, period + 2), voice(t, f * 1.35, f * rng.uniform(1.25, 1.7), v, "a", h, 0.3, 0.035, 0.12, drop=0.6)
    x = people(period + 5, 560, one) + mix(period + 5, whistlers(period + 4, 9) + [(0, band(noise(period + 5), 500, 3800, 1), 0.10, -0.5), (0, band(noise(period + 5), 500, 3800, 1), 0.10, 0.5)])
    return looped(echo(x + claps(period + 5, 900) * 0.6, STADIUM, 0.4), period, 1)
def whistlers(length, count):
    parts = []
    for _ in range(count):
        t = rng.uniform(0.35, 0.8); u = np.linspace(0, 1, secs(t)); f = rng.uniform(1700, 2500) * (1 + 0.35 * np.sin(np.pi * u) * rng.choice([1, -0.4]))
        parts.append((rng.uniform(0, length - 1), np.sin(2 * np.pi * np.cumsum(f) / R) * shape(t, 0.04, t * 0.6, 0.15), 0.035, rng.uniform(-0.9, 0.9)))
    return parts
def clap(): t = 0.06; return band(noise(t), rng.uniform(700, 1100), rng.uniform(1900, 3200)) * fall(t, 0.006)
def claps(length, count): return mix(length, [(rng.uniform(0, length - 0.2), clap(), rng.uniform(0.05, 0.3), rng.uniform(-0.95, 0.95)) for _ in range(count)])
def cheer():
    def one():
        h, f = someone(); t = rng.uniform(0.9, 2.6); return abs(rng.normal(0, 0.16)) + rng.choice([0, 0, 0.8, 1.6]) * rng.random(), voice(t, f * 1.2, f * rng.uniform(1.2, 1.75), rng.choice(["e", "ae", "a", "u"]), "a", h, 0.28, 0.035, 0.06, drop=0.8, push=0.15)
    x = people(5.0, 520, one) + mix(5, whistlers(4.5, 8)) + claps(5, 700) * shape(5, 0.6, 2, 2)[:, None] * 0.7; return echo(x * shape(5, 0.03, 2.4, 2.4)[:, None], STADIUM, 0.4)
def groan():
    def one(): h, f = someone(); t = rng.uniform(1.0, 1.7); return abs(rng.normal(0.05, 0.1)), voice(t, f * 1.12, f * 0.62, "o", "o" if rng.random() < 0.7 else "u", h, 0.16, 0.015, 0.09, drop=0.6)
    return echo(people(2.6, 420, one), STADIUM, 0.4)
def boo():
    def one(): h, f = someone(); t = rng.uniform(1.4, 2.6); return abs(rng.normal(0.1, 0.3)), voice(t, f * 0.9, f * 0.74, "u", "u", h, 0.08, 0.015, 0.14, drop=0.5)
    return echo(people(3.6, 380, one), STADIUM, 0.4)
def ooh():
    def one(): h, f = someone(); t = rng.uniform(0.5, 0.9); return abs(rng.normal(0, 0.05)), voice(t, f * 0.95, f * 1.15, "u", "o", h, 0.2, 0.02, 0.05, drop=0.3, push=0.22)
    return echo(people(1.4, 380, one), STADIUM, 0.42)
def stomp(): t = 0.3; return np.sin(2 * np.pi * np.cumsum(48 + 40 * fall(t, 0.02)) / R) * fall(t, 0.05) + low(noise(t), 500) * fall(t, 0.02) * 0.5
def stomps(at, count=70): return [(at + abs(rng.normal(0, 0.018)), stomp(), rng.uniform(0.02, 0.09), rng.uniform(-0.9, 0.9)) for _ in range(count)]
def chant_defense(beat=0.5):
    """DE-fense, stomp stomp. Two rounds that go around."""
    period = beat * 8; parts = []
    for k in range(3):
        at = k * beat * 4
        for _ in range(170):
            h, f = someone(); late = abs(rng.normal(0, 0.028)); d = rng.uniform(0.3, 1); pan = rng.uniform(-0.9, 0.9)
            parts += [(at + late, voice(0.42, f * 1.3, f * 1.22, "i", "i", h, 0.15, rise=0.02, drop=0.1), d, pan), (at + beat + late, voice(0.34, f * 1.1, f * 0.98, "e", "e", h, 0.15, rise=0.03, drop=0.12), d, pan)]
        parts += [(at + beat * 0.86 + abs(rng.normal(0, 0.02)), high(noise(0.09), 2200) * shape(0.09, 0.02, 0.03, 0.05), 0.012, rng.uniform(-0.8, 0.8)) for _ in range(40)]
        parts += [(at + beat * 1.62 + abs(rng.normal(0, 0.02)), high(noise(0.16), 4200) * shape(0.16, 0.03, 0.06, 0.08), 0.010, rng.uniform(-0.8, 0.8)) for _ in range(40)]
        for q in (2, 3): parts += stomps(at + beat * q)
    return looped(echo(mix(period * 1.5 + 0.6, parts), STADIUM, 0.36), period)
def chant_hey(beat=0.46):
    """A drum pattern with a shout on the last beat, for when the home side is rolling."""
    period = beat * 8; parts = []
    for k in range(2):
        at = k * beat * 4
        for q, g in ((0, 1.0), (0.75, 0.7), (1.5, 1.0), (2.25, 0.7), (2.5, 0.8)): parts += [(at + q * beat, drum(68, 0.5), 0.5 * g, 0)] + stomps(at + q * beat, 30)
        for _ in range(230):
            h, f = someone(); parts.append((at + beat * 3 + abs(rng.normal(0, 0.025)), voice(0.36, f * 1.35, f * 1.1, "e", "i", h, 0.3, 0.03, 0.02, drop=0.15), rng.uniform(0.3, 1), rng.uniform(-0.9, 0.9)))
    return looped(echo(mix(period + 0.6, parts), STADIUM, 0.36), period)

# --- on the field ----------------------------------------------------------------------------------

def crack(t, tones, half, hard):
    """Hard plastic struck once."""
    hit = noise(t) * fall(t, 0.0015) * 3 + noise(t) * fall(t, 0.012) * 0.5
    return sum(ring(hit, f * rng.uniform(0.94, 1.06), w) * g for f, w, g in tones) * 5 + high(hit, 2500) * hard * fall(t, half * 0.3)
PLASTIC = [(420, 90, 1.0), (760, 130, 0.9), (1240, 170, 0.8), (1980, 260, 0.6), (3100, 400, 0.4)]
def thud(t, top, bottom, half): f = bottom + (top - bottom) * fall(t, 0.018); return np.sin(2 * np.pi * np.cumsum(f) / R) * fall(t, half)
def grunt(f=None): f = f or rng.uniform(95, 150); return low(voice(rng.uniform(0.16, 0.3), f * 1.15, f * 0.75, rng.choice(["uh", "o", "a"]), None, False, 0.5, 0.06, 0.012, 0.05, 0.12), 2600)
def turf(t=0.35): return band(noise(t), 250, 2400) * shape(t, 0.02, 0.05, 0.2) * 0.35
def hit(force):
    t = 0.75; x = np.zeros(secs(t)); n = secs(0.25)
    def add(at, y, g): i = secs(at); m = min(len(y), len(x) - i); x[i:i + m] += y[:m] * g
    add(0, crack(0.25, PLASTIC, 0.02, 0.25 * force), 0.55 + 0.35 * force); add(rng.uniform(0.008, 0.02), crack(0.2, PLASTIC, 0.015, 0.2), 0.4 * force)
    add(0, thud(0.4, 150, 52, 0.05 + 0.02 * force), 0.75 + 0.5 * force); add(0.004, low(noise(0.2), 700) * fall(0.2, 0.02), 0.5)
    add(0.02, grunt(), 1.8 + force); add(0.16 + 0.05 * rng.random(), thud(0.3, 95, 45, 0.045), 0.6 * force); add(0.17, turf(), 0.7)
    return echo(np.tanh(x * 1.3), HALL, 0.16)
def clash():
    """Both lines meeting."""
    parts = []
    for _ in range(13): at = abs(rng.normal(0.05, 0.09)); g = rng.uniform(0.25, 0.8); pan = rng.uniform(-0.6, 0.6); parts += [(at, crack(0.25, PLASTIC, 0.02, 0.2), g, pan), (at, thud(0.25, 120, 60, 0.03), g * 0.7, pan)]
    parts += [(rng.uniform(0.02, 0.5), grunt(), rng.uniform(0.8, 1.8), rng.uniform(-0.6, 0.6)) for _ in range(8)] + [(rng.uniform(0.1, 0.6), turf(), 0.4, rng.uniform(-0.5, 0.5)) for _ in range(6)]
    x = mix(1.0, parts); return echo(np.tanh(x), HALL, 0.16)
def struggle(): return echo(mix(0.6, [(rng.uniform(0, 0.25), grunt(), 1.5, rng.uniform(-0.4, 0.4)) for _ in range(2)] + [(rng.uniform(0, 0.3), crack(0.12, PLASTIC, 0.01, 0.1), 0.25, rng.uniform(-0.4, 0.4)) for _ in range(3)] + [(0.05, turf(0.4), 0.6, 0)]), HALL, 0.14)
def whistle(t, blows=1):
    parts = []
    for k in range(blows):
        u = times(t); f = 2860 * (1 + 0.012 * np.sin(2 * np.pi * 38 * u) + 0.02 * np.minimum(1, u / 0.03) - 0.02); trill = 0.62 + 0.38 * np.sin(2 * np.pi * 38 * u + 1)
        p = 2 * np.pi * np.cumsum(f) / R; y = (np.sin(p) + 0.45 * np.sin(p * 1.118 + 0.4) + 0.16 * np.sin(2 * p)) * trill + band(noise(t), 2300, 5200) * 0.35
        parts.append((k * (t + 0.09), y * shape(t, 0.012, t - 0.07, 0.05), 0.35, 0.1))
    return echo(mix(blows * (t + 0.09) + 0.1, parts), STADIUM, 0.2)
def snap(): return echo(mix(0.3, [(0, band(noise(0.1), 500, 2600) * fall(0.1, 0.008), 1.4, 0), (0, thud(0.12, 240, 120, 0.02), 0.5, 0)]), HALL, 0.1)
def catch(): return echo(mix(0.4, [(0, band(noise(0.12), 350, 2000) * fall(0.12, 0.011), 1.9, 0), (0, thud(0.15, 210, 95, 0.025), 0.9, 0), (0.035, band(noise(0.1), 600, 3000) * fall(0.1, 0.01), 0.7, 0)]), HALL, 0.12)
def throw(): t = 0.38; u = np.linspace(0, 1, secs(t)); w = noise(t) * np.sin(np.pi * u) ** 2; return echo(mix(0.5, [(0, low(ring(w, 900, 500) * (1 - u) + ring(w, 2100, 900) * u, 5000), 2.4, 0), (0.02, grunt(120), 0.9, 0)]), HALL, 0.1)
def kick(): return echo(mix(0.6, [(0, thud(0.4, 230, 58, 0.055), 1.7, 0), (0, band(noise(0.1), 300, 1700) * fall(0.1, 0.01), 1.8, 0), (0.01, crack(0.1, PLASTIC[:3], 0.01, 0.1), 0.3, 0)]), STADIUM, 0.22)
def handoff(): return echo(mix(0.3, [(0, band(noise(0.16), 300, 1500) * shape(0.16, 0.01, 0.02, 0.09), 1.0, 0), (0.02, thud(0.1, 130, 80, 0.02), 0.5, 0)]), HALL, 0.08)
def juke(): return echo(mix(0.45, [(0, turf(0.3), 2.2, 0), (0.0, thud(0.12, 120, 65, 0.02), 0.6, 0), (0.17, turf(0.2), 1.5, 0)]), HALL, 0.08)
def step(): t = 0.13; return mix(t, [(0, thud(t, 105, 58, 0.018), 0.7, 0), (0, band(noise(t), 300, 1900) * shape(t, 0.006, 0.01, 0.06), 0.45, 0)])
def shout(kind):
    """The quarterback at the line."""
    f = 165; h = band(noise(0.07), 600, 3000) * shape(0.07, 0.02, 0.03, 0.03) * 0.12; tee = high(noise(0.03), 3000) * fall(0.03, 0.006) * 0.12; ess = high(noise(0.12), 4500) * shape(0.12, 0.03, 0.05, 0.04) * 0.05
    if kind == "hut": parts = [(0, h, 1, 0), (0.05, voice(0.2, f * 1.35, f * 1.05, "uh", None, False, 0.25, 0.04, 0.012, 0.1, 0.06), 1.3, 0), (0.23, tee, 1, 0)]
    else: parts = [(0, ess, 1, 0), (0.1, voice(0.24, f * 1.05, f * 1.12, "e", None, False, 0.2, 0.03, 0.02, 0.14, 0.08), 1.1, 0), (0.34, tee, 1, 0)]
    return echo(mix(0.6, parts), STADIUM, 0.2)
def rain(period=7.0):
    t = period + 2; x = mix(t, [(0, high(noise(t), 1400, 1), 0.10, -0.8), (0, high(noise(t), 1400, 1), 0.10, 0.8), (0, band(noise(t), 200, 900), 0.10, 0)])
    drops = mix(t, [(rng.uniform(0, t - 0.1), np.sin(2 * np.pi * rng.uniform(1500, 5200) * times(0.02)) * fall(0.02, 0.003), rng.uniform(0.02, 0.16), rng.uniform(-1, 1)) for _ in range(2600)]); return looped(x + drops, period)
def wind(period=11.0):
    n = secs(period); u = np.arange(n) / n; out = []
    for s in (0, 1):
        g = 0.55 + 0.3 * np.sin(2 * np.pi * (u * 2 + s * 0.2)) + 0.15 * np.sin(2 * np.pi * (u * 5 + 0.3 + s * 0.3)); w = np.fft.irfft(np.fft.rfft(rng.standard_normal(n)) * np.interp(np.fft.rfftfreq(n, 1 / R), [0, 90, 260, 520, 1100, 22050], [0, 0.4, 1, 0.5, 0.05, 0]), n)
        out.append(w * g)
    return np.stack(out, 1)

# --- the band --------------------------------------------------------------------------------------

NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
def pitch(name): return 440 * 2 ** ((NAMES[name[0]] + {"b": -1, "#": 1}.get(name[1], 0) + 12 * int(name[-1]) - 57) / 12)
def horn(f, t, loud=1.0, low_one=False):
    """A few brass players on one note. The louder they are, the brighter it gets."""
    n = secs(t + 0.12); u = np.arange(n) / R; env = np.minimum(1, u / 0.035) * (0.82 + 0.18 * np.exp(-u * 7)) * np.where(u < t - 0.03, 1, np.exp(-(u - t + 0.03) * 26)); y = 0
    for d in (-0.0035, 0.0005, 0.004):
        scoop = 1 - 0.03 * np.exp(-u * 45); vib = 1 + 0.0045 * np.sin(2 * np.pi * rng.uniform(4.8, 5.6) * u + rng.uniform(0, 6)) * np.clip((u - 0.25) * 3, 0, 1); y = y + buzz(f * (1 + d) * scoop * vib)
    dull, bright = low(y, min(2.2 * f + 250, 5000)), low(y, min((7 if low_one else 5.5) * f * loud + 700, 11000)); k = np.clip(env * loud, 0, 1) ** 1.6
    return (dull * (1 - k) + bright * k) * env * loud * 0.16 + band(noise(len(y) / R + 0.001)[:n], 800, 3000) * np.exp(-u * 60) * 0.02
def strings(f, t):
    n = secs(t + 0.35); u = np.arange(n) / R; env = np.minimum(1, u / 0.12) * np.where(u < t, 1, np.exp(-(u - t) * 9)); y = sum(buzz(f * (1 + d) * (1 + 0.004 * np.sin(2 * np.pi * r * u + r * 9))) for d, r in ((-0.006, 5.1), (-0.002, 5.7), (0.003, 4.7), (0.007, 5.3)))
    return ring(low(high(y, 180), 3600), 1100, 900) * env * 0.35 + low(y, 2200) * env * 0.035
def drum(f=62, half=0.13): t = 0.7; return thud(t, f * 2.3, f, half) + low(noise(t), 1800) * fall(t, 0.006) * 0.5
def snare(loud=1.0): t = 0.24; return (band(noise(t), 900, 7800) * fall(t, 0.028) * 0.55 + thud(t, 330, 190, 0.025) * 0.6 + noise(t) * fall(t, 0.002) * 0.5) * loud
def tenor(f): t = 0.35; return thud(t, f * 1.35, f, 0.06) * 0.8 + band(noise(t), 1000, 5000) * fall(t, 0.004) * 0.6
def cymbal(t=1.8): return high(sum(np.sign(np.sin(2 * np.pi * f * times(t))) for f in (317, 463, 581, 739, 1021, 1307)) * 0.12 + noise(t) * 0.6, 4200) * shape(t, 0.003, 0.02, t * 0.75) * 0.35

def score(text):
    """Reads a tune: notes like G4:1.5 with lengths in beats, - for a rest, + between notes of a chord."""
    out, at = [], 0.0
    for w in text.replace("|", " ").split(): name, d = w.split(":"); d = float(d); out += [(at, n, d) for n in name.split("+") if n != "-"]; at += d
    return out, at
class Band:
    def __init__(self, bpm): self.b = 60 / bpm; self.parts = []; self.end = 0
    def play(self, text, at, how, level=1.0, pan=0.0, up=0, short=0.92, **k):
        notes, length = score(text); self.end = max(self.end, at + length)
        for s, n, d in notes: self.parts.append(((at + s) * self.b, how(pitch(n) * 2 ** (up / 12), d * self.b * short, **k), level, pan))
        return at + length
    def beat(self, text, at, make, level=1.0, pan=0.0, step=0.25):
        """A drum line: X loud, x soft, . nothing, one letter a sixteenth."""
        for i, c in enumerate(text.replace(" ", "").replace("|", "")):
            if c in "Xx": self.parts.append(((at + i * step) * self.b + abs(rng.normal(0, 0.003)), make(), level * (1 if c == "X" else 0.45), pan)); self.end = max(self.end, at + (i + 1) * step)
    def roll(self, at, beats, level=0.6):
        n = int(beats * 8)
        for i in range(n): self.parts.append(((at + i / 8) * self.b, snare(), level * (0.25 + 0.75 * i / n), 0.15))
    def done(self, tail=1.6, loop=False, wet=0.2):
        x = echo(mix(self.end * self.b + 0.2, self.parts), HALL, wet) if not loop else echo(mix(self.end * self.b + 1.2, self.parts), HALL, wet)
        return looped(x, self.end * self.b) if loop else x[:secs(self.end * self.b + tail)]

def tuba(f, t, loud=1.0): return horn(f, t, loud, True)
CADENCE = ("X..xX.xxX..xX.X.", "X..xX.xxXxxxX.X.", "X.xxX..xX.xxXxXx", "Xxx.Xxx.X.X.Xxxx")
def drumline(b, at, bars, busy=True, kick_="X.....X.X......."):
    for k in range(bars):
        b.beat(CADENCE[(k * 3 + k // 4) % 4], at + k * 4, snare, 0.34, 0.2); b.beat(kick_, at + k * 4, drum, 0.62)
        if busy and k % 2: b.beat("........X.x.X.xx", at + k * 4, lambda: tenor(rng.choice([150, 185, 230])), 0.32, -0.3)
        if k % 4 == 0: b.parts.append(((at + k * 4) * b.b, cymbal(), 0.4, -0.2))

THEME = "G4:1.5 A4:.5 Bb4:1 D5:1 | Eb5:2 D5:.5 C5:.5 Bb4:1 | C5:1.5 D5:.5 C5:1 A4:1 | Bb4:1 G4:2 -:1 | C5:1.5 D5:.5 Eb5:1 G5:1 | F5:1 D5:1 Bb4:2 | Eb5:1 D5:.5 C5:.5 F5:1 Eb5:.5 C5:.5 | D5:3 -:1"
UNDER = "D4:1.5 F4:.5 G4:1 G4:1 | G4:2 Bb4:.5 A4:.5 G4:1 | A4:1.5 Bb4:.5 A4:1 F4:1 | D4:1 D4:2 -:1 | G4:1.5 Bb4:.5 C5:1 Eb5:1 | D5:1 Bb4:1 G4:2 | G4:1 Bb4:.5 G4:.5 A4:1 C5:.5 A4:.5 | F#4:3 -:1"
BASS = "G2:1 -:.5 G2:.5 G2:1 D2:1 | Eb2:1 -:.5 Eb2:.5 Eb2:1 G2:1 | F2:1 -:.5 F2:.5 F2:1 C3:1 | G2:1 -:.5 G2:.5 G2:1 Bb2:1 | C3:1 -:.5 C3:.5 C3:1 G2:1 | G2:1 -:.5 G2:.5 G2:1 D2:1 | Eb2:2 F2:2 | D2:1 D2:.5 D2:.5 D2:1 F#2:1"
PADS = "G3+Bb3+D4:4 | G3+Bb3+Eb4:4 | A3+C4+F4:4 | G3+Bb3+D4:4 | G3+C4+Eb4:4 | G3+Bb3+D4:4 | G3+Bb3+Eb4:2 A3+C4+F4:2 | A3+D4+F#4:4"
ANSWER = "F5:1 D5:.5 F5:.5 Bb5:2 | A5:1 F5:.5 G5:.5 A5:1 C5:1 | Bb5:1.5 A5:.5 G5:1 D5:1 | Eb5:1 G5:1 F5:1 Eb5:1 | D5:.5 Eb5:.5 F5:1 Bb4:1 D5:1 | C5:1.5 D5:.5 C5:1 A4:1 | G4:1 Bb4:1 A4:1 C5:1 | D5:2 D5:.5 D5:.5 D5:1"
ANSWER_BASS = "Bb2:1 F2:1 Bb2:1 D3:1 | F2:1 C3:1 F2:1 A2:1 | G2:1 D3:1 G2:1 Bb2:1 | Eb2:1 Bb2:1 Eb2:1 G2:1 | Bb2:1 F2:1 Bb2:1 D3:1 | F2:1 C3:1 F2:1 A2:1 | Eb2:2 F2:2 | D2:2 D2:.5 D2:.5 D2:1"
ANSWER_PADS = "Bb3+D4+F4:4 | A3+C4+F4:4 | G3+Bb3+D4:4 | G3+Bb3+Eb4:4 | Bb3+D4+F4:4 | A3+C4+F4:4 | G3+Bb3+Eb4:2 A3+C4+F4:2 | A3+D4+F#4:4"
def theme():
    b = Band(112); drumline(b, 0, 4, True); b.play("G2:3 -:1 | G2:3 -:1 | Eb2:3 -:1 | D2:2 D2:1 F#2:1", 0, tuba, 0.75, 0.2); b.roll(14, 2)
    for at, tune, under, bass, pads, big in ((16, THEME, None, BASS, PADS, 0), (48, THEME, UNDER, BASS, PADS, 1), (80, ANSWER, None, ANSWER_BASS, ANSWER_PADS, 1), (112, THEME, UNDER, BASS, PADS, 1)):
        b.play(tune, at, horn, 0.95 if big else 0.8, -0.25, loud=1.0 if big else 0.72); b.play(bass, at, tuba, 0.8, 0.25); b.play(pads, at, strings, 0.5 if big else 0.34, 0.1, short=0.98); drumline(b, at, 8, bool(big)); b.roll(at + 30, 2)
        if under: b.play(under, at, horn, 0.55, 0.35, loud=0.8)
        if big and at != 48: b.play(tune, at, strings, 0.32, -0.1, up=12)
    return b.done(loop=True)
def touchdown():
    """The home side's song."""
    b = Band(138); b.roll(0, 1.0, 0.8)
    tune = "F4:.5 Bb4:.5 D5:.5 F5:1 D5:.5 F5:1 | G5:1 Eb5:.5 G5:1.5 F5:1 | D5:.5 Eb5:.5 D5:.5 C5:1 Bb4:.5 C5:1 | D5:1.5 C5:.5 F4:1 -:1 | F4:.5 Bb4:.5 D5:.5 F5:1 D5:.5 F5:1 | G5:1 A5:.5 Bb5:1.5 G5:1 | F5:1 D5:.5 Eb5:.5 C5:1 A4:1 | Bb4:1 F5:.5 F5:.5 Bb5:2"
    third = "D4:.5 F4:.5 Bb4:.5 D5:1 Bb4:.5 D5:1 | Eb5:1 Bb4:.5 Eb5:1.5 D5:1 | Bb4:.5 C5:.5 Bb4:.5 A4:1 G4:.5 A4:1 | Bb4:1.5 A4:.5 C4:1 -:1 | D4:.5 F4:.5 Bb4:.5 D5:1 Bb4:.5 D5:1 | Eb5:1 F5:.5 G5:1.5 Eb5:1 | D5:1 Bb4:.5 C5:.5 A4:1 F4:1 | D4:1 A4:.5 A4:.5 D5:2"
    bass = "Bb2:1 F2:1 Bb2:1 F2:1 | Eb2:1 Bb2:1 Eb2:1 E2:1 | F2:1 C3:1 F2:1 C3:1 | Bb2:1 F2:1 F2:1 F2:1 | Bb2:1 F2:1 Bb2:1 D3:1 | Eb3:1 D3:1 C3:1 E2:1 | F2:1 C3:1 F2:1 A2:1 | Bb2:1 F2:.5 F2:.5 Bb2:2"
    b.play(tune, 1, horn, 1.0, -0.25, loud=1.05); b.play(third, 1, horn, 0.65, 0.3, loud=0.95); b.play(bass, 1, tuba, 0.85, 0.15); drumline(b, 1, 8, True, "X...X...X...X..."); b.parts.append((31 * b.b, cymbal(2.4), 0.6, 0)); return b.done(1.8)
def lick(text, bpm, low_=None, beat=None, loud=1.0):
    b = Band(bpm); b.play(text, 0, horn, 0.95, -0.15, loud=loud)
    if low_: b.play(low_, 0, tuba, 0.75, 0.2)
    if beat: b.beat(beat, 0, snare, 0.35, 0.15); b.beat("X...X...X...X...", 0, drum, 0.5)
    return b.done(1.4)
def cadence():
    """The drumline alone, for breaks between quarters."""
    b = Band(120); drumline(b, 0, 8, True, "X..X..X.X..X..X."); b.beat("X.xxX.xxX.xxXxXx", 28, lambda: tenor(rng.choice([150, 185, 230, 280])), 0.45, -0.2); b.beat("X", 32, drum, 0.8); b.beat("X", 32, snare, 0.5); b.parts.append((32 * b.b, cymbal(), 0.6, 0)); return b.done(1.5)
def won():
    b = Band(116); b.roll(0, 2, 0.8); b.play(ANSWER, 2, horn, 0.95, -0.25, loud=1.0); b.play(ANSWER_BASS.rsplit("|", 1)[0] + "| Bb2:2 F2:1 Bb2:1", 2, tuba, 0.8, 0.2); b.play(ANSWER_PADS, 2, strings, 0.5); drumline(b, 2, 8, True, "X...X...X...X..."); b.play("Bb4+D5+F5+Bb5:4", 34, horn, 0.6, 0, loud=1.1); b.play("Bb1+Bb2:4", 34, tuba, 0.7); b.parts.append((34 * b.b, cymbal(2.6), 0.7, 0)); return b.done(2)
def lost():
    b = Band(84); b.play("Bb4:1.5 A4:.5 G4:1 D4:1 | Eb4:1.5 F4:.5 D4:2 | C4:1 D4:1 A3:1 C4:1 | G3:4", 0, horn, 0.8, -0.1, loud=0.55); b.play("G3+Bb3+D4:4 | G3+Bb3+Eb4:2 G3+Bb3+D4:2 | G3+C4+Eb4:2 F#3+A3+D4:2 | G3+Bb3+D4:4", 0, strings, 0.5); b.play("G2:4 | Eb2:2 G2:2 | C2:2 D2:2 | G2:4", 0, tuba, 0.5, 0.1, loud=0.6); return b.done(1.6)

# --- everything, by name: how to make it, how loud, whether it repeats, and its bit rate --------------

SOUNDS = {
    "crowd_murmur": (murmur, -25, True, 96), "crowd_roar": (roar, -19, True, 112), "crowd_cheer": (cheer, -17, False, 96), "crowd_groan": (groan, -19, False, 80), "crowd_boo": (boo, -20, False, 80), "crowd_ooh": (ooh, -19, False, 80),
    "chant_defense": (chant_defense, -20, True, 96), "chant_hey": (chant_hey, -20, True, 96),
    "hit_1": (lambda: hit(0.35), -19, False, 96), "hit_2": (lambda: hit(0.45), -19, False, 96), "hit_3": (lambda: hit(0.9), -16, False, 96), "hit_4": (lambda: hit(1.0), -16, False, 96),
    "clash_1": (clash, -18, False, 96), "clash_2": (clash, -18, False, 96), "struggle_1": (struggle, -22, False, 80), "struggle_2": (struggle, -22, False, 80),
    "whistle_short": (lambda: whistle(0.38), -21, False, 80), "whistle_long": (lambda: whistle(0.8), -20, False, 80), "whistle_flag": (lambda: whistle(0.17, 3), -21, False, 80),
    "snap": (snap, -22, False, 80), "catch": (catch, -19, False, 80), "throw": (throw, -24, False, 80), "kick": (kick, -17, False, 80), "handoff": (handoff, -26, False, 64), "juke": (juke, -23, False, 64), "step_1": (step, -26, False, 64), "step_2": (step, -26, False, 64),
    "shout_set": (lambda: shout("set"), -22, False, 80), "shout_hut": (lambda: shout("hut"), -20, False, 80), "rain": (rain, -27, True, 80), "wind": (wind, -28, True, 64),
    "music_theme": (theme, -18, True, 128), "music_touchdown": (touchdown, -17, False, 128), "music_cadence": (cadence, -19, False, 112), "music_won": (won, -17, False, 128), "music_lost": (lost, -20, False, 112),
    "music_big": (lambda: lick("Bb4:.5 D5:.5 F5:.5 D5:.5 G5:.5 F5:1.5", 140, "Bb2:1 F2:1 Eb3:.5 Bb2:1.5", "X.xxX.xxX.xxX..."), -18, False, 112),
    "music_away": (lambda: lick("D4:.75 C4:.25 Bb3:1 Eb4:1 D4:2", 96, "G2:2 C2:1 G1:2", None, 0.7), -21, False, 96),
    "music_huddle_1": (lambda: lick("G4:.5 A4:.5 Bb4:1 D5:.5 Eb5:.5 D5:1.5", 124, "G2:1 D2:1 Eb2:1 D2:1.5", "x.xxX.xxx.xxX.X.", 0.85), -20, False, 96),
    "music_huddle_2": (lambda: lick("D5:.5 -:.5 D5:.5 C5:.5 Bb4:.5 C5:.5 D5:1.5", 128, "Bb2:1 A2:1 G2:1 F2:1.5", "X.X.x.xxX.X.x.xx", 0.85), -20, False, 96),
    "music_huddle_3": (lambda: lick("F4:.5 F4:.5 Bb4:.5 F4:.5 C5:.5 F4:.5 D5:2", 132, "Bb2:1 Eb2:1 F2:1 Bb2:2", "X.xxX.xxX.xxXxXx", 0.85), -20, False, 96),
    "music_third": (lambda: (lambda b: (drumline(b, 0, 2, True, "X.X.X.X.X.X.X.X."), b.play("G2:.5 -:.5 G2:.5 -:.5 Bb2:.5 -:.5 A2:1 | G2:.5 -:.5 G2:.5 -:.5 F2:.5 -:.5 F#2:1", 0, tuba, 0.8), b.done(1.2))[-1])(Band(126)), -20, False, 96),
}

def loudness(x):
    """Mean level of the loudest stretches, in decibels."""
    w = secs(0.2); m = high(low(x.mean(1), 9000), 90) ** 2; n = max(1, len(m) // w); p = np.sort([m[i * w:(i + 1) * w].mean() for i in range(n)])[-max(1, n // 2):].mean(); return 10 * np.log10(p + 1e-12)

def write(name):
    global rng
    rng = np.random.default_rng(sum(ord(c) * 31 ** i for i, c in enumerate(name)) % 2 ** 32)
    make, level, loop, rate = SOUNDS[name]; x = make(); x = x * 10 ** ((level - loudness(x)) / 20); x = np.where(np.abs(x) > 0.7, np.sign(x) * (0.7 + 0.28 * np.tanh((np.abs(x) - 0.7) / 0.28)), x)
    if not loop:
        # Cut the echo where nobody could hear it any more.
        loud = np.nonzero(np.abs(x).max(1) > 0.0022)[0]; x = x[:min(len(x), loud[-1] + secs(0.05))]
    # An mp3 has a little silence at each end, so a loop carries extra on both sides and the page plays the middle.
    if loop: x = np.concatenate([x[-secs(0.1):], x, x[:secs(0.15)]])
    else: x = x * np.minimum(1, (len(x) - np.arange(len(x))) / secs(0.03))[:, None]
    seconds = len(x) / R
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(R), "-ac", "2", "-i", "-", "-b:a", f"{rate}k", str(OUT / f"{name}.mp3")], input=x.astype("<f4").tobytes(), check=True)
    return f"{name:16} {seconds:6.2f} s  peak {np.abs(x).max():.2f}  {(OUT / f'{name}.mp3').stat().st_size // 1024:5} KB"

if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    wanted = [n for n in SOUNDS if len(sys.argv) < 2 or any(n.startswith(a) for a in sys.argv[1:])]
    with ProcessPoolExecutor(4) as pool:
        for line in pool.map(write, wanted): print(line, flush=True)
