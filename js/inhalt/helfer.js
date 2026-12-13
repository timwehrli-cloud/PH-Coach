/* =====================================================================
   PH-Coach · Bausteine für den Inhalt
   sc = Single Choice · mc = Multiple Choice · rf = richtig/falsch
   lu = Kurzantwort (Lückentext) · zu = Zuordnung (Drag & Drop) · of = offene Frage
   k  = Lernkarte · folie = Originalfolie als Bild
   ===================================================================== */
window.PHC_H = {
  sc: (id, kapitel, frage, optionen, loesung, o) => Object.assign({ id, kapitel, typ: "einfach", frage, optionen, loesung, punkte: 1 }, o || {}),
  mc: (id, kapitel, frage, optionen, loesung, o) => Object.assign({ id, kapitel, typ: "mehrfach", frage, optionen, loesung, punkte: 2 }, o || {}),
  rf: (id, kapitel, frage, aussagen, o) => Object.assign({ id, kapitel, typ: "richtigfalsch", frage, aussagen: aussagen.map(([text, richtig]) => ({ text, richtig })), punkte: 2 }, o || {}),
  lu: (id, kapitel, frage, loesung, o) => Object.assign({ id, kapitel, typ: "luecke", frage, loesung: [].concat(loesung), punkte: 1 }, o || {}),
  zu: (id, kapitel, frage, paare, o) => Object.assign({ id, kapitel, typ: "zuordnung", frage, paare: paare.map(([a, b]) => ({ a, b })), punkte: paare.length > 4 ? 3 : 2 }, o || {}),
  of: (id, kapitel, frage, muster, punkte, o) => Object.assign({ id, kapitel, typ: "offen", frage, muster, punkte }, o || {}),
  k: (id, kapitel, frage, antwort, o) => Object.assign({ id, kapitel, frage, antwort }, o || {}),
  folie: (fach, deck, p, titel) => ({ src: `bilder/${fach}/${deck}-${String(p).padStart(2, "0")}.jpg`, titel })
};
