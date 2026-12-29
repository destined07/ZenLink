"""Original 36 s synth bed for the ZenLink promo. 120 BPM, 48 kHz stereo.

Sections line up with the scene cuts in src/Root.tsx:
0.0 intro, 3.5 value, 6.5 problem, 9.5 ui, 13.5 cards, 16.5 type,
19.5 workflow, 23.5 dark, 26.5 ecosystem, 29.5 differentiator, 31.25 proof,
34.0 logo tail.
"""
import wave
import numpy as np

SR = 48000
DUR = 36.0
N = int(SR * DUR)
t = np.arange(N) / SR
rng = np.random.default_rng(20261229)


def midi(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def add(buf, start, sig, gain=1.0, pan=0.0):
    i = int(round(start * SR))
    if i >= N:
        return
    end = min(N, i + len(sig))
    seg = sig[: end - i] * gain
    left = np.sqrt((1 - pan) / 2)
    right = np.sqrt((1 + pan) / 2)
    buf[0, i:end] += seg * left * 1.4142
    buf[1, i:end] += seg * right * 1.4142


def adsr(dur, a=0.01, d=0.1, s=0.7, r=0.1):
    n = int(dur * SR)
    env = np.ones(n)
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    na = min(na, n)
    env[:na] = np.linspace(0, 1, na, endpoint=False)
    nd = min(nd, n - na)
    if nd > 0:
        env[na : na + nd] = np.linspace(1, s, nd, endpoint=False)
    env[na + nd :] = s
    nr = min(nr, n)
    env[-nr:] *= np.linspace(1, 0, nr)
    return env


def saw(freq, dur, detune=0.0, phase=0.0):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    ph = 2 * np.pi * freq * (1 + detune) * tt + phase
    out = np.zeros(n)
    # band-limited-ish saw: 12 harmonics
    for k in range(1, 13):
        if freq * k > SR / 2.3:
            break
        out += np.sin(k * ph) / k
    return out * (2 / np.pi)


def sine(freq, dur, phase=0.0):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    return np.sin(2 * np.pi * freq * tt + phase)


def noise(dur):
    return rng.standard_normal(int(dur * SR))


def fft_filter(sig, kind, cutoff, q=0.8):
    if sig.ndim == 1:
        spec = np.fft.rfft(sig)
        f = np.fft.rfftfreq(len(sig), 1 / SR)
        if kind == "lp":
            h = 1 / (1 + (f / cutoff) ** (2 * 2))
        elif kind == "hp":
            h = 1 - 1 / (1 + (f / cutoff) ** (2 * 2))
        else:
            h = np.ones_like(f)
        return np.fft.irfft(spec * h, len(sig))
    return np.stack([fft_filter(sig[0], kind, cutoff, q), fft_filter(sig[1], kind, cutoff, q)])


def kick():
    dur = 0.34
    n = int(dur * SR)
    tt = np.arange(n) / SR
    freq = 46 + 130 * np.exp(-tt * 42)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-tt * 11)
    click = rng.standard_normal(n) * np.exp(-tt * 380) * 0.3
    return body + click


def hat(open_=False):
    dur = 0.22 if open_ else 0.06
    x = rng.standard_normal(int(dur * SR))
    x = fft_filter(x, "hp", 7500)
    tt = np.arange(len(x)) / SR
    return x * np.exp(-tt * (16 if open_ else 75))


def clap():
    dur = 0.26
    n = int(dur * SR)
    tt = np.arange(n) / SR
    x = rng.standard_normal(n)
    x = fft_filter(x, "hp", 1100)
    x = fft_filter(x, "lp", 5200)
    env = np.zeros(n)
    for off in (0.0, 0.011, 0.023):
        i = int(off * SR)
        env[i:] += np.exp(-(tt[: n - i]) * 55)
    env += np.exp(-tt * 18) * 0.7
    return x * env * 0.5


def pluck(freq, dur=0.32, bright=1.0, pan=0.0):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    sig = np.zeros(n)
    for k in range(1, 7):
        if freq * k > SR / 2.2:
            break
        sig += np.sin(2 * np.pi * freq * k * tt + 0.3 * k) * np.exp(-tt * (6 + 3.2 * k)) / (k**1.4)
    sig *= np.exp(-tt * 5)
    return sig * bright * 0.6


def pad_chord(notes, dur, gain=0.16):
    n = int(dur * SR)
    out = np.zeros((2, n))
    for idx, m in enumerate(notes):
        f = midi(m)
        for d, p in ((-0.006, -0.5), (0.0, 0.0), (0.007, 0.5)):
            s = saw(f, dur, detune=d, phase=idx * 0.7 + d * 100) * gain / len(notes) ** 0.5
            out[0] += s * np.sqrt((1 - p) / 2)
            out[1] += s * np.sqrt((1 + p) / 2)
    env = adsr(dur, a=0.35, d=0.6, s=0.78, r=0.5)
    return out * env


def impact(dur=2.2, boom=48.0, power=1.0):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    freq = boom * 0.7 + 90 * np.exp(-tt * 7)
    ph = 2 * np.pi * np.cumsum(freq) / SR
    low = np.sin(ph) * np.exp(-tt * 2.2) * 0.9
    nz = rng.standard_normal(n)
    nz = fft_filter(nz, "lp", 5200)
    nz = fft_filter(nz, "hp", 300)
    crash = nz * np.exp(-tt * 3.0) * 0.35
    return (low + crash) * power


def riser(dur, gain=0.3):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    x = rng.standard_normal(n)
    # sweep a resonant-ish band via mix of moving hp/lp is expensive; use amplitude + highpass
    x = fft_filter(x, "hp", 1800)
    env = (tt / dur) ** 2.4
    tone = np.sin(2 * np.pi * np.cumsum(220 * 2 ** (tt / dur * 2.6)) / SR) * 0.18 * env
    return (x * 0.35 + tone) * env * gain


def sub_bass(freq, dur, gain=0.32):
    n = int(dur * SR)
    tt = np.arange(n) / SR
    s = np.sin(2 * np.pi * freq * tt) + 0.35 * np.sin(2 * np.pi * freq * 2 * tt)
    env = np.exp(-tt * 5.5) * (1 - np.exp(-tt * 400))
    env[-int(0.012 * SR):] *= np.linspace(1, 0, int(0.012 * SR))
    return s * env * gain


# chord plan: 4 s blocks, 9 blocks = 36 s
CHORDS = [
    (45, [57, 60, 64, 69]),  # Am
    (41, [53, 57, 60, 64]),  # F
    (48, [55, 60, 64, 67]),  # C
    (43, [55, 59, 62, 67]),  # G
    (45, [57, 60, 64, 69]),  # Am
    (41, [53, 57, 60, 64]),  # F
    (48, [55, 60, 64, 67]),  # C
    (43, [55, 59, 62, 67]),  # G
    (45, [57, 60, 64, 69]),  # Am outro
]

drums = np.zeros((2, N))
bass = np.zeros((2, N))
arp = np.zeros((2, N))
pad = np.zeros((2, N))
fx = np.zeros((2, N))

# ── pad across the whole thing ────────────────────────────────────────────
for i, (_, notes) in enumerate(CHORDS):
    start = i * 4.0
    dur = 4.25 if i < 8 else 4.0
    seg = pad_chord(notes, dur, gain=0.14 if i in (0, 1) else 0.17)
    add(pad, start, seg[0] * 0, 0)  # noop, keep structure explicit below
    idx = int(start * SR)
    end = min(N, idx + seg.shape[1])
    pad[:, idx:end] += seg[:, : end - idx]

# high shimmer layer for dark scenes
for start, notes in ((23.5, [69, 72, 76]), (26.5, [67, 71, 74]), (29.5, [69, 72, 76]), (34.0, [69, 72, 76, 81])):
    seg = pad_chord(notes, 3.2 if start != 34.0 else 2.0, gain=0.1)
    idx = int(start * SR)
    end = min(N, idx + seg.shape[1])
    pad[:, idx:end] += seg[:, : end - idx]

# ── drums ─────────────────────────────────────────────────────────────────
K = kick()
H = hat(False)
HO = hat(True)
C = clap()

kick_times = []
# sparse intro pulse
for bt in np.arange(1.0, 3.5, 1.0):
    add(drums, bt, K, gain=0.4)
kick_times += list(np.arange(1.0, 3.5, 1.0))
# groove 4.0 → 34.0
for bt in np.arange(4.0, 34.0, 0.5):
    intensity = 0.82 if 4.0 <= bt < 13.5 else 0.95 if 13.5 <= bt < 23.5 else 1.05
    if 16.5 <= bt < 18.0:
        intensity *= 0.75  # type sequence breathes
    if 29.5 <= bt < 31.25:
        intensity *= 0.9
    add(drums, bt, K, gain=intensity)
    kick_times.append(bt)

for bt in np.arange(4.0, 34.0, 0.25):
    off = int(round(bt / 0.25)) % 2
    if off == 1:
        add(drums, bt, H, gain=0.2 if bt < 13.5 else 0.3, pan=0.25)
    elif 0.5 <= bt % 1.0 and int(round(bt / 0.25)) % 4 == 2:
        add(drums, bt, H, gain=0.12, pan=-0.25)
# open hats on off-beats in full sections
for bt in np.arange(9.5, 34.0, 1.0):
    add(drums, bt + 0.5, HO, gain=0.2 if bt < 23.5 else 0.26, pan=-0.15)
# claps on 2 and 4 from 9.5
for bt in np.arange(9.5, 34.0, 1.0):
    add(drums, bt, C, gain=0.42, pan=0.05)

# ── bass ──────────────────────────────────────────────────────────────────
for i, (root, _) in enumerate(CHORDS):
    base = i * 4.0
    if base < 4.0:
        add(bass, 0.0, sub_bass(midi(root), 4.0, gain=0.22), pan=0)
        continue
    for step in np.arange(0.0, 4.0, 0.25):
        bt = base + step
        if bt >= 34.0:
            break
        if bt < 4.0:
            continue
        # syncopated pattern: quarter pulse on beats + octave pickups
        beat_pos = int(round(step / 0.25)) % 4
        note = root
        if beat_pos == 3 and int(round(step / 0.25)) % 8 == 7:
            note = root + 12
        if beat_pos in (0,):
            add(bass, bt, sub_bass(midi(note), 0.46, gain=0.34), pan=0)
        elif beat_pos == 2 and base >= 6.5:
            add(bass, bt, sub_bass(midi(note), 0.24, gain=0.22), pan=0)
add(bass, 34.0, sub_bass(midi(45), 2.0, gain=0.3), pan=0)

# ── arp / plucks ──────────────────────────────────────────────────────────
for i, (_, notes) in enumerate(CHORDS):
    base = i * 4.0
    if base < 4.0:
        continue
    seq = notes + [notes[0] + 12, notes[1] + 12, notes[2] + 12]
    steps = np.arange(0.0, 4.0, 0.25)
    for j, step in enumerate(steps):
        bt = base + step
        if bt >= 34.0:
            break
        if 16.5 <= bt < 18.5:
            continue
        if 29.5 <= bt < 31.25 and j % 2 == 1:
            continue
        m = seq[(j * 3) % len(seq)]
        bright = 0.75 if bt < 6.5 else 0.95 if bt < 23.5 else 1.1
        pan = 0.45 if j % 2 else -0.45
        add(arp, bt, pluck(midi(m), 0.3, bright=bright), gain=0.28 if bt < 13.5 else 0.34, pan=pan)

# ── impacts + risers at scene cuts ────────────────────────────────────────
for tm, gain, boom in (
    (0.0, 0.95, 42.0),
    (3.5, 0.8, 46.0),
    (9.5, 0.6, 48.0),
    (16.5, 0.95, 44.0),
    (19.5, 0.6, 48.0),
    (23.5, 1.0, 42.0),
    (26.5, 0.7, 46.0),
    (29.5, 1.0, 40.0),
    (31.25, 0.55, 50.0),
    (34.0, 1.1, 38.0),
):
    add(fx, tm, impact(2.4, boom, power=gain), pan=0)

for end_tm, dur, gain in ((3.5, 1.6, 0.34), (9.5, 1.1, 0.22), (16.5, 2.0, 0.4), (23.5, 2.2, 0.44), (29.5, 1.4, 0.36), (34.0, 1.2, 0.3)):
    add(fx, end_tm - dur, riser(dur, gain=gain), pan=0)

# reverse-style shimmer into the logo
shim = rng.standard_normal(int(1.4 * SR))
shim = fft_filter(shim, "hp", 4200)
shim = fft_filter(shim, "lp", 12000)
shim *= np.linspace(0, 1, len(shim)) ** 3
add(fx, 32.6, shim, gain=0.2, pan=0)

# ── mix with sidechain duck ───────────────────────────────────────────────
duck = np.ones(N)
for kt in kick_times:
    i = int(kt * SR)
    end = min(N, i + int(0.3 * SR))
    seg = np.linspace(1, 0, int(0.06 * SR))
    duck[i : i + len(seg)] = np.minimum(duck[i : i + len(seg)], seg)
    tail = 1 - 0.35 * np.exp(-np.arange(end - i) / (0.09 * SR))
    duck[i:end] = np.minimum(duck[i:end], tail)

pad_d = fft_filter(pad, "lp", 2600) * duck * 0.9
bass_d = fft_filter(bass, "lp", 420) * duck
arp_d = fft_filter(arp, "lp", 6800)

mix = drums * 0.9 + bass_d * 1.15 + arp_d * 0.85 + pad_d * 0.95 + fx * 0.9

# simple stereo width: tiny delay on right for arp only already panned.
# master: gentle high shelf + soft clip
mix = np.stack([fft_filter(mix[0], "hp", 28), fft_filter(mix[1], "hp", 28)])
mix = np.tanh(mix * 1.2) / 1.2

# fade in / out
fi = int(0.02 * SR)
mix[:, :fi] *= np.linspace(0, 1, fi)
fo = int(0.6 * SR)
mix[:, -fo:] *= np.linspace(1, 0, fo) ** 1.5

peak = np.max(np.abs(mix))
mix = mix / peak * 0.89
pcm = (mix.T * 32767).astype(np.int16)

with wave.open("public/music.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print("wrote public/music.wav", pcm.shape, "peak", round(float(peak), 3))
