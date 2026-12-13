/* =====================================================================
   PH-Coach · Inhalt NMG (FW NMG 2, HS 2026)
   Teile: nmg-1.js (Sitzungen 1–5), nmg-2.js (Knöpke 6, 7, 10, 11 – ⭐ Sternstoff),
          nmg-3.js (Ruesch 8, 9, 12, 13 + Handreichung)
   Aufbau der Daten: siehe js/inhalt/helfer.js
   ===================================================================== */
(function () {
  const N = window.PHC_NMG || { kapitel: [], karten: [], pool: [] };
  const order = (a, b) => a.id.localeCompare(b.id, "de", { numeric: true });
  const kap = N.kapitel.slice().sort(order);
  // Sternmarkierung von Kapiteln an Karten/Fragen ohne eigenes Flag weitergeben? Nein: nur explizit markierte zählen.
  window.PHC_INHALT = window.PHC_INHALT || {};
  window.PHC_INHALT.nmg = {
    id: "nmg", name: "NMG", lang: "Phänomene des Sachunterrichts · FW NMG 2", icon: "🌍",
    kapitel: kap, karten: N.karten, pruefung: {
      anzahl: 26, minuten: 60, modus: "note",
      typen: ["einfach", "mehrfach", "richtigfalsch", "luecke", "zuordnung"],
      termin: "Mittwoch, 16.12.2026, 18:15–20:15 · Präsenz am Studienstandort · Moodle-Prüfung", datum: "2026-12-16T18:15:00",
      kurz: "Moodle-Stil: Single/Multiple Choice, Zuordnung, Kurzantwort.",
      info: `<ul><li><b>Moodle-Prüfung</b> in Präsenz (LNW-Fenster 18:15–20:15).</li><li><b>Fragetypen:</b> Single Choice · Multiple Choice (<b>falsche Kreuze geben Abzug</b>) · Drag &amp; Drop / Zuordnung (<b>kein Abzug</b>, also immer alles zuordnen) · Kurzantwort (Fachbegriff korrekt schreiben).</li><li><b>Niveaus:</b> A = Anwendungsleistung (Begriff/Modell auf Situation anwenden), B = Verstehensleistung (Konzepte verbinden und begründen).</li><li><b>Prüfungsrelevante Literatur:</b> Handreichung Sachunterricht · Faist et al. 2024 (Stoffströme) · Gryl 2025 · POLIS 11 · Geschlechtsorgane · bei Knöpke: Bergmann &amp; Rohrbach 2015, GDSU Geo + Hist, von Reeken 2022.</li><li><b>⭐ Knöpke:</b> Folien und Literatur mit Stern sind besonders relevant.</li></ul><p class="small muted">Dauer und Fragenzahl der echten Prüfung sind in den Unterlagen nicht angegeben – der Simulator nimmt 26 Fragen in 60 Minuten an.</p>`,
      pool: N.pool
    }
  };
})();
