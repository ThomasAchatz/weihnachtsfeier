// Beispielinhalt für den ersten Start. Das Repo ist öffentlich: echte Fragen, Lösungen
// und Namen bitte NUR im Regiepult (/admin › Redaktion) eintragen, nicht hier.

export const VORLAGE = {
  titel: "Weihnachtsfeier",
  team: "Digital Content & Design",
  datum: "2026-12-16",
  beginn: "19:30",
  ende: "22:00",
  version: 2,
  hauptraum: { name: "Hauptraum", url: "" },
  raeume: [
    { name: "Raum 1", url: "" },
    { name: "Raum 2", url: "" },
    { name: "Raum 3", url: "" },
    { name: "Raum 4", url: "" },
    { name: "Raum 5", url: "" },
    { name: "Raum 6", url: "" },
  ],
  programm: [
    {
      id: "ankommen", art: "ankommen", titel: "Ankommen", dauer: 15,
      text: "Glühwein holen, Avatar anziehen, durchs Dorf laufen. Die Leinwand ist schon offen – malt, was euch einfällt.",
      umfrage: { frage: "Wie kommst du heute an?", optionen: ["Glühwein in der Hand", "Noch halb im Meeting", "Plätzchen-Koma", "Hier, um zu gewinnen"] },
    },
    {
      id: "teams", art: "teams", titel: "Auslosung", anzahl: 4, dauer: 10,
      text: "Das Los entscheidet, wer mit wem rätselt. Danach geht jedes Team in seinen Teams-Raum.",
    },
    {
      id: "stories", art: "stories", titel: "Black Stories", dauer: 30,
      text: "Echte Karten: Wer eine Black Story kennt, liest sie vor – ein anderes Team rätselt. Fünf Minuten, jeder Tipp kostet 30 Sekunden.",
      stories: [
        {
          id: "s1", titel: "Die Wiese",
          text: "Mitten auf einer Wiese liegen eine Karotte, fünf Kohlestücke und ein roter Schal. Niemand hat sie dort hingelegt.",
          loesung: "Dort stand ein Schneemann. Es ist Tauwetter – er ist geschmolzen.",
          tipps: ["Es war nicht immer so warm wie heute.", "Die Dinge waren mal Teil von etwas Größerem."],
        },
        {
          id: "s2", titel: "Der letzte Keks",
          text: "Auf dem Teller liegt nur noch ein einziger Keks. Mara nimmt ihn, beißt einmal ab – und ist zehn Minuten später ihren Job los.",
          loesung: "Mara ist Food-Stylistin bei einem Werbedreh. Der Keks war das einzige perfekt dekorierte Exemplar für die Schlussszene. Ohne ihn konnte nicht weitergedreht werden – die Agentur hat sie noch am Set ersetzt.",
          tipps: ["Mara war nicht hungrig, sie war bei der Arbeit.", "Der Keks hatte einen großen Auftritt vor sich."],
        },
        {
          id: "s3", titel: "Familienabend",
          text: "An Heiligabend schiebt Herr Berger sein Auto vor ein Hotel. Kurz darauf ist er bankrott. Seine Familie lacht.",
          loesung: "Die Familie spielt Monopoly. Herr Berger ist mit der Spielfigur Auto auf einer Straße mit Hotel gelandet und kann die Miete nicht zahlen.",
          tipps: ["Niemand hat das Haus verlassen.", "Das Auto ist sehr klein."],
        },
        {
          id: "s4", titel: "Die Präsentation",
          text: "Um 9:58 Uhr klickt Jonas auf „Speichern“. Um 10:00 Uhr verliert die Firma ihren größten Kunden.",
          loesung: "Jonas hat die Präsentation im geteilten Ordner gespeichert – mit allen internen Kommentaren in den Notizen. Der Kunde öffnete sie um 10 Uhr selbst und las als Erstes: „Preis ruhig verdoppeln, merken die eh nicht.“",
          tipps: ["Der Kunde hat etwas gelesen, das nicht für ihn bestimmt war.", "Es geht um eine Datei."],
        },
      ],
    },
    {
      id: "quiz1", art: "quiz", typ: "text", titel: "Pub Quiz · Runde 1", untertitel: "Weihnachten weltweit", dauer: 15,
      text: "Acht Fragen. Ein Antwortbogen pro Team – alle im Team können gleichzeitig tippen.",
      fragen: [
        { id: "q1", text: "In welchem Land gehen viele Familien an Weihnachten traditionell zu KFC?", antwort: "Japan", alternativen: [], punkte: 1 },
        { id: "q2", text: "Wie heißt das Rentier mit der roten Nase im englischen Original?", antwort: "Rudolph", alternativen: ["Rudolf"], punkte: 1 },
        { id: "q3", text: "In welcher deutschen Stadt hängte Johann Hinrich Wichern 1839 den ersten Adventskranz auf?", antwort: "Hamburg", alternativen: [], punkte: 1 },
        { id: "q4", text: "Wie viele Geschenke bekommt man insgesamt im Lied „The Twelve Days of Christmas“?", antwort: "364", alternativen: [], punkte: 2, hinweis: "Zwei Punkte – rechnen lohnt sich." },
        { id: "q5", text: "Wie lautet der Nachname von Kevin aus „Kevin – Allein zu Haus“?", antwort: "McCallister", alternativen: ["Mccalister"], punkte: 1 },
        { id: "q6", text: "Vor welchem berühmten Gebäudekomplex in New York steht jedes Jahr ein riesiger Weihnachtsbaum?", antwort: "Rockefeller Center", alternativen: ["Rockefeller"], punkte: 1 },
        { id: "q7", text: "Wie heißt der berühmte Weihnachtsmarkt in Nürnberg?", antwort: "Christkindlesmarkt", alternativen: ["Christkindlmarkt"], punkte: 1 },
        { id: "q8", text: "Welche Getränkemarke prägte ab 1931 mit ihren Anzeigen das rot-weiße Bild vom Weihnachtsmann?", antwort: "Coca-Cola", alternativen: ["Coca Cola", "Coke"], punkte: 1 },
      ],
    },
    {
      id: "quiz2", art: "quiz", typ: "text", titel: "Pub Quiz · Runde 2", untertitel: "Design & Digital", dauer: 15,
      text: "Heimspiel. Wer hier verliert, muss im Januar das Wiki aufräumen.",
      fragen: [
        { id: "q1", text: "Welche Farbe hat der HEX-Code #FF0000?", antwort: "Rot", alternativen: ["Red"], punkte: 1 },
        { id: "q2", text: "Welches Seitenverhältnis hat ein Instagram-Post im Hochformat im Feed?", antwort: "4:5", alternativen: ["4 zu 5"], punkte: 1 },
        { id: "q3", text: "Wie nennt man den von Hand angepassten Abstand zwischen zwei bestimmten Buchstaben?", antwort: "Kerning", alternativen: ["Unterschneidung"], punkte: 1 },
        { id: "q4", text: "In welchem Jahr kam das erste iPhone in den Handel?", antwort: "2007", alternativen: [], punkte: 1 },
        { id: "q5", text: "Wie viele Pixel ist ein Full-HD-Bild breit?", antwort: "1920", alternativen: [], punkte: 1 },
        { id: "q6", text: "Welche Schrift entwarfen Max Miedinger und Eduard Hoffmann 1957?", antwort: "Helvetica", alternativen: ["Neue Haas Grotesk"], punkte: 1 },
        { id: "q7", text: "Von welchem Architekten stammt der Satz „Form follows function“?", antwort: "Louis Sullivan", alternativen: ["Sullivan"], punkte: 2 },
        { id: "q8", text: "Wofür steht die Abkürzung „CMYK“ – was bedeutet das K?", antwort: "Key (Schwarz)", alternativen: ["Key", "Schwarz", "Black"], punkte: 1 },
      ],
    },
    {
      id: "bilder", art: "quiz", typ: "bild", titel: "Bilderrunde", untertitel: "Farbe des Jahres", dauer: 10,
      text: "Sechs Farbfelder. In welchem Jahr war das die Pantone-Farbe des Jahres? Das Jahr reicht für den Punkt.",
      fragen: [
        { id: "b1", text: "Welches Jahr?", bild: "/beispiel/farbe-1.png", antwort: "2023 · Viva Magenta", alternativen: ["2023"], punkte: 1 },
        { id: "b2", text: "Welches Jahr?", bild: "/beispiel/farbe-2.png", antwort: "2024 · Peach Fuzz", alternativen: ["2024"], punkte: 1 },
        { id: "b3", text: "Welches Jahr?", bild: "/beispiel/farbe-3.png", antwort: "2022 · Very Peri", alternativen: ["2022"], punkte: 1 },
        { id: "b4", text: "Welches Jahr?", bild: "/beispiel/farbe-4.png", antwort: "2019 · Living Coral", alternativen: ["2019"], punkte: 1 },
        { id: "b5", text: "Welches Jahr?", bild: "/beispiel/farbe-5.png", antwort: "2020 · Classic Blue", alternativen: ["2020"], punkte: 1 },
        { id: "b6", text: "Welches Jahr?", bild: "/beispiel/farbe-6.png", antwort: "2025 · Mocha Mousse", alternativen: ["2025"], punkte: 1 },
      ],
    },
    {
      id: "musik", art: "quiz", typ: "musik", titel: "Musikrunde", untertitel: "Erkennt das Lied", dauer: 10,
      text: "Die Spielleitung spielt die Ausschnitte bei allen gleichzeitig ab. Lautsprecher an!",
      fragen: [
        { id: "m1", text: "Lied 1", audio: "/beispiel/lied-1.wav", antwort: "Jingle Bells", alternativen: [], punkte: 1 },
        { id: "m2", text: "Lied 2", audio: "/beispiel/lied-2.wav", antwort: "O Tannenbaum", alternativen: ["Oh Tannenbaum"], punkte: 1 },
        { id: "m3", text: "Lied 3", audio: "/beispiel/lied-3.wav", antwort: "Stille Nacht", alternativen: ["Stille Nacht, heilige Nacht"], punkte: 1 },
      ],
    },
    {
      id: "finale-spiel", art: "spiel", titel: "Finale: Weltreise", dauer: 20,
      text: "Alle sind in derselben City-Guesser-Lobby. Nach jeder Runde bekommt das Team der Person, die am nächsten dran war, zwei Punkte.",
      links: [
        { text: "City Guesser – zur Lobby", url: "https://virtualvacation.us/guess" },
      ],
    },
    { id: "finale", art: "finale", titel: "Siegerehrung", dauer: 10, text: "Podium, Auszeichnungen und der Zeitraffer der Leinwand." },
  ],
};
