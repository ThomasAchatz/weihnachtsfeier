// Gemeinsame Konstanten für Browser und Server (der Worker importiert diese Datei mit).
// Keine Inhalte (Fragen, Lösungen, Namen) hier hinein – das Repo ist öffentlich.

export const WELT = { b: 384, h: 216 };

// Pixel-Leinwand (r/place): Breite × Höhe in Leinwand-Pixeln
export const LEINWAND = { b: 80, h: 45, abklingzeit: 4 };

// 16 Farben für Leinwand und Flaggen (Index 0 = Papier/Hintergrund)
export const PALETTE = [
  "#F4EFE6", "#FFFFFF", "#9A948A", "#1E1C1A",
  "#E8432E", "#9E1F2A", "#F25C9A", "#F28C28",
  "#F7C51E", "#00965E", "#0E5B47", "#7FC8E8",
  "#2B5CB8", "#6E4BB0", "#8A5A3B", "#E8B48E",
];

export const FARBNAMEN = [
  "Papier", "Weiß", "Grau", "Tinte", "Rot", "Weinrot", "Pink", "Orange",
  "Gelb", "Grün", "Tanne", "Eisblau", "Blau", "Violett", "Braun", "Haut",
];

export const FLAGGE = { b: 12, h: 9 };

export const TEAMFARBEN = [
  { name: "Rot", hex: "#E8432E", hell: "#F6B3A6", text: "#FFFFFF", pal: 4 },
  { name: "Grün", hex: "#00965E", hell: "#9FD8BE", text: "#FFFFFF", pal: 9 },
  { name: "Blau", hex: "#2B5CB8", hell: "#AFC3EA", text: "#FFFFFF", pal: 12 },
  { name: "Gelb", hex: "#F7C51E", hell: "#FBE5A0", text: "#1E1C1A", pal: 8 },
  { name: "Pink", hex: "#F25C9A", hell: "#F9C0D7", text: "#1E1C1A", pal: 6 },
  { name: "Violett", hex: "#6E4BB0", hell: "#CDBFEA", text: "#FFFFFF", pal: 13 },
];

export const TEAMNAMEN = ["Zimtsterne", "Lebkuchen", "Glühwein", "Spekulatius", "Vanillekipferl", "Marzipan"];

// Farben der Figuren: 0–15 wie PALETTE (gespeicherte Nummern bleiben gültig), ab 16 nur für Figuren
export const AVATARPALETTE = [
  ...PALETTE,
  "#FF7A5C", "#B5D936", "#1FB3A6", "#93D9BC", "#24346F", "#B993E8", "#6E7D36", "#F6B3CE", "#4BA3E3", "#7A2E68",
];
// Auswahl im Reiter „Ich“ (nach Farbton sortiert); jede Person bekommt möglichst eine eigene
export const AVATARFARBEN = [4, 16, 7, 8, 17, 22, 9, 10, 19, 18, 11, 24, 12, 20, 13, 21, 25, 5, 6, 23, 15, 14, 2, 1, 3];

export const EXTRAS = [
  { id: "keins", name: "Nichts" },
  { id: "muetze", name: "Mütze" },
  { id: "geweih", name: "Geweih" },
  { id: "krone", name: "Krone" },
  { id: "elfe", name: "Elfenhut" },
  { id: "kopfhoerer", name: "Kopfhörer" },
  { id: "schal", name: "Schal" },
  { id: "brille", name: "Brille" },
  { id: "stern", name: "Stern" },
];

export const EMOTES = [
  { id: "herz", name: "Herz", taste: "1" },
  { id: "stern", name: "Stern", taste: "2" },
  { id: "haha", name: "Haha", taste: "3" },
  { id: "prost", name: "Prost", taste: "4" },
];

// Orte im Dorf (Kunstpixel)
export const ORTE = {
  leinwand: { x: 10, y: 10, b: 88, h: 53, bild: { x: 14, y: 14 }, zone: { x: 6, y: 66, b: 96, h: 22 } },
  buehne: { x: 146, y: 6, b: 92, h: 50, zone: { x: 146, y: 58, b: 92, h: 18 } },
  see: { x: 316, y: 60, rx: 64, ry: 46 },
  baum: { x: 192, y: 118 },
  stand: { x: 96, y: 102, b: 32, h: 22, zone: { x: 92, y: 124, b: 40, h: 14 } },
  schneemann: { x: 262, y: 118 },
  huetten: [0, 1, 2, 3, 4, 5].map((i) => ({ x: 14 + i * 60, y: 156, b: 48, h: 40, tuer: { x: 14 + i * 60 + 24, y: 196 } })),
  // Katapult links: Fußpunkt der Mitte, Drehpunkt des Arms; wirft nach rechts auf die Zielscheibe
  katapult: { x: 30, y: 124, dreh: { x: 34, y: 110 }, arm: 20 },
  zielscheibe: { x: 228, y: 125, rx: 12, ry: 6 },
};

export const SPAWN = { x: 192, y: 140, r: 26 };

// zweite Rutschfläche: vereiste Pfütze vor der zweiten Hütte
export const EISFLAECHE = { x: 158, y: 206, rx: 27, ry: 7 };

export function aufEisflaeche(x, y) {
  const e = EISFLAECHE;
  const dx = (x - e.x) / e.rx, dy = (y - e.y) / e.ry;
  return dx * dx + dy * dy <= 1;
}

// Hindernisse als Rechtecke (Kollision der Füße)
export const HINDERNISSE = [
  // Beine der Leinwand
  { x: 16, y: 58, b: 4, h: 8 }, { x: 88, y: 58, b: 4, h: 8 },
  // Bühne (Bau ohne Vorplatz)
  { x: 146, y: 6, b: 92, h: 46 },
  // Glühweinstand
  { x: 96, y: 108, b: 32, h: 14 },
  // Schneemann
  { x: 256, y: 114, b: 12, h: 8 },
  // Baumstamm/Krone unten
  { x: 180, y: 112, b: 24, h: 12 },
  // Hütten (Wände)
  ...[0, 1, 2, 3, 4, 5].map((i) => ({ x: 14 + i * 60, y: 166, b: 48, h: 28 })),
];

// kleine Tannen am Rand (nur Deko, Stamm als Hindernis)
export const TANNEN = [
  [6, 96], [8, 140], [132, 70], [244, 76], [372, 102], [356, 128], [376, 146], [232, 96], [146, 132], [60, 98], [290, 136],
];

export const TEMPO = { laufen: 62, dash: 230, dashZeit: 0.16, dashPause: 1.1, eisBeschl: 170, eisMax: 82, eisDaempf: 0.7 };

export const AVATAR = { r: 4 };

export function aufSee(x, y, schrumpf = 1) {
  const s = ORTE.see;
  const dx = (x - s.x) / (s.rx * schrumpf);
  const dy = (y - s.y) / (s.ry * schrumpf);
  return dx * dx + dy * dy <= 1;
}

// Minispiel Eisscholle: Der ganze See ist die Scholle, rundherum liegt ein Ring aus offenem Wasser (Anteil am See).
// Die Scholle schmilzt; hinauf kommt man nur über den Steg, bei „Los“ bricht er weg.
export const SCHOLLE = 1;
export const WASSER = 1.2;
export const STEG = { x: 316, halb: 4, y0: 98, y1: 121 };
export function imWasser(x, y) {
  return aufSee(x, y, WASSER);
}
export function aufSteg(x, y) {
  return Math.abs(x - STEG.x) <= STEG.halb && y >= STEG.y0 && y <= STEG.y1;
}
export function eisSchrumpf(start, ende, jetzt) {
  const anteil = Math.min(1, Math.max(0, (jetzt - start) / Math.max(1, ende - start)));
  return SCHOLLE - (SCHOLLE - 0.3) * anteil;
}

export function frei(x, y, r = AVATAR.r) {
  if (x < 4 + r || x > WELT.b - 4 - r || y < 12 + r || y > WELT.h - 3) return false;
  for (const h of HINDERNISSE) {
    if (x + r > h.x && x - r < h.x + h.b && y + r * 0.6 > h.y && y - r * 0.6 < h.y + h.h) return false;
  }
  for (const [tx, ty] of TANNEN) {
    if (Math.abs(x - tx) < r + 2 && Math.abs(y - ty) < r * 0.6 + 2) return false;
  }
  return true;
}

export function zufallsplatz(zufall = Math.random, nichtSee = true) {
  for (let i = 0; i < 400; i++) {
    const x = 12 + zufall() * (WELT.b - 24);
    const y = 76 + zufall() * (WELT.h - 90);
    if (frei(x, y, 6) && (!nichtSee || !aufSee(x, y, 1.05))) return { x: Math.round(x), y: Math.round(y) };
  }
  return { x: SPAWN.x, y: SPAWN.y };
}

// Schlitten-Stopp (Reise nach Jerusalem): Zeiten in Millisekunden
export const SCHLITTEN = { musikMin: 7000, musikMax: 14000, greifen: 7000, nachVoll: 1600, pause: 3200 };

// Black Stories mit echten Karten
export const BS = { limit: 5 * 60 * 1000, strafe: 30 * 1000, maxKarten: 3 };

// Punkte für Black Stories: gelöste Runden nach Zeit (inkl. Strafzeit) → 4 · 3 · 2 · 1,
// nicht gelöst → 0, dazu bis zu +2 aus der Bewertung der anderen (Schnitt 1–5).
export function bsAuswertung(runden) {
  const proTeam = new Map();
  for (const r of runden || []) {
    if (r.phase !== "bewertung" && r.phase !== "fertig") continue;
    proTeam.set(r.team, r);
  }
  const erg = {};
  for (const [team, r] of proTeam) {
    const werte = Object.values(r.bewertungen || {}).filter((n) => n >= 1 && n <= 5);
    const schnitt = werte.length ? werte.reduce((a, b) => a + b, 0) / werte.length : null;
    const bonus = schnitt == null ? 0 : Math.min(2, Math.max(0, Math.round(schnitt - 3)));
    erg[team] = { runde: r.id, geloest: !!r.geloest, zeit: (r.zeit || 0) + (r.tipps || 0) * BS.strafe, tipps: r.tipps || 0, schnitt, stimmen: werte.length, bonus, punkte: 0 };
  }
  const geloest = Object.values(erg).filter((e) => e.geloest).sort((a, b) => a.zeit - b.zeit);
  geloest.forEach((e, i) => {
    const platz = i > 0 && e.zeit === geloest[i - 1].zeit ? geloest[i - 1].platz : i;
    e.platz = platz;
    e.punkte = Math.max(1, 4 - platz);
  });
  for (const e of Object.values(erg)) e.gesamt = e.punkte + e.bonus;
  return erg;
}

// geplante Dauer je Programmpunkt in Minuten (für die Ablauf-Ansicht)
export const DAUER = { ankommen: 15, teams: 10, stories: 30, quiz: 15, spiel: 20, finale: 10 };

export const KAPITELARTEN = {
  ankommen: "Ankommen",
  stories: "Black Stories",
  teams: "Teamauslosung",
  quiz: "Quizrunde",
  spiel: "Spiel",
  finale: "Siegerehrung",
};

export function normalisiere(t) {
  return String(t || "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/^(der|die|das|the|ein|eine)\s+/, "")
    .replace(/[^a-z0-9]+/g, "");
}

// Levenshtein für den Vorschlag „richtig“ (Tippfehler zählen)
export function aehnlich(a, b) {
  a = normalisiere(a); b = normalisiere(b);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length > 5 && (a.includes(b) || b.includes(a)) && Math.min(a.length, b.length) / Math.max(a.length, b.length) > 0.6) return true;
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return false;
  let vor = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const akt = [i];
    for (let j = 1; j <= n; j++) akt[j] = Math.min(vor[j] + 1, akt[j - 1] + 1, vor[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    vor = akt;
  }
  const grenze = Math.max(a.length, b.length) <= 4 ? 0 : Math.max(a.length, b.length) <= 8 ? 1 : 2;
  return vor[n] <= grenze;
}

// Glühwein-Challenge am Stand: wer 3–4 Glühwein trinkt, bekommt eine Aufgabe (nur für die Stimmung, keine Punkte).
// Die erste bekommt nur die erste Person; die nächste frühestens 30 Minuten später.
export const GW = { abstand: 6000, pause: 30 * 60 * 1000 };
export const GW_AUFGABEN = [
  { titel: "Oh oh – angeschüttet!", du: "Du hast dich auf der Firmenfeier angeschüttet. Entschuldige dich bei allen Kollegen – in Reimform!", alle: "hat sich auf der Firmenfeier angeschüttet und entschuldigt sich jetzt bei allen – in Reimform." },
  { titel: "Hicks – zu laut mitgesungen!", du: "Du hast auf der Firmenfeier zu laut mitgesungen. Sing allen jetzt den Refrain von „Last Christmas“ vor – mit vollem Einsatz!", alle: "hat zu laut mitgesungen und singt jetzt den Refrain von „Last Christmas“ – mit vollem Einsatz." },
  { titel: "Hicks – jetzt wird’s sentimental!", du: "Der Glühwein macht dich sentimental. Halte eine kurze, rührende Rede: Was schätzt du an deinen Kollegen am meisten?", alle: "ist sentimental geworden und hält jetzt eine kurze, rührende Rede ans Team." },
  { titel: "Hicks – Tanzeinlage!", du: "Der Glühwein ist dir in die Beine gegangen. Zeig allen deinen besten Weihnachts-Tanzschritt – Kamera an!", alle: "zeigt jetzt den besten Weihnachts-Tanzschritt – Kamera an!" },
  { titel: "Hicks – Weihnachtsgedicht!", du: "Trag allen ein Weihnachtsgedicht vor, das du dir gerade selbst ausdenkst – vier Zeilen reichen.", alle: "trägt jetzt ein selbst ausgedachtes Weihnachtsgedicht vor." },
];
export const GW_PROST = ["Prost! Der erste Glühwein wärmt.", "Prost! Der zweite schmeckt noch besser.", "Huch – die Hütten drehen sich ein bisschen …", "Hicks! Vielleicht mal ein Wasser?"];
