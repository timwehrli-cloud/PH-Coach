/* =====================================================================
   PH-Coach · Platzhalter-Inhalt
   Erzeugt pro Fach Kapitel, Lernkarten und Prüfungsfragen als Platzhalter,
   damit man den Aufbau sieht. Wird ersetzt, sobald der echte Inhalt da ist.
   ===================================================================== */
window.PHC_PLATZHALTER = function (f) {
  const kapitel = f.kapitel.map((titel, i) => {
    const n = i + 1, id = "k" + n;
    return {
      id, titel,
      kurz: "Kurze Zusammenfassung des Kapitels – folgt mit dem Semesterinhalt.",
      abschnitte: [
        { titel: "Worum es geht",
          html: "<p>Hier steht später die Einführung ins Thema. Der Text wird aus den Unterlagen des Semesters zusammengefasst und in gut lesbare Abschnitte aufgeteilt.</p><p>Wichtige <strong>Fachbegriffe</strong> werden hervorgehoben und kurz erklärt.</p>",
          bild: { titel: "Grafik " + n + ".1", beschreibung: "Übersichtsgrafik zum Thema (Platzhalter)" } },
        { titel: "Die wichtigsten Punkte",
          html: "<ul><li>Erster Kernpunkt – folgt</li><li>Zweiter Kernpunkt – folgt</li><li>Dritter Kernpunkt – folgt</li></ul>",
          merke: "Merksatz: Das Wichtigste aus diesem Abschnitt in einem Satz." },
        { titel: "Bezug zum Unterricht",
          html: "<p>Wie zeigt sich das Thema im Unterricht auf der Primarstufe? Beispiele und Bezüge zum Lehrplan 21 folgen hier.</p>",
          bild: { titel: "Grafik " + n + ".2", beschreibung: "Beispiel aus der Praxis (Platzhalter)" } }
      ]
    };
  });

  const karten = [];
  kapitel.forEach((k, i) => {
    for (let j = 1; j <= 4; j++) {
      const mitBild = j === 1 || j === 3;
      karten.push({
        id: k.id + "-c" + j, kapitel: k.id,
        frage: "Lernkarte " + (i + 1) + "." + j + (mitBild ? ": Was zeigt diese Grafik?" : ": Frage zum Kapitel folgt."),
        antwort: "Antwort " + (i + 1) + "." + j + " – folgt mit dem Inhalt.",
        bildFrage: mitBild ? { titel: "Bild zur Karte " + (i + 1) + "." + j, beschreibung: "Bild folgt" } : null
      });
    }
  });

  const pool = [];
  kapitel.forEach((k, i) => {
    const n = i + 1;
    pool.push({ id: k.id + "-q1", kapitel: k.id, typ: "einfach", punkte: 1,
      frage: "Frage " + n + ".1 (Single Choice): Welche Aussage stimmt?",
      optionen: ["Antwort A (richtig)", "Antwort B", "Antwort C", "Antwort D"], loesung: 0,
      erklaerung: "Erklärung zur Lösung folgt." });
    pool.push({ id: k.id + "-q2", kapitel: k.id, typ: "mehrfach", punkte: 2,
      frage: "Frage " + n + ".2 (Multiple Choice): Welche Antworten sind richtig?",
      optionen: ["Richtig 1", "Falsch", "Richtig 2", "Auch falsch"], loesung: [0, 2] });
    pool.push({ id: k.id + "-q3", kapitel: k.id, typ: "richtigfalsch", punkte: 2,
      frage: "Frage " + n + ".3: Richtig oder falsch?",
      bild: n % 2 ? { titel: "Abbildung zur Frage " + n + ".3", beschreibung: "Bild folgt" } : null,
      aussagen: [{ text: "Diese Aussage ist richtig.", richtig: true }, { text: "Diese Aussage ist falsch.", richtig: false },
                 { text: "Auch diese Aussage ist richtig.", richtig: true }] });
    pool.push({ id: k.id + "-q4", kapitel: k.id, typ: "luecke", punkte: 1,
      frage: "Frage " + n + ".4 (Lücke): Der Fachbegriff heisst ___. (Platzhalter-Lösung: «Test»)",
      loesung: ["Test"] });
    pool.push({ id: k.id + "-q5", kapitel: k.id, typ: "offen", punkte: 3,
      frage: "Frage " + n + ".5 (offen): Erkläre den Kernbegriff des Kapitels in eigenen Worten.",
      muster: "Musterlösung folgt. Erwartet werden drei Punkte: (1) … (2) … (3) …" });
  });

  return { id: f.id, name: f.name, lang: f.lang, icon: f.icon, platzhalter: true,
    kapitel, karten, pruefung: { anzahl: 12, minuten: 30, pool } };
};
