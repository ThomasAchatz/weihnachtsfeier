// ─────────────────────────────────────────────────────────────────────────────
// INHALT DER WEIHNACHTSFEIER – diese Datei pflegst du selbst.
//
// Sie liegt nur auf dem Server. Was hinter einer verschlossenen Fläche steht,
// wird erst an die Browser geschickt, wenn du sie auf /admin freigibst.
//
// Aufbau: Jedes Türchen hat eine oder mehrere „Teile“ (Flächen). Jeder Teil wird
// einzeln freigegeben, z. B. erst „Fragen“, später „Lösungen“.
// Wichtig: Jede id darf es nur einmal geben. Wenn du eine id änderst, ist die
// Fläche wieder verschlossen.
//
// Bausteine in „bloecke“:
//   { text: "Absatz. Zeilenumbrüche bleiben erhalten." }
//   { liste: ["Erstens", "Zweitens"], nummeriert: true }
//   { links: [{ text: "Zum Spiel", url: "https://…" }] }
//   { bild: "/bilder/datei.jpg" }      (Datei in public/bilder/ ablegen)
//   { teams: true }                    (zeigt die ausgelosten Teams mit Raum-Link)
//   { punkte: true }                   (zeigt den Punktestand)
//
// „punkte: true“ am Türchen = Runde, für die du auf /admin Punkte einträgst.
// Alle Fragen unten sind nur Beispiele – bitte durch deine ersetzen.
// ─────────────────────────────────────────────────────────────────────────────

export const FEIER = {
  titel: "Team-Weihnachtsfeier",
  untertitel: "16. Dezember · 19:30 bis 22:00 Uhr · Der Adventskalender öffnet sich im Laufe des Abends",
};

// Teams-Räume: Team 1 bekommt den ersten Raum, Team 2 den zweiten usw.
export const RAEUME = [
  { name: "Raum Zimtstern", url: "" },
  { name: "Raum Lebkuchen", url: "" },
  { name: "Raum Glühwein", url: "" },
  { name: "Raum Spekulatius", url: "" },
];

export const TUERCHEN = [
  {
    id: "ankommen", symbol: "🥂", titel: "Ankommen",
    teile: [{
      id: "ankommen-frage", titel: "Aufwärmfrage",
      bloecke: [{ text: "Schön, dass ihr da seid! Holt euch etwas zu trinken.\n\nAufwärmfrage für alle: Was war das seltsamste Geschenk, das ihr je bekommen habt?" }],
    }],
  },
  {
    id: "teams", symbol: "🎲", titel: "Die Teams",
    teile: [{
      id: "teams-liste", titel: "Auslosung",
      bloecke: [
        { text: "Das Los hat entschieden. Erste Aufgabe im Raum: Findet einen Teamnamen!" },
        { teams: true },
      ],
    }],
  },
  {
    id: "runde1", symbol: "🧠", titel: "Runde 1 · Wissen", punkte: true,
    teile: [
      { id: "runde1-fragen", titel: "Fragen", bloecke: [{ liste: [
        "Beispiel: In welchem Land steht traditionell ein Julbock aus Stroh?",
        "Beispiel: Wie viele Rentiere ziehen den Schlitten (mit Rudolph)?",
        "Beispiel: Aus welchem Jahr stammt „Last Christmas“?",
      ], nummeriert: true }] },
      { id: "runde1-loesungen", titel: "Lösungen", bloecke: [{ liste: [
        "Schweden (Gävle)", "Neun", "1984",
      ], nummeriert: true }] },
    ],
  },
  {
    id: "runde2", symbol: "⚖️", titel: "Runde 2 · Schätzen", punkte: true,
    teile: [
      { id: "runde2-fragen", titel: "Fragen", bloecke: [
        { text: "Das Team, das am nächsten dran ist, bekommt den Punkt." },
        { liste: [
          "Beispiel: Wie hoch war der höchste Weihnachtsbaum der Welt (in Metern)?",
          "Beispiel: Wie viele Kilometer legt der Weihnachtsmann in einer Nacht zurück?",
        ], nummeriert: true },
      ] },
      { id: "runde2-loesungen", titel: "Lösungen", bloecke: [{ liste: ["Beispiel-Lösung 1", "Beispiel-Lösung 2"], nummeriert: true }] },
    ],
  },
  {
    id: "bewegung", symbol: "🏃", titel: "Schnitzeljagd & Pause",
    teile: [
      { id: "bewegung-aufgabe", titel: "Aufgabe", bloecke: [{ text: "Alle im großen Raum: Ihr habt 60 Sekunden. Holt das weihnachtlichste Ding aus eurer Wohnung vor die Kamera!" }] },
      { id: "bewegung-pause", titel: "Pause", bloecke: [{ text: "10 Minuten Pause. Getränke auffüllen – danach werden die Teams neu gemischt." }, { punkte: true }] },
    ],
  },
  {
    id: "runde3", symbol: "🕵️", titel: "Runde 3 · Wer war's?", punkte: true,
    teile: [
      { id: "runde3-fragen", titel: "Fragen", bloecke: [
        { text: "Team-Insider: Welche Aussage gehört zu wem?" },
        { liste: ["Beispiel: Wer hat als Kind einmal den Weihnachtsbaum umgeworfen?", "Beispiel: Wem gehört dieser Schreibtisch?"], nummeriert: true },
      ] },
      { id: "runde3-loesungen", titel: "Lösungen", bloecke: [{ liste: ["Beispiel-Lösung 1", "Beispiel-Lösung 2"], nummeriert: true }] },
    ],
  },
  {
    id: "runde4", symbol: "🎵", titel: "Runde 4 · Emoji-Rätsel", punkte: true,
    teile: [
      { id: "runde4-fragen", titel: "Fragen", bloecke: [
        { text: "Welcher Weihnachtsfilm oder welches Lied ist gemeint?" },
        { liste: ["🏠👦🪤🎄", "💍🌋🧙", "⛄❄️👭👑"], nummeriert: true },
      ] },
      { id: "runde4-loesungen", titel: "Lösungen", bloecke: [{ liste: ["Kevin – Allein zu Haus", "Der Herr der Ringe (läuft ja immer an Weihnachten)", "Die Eiskönigin"], nummeriert: true }] },
    ],
  },
  {
    id: "weltreise", symbol: "🌍", titel: "Weltreise", punkte: true,
    teile: [{
      id: "weltreise-spiel", titel: "Spiel",
      bloecke: [
        { text: "Wo auf der Welt sind wir? Eine Person im Team teilt den Bildschirm, alle raten mit." },
        { links: [{ text: "City Guesser öffnen", url: "https://virtualvacation.us/guess" }] },
      ],
    }],
  },
  {
    id: "finale", symbol: "🎁", titel: "Finale mit Einsatz", punkte: true,
    teile: [
      { id: "finale-regel", titel: "Regel", bloecke: [{ text: "Letzte Frage! Jedes Team setzt vorher 0 bis 5 seiner Punkte. Richtig = Einsatz dazu, falsch = Einsatz weg. Schickt euren Einsatz per Chat an die Spielleitung." }] },
      { id: "finale-frage", titel: "Die Frage", bloecke: [{ text: "Beispiel: Wie viele Türchen hat dieser Kalender?" }] },
      { id: "finale-loesung", titel: "Lösung", bloecke: [{ text: "Beispiel-Lösung: Zehn." }] },
    ],
  },
  {
    id: "ehrung", symbol: "🏆", titel: "Siegerehrung",
    teile: [
      { id: "ehrung-stand", titel: "Punktestand", bloecke: [{ punkte: true }] },
      { id: "ehrung-preise", titel: "Sonderpreise", bloecke: [{ text: "Außerdem ausgezeichnet: der beste Teamname, die schönste falsche Antwort und das weihnachtlichste Fundstück.\n\nFrohe Weihnachten – der Abend ist offen, bleibt gern noch!" }] },
    ],
  },
];
