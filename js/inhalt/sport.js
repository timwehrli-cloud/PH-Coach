/* =====================================================================
   PH-Coach · Inhalt Sporttheorie (FWFDBS11 Grundlagen Bewegung und Sport 1, HS 2026)
   Teile: sport-1.js (Themen 1–3), sport-2.js (Themen 4–5)
   ===================================================================== */
(function () {
  const S = window.PHC_SPORT || { kapitel: [], karten: [], pool: [] };
  window.PHC_INHALT = window.PHC_INHALT || {};
  window.PHC_INHALT.sport = {
    id: "sport", name: "Sporttheorie", lang: "Grundlagen Bewegung und Sport 1 · FWFDBS11", icon: "🏃",
    kapitel: S.kapitel, karten: S.karten, pruefung: {
      punkteZiel: 40, minuten: 60, modus: "bestanden", bestehen: 0.6,
      typen: ["offen", "einfach", "mehrfach", "richtigfalsch", "luecke", "zuordnung"],
      termin: "Letzte Seminarsitzung (KW 51) · Präsenzpflicht · Papier, closed book",
      kurz: "40 Punkte, je Thema ca. 8 Punkte, bestanden ab 60 %.",
      info: `<ul><li><b>Schriftliche Theorieprüfung</b> in der letzten Seminarsitzung (KW 51) – <b>Papier und Stift, closed book</b>.</li><li><b>40 Punkte</b> aus den <b>5 Themen</b>: Ziele und Aufgaben · Pädagogische Perspektiven / mehrperspektivischer Unterricht · Spielen lernen · Motorische Fähigkeiten verbessern · Motorische Fertigkeiten vermitteln.</li><li><b>Bewertung:</b> bestanden / nicht bestanden, Grenze <b>60 %</b> (= 24 von 40 Punkten).</li><li>Die Lernziele und Leitfragen der Lernaufgaben sind die beste Vorlage für die Prüfungsfragen.</li><li>Der praktische Teil (Korbleger, Wurf aus dem 3-Schritt-Anlauf, Rope Skipping) wird hier nicht simuliert.</li></ul><p class="small muted">Im Simulator schreibst du offene Antworten und bewertest sie danach selbst anhand der Musterlösung. Die Dauer der echten Prüfung steht nicht in den Unterlagen – der Simulator nimmt 60 Minuten an.</p>`,
      pool: S.pool
    }
  };
})();
