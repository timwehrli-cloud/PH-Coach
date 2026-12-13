/* =====================================================================
   PH-Coach · Inhalt NMG
   PLATZHALTER – der echte Inhalt folgt (aus den Semesterunterlagen).

   Aufbau (gleich für jedes Fach):
   kapitel:  [{ id, titel, kurz, abschnitte: [{ titel, html, bild?, merke? }] }]
   karten:   [{ id, kapitel, frage, antwort, bildFrage?, bildAntwort? }]
   pruefung: { anzahl, minuten, pool: [Frage] }
     Frage.typ: "einfach"       optionen[], loesung = Index
                "mehrfach"      optionen[], loesung = [Indizes]
                "richtigfalsch" aussagen: [{ text, richtig }]
                "luecke"        loesung = ["Antwort", "Variante", …]
                "offen"         muster = Musterlösung (Selbsteinschätzung)
   bild:     { titel, beschreibung, src? }  → ohne src wird ein Platzhalter gezeigt
   ===================================================================== */
window.PHC_INHALT = window.PHC_INHALT || {};
window.PHC_INHALT.nmg = window.PHC_PLATZHALTER({
  id: "nmg",
  name: "NMG",
  lang: "Natur, Mensch, Gesellschaft",
  icon: "🌍",
  kapitel: [
    "Platzhalter-Thema 1",
    "Platzhalter-Thema 2",
    "Platzhalter-Thema 3",
    "Platzhalter-Thema 4",
    "Platzhalter-Thema 5"
  ]
});
