"""PH-Coach · Motivationsvideo: Tonspur (Beat, Effekte, Sprecher) + Zeitplan für die Animation.
Erzeugt  ph-coach/motivation/motivation.m4a + .ogg  und  ph-coach/js/motivation-daten.js"""
import json, math, re, subprocess, wave
import numpy as np
from scipy.signal import lfilter, resample_poly
from piper import PiperVoice, SynthesisConfig

SR = 44100
BPM = 120
BEAT = 60 / BPM
OUT = "/home/claude/ph-coach"
rng = np.random.default_rng(7)

# ------------------------------------------------------------------ Stimme
V = PiperVoice.load("/home/claude/tts/de-thorsten-low.onnx")
_o = V.phonemize
def _nfc(text):
    out = []
    for s in _o(text):
        f = []
        for ph in s:
            if ph == "̧" and f and f[-1] == "c": f[-1] = "ç"
            else: f.append(ph)
        out.append(f)
    return out
V.phonemize = _nfc
CFG = SynthesisConfig(length_scale=0.97, noise_scale=0.75, noise_w_scale=0.9)

def say(text):
    ch = list(V.synthesize(text, syn_config=CFG))
    a = np.concatenate([c.audio_int16_array for c in ch]).astype(np.float32) / 32768
    a = resample_poly(a, 441, 160)  # 16 kHz -> 44.1 kHz
    nz = np.where(np.abs(a) > 0.01)[0]
    a = a[max(0, nz[0] - 400): nz[-1] + 1500]
    # etwas «Stadion»: kurzes Echo + Kompression
    d = int(0.085 * SR); e = np.zeros(len(a) + 3 * d, np.float32)
    e[:len(a)] += a; e[d:d + len(a)] += 0.32 * a; e[2 * d:2 * d + len(a)] += 0.14 * a
    e = np.tanh(e * 2.2) / np.tanh(2.2)
    return e

# Szenen: (Typ, Bildschirmtext, Untertitel, Sprechertext)
SZENEN = [
    ("intro",   "KEINE<br>MOTIVATION?", "", "Keine Motivation? Okay. Dann hör mir jetzt ganz genau zu."),
    ("slam",    "DU BIST<br>NICHT ALLEIN.", "", "Jeder hat solche Tage. Wirklich jeder."),
    ("slam",    "MÜDE SEIN<br>IST NORMAL.", "AUFGEBEN IST KEINE OPTION.", "Müde sein ist normal. Aber aufgeben? Keine Option!"),
    ("stats",   "{stat}", "{statsub}", "Jedes Paket und jede Karte bringen dich weiter. Schritt für Schritt."),
    ("slam",    "{tage}", "{tagesub}", "Die Prüfung kommt. Und du wirst bereit sein."),
    ("slam",    "NUR<br>5 MINUTEN.", "EIN PAKET. MEHR NICHT.", "Fang klein an. Nur ein Paket. Nur fünf Minuten. Das schaffst du locker."),
    ("build",   "BIST DU<br>BEREIT?", "", "Bist du bereit?"),
    ("count",   "3", "", "Drei!"),
    ("count",   "2", "", "Zwei!"),
    ("count",   "1", "", "Eins!"),
    ("drop",    "DU SCHAFFST<br>DAS, {name}!", "", "Du schaffst das! Los geht's!"),
]

voices = [say(s[3]) for s in SZENEN]

# ------------------------------------------------------------------ Zeitplan (auf Taktschläge gerundet)
def up_to_beat(t): return math.ceil(t / BEAT - 1e-9) * BEAT
t = 0.4
plan = []
for i, (typ, txt, sub, txtsay) in enumerate(SZENEN):
    vd = len(voices[i]) / SR
    if typ == "intro":
        start = t; dur = up_to_beat(vd + 1.2) + BEAT * 2  # danach setzt der Beat ein
    elif typ == "count":
        start = t; dur = 4 * BEAT  # ein Takt pro Zahl
    elif typ == "build":
        start = t; dur = 8 * BEAT  # Spannungsaufbau
    elif typ == "drop":
        start = t; dur = 16 * BEAT
    else:
        start = t; dur = max(4 * BEAT, up_to_beat(vd + 0.9))
        dur = math.ceil(dur / (2 * BEAT)) * 2 * BEAT  # gerade Anzahl Schläge
    plan.append({"typ": typ, "text": txt, "sub": sub, "say": txtsay, "t": round(start, 3), "dur": round(dur, 3), "v": round(vd, 3)})
    t = start + dur
ENDE = t + 4.0
N = int(ENDE * SR) + SR

beat_start = plan[1]["t"]
build_t = next(p for p in plan if p["typ"] == "build")["t"]
count_t = [p["t"] for p in plan if p["typ"] == "count"]
drop_t = next(p for p in plan if p["typ"] == "drop")["t"]
drop_end = drop_t + next(p for p in plan if p["typ"] == "drop")["dur"]

# ------------------------------------------------------------------ Klänge
def env(n, a=0.002, d=0.3):
    x = np.arange(n) / SR
    return np.minimum(1, x / a) * np.exp(-x / d)
def lp(x, fc):
    a = math.exp(-2 * math.pi * fc / SR); return lfilter([1 - a], [1, -a], x)
def hp(x, fc): return x - lp(x, fc)
def saw(f, n, ph=0.0):
    x = (np.arange(n) / SR * f + ph) % 1.0; return 2 * x - 1

def kick():
    n = int(0.45 * SR); x = np.arange(n) / SR
    f = 45 + 110 * np.exp(-x / 0.045)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.001, 0.22)
    s[:200] += rng.normal(0, 0.4, 200) * np.linspace(1, 0, 200)
    return s * 0.95
def clap():
    n = int(0.25 * SR); nz = rng.normal(0, 1, n)
    s = hp(lp(nz, 3500), 900) * env(n, 0.001, 0.07) * 1.6
    s += np.sin(2 * np.pi * 190 * np.arange(n) / SR) * env(n, 0.001, 0.05) * 0.4
    return s * 0.55
def hat(open_=False):
    n = int((0.25 if open_ else 0.06) * SR)
    return hp(rng.normal(0, 1, n), 7000) * env(n, 0.0005, 0.08 if open_ else 0.018) * 0.22
def boom(l=2.2):
    n = int(l * SR); x = np.arange(n) / SR
    f = 32 + 60 * np.exp(-x / 0.25)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.003, 0.9)
    nz = lp(rng.normal(0, 1, n), 1800) * env(n, 0.001, 0.35) * 0.9
    out = np.tanh((s + nz) * 1.6) * 0.95
    k = int(n * 0.35); out[-k:] *= np.linspace(1, 0, k) ** 2  # sauber ausklingen
    return out
def whoosh(l=0.8):
    n = int(l * SR); nz = rng.normal(0, 1, n)
    out = np.zeros(n)
    for k in range(8):
        a, b = k * n // 8, (k + 1) * n // 8
        out[a:b] = hp(lp(nz[a:b], 600 + 5000 * k / 8), 300)
    return out * np.sin(np.linspace(0, np.pi, n)) * 0.35

music = np.zeros(N)
def put(sig, t0, gain=1.0):
    a = int(t0 * SR); b = min(N, a + len(sig))
    if a < N: music[a:b] += sig[: b - a] * gain

# Intro: Grollen
n0 = int(beat_start * SR)
rumble = lp(rng.normal(0, 1, n0), 120) * 6 * np.linspace(0.2, 1, n0)
drone = np.sin(2 * np.pi * 55 * np.arange(n0) / SR) * 0.25 * np.linspace(0, 1, n0) ** 2
music[:n0] += (rumble + drone) * 0.5
put(whoosh(1.2), beat_start - 1.2, 0.9)

# Harmonien: Am – F – C – G (je 1 Takt = 4 Schläge)
CHORDS = [(220.0, 261.63, 329.63), (174.61, 220.0, 261.63), (261.63, 329.63, 392.0), (196.0, 246.94, 293.66)]
ROOTS = [55.0, 43.65, 65.41, 49.0]
def bar_index(tt): return int((tt - beat_start) / (4 * BEAT)) % 4

kicks, hits = [], []
tt = beat_start
while tt < drop_end - 1e-6:
    b = round((tt - beat_start) / BEAT)
    in_build = build_t <= tt < count_t[0]
    in_count = count_t[0] <= tt < drop_t
    in_drop = tt >= drop_t
    if in_count:
        tt += BEAT; continue
    put(kick(), tt, 1.0 if not in_build else 0.0); kicks.append(round(tt, 3)) if not in_build else None
    if b % 2 == 1 and not in_build: put(clap(), tt, 1.0)
    put(hat(), tt + BEAT / 2, 1.0 if not in_build else 0.0)
    if in_drop: put(hat(True), tt + BEAT / 2, 0.8); put(hat(), tt + BEAT / 4, 0.6); put(hat(), tt + 3 * BEAT / 4, 0.6)
    # Bass (Achtel)
    r = ROOTS[bar_index(tt)]
    for h in (0, 0.5):
        n = int(BEAT / 2 * SR)
        bs = lp(saw(r, n), 420) * env(n, 0.004, 0.16) * (0.0 if in_build else 0.55)
        put(bs, tt + h * BEAT)
    tt += BEAT

# Flächen (Pads)
def pad(t0, t1, gain, bright):
    tt = t0
    while tt < t1 - 1e-6:
        n = int(4 * BEAT * SR); c = CHORDS[bar_index(tt)]
        s = sum(saw(f, n) + saw(f * 1.006, n, 0.3) for f in c) / 6
        s = lp(lp(s, bright), bright)
        e = np.minimum(1, np.arange(n) / (0.25 * SR)) * np.minimum(1, (n - np.arange(n)) / (0.1 * SR))
        put(s * e, tt, gain); tt += 4 * BEAT
pad(beat_start, build_t, 0.32, 1400)
pad(drop_t, drop_end, 0.45, 3200)

# Spannungsaufbau: Snare-Wirbel + Rauschen nach oben + steigender Ton
nb = int((count_t[0] - build_t) * SR)
riser = np.zeros(nb); nz = rng.normal(0, 1, nb); seg = nb // 32
for k in range(32):
    a, b = k * seg, (k + 1) * seg if k < 31 else nb
    riser[a:b] = hp(lp(nz[a:b], 400 + 9000 * (k / 31) ** 2), 200)
riser *= np.linspace(0.05, 0.6, nb) ** 1.5
x = np.arange(nb) / SR
riser += np.sin(2 * np.pi * np.cumsum(110 * 2 ** (3 * x / x[-1])) / SR) * np.linspace(0, 0.25, nb)
put(riser, build_t)
steps = 0; tt = build_t; total = count_t[0] - build_t
while tt < count_t[0] - 0.02:
    frac = (tt - build_t) / total
    put(clap(), tt, 0.35 + 0.65 * frac)
    tt += BEAT / (2 if frac < 0.5 else 4 if frac < 0.8 else 8)

# Grollen unter dem Countdown (Spannung halten)
nc = int((drop_t - count_t[0]) * SR); xc = np.arange(nc) / SR
dr = np.sin(2 * np.pi * 41.2 * xc) * 0.35 + lp(rng.normal(0, 1, nc), 160) * 2.5
dr *= np.linspace(0.4, 1.0, nc) * (0.75 + 0.25 * np.sin(2 * np.pi * 2 * xc))  # pulsiert wie ein Herzschlag
put(dr, count_t[0], 0.6)
# Countdown-Schläge und Drop
for ct in count_t:
    put(boom(1.6), ct, 0.85); hits.append(round(ct, 3))
put(whoosh(0.5), drop_t - 0.5, 1.2)
put(boom(3.0), drop_t, 1.25); hits.append(round(drop_t, 3))
put(boom(3.5), drop_end, 1.1); hits.append(round(drop_end, 3))
# Auslaufen: Akkord
n = int(3.5 * SR); c = CHORDS[0]
s = lp(sum(saw(f, n) + saw(f * 1.006, n, 0.3) for f in c) / 6, 2500) * np.exp(-np.arange(n) / SR / 1.2)
put(s, drop_end, 0.5)
# Boom auf jede Szene (ausser Intro/Countdown)
for p in plan:
    if p["typ"] in ("slam", "stats", "build"): put(boom(1.2), p["t"], 0.45); hits.append(p["t"])

# ------------------------------------------------------------------ Stimme einsetzen + Ducking
voice = np.zeros(N)
for p, vv in zip(plan, voices):
    a = int((p["t"] + (0.25 if p["typ"] == "intro" else 0.12)) * SR)
    voice[a:a + len(vv)] += vv[: max(0, min(len(vv), N - a))]
venv = lp(np.abs(voice), 8); venv = venv / (venv.max() + 1e-9)
mix = music * (1 - 0.55 * np.clip(venv * 3, 0, 1)) * 0.55 + voice * 1.0
mix = np.tanh(mix * 1.3) / np.tanh(1.3)
mix = mix[: int(ENDE * SR)]
mix *= 0.95 / np.abs(mix).max()
fade = int(1.5 * SR); mix[-fade:] *= np.linspace(1, 0, fade)

with wave.open("/home/claude/motiv/motivation.wav", "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix * 32767).astype("<i2").tobytes())
import os; os.makedirs(f"{OUT}/motivation", exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/home/claude/motiv/motivation.wav", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", f"{OUT}/motivation/motivation.m4a"], check=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/home/claude/motiv/motivation.wav", "-c:a", "libopus", "-b:a", "96k", f"{OUT}/motivation/motivation.ogg"], check=True)

daten = {"bpm": BPM, "beatStart": round(beat_start, 3), "build": round(build_t, 3), "drop": round(drop_t, 3),
         "dropEnde": round(drop_end, 3), "ende": round(ENDE, 3), "kicks": kicks, "hits": sorted(set(hits)), "szenen": plan}
open(f"{OUT}/js/motivation-daten.js", "w").write("/* erzeugt von werkzeuge/motivation/make.py */\nwindow.PHC_MOTIV = " + json.dumps(daten, ensure_ascii=False) + ";\n")
print("Länge", round(ENDE, 1), "s · Drop", round(drop_t, 1), "s · Szenen:", [(p["typ"], p["t"], p["dur"], p["v"]) for p in plan])
