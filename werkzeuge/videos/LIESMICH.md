# Erklärvideos (NMG)

- `texte/kNN.txt`: Sprechertexte und Bildschirmtexte pro Lernpaket (Format oben in `render.py`).
- `render.py`: erzeugt pro Paket `videos/nmg/<paket>.mp4` (1280×720), `.vtt` (Untertitel) und `.jpg` (Vorschaubild).
  Stimme: Piper «de-thorsten-low» (offline), Schriften Atkinson Hyperlegible / Bricolage Grotesque.
- Nach dem Rendern `js/inhalt/videos.js` aus `videos/nmg/liste.json` neu erzeugen (Länge in Sekunden pro Paket).
