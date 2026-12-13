#!/usr/bin/env python3
"""PH-Coach · Zusammenfassungen als PDF erzeugen (NMG und Sport).

Aufruf im Repo-Ordner:  python3 werkzeuge/zusammenfassung/make.py [nmg] [sport]
Ergebnis:               zusammenfassung/PH-Coach_Zusammenfassung_NMG.pdf (bzw. _Sport.pdf)

Braucht: node, Python 3 mit playwright (Chromium), pypdf und Pillow.
Die Inhalte kommen direkt aus js/inhalt/*.js – nach einer Inhaltsänderung
einfach dieses Skript nochmals laufen lassen.
"""
import datetime
import hashlib
import html
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

from PIL import Image
from playwright.sync_api import sync_playwright
from pypdf import PdfReader, PdfWriter

HIER = pathlib.Path(__file__).resolve().parent
ROOT = HIER.parents[1]
OUT = ROOT / "zusammenfassung"
STAND = datetime.date.today().strftime("%d.%m.%Y")
URL = "timwehrli-cloud.github.io/PH-Coach"

FACH = {
    "nmg":   {"acc": "#1F7A5A", "soft": "#E1F0E8", "ink": "#155C43", "datei": "PH-Coach_Zusammenfassung_NMG.pdf"},
    "sport": {"acc": "#D2502A", "soft": "#FBE5DB", "ink": "#A63B1C", "datei": "PH-Coach_Zusammenfassung_Sport.pdf"},
}

STERN = ('<svg class="st" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l2.95 6.27 6.88.83-5.07 4.72 '
         '1.33 6.8L12 17.42l-6.09 3.4 1.33-6.8L2.17 9.3l6.88-.83z"/></svg>')
LOGO = ('<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="11" '
        'fill="#1C2230"/><path d="M11 21.5l6 6 12-14" fill="none" stroke="#F2B33D" stroke-width="4.2" '
        'stroke-linecap="round" stroke-linejoin="round"/></svg>')

esc = html.escape


def lade_inhalt():
    raw = subprocess.run(["node", str(HIER / "inhalt.js")], check=True, capture_output=True, text=True).stdout
    return json.loads(raw)


def inhalt_html(s):
    """Lerninhalt (HTML aus js/inhalt) für den Druck aufbereiten."""
    return (s or "").replace("⭐", STERN)


def norm(s):
    return re.sub(r"\s+", "", s or "")


# ---------------------------------------------------------------- Bilder
_bildcache = {}


def bild_pfad(src, tmp, breite=1100, qualitaet=82):
    """Folienbilder verkleinert einbinden (hält das PDF klein, bleibt scharf genug)."""
    if (src, breite) in _bildcache:
        return _bildcache[(src, breite)]
    quelle = ROOT / src
    if not quelle.exists():
        return None
    ziel = tmp / (f"b{breite}_" + src.replace("/", "_"))
    im = Image.open(quelle).convert("RGB")
    if im.width > breite:
        im = im.resize((breite, round(im.height * breite / im.width)), Image.LANCZOS)
    im.save(ziel, "JPEG", quality=qualitaet)
    _bildcache[(src, breite)] = ziel.as_uri()
    return _bildcache[(src, breite)]


# ---------------------------------------------------------------- CSS
FONTS = """
@font-face{font-family:Atk;font-weight:400;font-style:normal;src:url(fonts/atkinson-hyperlegible-latin-400-normal.woff2)}
@font-face{font-family:Atk;font-weight:700;font-style:normal;src:url(fonts/atkinson-hyperlegible-latin-700-normal.woff2)}
@font-face{font-family:Atk;font-weight:400;font-style:italic;src:url(fonts/atkinson-hyperlegible-latin-400-italic.woff2)}
@font-face{font-family:Atk;font-weight:700;font-style:italic;src:url(fonts/atkinson-hyperlegible-latin-700-italic.woff2)}
@font-face{font-family:Bric;font-weight:500;src:url(fonts/bricolage-grotesque-latin-500-normal.woff2)}
@font-face{font-family:Bric;font-weight:700;src:url(fonts/bricolage-grotesque-latin-700-normal.woff2)}
@font-face{font-family:Bric;font-weight:800;src:url(fonts/bricolage-grotesque-latin-800-normal.woff2)}
"""

BASIS = """
:root{--ink:#1C2230;--ink2:#3B4354;--muted:#6B7385;--line:#DDE2EA;--paper:#F6F7F9;
--star:#3D6BD8;--star-ink:#2C4FA8;--star-bg:#E8EEFC;--star-line:#C8D5F5}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:Atk,"DejaVu Sans",sans-serif;color:var(--ink);font-size:10pt;line-height:1.45}
h1,h2,h3,h4{font-family:Bric,Atk,sans-serif;line-height:1.15;margin:0;letter-spacing:-.01em}
b,strong{font-weight:700}
.st{width:1em;height:1em;fill:var(--star);vertical-align:-.13em;flex:none}
"""

KORPUS = """
@page{size:A4}
a{color:inherit;text-decoration:none}
.eyebrow{font-family:Bric;font-weight:700;font-size:9pt;color:var(--acc);margin-bottom:3pt}
h1{font-size:26pt;font-weight:800;margin-bottom:10pt}
.neu{break-before:page}

/* Inhaltsverzeichnis */
.toc{width:100%;border-collapse:collapse;margin:2pt 0 12pt}
.toc td{padding:3.6pt 0;border-bottom:1px solid var(--line);vertical-align:middle}
.toc td.n{width:30pt}
.toc .nr{display:inline-grid;place-items:center;width:19pt;height:19pt;border-radius:6pt;background:var(--soft);color:var(--acc-ink);
  font-family:Bric;font-weight:800;font-size:10pt}
.toc .nr.x{background:var(--ink);color:#fff;font-size:8pt}
.toc b{font-family:Bric;font-weight:700;font-size:10.5pt;display:block}
.toc small{color:var(--muted);font-size:8pt;display:flex;align-items:center;gap:3pt}
.toc td.pg{text-align:right;font-family:Bric;font-weight:700;color:var(--acc-ink);white-space:nowrap;width:48pt}
.zwei{display:grid;grid-template-columns:1.15fr 1fr;gap:12pt;margin-bottom:16pt}
.box{border:1px solid var(--line);border-radius:9pt;padding:9pt 11pt;break-inside:avoid;font-size:8.8pt;line-height:1.38}
.box h3{font-size:11pt;margin-bottom:4pt}
.box ul{margin:0;padding-left:13pt}.box li{margin:2.5pt 0}
.box p{margin:4pt 0}
.box.pruef{background:var(--soft);border-color:transparent}
.termin{font-weight:700;color:var(--acc-ink)}
.box .small,.box .muted{font-size:8.5pt;color:var(--muted)}
.leg{display:flex;gap:6pt;align-items:flex-start;margin:5pt 0}
.leg .st{font-size:12pt;margin-top:1pt}
.mk{display:inline-block;background:var(--soft);color:var(--acc-ink);font-weight:700;font-size:8pt;border-radius:4pt;padding:0 5pt}

/* Auf einen Blick */
.lead{color:var(--ink2);margin:0 0 10pt}
.ub{break-inside:avoid;border-left:3pt solid var(--acc);padding:2pt 0 2pt 10pt;margin:0 0 11pt}
.ub h3{font-size:12pt;display:flex;gap:6pt;align-items:baseline}
.ub h3 .nr{color:var(--acc)}
.ub h3 small{font-family:Atk;font-weight:400;font-size:8.5pt;color:var(--muted)}
.ub .kurz{margin:1pt 0 4pt;color:var(--ink2);font-style:italic}
.ub ul{margin:0;padding:0;list-style:none}
.ub li{margin:2.5pt 0;padding-left:16pt;position:relative;font-size:9.4pt}
.ub li::before{content:"";position:absolute;left:4pt;top:5.5pt;width:4.5pt;height:4.5pt;border-radius:50%;background:var(--acc)}
.ub li.s::before{display:none}
.ub li.s .st{position:absolute;left:1pt;top:1.5pt;font-size:10pt}
.ub li .m{display:block;color:var(--ink2);font-size:9pt}
.ub li .m::before{content:"Merke: ";font-weight:700;color:var(--acc-ink)}
.ub li .pid{color:var(--muted);font-size:8pt;margin-right:3pt}

/* Kapitel */
.kap-head{display:flex;gap:12pt;align-items:center;background:var(--acc);color:#fff;border-radius:12pt;padding:14pt 16pt;margin-bottom:10pt}
.kap-nr{flex:none;width:44pt;height:44pt;border-radius:11pt;background:rgba(255,255,255,.18);display:grid;place-items:center;
  font-family:Bric;font-weight:800;font-size:22pt}
.kap-head .eyebrow{color:rgba(255,255,255,.85);margin-bottom:2pt}
.kap-head h2{font-size:19pt;font-weight:800}
.kap-head .kurz{margin:4pt 0 0;font-size:9.5pt;opacity:.92}
.hinweis{background:var(--paper);border-radius:8pt;padding:7pt 10pt;margin:0 0 10pt;font-size:9.4pt}
.hinweis p{margin:0}
.pk{margin:0 0 12pt;padding-top:2pt}
.pk h3{font-size:12.5pt;font-weight:700;display:flex;align-items:baseline;gap:6pt;margin:0 0 4pt;break-after:avoid}
.pk h3 .pnr{color:var(--acc);font-weight:800;flex:none}
.pk.s{border-left:3pt solid var(--star);padding-left:9pt}
.sb{display:inline-flex;align-items:center;gap:3pt;background:var(--star-bg);color:var(--star-ink);border:1px solid var(--star-line);
  border-radius:99pt;padding:0 6pt;font-family:Atk;font-weight:700;font-size:7.8pt;white-space:nowrap;align-self:center}
.pk p{margin:0 0 5pt}
.pk ul,.pk ol{margin:0 0 5pt;padding-left:15pt}
.pk li{margin:1.5pt 0}
.pk li>ul,.pk li>ol{margin:1.5pt 0 2pt}
.pk em{color:var(--ink2)}
.pk .small{font-size:8.5pt}.pk .muted{color:var(--muted)}
.tbl{margin:3pt 0 7pt}
.tbl table{width:100%;border-collapse:collapse;font-size:8.7pt;line-height:1.35}
.tbl th{background:var(--soft);color:var(--acc-ink);text-align:left;font-weight:700;padding:4pt 5pt}
.tbl td{padding:4pt 5pt;border-bottom:1px solid var(--line);vertical-align:top}
.tbl tr{break-inside:avoid}
.tbl thead{display:table-header-group}
figure{margin:4pt 0 8pt;break-inside:avoid;text-align:center}
figure img{max-width:100%;max-height:72mm;border:1px solid var(--line);border-radius:6pt}
figcaption{font-size:8pt;color:var(--muted);margin-top:2pt}
.folien{display:grid;grid-template-columns:1fr 1fr;gap:7pt;margin:4pt 0 7pt;break-inside:avoid}
.folien figure{margin:0}.folien img{width:100%;max-height:none;border-color:var(--star-line)}
.folien figcaption{display:flex;align-items:center;justify-content:center;gap:3pt;color:var(--star-ink)}
.merke{break-inside:avoid;background:var(--soft);border-radius:8pt;padding:6pt 10pt;margin:4pt 0 0;font-size:9.6pt}
.merke b{color:var(--acc-ink);margin-right:3pt}

/* Lernkarten */
.lk h3{font-size:12pt;margin:12pt 0 4pt;break-after:avoid;display:flex;gap:6pt}
.lk h3 .nr{color:var(--acc)}
.lk table{width:100%;border-collapse:collapse;font-size:8.8pt;line-height:1.35}
.lk th{text-align:left;font-size:8pt;color:var(--muted);font-weight:700;padding:2pt 5pt;border-bottom:1.5px solid var(--ink)}
.lk td{padding:4pt 5pt;border-bottom:1px solid var(--line);vertical-align:top}
.lk td.q{width:46%;font-weight:700}
.lk td.q .st{margin-right:3pt}
.lk tr{break-inside:avoid}
"""

COVER = """
@page{size:A4;margin:0}
html,body{width:210mm;height:297mm}
.cv{position:relative;width:210mm;height:297mm;overflow:hidden;background:#fff}
.oben{position:relative;height:178mm;background:var(--acc);color:#fff;padding:20mm 18mm;overflow:hidden}
.deko{position:absolute;border-radius:50%;border:2.2mm solid rgba(255,255,255,.12)}
.d1{width:150mm;height:150mm;right:-48mm;top:-40mm}
.d2{width:92mm;height:92mm;right:-6mm;top:4mm;border-color:rgba(255,255,255,.09)}
.d3{width:60mm;height:60mm;left:-22mm;bottom:-26mm;background:rgba(255,255,255,.08);border:0}
.brand{position:relative;display:flex;align-items:center;gap:9pt;font-family:Bric;font-weight:800;font-size:17pt}
.brand .logo{width:30pt;height:30pt}
.titel{position:absolute;left:18mm;right:18mm;bottom:20mm}
.kicker{font-family:Bric;font-weight:700;font-size:20pt;opacity:.9}
.fach{font-family:Bric;font-weight:800;font-size:96pt;line-height:.95;letter-spacing:-.03em;margin:4pt 0 8pt}
.lang{font-size:14pt;opacity:.92}
.unten{padding:14mm 18mm 0}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:8pt}
.stats div{background:var(--soft);border-radius:10pt;padding:9pt 11pt}
.stats b{display:block;font-family:Bric;font-weight:800;font-size:24pt;color:var(--acc-ink);line-height:1.05}
.stats span{font-size:9pt;color:var(--ink2);display:flex;align-items:center;gap:3pt}
.pr{margin-top:11mm;display:flex;gap:10pt;align-items:flex-start}
.pr .ic{flex:none;width:28pt;height:28pt;border-radius:8pt;background:var(--ink);display:grid;place-items:center}
.pr .ic svg{width:15pt;height:15pt}
.pr small{display:block;font-size:8.5pt;color:var(--muted);font-weight:700}
.pr b{display:block;font-family:Bric;font-weight:700;font-size:14pt;line-height:1.2}
.pr span{display:block;color:var(--ink2);font-size:10pt;margin-top:2pt}
.fuss{position:absolute;left:18mm;right:18mm;bottom:13mm;display:flex;justify-content:space-between;font-size:8.5pt;color:var(--muted);
  border-top:1px solid var(--line);padding-top:6pt}
"""


def vars_css(f):
    return f":root{{--acc:{f['acc']};--soft:{f['soft']};--acc-ink:{f['ink']}}}"


def doc(css, body):
    return f'<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>{FONTS}{BASIS}{css}</style></head><body>{body}</body></html>'


# ---------------------------------------------------------------- Bausteine
def stats(F):
    pk = [p for k in F["kapitel"] for p in k["pakete"]]
    return {"kap": len(F["kapitel"]), "pk": len(pk), "stern": sum(1 for p in pk if p.get("stern")), "karten": len(F["karten"])}


def cover_html(fid, F):
    st = stats(F)
    teile = [t.strip() for t in F["pruefung"].get("termin", "").split("·")]
    kacheln = [(st["kap"], "Kapitel"), (st["pk"], "Lernpakete")]
    kacheln.append((st["stern"], STERN + " Sternpakete") if st["stern"] else (st["kap"], "Prüfungsthemen"))
    kacheln.append((st["karten"], "Lernkarten"))
    kal = ('<svg viewBox="0 0 24 24" fill="none" stroke="#F2B33D" stroke-width="2.4" stroke-linecap="round">'
           '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>')
    body = f"""<div class="cv">
  <div class="oben"><div class="deko d1"></div><div class="deko d2"></div><div class="deko d3"></div>
    <div class="brand">{LOGO}PH-Coach</div>
    <div class="titel"><div class="kicker">Zusammenfassung</div><div class="fach" style="font-size:{min(96, int(470 / (0.62 * len(F['name']))))}pt">{esc(F['name'])}</div>
      <div class="lang">{esc(F['lang'])}</div></div></div>
  <div class="unten">
    <div class="stats">{''.join(f'<div><b>{n}</b><span>{t}</span></div>' for n, t in kacheln)}</div>
    <div class="pr"><div class="ic">{kal}</div><div><small>Prüfung</small><b>{esc(teile[0])}</b>
      <span>{esc(' · '.join(teile[1:]))}</span></div></div>
  </div>
  <div class="fuss"><span>Stand {STAND} · erstellt aus den Lernpaketen von PH-Coach</span><span>{URL}</span></div>
</div>"""
    return doc(vars_css(FACH[fid]) + COVER, body)


def body_html(fid, F, seiten, tmp):
    st = stats(F)
    kap = F["kapitel"]
    n = len(kap)
    sp = lambda key: f"S. {seiten[key]}" if key in seiten else "S. –"

    # --- Inhalt
    zeilen = [f'<tr><td class="n"><span class="nr x">Kurz</span></td><td><a href="#ueberblick"><b>Auf einen Blick</b>'
              f'<small>Alle Kapitel mit Lernpaketen und Merksätzen auf wenigen Seiten</small></a></td><td class="pg">{sp("ueberblick")}</td></tr>']
    for i, k in enumerate(kap, 1):
        s = sum(1 for p in k["pakete"] if p.get("stern"))
        info = f'{esc(k.get("dozent", ""))} · {len(k["pakete"])} Lernpakete' + (f' · {STERN} {s} Sternstoff' if s else "")
        zeilen.append(f'<tr><td class="n"><span class="nr">{i}</span></td><td><a href="#{k["id"]}"><b>{esc(k["titel"])}</b>'
                      f'<small>{info}</small></a></td><td class="pg">{sp(k["id"])}</td></tr>')
    zeilen.append(f'<tr><td class="n"><span class="nr x">Anh.</span></td><td><a href="#lernkarten"><b>Lernkarten zum Selbsttest</b>'
                  f'<small>{st["karten"]} Fragen mit Antworten – Antwortspalte abdecken und abfragen</small></a></td><td class="pg">{sp("lernkarten")}</td></tr>')
    pr = F["pruefung"]
    legende = []
    if st["stern"]:
        legende.append(f'<div class="leg">{STERN}<div><b>Sternstoff:</b> auf den Folien mit blauem Stern markiert (Knöpke) – '
                       f'besonders prüfungsrelevant, auf jeden Fall lernen.</div></div>')
    legende.append('<div class="leg"><span class="mk">Merke</span><div>Das Wichtigste eines Lernpakets in einem Satz.</div></div>')
    legende.append(f'<div class="leg"><span class="mk">Online</span><div>Alle Pakete gibt es auch im PH-Coach – mit Lernkarten, Quiz und '
                   f'Prüfungssimulator{", dazu ein Erklärvideo pro Paket" if fid == "nmg" else ""}.</div></div>')
    boxen = f"""<div class="zwei">
    <div class="box pruef"><h3>Die Prüfung</h3><p class="termin">{esc(pr.get('termin', ''))}</p>{inhalt_html(pr.get('info', ''))}</div>
    <div class="box"><h3>So liest du diese Zusammenfassung</h3>{''.join(legende)}</div></div>"""
    viele = n > 8          # langes Inhaltsverzeichnis: Kästen auf die nächste Seite, vor den Überblick
    start = f"""<section>
  <div class="eyebrow">Zusammenfassung {esc(F['name'])} · Stand {STAND}</div><h1>Inhalt</h1>
  <table class="toc">{''.join(zeilen)}</table>{'' if viele else boxen}</section>"""

    # --- Auf einen Blick
    ub = []
    for i, k in enumerate(kap, 1):
        li = []
        for j, p in enumerate(k["pakete"], 1):
            m = f'<span class="m">{esc(p["merke"])}</span>' if p.get("merke") else ""
            li.append(f'<li class="{"s" if p.get("stern") else ""}">{STERN if p.get("stern") else ""}'
                      f'<span class="pid">{i}.{j}</span><b>{esc(p["titel"])}</b>{m}</li>')
        ub.append(f'<div class="ub"><h3><span class="nr">{i}</span>{esc(k["titel"])}<small>{esc(k.get("dozent", ""))}</small></h3>'
                  f'<p class="kurz">{esc(k.get("kurz", ""))}</p><ul>{"".join(li)}</ul></div>')
    blick = f"""<section class="neu" id="ueberblick">{boxen if viele else ''}<div class="eyebrow">Alle Kapitel auf einen Blick</div><h1>Das Wichtigste in Kürze</h1>
  <p class="lead">Jedes Kapitel mit seinen Lernpaketen{' (' + STERN + ' = Sternstoff)' if st['stern'] else ''} und den Merksätzen –
  ideal für die letzte Repetition. Die Nummern verweisen auf die ausführlichen Pakete ab Kapitel 1.</p>{''.join(ub)}</section>"""

    # --- Kapitel
    kapitel = []
    for i, k in enumerate(kap, 1):
        pakete = []
        for j, p in enumerate(k["pakete"], 1):
            fig = ""
            b = p.get("bild")
            if b and b.get("src"):
                uri = bild_pfad(b["src"], tmp)
                if uri:
                    fig = f'<figure><img src="{uri}" alt=""><figcaption>{esc(b.get("beschreibung", ""))}</figcaption></figure>'
            fol = [(bild_pfad(f["src"], tmp, 820, 76), f.get("titel", "")) for f in p.get("folien") or []]
            if any(u for u, _ in fol):
                zeichen = STERN if p.get("stern") else ""
                fig += '<div class="folien">' + "".join(
                    f'<figure><img src="{u}" alt=""><figcaption>{zeichen}Originalfolie · {esc(t)}</figcaption></figure>'
                    for u, t in fol if u) + "</div>"
            merke = f'<div class="merke"><b>Merke</b>{esc(p["merke"])}</div>' if p.get("merke") else ""
            badge = f'<span class="sb">{STERN}Sternstoff</span>' if p.get("stern") else ""
            pakete.append(f'<article class="pk {"s" if p.get("stern") else ""}"><h3><span class="pnr">{i}.{j}</span>'
                          f'<span>{esc(p["titel"])}</span>{badge}</h3>{inhalt_html(p.get("html"))}{fig}{merke}</article>')
        hinweis = f'<div class="hinweis">{inhalt_html(k["hinweis"])}</div>' if k.get("hinweis") else ""
        kapitel.append(f"""<section class="neu" id="{k['id']}">
  <header class="kap-head"><div class="kap-nr">{i}</div><div><div class="eyebrow">Kapitel {i} von {n} · {esc(k.get('dozent', ''))}</div>
  <h2>{esc(k['titel'])}</h2><p class="kurz">{esc(k.get('kurz', ''))}</p></div></header>{hinweis}{''.join(pakete)}</section>""")

    # --- Lernkarten
    lk = []
    for i, k in enumerate(kap, 1):
        karten = [c for c in F["karten"] if c.get("kapitel") == k["id"]]
        if not karten:
            continue
        rows = "".join(f'<tr><td class="q">{STERN if c.get("stern") else ""}{esc(c["frage"])}</td><td>{esc(c["antwort"])}</td></tr>' for c in karten)
        lk.append(f'<h3><span class="nr">{i}</span>{esc(k["titel"])}</h3><table><tr><th>Frage</th><th>Antwort</th></tr>{rows}</table>')
    karten = f"""<section class="neu lk" id="lernkarten"><div class="eyebrow">Anhang: Lernkarten zum Selbsttest</div><h1>Lernkarten</h1>
  <p class="lead">Rechte Spalte mit einem Blatt abdecken, Antwort laut sagen, dann aufdecken. Online im PH-Coach geht das auch mit Selbstbewertung und Quiz.</p>
  {''.join(lk)}</section>"""

    return doc(vars_css(FACH[fid]) + KORPUS, start + blick + "".join(kapitel) + karten)


def fusszeile(F):
    return (f'<div style="width:100%;padding:0 16mm;display:flex;justify-content:space-between;font-family:Helvetica,Arial,sans-serif;'
            f'font-size:7.5pt;color:#8A90A0"><span>PH-Coach · Zusammenfassung {esc(F["name"])} · Stand {STAND}</span>'
            f'<span>Seite <span class="pageNumber"></span> von <span class="totalPages"></span></span></div>')


# ---------------------------------------------------------------- Rendern
def drucke(page, html_text, ziel, F=None):
    datei = HIER / "_druck.html"
    datei.write_text(html_text, encoding="utf-8")
    try:
        page.goto(datei.as_uri(), wait_until="load")
        page.evaluate("document.fonts.ready.then(() => true)")
        opts = dict(path=str(ziel), format="A4", print_background=True)
        if F is None:
            opts.update(margin={"top": "0", "bottom": "0", "left": "0", "right": "0"}, prefer_css_page_size=True)
        else:
            opts.update(margin={"top": "15mm", "bottom": "17mm", "left": "16mm", "right": "16mm"},
                        display_header_footer=True, header_template="<span></span>", footer_template=fusszeile(F))
        page.pdf(**opts)
    finally:
        datei.unlink(missing_ok=True)


def finde_seiten(pdf, F):
    """Startseite jedes Abschnitts (1 = erste Seite nach dem Titelblatt)."""
    texte = [norm(p.extract_text() or "") for p in PdfReader(str(pdf)).pages]
    marken = [("ueberblick", "AlleKapitelaufeinenBlick")]
    n = len(F["kapitel"])
    marken += [(k["id"], f"Kapitel{i}von{n}") for i, k in enumerate(F["kapitel"], 1)]
    marken.append(("lernkarten", "Anhang:LernkartenzumSelbsttest"))
    seiten, ab = {}, 0
    for key, m in marken:
        for idx in range(ab, len(texte)):
            if m in texte[idx]:
                seiten[key] = idx + 1
                ab = idx
                break
    return seiten


def baue(fid, F, browser):
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="phc_zf_"))
    try:
        page = browser.new_page()
        cover, body = tmp / "cover.pdf", tmp / "body.pdf"
        drucke(page, cover_html(fid, F), cover)
        drucke(page, body_html(fid, F, {}, tmp), body, F)            # 1. Durchgang: Seitenzahlen finden
        seiten = finde_seiten(body, F)
        drucke(page, body_html(fid, F, seiten, tmp), body, F)        # 2. Durchgang: mit Seitenzahlen
        kontrolle = finde_seiten(body, F)
        if kontrolle != seiten:
            print("  Hinweis: Seitenzahlen haben sich verschoben – dritter Durchgang")
            seiten = kontrolle
            drucke(page, body_html(fid, F, seiten, tmp), body, F)
        page.close()

        w = PdfWriter()
        w.append(str(cover), import_outline=False)
        w.append(str(body), import_outline=False)
        w.set_page_label(0, 0, prefix="Titel")
        w.set_page_label(1, len(w.pages) - 1, style="/D", start=1)
        w.add_outline_item("Inhalt", 1)
        w.add_outline_item("Auf einen Blick", seiten.get("ueberblick", 1))
        kap = w.add_outline_item("Kapitel", seiten.get(F["kapitel"][0]["id"], 1))
        for i, k in enumerate(F["kapitel"], 1):
            w.add_outline_item(f"{i} · {k['titel']}", seiten.get(k["id"], 1), parent=kap)
        w.add_outline_item("Anhang: Lernkarten", seiten.get("lernkarten", 1))
        w.page_mode = "/UseOutlines"
        w.add_metadata({"/Title": f"PH-Coach · Zusammenfassung {F['name']}", "/Author": "PH-Coach",
                        "/Subject": F["lang"], "/Creator": "PH-Coach (werkzeuge/zusammenfassung/make.py)"})
        OUT.mkdir(exist_ok=True)
        ziel = OUT / FACH[fid]["datei"]
        with open(ziel, "wb") as fh:
            w.write(fh)
        mb = round(ziel.stat().st_size / 1e6, 1)
        print(f"{fid}: {ziel.relative_to(ROOT)} · {len(w.pages)} Seiten · {mb} MB · Seiten {seiten}")
        return {"datei": str(ziel.relative_to(ROOT)), "seiten": len(w.pages), "mb": mb, "stand": STAND,
                "v": hashlib.sha1(ziel.read_bytes()).hexdigest()[:8]}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def schreibe_liste(info):
    """js/inhalt/zusammenfassung.js: sagt der Website, welche PDFs es gibt (Seiten, Grösse, Stand)."""
    p = ROOT / "js" / "inhalt" / "zusammenfassung.js"
    alt = {}
    if p.exists():
        m = re.search(r"window\.PHC_ZF = (\{.*\});", p.read_text(encoding="utf-8"), re.S)
        if m:
            alt = json.loads(m.group(1))
    alt.update(info)
    p.write_text("/* Automatisch erzeugt von werkzeuge/zusammenfassung/make.py – nicht von Hand ändern */\n"
                 "window.PHC_ZF = " + json.dumps(alt, ensure_ascii=False) + ";\n", encoding="utf-8")


def main():
    I = lade_inhalt()
    welche = [a for a in sys.argv[1:] if a in FACH] or list(FACH)
    info = {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for fid in welche:
            info[fid] = baue(fid, I[fid], browser)
        browser.close()
    schreibe_liste(info)


if __name__ == "__main__":
    main()
