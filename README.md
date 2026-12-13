# PH-Coach · Prüfungsvorbereitung

Lernportal zur Prüfungsvorbereitung (PH FHNW) für **NMG** und **Sporttheorie**.

## Für Lernende
- Account wählen und mit dem **Emoji-Code** (4 Emojis) anmelden.
- Fach wählen (NMG oder Sporttheorie) – oben rechts jederzeit wechselbar.
- **Theorie lernen:** Semesterthemen in Kapiteln, «Als gelesen markieren» wird gespeichert.
- **Lernkarten:** Frage (teils mit Bild) → Antwort → Selbsteinschätzung: gewusst · teils · nicht · gar nicht. Schwaches kommt öfter.
- **Prüfungssimulator:** prüfungsähnliche Fragen (Single/Multiple Choice, richtig/falsch, Lückentext, offene Fragen) mit Zeitlimit → theoretische Note 1–6.

## Adminbereich
Link «Adminbereich» auf der Startseite (oder `#/admin`). Login mit dem Supabase-Konto (gleich wie Astrolab). Accounts erstellen, Code ändern, Fortschritt sehen, Login-Infos kopieren.

## Inhalt
`js/inhalt/nmg.js` und `js/inhalt/sport.js` (Aufbau im Kopf von `nmg.js` beschrieben). Bilder in `bilder/` ablegen und mit `bild: { titel, beschreibung, src: "bilder/…" }` einbinden.

## Technik
- Statische Webseite (GitHub Pages), Daten im Supabase-Projekt `astrolab` in eigenen `pl_`-Tabellen. Schema: `supabase/schema.sql`.
- `?demo=1` → Demo-Modus, alles nur auf diesem Gerät.
- Die Datenbank wird über den Wachhalte-Workflow von Astrolab wach gehalten.

## Inhalte

- `js/inhalt/nmg-1.js`, `nmg-2.js`, `nmg-3.js` → zusammengesetzt in `nmg.js` (14 Kapitel, 100 Lernpakete, davon 37 ⭐ Sternstoff von Knöpke mit Originalfolien in `bilder/nmg/`)
- `js/inhalt/sport-1.js`, `sport-2.js` → zusammengesetzt in `sport.js` (5 Prüfungsthemen, 43 Lernpakete, Grafiken in `bilder/sport/`)
- Bausteine für Fragen und Karten: `js/inhalt/helfer.js`

## Freunde, Chat, Profil, Darkmode

- Accounts schicken sich Freundschaftsanfragen; Freunde können chatten und sehen gegenseitig ihr Profil (erledigte Pakete, Kapitel, Karten, Probeprüfungen, Erfolge – ohne Prüfungsantworten).
- Datenbank dazu: `supabase/social.sql` (Tabellen `pl_friends`, `pl_messages`, Funktionen `pl_social`, `pl_friend`, `pl_chat`, `pl_send`, `pl_profile`). Chats sind privat, auch der Adminbereich liest sie nicht.
- Darkmode: Menü oben rechts (bzw. 🌙 auf der Anmeldeseite); ohne Wahl folgt er der Systemeinstellung.

## Erklärvideos

Zu allen 100 NMG-Lernpaketen gibt es ein Erklärvideo mit Sprecher (Ordner `videos/nmg/`, Liste in `js/inhalt/videos.js`).
Das Video erscheint oben im Lernpaket, mit Untertiteln. Texte und Renderskript liegen in `werkzeuge/videos/`.

## Eigenes Profil

Unter «⚙️ Profilbild & Code ändern» (Menü oben rechts oder im Profil) wählt jede Person ihr Profilbild aus 130 Emojis und ändert ihren Emoji-Code: bisherigen Code eingeben → neuen Code wählen → wiederholen. Datenbankfunktion: `supabase/profil.sql` (`pl_update_me`; 5 Fehlversuche → 2 Minuten Sperre, danach werden die anderen Geräte abgemeldet).

## «Keine Motivation»

Roter Knopf unten auf der Fachübersicht und der Fachauswahl. Er öffnet ein bildschirmfüllendes Motivationsvideo (`js/motivation.js`), das im Takt der Tonspur `motivation/motivation.m4a|ogg` animiert ist: mit Namen, Lernstand und Tagen bis zur Prüfung. Tonspur (Beat, Effekte, Sprecher) und Zeitplan (`js/motivation-daten.js`) erzeugt `werkzeuge/motivation/make.py`.

## Zusammenfassung als PDF
Auf der Fachübersicht und auf der Seite «Theorie lernen» gibt es den Knopf **«Zusammenfassung laden»**. Er lädt pro Fach ein PDF herunter:
Titelblatt, anklickbares Inhaltsverzeichnis, «Auf einen Blick» (alle Pakete mit Merksätzen), alle Kapitel ausführlich
(NMG mit Knöpkes Sternfolien), Lernkarten zum Abdecken im Anhang.

Die PDFs entstehen direkt aus `js/inhalt/*.js`. Nach einer Inhaltsänderung neu erzeugen:
`python3 werkzeuge/zusammenfassung/make.py` (braucht node, Playwright mit Chromium, pypdf, Pillow).
Das Skript schreibt die PDFs nach `zusammenfassung/` und aktualisiert `js/inhalt/zusammenfassung.js` (Seitenzahl, Grösse, Stand).

## Benachrichtigungen
Neue Chatnachrichten und Freundschaftsanfragen erscheinen als rotes Abzeichen beim 👥-Symbol oben, als kurze Meldung oben rechts
(antippen öffnet den Chat), im Menü und als Zahl im Browser-Tab. Die Seite schaut alle 15 Sekunden nach und sofort, wenn man zurück in den Tab wechselt.
