"""PH-Coach · Erklärvideos für Lernpakete
Spezifikation (Textdatei, ein Block pro Paket):
  === k06-p1
  T: Sprechertext zur Titelszene
  # Überschrift einer Punkte-Szene
  > Sprechertext ohne neuen Punkt
  - Text auf dem Bildschirm | Sprechertext zu diesem Punkt
  F s06-05 | Bildunterschrift | Sprechertext, während die Originalfolie zu sehen ist
  M Merksatz auf dem Bildschirm | Sprechertext
  Z: Sprechertext zur Zusammenfassung (Abschluss-Szene)
Aufruf: python3 render.py specs/k06.txt [paket-id ...]
"""
import sys, os, re, json, math, subprocess, html, time, shutil
import numpy as np
from scipy.signal import resample_poly
from piper import PiperVoice, SynthesisConfig
from playwright.sync_api import sync_playwright

ROOT = "/home/claude/tts"
SITE = "/home/claude/ph-coach"
OUT = f"{SITE}/videos/nmg"
FPS, SR = 30, 48000
W, H = 1280, 720
PAK = json.load(open(f"{ROOT}/pakete.json"))
os.makedirs(OUT, exist_ok=True)

VOICE = PiperVoice.load(f"{ROOT}/de-thorsten-low.onnx")
_orig_phonemize = VOICE.phonemize
def _phonemize_nfc(text):
    # Das Modell kennt «ç» nur als ein Zeichen (U+00E7); der Phonemizer liefert c + U+0327.
    out = []
    for sent in _orig_phonemize(text):
        fixed = []
        for ph in sent:
            if ph == "\u0327" and fixed and fixed[-1] == "c": fixed[-1] = "ç"
            else: fixed.append(ph)
        out.append(fixed)
    return out
VOICE.phonemize = _phonemize_nfc
CFG = SynthesisConfig(length_scale=1.16, noise_scale=0.6, noise_w_scale=0.75)

# ---------------------------------------------------------------- Spezifikation
def parse(path):
    pk, cur = {}, None
    for raw in open(path, encoding="utf-8"):
        line = raw.rstrip("\n").strip()
        if not line or line.startswith("//"):
            continue
        if line.startswith("==="):
            cur = {"id": line[3:].strip().split()[0], "scenes": []}
            pk[cur["id"]] = cur
            continue
        sc = cur["scenes"]
        if line.startswith("T:"):
            sc.append({"typ": "titel", "segs": [{"say": line[2:].strip()}]})
        elif line.startswith("Z:"):
            sc.append({"typ": "ende", "segs": [{"say": line[2:].strip()}]})
        elif line.startswith("# "):
            sc.append({"typ": "punkte", "titel": line[2:].strip(), "punkte": [], "segs": []})
        elif line.startswith("> "):
            s = sc[-1]; s["segs"].append({"say": line[2:].strip(), "n": len(s["punkte"])})
        elif line.startswith("- "):
            s = sc[-1]; screen, say = [x.strip() for x in line[2:].split("|", 1)]
            s["punkte"].append(screen); s["segs"].append({"say": say, "n": len(s["punkte"])})
        elif line.startswith("F "):
            parts = [x.strip() for x in line[2:].split("|")]
            sc.append({"typ": "folie", "src": parts[0], "cap": parts[1], "segs": [{"say": parts[2]}]})
        elif line.startswith("M "):
            screen, say = [x.strip() for x in line[2:].split("|", 1)]
            sc.append({"typ": "merke", "text": screen, "segs": [{"say": say}]})
        elif line.startswith("+ "):  # weiterer Sprechertext zur letzten Szene (gleiches Bild)
            s = sc[-1]; seg = {"say": line[2:].strip()}
            if s["typ"] == "punkte": seg["n"] = len(s["punkte"])
            s["segs"].append(seg)
        else:
            raise ValueError(f"{path}: unbekannte Zeile: {line}")
    for v in pk.values():  # jede Folge endet mit der Abschluss-Szene
        if not v["scenes"] or v["scenes"][-1]["typ"] != "ende":
            v["scenes"].append({"typ": "ende", "segs": [{"say": ""}]})
    return pk

# ---------------------------------------------------------------- Ton
def sentences(t):
    t = re.sub(r"\s+", " ", t).strip()
    parts = re.split(r"(?<=[.!?])\s+(?=[A-ZÄÖÜ«„0-9])", t)
    return [p for p in parts if p]

def synth(text):
    chunks = list(VOICE.synthesize(text, syn_config=CFG))
    a = np.concatenate([c.audio_int16_array for c in chunks]).astype(np.float32) / 32768.0
    a = resample_poly(a, 3, 1)  # 16 kHz -> 48 kHz
    # Stille am Anfang/Ende kürzen
    nz = np.where(np.abs(a) > 0.01)[0]
    if len(nz): a = a[max(0, nz[0] - 480): nz[-1] + 2400]
    return a

def sil(sec): return np.zeros(int(round(sec * SR)), np.float32)

# ---------------------------------------------------------------- Bilder
FONT_CSS = f"""
@font-face {{ font-family: 'Atk'; font-weight: 400; src: url('file://{ROOT}/fonts/fontsource-atkinson-hyperlegible-5.3.1/files/atkinson-hyperlegible-latin-400-normal.woff2'); }}
@font-face {{ font-family: 'Atk'; font-weight: 700; src: url('file://{ROOT}/fonts/fontsource-atkinson-hyperlegible-5.3.1/files/atkinson-hyperlegible-latin-700-normal.woff2'); }}
@font-face {{ font-family: 'Bric'; font-weight: 700; src: url('file://{ROOT}/fonts/fontsource-bricolage-grotesque-5.3.2/files/bricolage-grotesque-latin-700-normal.woff2'); }}
"""
STAR = '<svg viewBox="0 0 24 24" width="1em" height="1em" style="vertical-align:-0.12em"><path fill="#3D6BD8" d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z"/></svg>'
LOGO = '<svg viewBox="0 0 40 40" width="34" height="34"><rect x="1" y="1" width="38" height="38" rx="11" fill="#1C2230"/><path d="M11 21.5l6 6 12-14" fill="none" stroke="#F2B33D" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
CSS = FONT_CSS + """
* { box-sizing: border-box; margin: 0; }
html, body { width: 1280px; height: 720px; overflow: hidden; }
body { background: #F5F2EC; color: #1C2230; font-family: 'Atk', sans-serif; position: relative; }
.top { position: absolute; left: 56px; right: 56px; top: 30px; display: flex; justify-content: space-between; align-items: center; font-size: 19px; color: #6A7181; }
.brand { display: flex; align-items: center; gap: 12px; font-family: 'Bric'; font-size: 22px; color: #1C2230; }
.brand small { font-family: 'Atk'; font-size: 18px; color: #6A7181; font-weight: 400; }
.star { display: inline-flex; gap: 8px; align-items: center; background: #E8EEFC; color: #2C4FA8; border: 1.5px solid #C8D5F5; border-radius: 999px; padding: 5px 14px; font-weight: 700; font-size: 18px; }
.bar { position: absolute; left: 0; right: 0; bottom: 0; height: 8px; background: #E4DED3; }
.bar span { display: block; height: 100%; background: #1F7A5A; }
.main { position: absolute; left: 96px; right: 96px; top: 104px; bottom: 56px; display: flex; flex-direction: column; justify-content: center; }
.eyebrow { color: #1F7A5A; font-weight: 700; font-size: 22px; letter-spacing: .08em; text-transform: uppercase; margin-bottom: 18px; }
h1 { font-family: 'Bric'; font-size: 66px; line-height: 1.06; letter-spacing: -0.02em; margin-bottom: 26px; }
.sub { font-size: 27px; color: #3A4252; max-width: 980px; line-height: 1.4; }
h2 { font-family: 'Bric'; font-size: 44px; line-height: 1.1; letter-spacing: -0.015em; margin-bottom: 26px; }
.pts { display: flex; flex-direction: column; gap: 14px; }
.pt { background: #FFFFFF; border: 1.5px solid #E4DED3; border-radius: 18px; padding: 16px 24px 16px 22px; font-size: 27px; line-height: 1.35; display: flex; gap: 16px; align-items: flex-start; }
.pt .n { flex: none; width: 36px; height: 36px; border-radius: 50%; background: #E1F0E8; color: #1F7A5A; font-weight: 700; display: grid; place-items: center; font-size: 20px; margin-top: 1px; }
.pt.cur { border-color: #1F7A5A; box-shadow: 0 10px 28px -14px rgba(31,122,90,.55); border-left: 8px solid #1F7A5A; }
.pt.cur .n { background: #1F7A5A; color: #fff; }
.pt.old { opacity: .55; }
.pt b { font-weight: 700; }
.folie { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.folie img { max-width: 1000px; max-height: 500px; border-radius: 14px; box-shadow: 0 18px 44px -18px rgba(28,34,48,.45); border: 1.5px solid #E4DED3; background: #fff; }
.folie .cap { font-size: 21px; color: #6A7181; display: flex; gap: 12px; align-items: center; }
.merke { background: #E1F0E8; border-left: 12px solid #1F7A5A; border-radius: 22px; padding: 38px 46px; }
.merke .lbl { color: #1F7A5A; font-weight: 700; letter-spacing: .12em; font-size: 22px; margin-bottom: 14px; }
.merke p { font-family: 'Bric'; font-size: 42px; line-height: 1.22; }
.ende { text-align: center; align-items: center; }
.ende .check { width: 120px; height: 120px; margin: 0 auto 26px; }
.ende p { font-size: 26px; color: #3A4252; margin-top: 8px; }
"""
JS_FIT = """
(() => { const m = document.querySelector('.main'); let fs = null;
  const els = [...document.querySelectorAll('.pt, .merke p, h1, h2')];
  for (let i = 0; i < 30 && m.scrollHeight > m.clientHeight + 2; i++) {
    els.forEach(e => { const s = parseFloat(getComputedStyle(e).fontSize); e.style.fontSize = (s * 0.94) + 'px'; });
  }
  return m.scrollHeight <= m.clientHeight + 2; })()
"""

def esc(s): return html.escape(s, quote=False)
def rich(s):  # **fett**
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", esc(s)).replace("&lt;br&gt;", "<br>")

def page_html(p, scene, n, frac):
    top = f"""<div class="top"><div class="brand">{LOGO}<span>PH-Coach <small>· NMG · Kapitel {p['kapNr']} · Paket {p['nr']} von {p['von']}</small></span></div>
      {f'<span class="star">{STAR} Sternstoff</span>' if p['stern'] else ''}</div>"""
    t = scene["typ"]
    if t == "titel":
        body = f"""<div class="eyebrow">Kapitel {p['kapNr']} · {esc(p['dozent'])}</div><h1>{esc(p['titel'])}</h1>
          <div class="sub">{esc(p['kapTitel'])}</div>"""
    elif t == "punkte":
        items = []
        for i, pt in enumerate(scene["punkte"][:n]):
            cls = "cur" if i == n - 1 else "old"
            items.append(f'<div class="pt {cls}"><span class="n">{i+1}</span><span>{rich(pt)}</span></div>')
        body = f"<h2>{rich(scene['titel'])}</h2><div class='pts'>{''.join(items)}</div>"
    elif t == "folie":
        src = f"file://{SITE}/bilder/nmg/{scene['src']}.jpg"
        body = f"""<div class="folie"><img src="{src}"><div class="cap">{STAR if p['stern'] else ''} {esc(scene['cap'])}</div></div>"""
    elif t == "merke":
        body = f"""<div class="merke"><div class="lbl">MERKE</div><p>{rich(scene['text'])}</p></div>"""
    else:
        nxt = f"<p>Als Nächstes: <b>{esc(p['next'])}</b></p>" if p.get("next") else "<p>Das war das letzte Paket dieses Kapitels.</p>"
        body = f"""<div class="ende"><svg class="check" viewBox="0 0 40 40"><rect x="1" y="1" width="38" height="38" rx="11" fill="#1C2230"/><path d="M11 21.5l6 6 12-14" fill="none" stroke="#F2B33D" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <h2>Paket geschafft? Dann hake es ab!</h2>{nxt}</div>"""
    cls = "main ende" if t == "ende" else "main"
    return f"""<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>{top}
      <div class="{cls}">{body}</div><div class="bar"><span style="width:{frac*100:.2f}%"></span></div></body></html>"""

# ---------------------------------------------------------------- Video
def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0: raise RuntimeError(r.stderr[-1500:])

def vtt_time(t):
    h, rem = divmod(t, 3600); m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}"

ENDE_SAY = "Wenn du alles verstanden hast, hake das Paket im PH-Coach ab. Bis zum nächsten Video!"

def build(spec, page, work):
    pid = spec["id"]; p = PAK[pid]
    os.makedirs(work, exist_ok=True)
    # 1) Ton pro Satz, Zeitplan pro Segment (auf Frames gerundet)
    plan = []   # (scene_idx, seg, audio, cues)
    for si, sc in enumerate(spec["scenes"]):
        for gi, seg in enumerate(sc["segs"]):
            say = (seg["say"] + (" " + ENDE_SAY if sc["typ"] == "ende" and gi == len(sc["segs"]) - 1 else "")).strip()
            parts, cues, t = [], [], 0.0
            lead = 0.6 if gi == 0 else 0.3
            parts.append(sil(lead)); t += lead
            for k, s in enumerate(sentences(say)):
                a = synth(s); cues.append((t, t + len(a) / SR, s)); parts.append(a); t += len(a) / SR
                parts.append(sil(0.45)); t += 0.45
            tail = 0.5 if gi == len(sc["segs"]) - 1 else 0.15
            parts.append(sil(tail))
            a = np.concatenate(parts)
            frames = math.ceil(len(a) / SR * FPS)
            a = np.concatenate([a, sil(frames / FPS - len(a) / SR + 1e-9)])[: frames * SR // FPS]
            plan.append({"si": si, "seg": seg, "audio": a, "frames": frames, "cues": cues})
    total = sum(x["frames"] for x in plan)
    # 2) Bilder + Szenen-Videos
    t0, done, scene_files, vtt = 0, 0, [], ["WEBVTT", ""]
    for si, sc in enumerate(spec["scenes"]):
        segs = [x for x in plan if x["si"] == si]
        lst = []
        for k, x in enumerate(segs):
            frac = (done + x["frames"]) / total
            hp = f"{work}/seite.html"
            open(hp, "w", encoding="utf-8").write(page_html(p, sc, x["seg"].get("n", 0), frac))
            page.goto(f"file://{hp}", wait_until="load")
            page.evaluate("document.fonts.ready.then(() => document.fonts.size)")
            if sc["typ"] == "folie":
                page.wait_for_function("[...document.images].every(i => i.complete && i.naturalWidth > 0)", timeout=5000)
            ok = page.evaluate(JS_FIT)
            if not ok: print(f"  ! Text passt nicht ganz: {pid} Szene {si}")
            img = f"{work}/s{si:02d}_{k:02d}.png"; page.screenshot(path=img)
            if si == 0 and k == 0: shutil.copy(img, f"{work}/poster.png")
            lst.append((img, x["frames"] / FPS))
            for (a, b, s) in x["cues"]:
                vtt += [f"{vtt_time((done)/FPS + a)} --> {vtt_time(done/FPS + b)}", s, ""]
            done += x["frames"]
        dur = sum(d for _, d in lst)
        cf = f"{work}/s{si:02d}.txt"
        with open(cf, "w") as f:
            f.write("ffconcat version 1.0\n")
            for img, d in lst: f.write(f"file '{os.path.basename(img)}'\nduration {d:.6f}\n")
            f.write(f"file '{os.path.basename(lst[-1][0])}'\n")
        tmp, out = f"{work}/s{si:02d}.tmp.mp4", f"{work}/s{si:02d}.mp4"
        fo = max(0.0, dur - 0.28)
        run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", cf,
             "-vf", f"fps={FPS},format=yuv420p,fade=t=in:st=0:d=0.28:color=0xF5F2EC,fade=t=out:st={fo:.3f}:d=0.28:color=0xF5F2EC",
             "-t", f"{dur:.6f}", "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "24", "-g", "150",
             "-pix_fmt", "yuv420p", "-r", str(FPS), tmp])
        os.replace(tmp, out); scene_files.append(out)
    # 3) Zusammenfügen + Ton
    audio = np.concatenate([x["audio"] for x in plan])
    import wave
    wav = f"{work}/ton.wav"
    with wave.open(wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
    lf = f"{work}/alle.txt"
    open(lf, "w").write("".join(f"file '{os.path.basename(s)}'\n" for s in scene_files))
    run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lf, "-c", "copy", f"{work}/bild.mp4"])
    tmp = f"{OUT}/{pid}.tmp.mp4"
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{work}/bild.mp4", "-i", wav, "-map", "0:v", "-map", "1:a",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "64k", "-ac", "1", "-movflags", "+faststart", "-shortest", tmp])
    os.replace(tmp, f"{OUT}/{pid}.mp4")
    open(f"{OUT}/{pid}.vtt", "w", encoding="utf-8").write("\n".join(vtt))
    run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{work}/poster.png", "-vf", "scale=640:-2", "-q:v", "4", f"{OUT}/{pid}.jpg"])
    return total / FPS

def main():
    spec_file, only = sys.argv[1], set(sys.argv[2:])
    specs = parse(spec_file)
    man_path = f"{OUT}/liste.json"
    man = json.load(open(man_path)) if os.path.exists(man_path) else {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(); page = b.new_page(viewport={"width": W, "height": H})
        for pid, spec in specs.items():
            if only and pid not in only: continue
            t = time.time()
            d = build(spec, page, f"{ROOT}/work/{pid}")
            man[pid] = round(d)
            json.dump(man, open(man_path, "w"), indent=0, sort_keys=True)
            mb = os.path.getsize(f"{OUT}/{pid}.mp4") / 1e6
            print(f"{pid}: {d/60:.1f} Min, {mb:.1f} MB, {time.time()-t:.0f}s", flush=True)
            shutil.rmtree(f"{ROOT}/work/{pid}", ignore_errors=True)
        b.close()

if __name__ == "__main__":
    main()
