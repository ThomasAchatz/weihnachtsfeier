// Das Dorf: Pixelwelt mit allen Avataren. Laufen, Schubsen, Emotes, Minispiele.
import {
  WELT, ORTE, TANNEN, TEMPO, frei, aufSee, eisSchrumpf, LEINWAND, PALETTE, TEAMFARBEN, EMOTES, SPAWN, EISFLAECHE, aufEisflaeche, SCHOLLE, STEG, aufSteg, WASSER as WASSERRING, imWasser,
} from "./gemeinsam.js";
import { avatarSprite, sonderFigur, SPRITE, symbol, geschenk, zeichneFlagge, TINTE } from "./sprites.js";
import { spiele } from "./ton.js";
import { esc, speicher } from "./ui.js";

const TOUCH = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const SPIELNAMEN = { geschenke: "Geschenkejagd", eis: "Eisscholle", schlitten: "Schlitten-Stopp" };
const SPIELREGELN = {
  geschenke: "Sammle so viele Geschenke wie möglich – auch auf dem See. Wer geschubst wird, verliert eins.",
  eis: "Lauf über den Steg auf die Eisscholle. Bei „Los“ bricht der Steg weg und die Scholle schmilzt. Wer ins Wasser fällt, geht unter und ist raus.",
  schlitten: "Läuft die Musik, lauft herum. Stoppt sie, fallen Schlitten vom Himmel – einer zu wenig. Wer keinen erwischt, ist raus. Schubsen erlaubt.",
};

// Schlitten (Seitenansicht, Blick nach rechts), 14 × 6
const SCHLITTEN_PX = ["............t.", "tttttttttttt.t", "trrrrrrrrrrt.t", "tttttttttttt.t", ".t..t..t..t..t", "tttttttttttttt"];
let schlittenBild = null;
function schlitten() {
  if (schlittenBild) return schlittenBild;
  const c = leinwandFlaeche(14, 6);
  const g = c.getContext("2d");
  SCHLITTEN_PX.forEach((z, y) => { for (let x = 0; x < z.length; x++) if (z[x] !== ".") px(g, z[x] === "t" ? TINTE : ROT, x, y); });
  px(g, "#F6B3A6", 2, 2, 5, 1);
  return (schlittenBild = c);
}

// ── Katapult ──
// Arm-Winkel in Grad (y nach unten): geladen zeigt der Löffel nach links unten, geworfen nach oben rechts.
const KAT = ORTE.katapult;
const ZIEL = ORTE.zielscheibe;
const KAT_LADEN = 168, KAT_OBEN = 290, KAT_SCHWUNG = 0.14, KAT_PENDEL = 1.3, KAT_WARTEN = 6;
function katWinkel(t) {
  if (t < 0 || t > 2.4) return KAT_LADEN;
  if (t < KAT_SCHWUNG) { const a = t / KAT_SCHWUNG; return KAT_LADEN + (KAT_OBEN - KAT_LADEN) * a * a; }
  if (t < 0.8) { const u = t - KAT_SCHWUNG; return KAT_OBEN - Math.sin(u * 28) * 7 * Math.exp(-u * 7); }
  const a = Math.min(1, (t - 0.8) / 1.5), e = a * a * (3 - 2 * a);
  return KAT_OBEN - (KAT_OBEN - KAT_LADEN) * e;
}
function katSpitze(w) {
  const r = (w * Math.PI) / 180;
  return { x: KAT.dreh.x + Math.cos(r) * KAT.arm, y: KAT.dreh.y + Math.sin(r) * KAT.arm };
}
// Platz im Löffel (Fußpunkt), solange man geladen wartet
const KAT_SITZ = (() => { const sp = katSpitze(KAT_LADEN); return { x: Math.round(sp.x), y: Math.round(sp.y) - 2 }; })();
// Position eines Geworfenen t Sekunden nach dem Abschuss
function katBahn(w, t) {
  if (t < KAT_SCHWUNG) {
    const sp = katSpitze(katWinkel(t));
    return { x: sp.x, y: sp.y - 2, hoehe: Math.max(0, KAT.y - sp.y + 2), fertig: false };
  }
  const a = (t - KAT_SCHWUNG) / w.d;
  if (a >= 1) return { x: w.x1, y: w.y1, hoehe: 0, fertig: true };
  const von = katSpitze(KAT_OBEN);
  const x = von.x + (w.x1 - von.x) * a;
  const y = von.y - 2 + (w.y1 - von.y + 2) * a - 4 * w.h * a * (1 - a);
  const boden = KAT.y + (w.y1 - KAT.y) * a;
  return { x, y, hoehe: Math.max(0, boden - y), fertig: false };
}
// Wertung: wie weit vom Mittelpunkt der Zielscheibe (1 = äußerer Rand)
function katWertung(x, y) {
  const r = Math.hypot((x - ZIEL.x) / ZIEL.rx, (y - ZIEL.y) / ZIEL.ry);
  if (r <= 0.3) return { text: "Volltreffer!", farbe: "#E8432E", ton: "jubel", stufe: 3 };
  if (r <= 0.8) return { text: "Treffer!", farbe: "#F7C51E", ton: "ja", stufe: 2 };
  if (r <= 1.15) return { text: "Knapp!", farbe: "#F4EFE6", ton: "geschenk", stufe: 1 };
  return { text: "Daneben", farbe: "#F4EFE6", ton: "egal", stufe: 0 };
}
// pixelige Linie (für Arm und Pfosten)
function linie(g, f, x0, y0, x1, y1, dick = 1) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const o = (dick - 1) >> 1;
  for (let i = 0; i <= n; i++) px(g, f, Math.round(x0 + ((x1 - x0) * i) / n) - o, Math.round(y0 + ((y1 - y0) * i) / n) - o, dick, dick);
}

const BODEN = "#ECE5D8";
const WEG = "#E0D6C3";
const SCHNEE = "#FFFFFF";
const HOLZ = "#8A5A3B";
const HOLZ_D = "#5E3B25";
const TANNE = "#0E5B47";
const TANNE_H = "#00965E";
const EIS = "#CFE7F2";
const EIS_R = "#8CC3DD";
const WASSER = "#2B5CB8";
const ROT = "#E8432E";
const GELB = "#F7C51E";


function px(g, f, x, y, b = 1, h = 1) { g.fillStyle = f; g.fillRect(x, y, b, h); }
function leinwandFlaeche(b, h) { const c = document.createElement("canvas"); c.width = b; c.height = h; return c; }

// ── Kulissen (einmal gezeichnet) ───────────────────────────────
function zeichneBoden() {
  const c = leinwandFlaeche(WELT.b, WELT.h);
  const g = c.getContext("2d");
  px(g, BODEN, 0, 0, WELT.b, WELT.h);
  // Wege (festgetretener Schnee)
  g.strokeStyle = WEG; g.lineCap = "round"; g.lineJoin = "round";
  const weg = (pkt, breite = 7) => { g.lineWidth = breite; g.beginPath(); g.moveTo(...pkt[0]); for (const p of pkt.slice(1)) g.lineTo(...p); g.stroke(); };
  weg([[192, 200], [192, 140], [192, 62]]);
  weg([[192, 140], [120, 132], [54, 78]]);
  weg([[192, 140], [262, 128], [300, 98]]);
  weg([[38, 202], [346, 202]], 9);
  weg([[192, 140], [112, 128]], 5);
  // Körnung
  let s = 7;
  const z = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1400; i++) px(g, z() < 0.5 ? "#E6DED0" : "#F4EFE6", Math.floor(z() * WELT.b), Math.floor(z() * WELT.h));
  // Schneewehen
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(z() * WELT.b), y = 70 + Math.floor(z() * 140);
    px(g, "#F7F3EC", x, y, 6 + Math.floor(z() * 8), 1);
    px(g, "#DCD2C1", x + 2, y + 1, 4 + Math.floor(z() * 6), 1);
  }
  // Vereiste Pfütze vor der dritten Hütte: hier rutscht man
  const e = EISFLAECHE;
  g.fillStyle = EIS_R; g.beginPath(); g.ellipse(e.x, e.y, e.rx + 1, e.ry + 1, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = EIS; g.beginPath(); g.ellipse(e.x, e.y, e.rx, e.ry, 0, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 4; i++) px(g, "#E9F5FA", e.x - 17 + i * 9, e.y - 3 + (i % 2) * 3, 6, 1);
  px(g, "#A9D3E6", e.x + 6, e.y + 1, 5, 1); px(g, "#A9D3E6", e.x + 10, e.y + 2, 4, 1);
  // Zielscheibe für das Katapult (pixelgenau, Ringe rot/weiß)
  const zs = ORTE.zielscheibe;
  for (let y = Math.floor(zs.y - zs.ry - 2); y <= zs.y + zs.ry + 2; y++) {
    for (let x = Math.floor(zs.x - zs.rx - 2); x <= zs.x + zs.rx + 2; x++) {
      const r = Math.hypot((x + 0.5 - zs.x) / zs.rx, (y + 0.5 - zs.y) / zs.ry);
      const f = r <= 0.3 ? ROT : r <= 0.55 ? SCHNEE : r <= 0.8 ? ROT : r <= 1 ? SCHNEE : r <= 1.13 ? TINTE : null;
      if (f) px(g, f, x, y);
    }
  }
  px(g, "#C9BFAE", zs.x - zs.rx + 1, zs.y + zs.ry + 2, zs.rx * 2 - 1, 1);
  // Rand oben: Himmel/Horizont-Streifen
  px(g, "#E4DBCA", 0, 0, WELT.b, 3);
  return c;
}

function zeichneSee(g, W = null, t = 0) {
  const s = ORTE.see;
  g.save();
  if (!W) {
    // Normalzustand: zugefrorener See
    g.fillStyle = EIS_R;
    g.beginPath(); g.ellipse(s.x, s.y, s.rx + 1, s.ry + 1, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = EIS;
    g.beginPath(); g.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2); g.clip();
    for (let i = 0; i < 7; i++) px(g, "#E9F5FA", s.x - 40 + i * 13, s.y - 20 + (i % 3) * 9, 9, 1);
    g.strokeStyle = "#A9D3E6"; g.lineWidth = 1;
    g.beginPath(); g.moveTo(s.x - 20, s.y + 4); g.lineTo(s.x - 6, s.y + 10); g.lineTo(s.x + 8, s.y + 6); g.lineTo(s.x + 22, s.y + 16); g.stroke();
    g.restore();
    return;
  }
  // Minispiel: offenes Wasser mit Wellen rund um den See
  const wx = s.rx * WASSERRING, wy = s.ry * WASSERRING;
  g.fillStyle = "#1D4494";
  g.beginPath(); g.ellipse(s.x, s.y, wx + 1, wy + 1, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = WASSER;
  g.beginPath(); g.ellipse(s.x, s.y, wx, wy, 0, 0, Math.PI * 2); g.fill();
  g.save();
  g.beginPath(); g.ellipse(s.x, s.y, wx, wy, 0, 0, Math.PI * 2); g.clip();
  for (let i = 0; i < 44; i++) {
    const w = i * 2.39, r = 0.3 + ((i * 37) % 88) / 100;
    const x = Math.round(s.x + Math.cos(w) * wx * r + Math.sin(t * 0.8 + i) * 3);
    const y = Math.round(s.y + Math.sin(w) * wy * r);
    px(g, i % 3 ? "#4B78CC" : "#6F95DA", x, y, 3 + (i % 3), 1);
  }
  // Treibende Bretter vom Steg
  if (W.bruch > 0.4) {
    const a = W.bruch;
    for (let i = 0; i < 3; i++) {
      const x = Math.round(STEG.x - 10 + i * 9 + Math.sin(a * 0.4 + i) * 6 + (i - 1) * a * 0.6);
      const y = Math.round(s.y + s.ry + 2 + i * 2 + Math.sin(a * 1.3 + i * 2) * 1.5);
      px(g, HOLZ_D, x - 1, y, 7, 3); px(g, HOLZ, x, y, 5, 2);
    }
  }
  g.restore();
  // Scholle: Eisdicke unten, Oberfläche, Glanz und Risse
  const rx = s.rx * W.s, ry = s.ry * W.s;
  g.fillStyle = "#6FA9C6";
  g.beginPath(); g.ellipse(s.x, s.y + 2, rx + 0.5, ry + 0.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = EIS_R;
  g.beginPath(); g.ellipse(s.x, s.y + 1, rx, ry, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = EIS;
  g.beginPath(); g.ellipse(s.x, s.y, rx, ry, 0, 0, Math.PI * 2); g.fill();
  g.save();
  g.beginPath(); g.ellipse(s.x, s.y, rx, ry, 0, 0, Math.PI * 2); g.clip();
  for (let i = 0; i < 7; i++) px(g, "#E9F5FA", s.x - 36 + i * 12, s.y - 18 + (i % 3) * 8, 8, 1);
  g.strokeStyle = "#A9D3E6"; g.lineWidth = 1;
  g.beginPath(); g.moveTo(s.x - 18, s.y + 3); g.lineTo(s.x - 6, s.y + 8); g.lineTo(s.x + 7, s.y + 5); g.lineTo(s.x + 19, s.y + 13); g.stroke();
  g.restore();
  // Steg (bricht bei „Los“ weg)
  if (W.steg) zeichneSteg(g, 0);
  else if (W.bruch >= 0 && W.bruch < 1.2) zeichneSteg(g, W.bruch / 1.2);
  g.restore();
}

function zeichneSteg(g, bruch) {
  const x0 = STEG.x - 6, b = 13, y0 = STEG.y0, y1 = STEG.y1 - 3;
  if (bruch <= 0) {
    px(g, TINTE, x0 - 1, y0 - 1, b + 2, y1 - y0 + 2);
    for (let y = y0; y < y1; y += 3) { px(g, HOLZ, x0, y, b, 2); px(g, "#A6714D", x0, y, b, 1); px(g, HOLZ_D, x0, y + 2, b, 1); }
    for (let y = y0 + 4; y < y1; y += 8) { px(g, HOLZ_D, x0 - 2, y, 2, 3); px(g, HOLZ_D, x0 + b, y, 2, 3); }
    return;
  }
  // Bretter fallen auseinander und versinken
  g.globalAlpha = Math.max(0, 1 - bruch);
  let i = 0;
  for (let y = y0; y < y1; y += 3, i++) {
    const dx = Math.round((i % 2 ? 1 : -1) * bruch * (3 + (i % 3) * 2));
    const dy = Math.round(bruch * bruch * (4 + (i % 4)));
    px(g, HOLZ_D, x0 + dx - 1, y + dy, b + 2, 3); px(g, HOLZ, x0 + dx, y + dy, b, 2);
  }
  g.globalAlpha = 1;
}

function kulisseBillboard() {
  const o = ORTE.leinwand;
  const c = leinwandFlaeche(o.b + 2, o.h + 6);
  const g = c.getContext("2d");
  px(g, HOLZ_D, 6, o.h - 2, 4, 9); px(g, HOLZ_D, o.b - 10, o.h - 2, 4, 9);
  px(g, TINTE, 0, 0, o.b, o.h);
  px(g, HOLZ, 1, 1, o.b - 2, o.h - 2);
  px(g, "#A6714D", 1, 1, o.b - 2, 1);
  px(g, TINTE, 3, 3, o.b - 6, o.h - 6);
  // Schnee auf dem Rahmen
  px(g, SCHNEE, 0, -0 , o.b, 1); px(g, SCHNEE, 2, 1, 20, 1); px(g, SCHNEE, 50, 1, 26, 1);
  return { c, x: o.x, y: o.y, basis: o.y + o.h + 3 };
}

function kulisseBuehne() {
  const o = ORTE.buehne;
  const c = leinwandFlaeche(o.b, o.h);
  const g = c.getContext("2d");
  // Dach
  px(g, TINTE, 0, 0, o.b, 8);
  for (let x = 0; x < o.b; x += 8) { px(g, ROT, x + 1, 1, 6, 5); px(g, "#F6B3A6", x + 2, 2, 2, 1); }
  px(g, SCHNEE, 0, 0, o.b, 1);
  // Seitenwände mit Vorhang
  px(g, TINTE, 0, 8, 10, 38); px(g, TINTE, o.b - 10, 8, 10, 38);
  for (let y = 8; y < 44; y++) {
    for (let x = 1; x < 9; x++) {
      const falte = (x + Math.floor(y / 3)) % 3 === 0;
      px(g, falte ? "#9E1F2A" : ROT, x, y); px(g, falte ? "#9E1F2A" : ROT, o.b - 10 + x, y);
    }
  }
  // Bildschirm
  px(g, TINTE, 10, 8, o.b - 20, 30);
  // Boden
  px(g, TINTE, 6, 38, o.b - 12, 10);
  px(g, HOLZ, 7, 39, o.b - 14, 7);
  for (let x = 8; x < o.b - 8; x += 6) px(g, HOLZ_D, x, 39, 1, 7);
  px(g, "#A6714D", 7, 39, o.b - 14, 1);
  // Lichterkette
  for (let x = 4; x < o.b - 4; x += 5) px(g, [GELB, ROT, "#2B5CB8", "#00965E"][(x / 5) % 4 | 0], x, 8 + ((x / 5) % 2), 1, 1);
  return { c, x: o.x, y: o.y, basis: o.y + 46, schirm: { x: o.x + 11, y: o.y + 9, b: o.b - 22, h: 28 } };
}

function kulisseStand() {
  const o = ORTE.stand;
  const c = leinwandFlaeche(o.b + 2, o.h + 10);
  const g = c.getContext("2d");
  const y0 = 6;
  // Pfosten
  px(g, TINTE, 2, y0 + 4, 2, 18); px(g, TINTE, o.b - 3, y0 + 4, 2, 18);
  // Rückwand
  px(g, TINTE, 3, y0 + 6, o.b - 4, 8); px(g, "#9E1F2A", 4, y0 + 7, o.b - 6, 6);
  // Tassen
  for (let i = 0; i < 4; i++) { px(g, "#F28C28", 7 + i * 6, y0 + 9, 3, 3); px(g, SCHNEE, 7 + i * 6, y0 + 9, 3, 1); }
  // Markise gestreift
  px(g, TINTE, 0, y0 - 1, o.b + 2, 8);
  for (let x = 1; x < o.b + 1; x++) px(g, Math.floor(x / 4) % 2 ? ROT : SCHNEE, x, y0, 1, 5);
  for (let x = 1; x < o.b + 1; x += 4) px(g, Math.floor(x / 4) % 2 ? ROT : SCHNEE, x, y0 + 5, 3, 1);
  px(g, SCHNEE, 0, y0 - 2, o.b + 2, 1);
  // Theke
  px(g, TINTE, 1, y0 + 14, o.b, 9); px(g, HOLZ, 2, y0 + 15, o.b - 2, 7);
  for (let x = 5; x < o.b; x += 5) px(g, HOLZ_D, x, y0 + 15, 1, 7);
  px(g, SCHNEE, 1, y0 + 14, o.b, 1);
  // Schild
  px(g, TINTE, 10, y0 - 6, 14, 5); px(g, GELB, 11, y0 - 5, 12, 3);
  return { c, x: o.x - 1, y: o.y - 6, basis: o.y + o.h };
}

function kulisseBaum() {
  const o = ORTE.baum;
  const c = leinwandFlaeche(60, 64);
  const g = c.getContext("2d");
  const mx = 30;
  px(g, TINTE, mx - 4, 54, 8, 9); px(g, HOLZ, mx - 3, 55, 6, 7);
  const lage = (yo, yu, bo, bu) => {
    for (let y = yo; y <= yu; y++) {
      const t = (y - yo) / (yu - yo);
      const b = Math.round(bo + (bu - bo) * t);
      px(g, TINTE, mx - b - 1, y, b * 2 + 2, 1);
      px(g, TANNE, mx - b, y, b * 2, 1);
      px(g, TANNE_H, mx - b, y, Math.max(1, Math.round(b * 0.6)), 1);
    }
    for (let x = -bu; x <= bu; x += 2) px(g, SCHNEE, mx + x, yu - (Math.abs(x) % 4 === 0 ? 1 : 0), 2, 1);
    px(g, TINTE, mx - bu - 1, yu + 1, bu * 2 + 2, 1);
  };
  lage(8, 24, 2, 13);
  lage(18, 38, 7, 19);
  lage(30, 54, 11, 26);
  // Stern
  px(g, GELB, mx - 1, 0, 3, 7); px(g, GELB, mx - 3, 2, 7, 3); px(g, TINTE, mx, 3, 1, 1);
  return { c, x: o.x - mx, y: o.y - 58, basis: o.y + 6, mx };
}

const SINKEN = 1.7; // Sekunden: so lange dauert das Untergehen im Eis-Minispiel

const BAUMLICHTER = [[0, 14], [-6, 22], [5, 20], [-10, 32], [9, 30], [0, 34], [-16, 46], [14, 44], [-4, 48], [6, 52], [-19, 52], [20, 52], [-8, 40], [12, 38]];

// Kugeln am Baum: je weiter der Abend, desto mehr. Reihenfolge = in der sie dazukommen (gleichmäßig verteilt).
const BAUMKUGELN = [[0, 11], [18, 51], [-15, 39], [6, 27], [-6, 51], [3, 39], [-6, 27], [15, 39], [0, 19], [-17, 49], [-6, 35], [-6, 43], [3, 47],
  [-3, 15], [-3, 23], [-3, 31], [6, 35], [6, 43], [-9, 47], [15, 47], [3, 15], [3, 23], [0, 27], [3, 31], [-12, 35], [12, 35], [-3, 39], [9, 39],
  [-12, 43], [0, 43], [12, 43], [9, 47], [-12, 51], [0, 51], [12, 51]];
// je Farbe: Glanz, Farbe, Schatten
const KUGELFARBEN = [["#FFB4A8", ROT, "#A3261A"], ["#FFF0B0", GELB, "#B5850C"], ["#9DBBF2", "#3D6FD1", "#1E3E85"], ["#FFC4DC", "#F25C9A", "#A8336A"], ["#FFFFFF", "#D6DCE4", "#8E98A6"]];

// Fortschritt 0…1: höchstes Kapitel, das schon geöffnet war, geteilt durch die Zahl der Kapitel
function baumFortschritt(st) {
  const p = st?.programm || [];
  if (!p.length) return 0;
  let n = 0;
  for (const k of p) if (k.status && k.status !== "zu") n = Math.max(n, k.nr || 0);
  return Math.min(1, n / p.length);
}

function kulisseSchneemann() {
  const o = ORTE.schneemann;
  const c = leinwandFlaeche(20, 26);
  const g = c.getContext("2d");
  const kreis = (cx, cy, r) => {
    g.fillStyle = TINTE; g.beginPath(); g.arc(cx, cy, r + 1, 0, Math.PI * 2); g.fill();
    g.fillStyle = SCHNEE; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#DCE7EC"; g.fillRect(cx + Math.round(r * 0.2), cy - 1, Math.max(1, Math.round(r * 0.6)), Math.max(1, Math.round(r * 0.8)));
  };
  kreis(10, 20, 5.5); kreis(10, 12, 4.2); kreis(10, 6, 3.2);
  px(g, TINTE, 6, -0, 8, 2); px(g, TINTE, 7, 0, 6, 2);
  px(g, TINTE, 5, 2, 10, 1);
  px(g, TINTE, 8, 5); px(g, TINTE, 11, 5);
  px(g, "#F28C28", 12, 7, 3, 1);
  px(g, ROT, 6, 9, 9, 2); px(g, ROT, 12, 11, 2, 3);
  px(g, TINTE, 10, 12); px(g, TINTE, 10, 15);
  px(g, HOLZ_D, 1, 11, 4, 1); px(g, HOLZ_D, 15, 10, 4, 1);
  return { c, x: o.x - 10, y: o.y - 22, basis: o.y + 3 };
}

function kulisseHuette(i, team) {
  const o = ORTE.huetten[i];
  const c = leinwandFlaeche(o.b + 4, o.h + 18);
  const g = c.getContext("2d");
  const dx = 2, dy = 14;
  const aktiv = !!team;
  const farbe = aktiv ? TEAMFARBEN[team.farbe % TEAMFARBEN.length] : null;
  // Wand
  px(g, TINTE, dx, dy + 10, o.b, 29);
  px(g, aktiv ? HOLZ : "#A69A88", dx + 1, dy + 11, o.b - 2, 27);
  for (let y = dy + 13; y < dy + 38; y += 4) px(g, aktiv ? HOLZ_D : "#8E8270", dx + 1, y, o.b - 2, 1);
  // Dach
  for (let k = 0; k < 14; k++) {
    const y = dy + k - 4;
    const einzug = Math.max(0, 13 - k);
    px(g, TINTE, dx - 2 + einzug, y, o.b + 4 - einzug * 2, 1);
    if (k > 0 && k < 13) px(g, aktiv ? farbe.hex : "#C8BCA8", dx - 1 + einzug, y, o.b + 2 - einzug * 2, 1);
  }
  px(g, SCHNEE, dx + 10, dy - 4, o.b - 20, 2);
  px(g, SCHNEE, dx + 4, dy + 2, 8, 1); px(g, SCHNEE, dx + o.b - 14, dy + 4, 10, 1);
  // Tür
  px(g, TINTE, dx + 19, dy + 23, 10, 16);
  px(g, aktiv ? farbe.hex : "#6E6455", dx + 20, dy + 24, 8, 15);
  px(g, aktiv ? GELB : "#4B443C", dx + 26, dy + 31, 1, 1);
  // Fenster
  for (const fx of [dx + 6, dx + 34]) {
    px(g, TINTE, fx, dy + 18, 9, 8);
    px(g, aktiv ? "#FBE5A0" : "#4B443C", fx + 1, dy + 19, 7, 6);
    if (aktiv) { px(g, GELB, fx + 1, dy + 19, 3, 3); }
    px(g, TINTE, fx + 4, dy + 19, 1, 6); px(g, TINTE, fx + 1, dy + 21, 7, 1);
    px(g, SCHNEE, fx, dy + 17, 9, 1);
  }
  // Fahnenstange
  px(g, TINTE, dx + o.b - 10, dy - 14, 1, 18);
  return { c, x: o.x - dx, y: o.y - dy, basis: o.y + o.h - 2, flagge: { x: o.x + o.b - 9, y: o.y - 14 } };
}

function kulisseTanne(x, y) {
  const c = leinwandFlaeche(11, 14);
  const g = c.getContext("2d");
  const mx = 5;
  px(g, HOLZ_D, mx - 1, 11, 2, 3);
  const reihen = [[0, 0], [1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [6, 3], [7, 4], [8, 4], [9, 5], [10, 5]];
  for (const [y2, b] of reihen) { px(g, TINTE, mx - b - 1, y2, b * 2 + 3, 1); }
  for (const [y2, b] of reihen) { px(g, TANNE, mx - b, y2, b * 2 + 1, 1); px(g, TANNE_H, mx - b, y2, Math.max(1, b), 1); }
  px(g, SCHNEE, mx, 0); px(g, SCHNEE, mx - 2, 4, 2, 1); px(g, SCHNEE, mx + 2, 6, 2, 1); px(g, SCHNEE, mx - 4, 9, 2, 1); px(g, SCHNEE, mx + 3, 10, 2, 1);
  return { c, x: x - mx, y: y - 13, basis: y };
}

// ── Die Welt ─────────────────────────────────────────────────────
export class Welt {
  constructor(app) {
    this.app = app;
    this.figuren = new Map();
    this.geschenke = new Map();
    this.spuren = [];
    this.effekte = [];
    this.flocken = Array.from({ length: 90 }, () => ({ x: Math.random() * WELT.b, y: Math.random() * WELT.h, v: 6 + Math.random() * 10, p: Math.random() * 6 }));
    this.tasten = new Set();
    this.ziel = null;
    this.sichtbar = false;
    this.zoomNah = null;
    // Boden-Ebene (See, Spuren, Geschenke) und obere Ebene (Effekte, Schnee) in Kunstpixeln;
    // Kulissen und Figuren werden direkt in Bildschirmauflösung gezeichnet, damit die Figuren größer sein können.
    this.welt = leinwandFlaeche(WELT.b, WELT.h);
    this.wg = this.welt.getContext("2d");
    this.oben = leinwandFlaeche(WELT.b, WELT.h);
    this.og = this.oben.getContext("2d");
    this.ds = { s: 1, tx: 0, ty: 0, ps: 1 };
    this.katapult = null;
    this.katSchuss = -9;
    this.boden = zeichneBoden();
    this.kulissen = {
      billboard: kulisseBillboard(), buehne: kulisseBuehne(), stand: kulisseStand(), baum: kulisseBaum(), schneemann: kulisseSchneemann(),
      tannen: TANNEN.map(([x, y]) => kulisseTanne(x, y)),
    };
    this.huetten = [];
    this.huettenKey = "";
    this.letzteSendung = 0;
    this.letzteRichtung = "";
    this.dash = { bis: 0, pause: 0, getroffen: new Set() };
    this.stoss = { x: 0, y: 0 };
    this.wackeln = 0;
    this.blick = 1;
    this.schneemannWackeln = 0;
    this.dampf = 0;
    this.eisRausGesendet = null;
    this.flug = null;
    this.zeit = 0;
    this.meinSchlitten = null;
    this.schlittenAngefragt = new Set();
    this.schlittenSeit = new Map();
    this.gelandet = new Set();
    this.sitzende = new Map();
    this.stossGemerkt = null;
    this.schlittenFall = -9;
    this.musikSeit = -9;
    this.naehe = null;
  }

  // ── Aufbau im DOM ──
  mount(root) {
    this.root = root;
    root.innerHTML = `
      <div class="dorf">
        <canvas class="dorf__canvas" aria-label="Das Dorf: Pixelwelt mit allen Gästen"></canvas>
        <div class="dorf__hud">
          <div class="dorf__spiel" data-spiel hidden></div>
          <div class="dorf__umfrage" data-umfrage hidden></div>
          <div class="dorf__ansage" data-ansage hidden></div>
          <div class="dorf__countdown" data-countdown hidden></div>
          <div class="dorf__kraft" data-kraft hidden>
            <p class="mono">Katapult · Wurfkraft</p>
            <div class="dorf__kraft-balken"><i data-kraft-nadel></i></div>
            <p class="dorf__kraft-tipp">${TOUCH ? "Tippen" : "<b>E</b> oder <b>Leertaste</b>"}, wenn die Nadel in der Mitte ist</p>
          </div>
          <button class="dorf__aktion knopf knopf--gelb" data-aktion hidden></button>
        </div>
        <div class="dorf__intro" data-intro hidden role="dialog" aria-modal="false" aria-labelledby="dorf-intro-titel">
          <p class="mono">Willkommen im Dorf</p>
          <h2 id="dorf-intro-titel">So bewegst du dich</h2>
          ${TOUCH ? `<ul class="intro__liste">
            <li><span class="intro__taste">Tippen</span><span>irgendwo hin – dein Avatar läuft los</span></li>
            <li><span class="intro__taste intro__taste--rot">Schubsen</span><span>roter Knopf unten rechts</span></li>
            <li><span class="intro__taste intro__taste--gelb">Gelb</span><span>erscheint oben, wenn du nah an etwas bist: Bühne, Leinwand, Glühwein, eure Hütte</span></li>
          </ul>` : `<ul class="intro__liste">
            <li><span class="intro__tasten"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>laufen – oder einfach irgendwo hinklicken</span></li>
            <li><span class="intro__tasten"><kbd class="kbd--breit">Leertaste</kbd></span><span>schubsen</span></li>
            <li><span class="intro__tasten"><kbd>E</kbd></span><span>benutzen: Bühne, Leinwand, Glühwein, eure Hütte</span></li>
            <li><span class="intro__tasten"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd></span><span>Emotes: Herz, Stern, Haha, Prost</span></li>
          </ul>`}
          <p class="intro__klein">Gelbe Ecken zeigen, was du gerade benutzen kannst. Aussehen ändern: Reiter „Ich“.</p>
          <button class="knopf knopf--rot" data-intro-zu>Los geht’s</button>
        </div>
        <div class="dorf__leiste">
          <div class="dorf__hilfe mono"><span><b>WASD</b>/Pfeile laufen</span><span><b>Leertaste</b> schubsen</span><span><b>E</b> benutzen</span><span><b>1–4</b> Emotes</span><span>oder: Klicken, um hinzulaufen</span></div>
          <div class="dorf__knoepfe">
            ${EMOTES.map((e) => `<button class="dorf__emote" data-emote="${e.id}" title="${esc(e.name)} (Taste ${e.taste})"><canvas width="7" height="7" data-sym="${e.id}"></canvas></button>`).join("")}
            <button class="knopf knopf--rot dorf__dash" data-dash>Schubsen</button>
            <button class="knopf dorf__zoom" data-zoom title="Ansicht wechseln">Nah</button>
            <button class="knopf dorf__frage" data-intro-auf title="Steuerung erklären" aria-label="Steuerung erklären">?</button>
          </div>
        </div>
      </div>`;
    this.canvas = root.querySelector("canvas");
    this.ctx = this.canvas.getContext("2d");
    this.hud = {
      spiel: root.querySelector("[data-spiel]"), countdown: root.querySelector("[data-countdown]"), aktion: root.querySelector("[data-aktion]"),
      zoom: root.querySelector("[data-zoom]"), umfrage: root.querySelector("[data-umfrage]"), ansage: root.querySelector("[data-ansage]"),
      intro: root.querySelector("[data-intro]"), kraft: root.querySelector("[data-kraft]"), nadel: root.querySelector("[data-kraft-nadel]"),
    };
    root.querySelector("[data-intro-auf]").addEventListener("click", () => this.introZeigen(true));
    root.querySelector("[data-intro-zu]").addEventListener("click", () => this.introZeigen(false));
    this.hud.umfrage.addEventListener("click", (e) => {
      const b = e.target.closest("[data-stimme]");
      if (b) {
        this.app.stimme(Number(b.dataset.stimme));
        this.umfrageAktualisieren();
        // nach der Stimme räumt sich die Karte nach kurzer Zeit weg (Ergebnis steht auf der Bühne)
        clearTimeout(this.umfrageTimer);
        const k = this.app.stand?.aktiv || "vorher";
        this.umfrageTimer = setTimeout(() => { this.umfrageWeg = k; this.umfrageAktualisieren(); }, 4000);
        return;
      }
      if (e.target.closest("[data-umfrage-zu]")) { this.umfrageWeg = this.app.stand?.aktiv || "vorher"; this.umfrageAktualisieren(); }
    });
    for (const c of root.querySelectorAll("canvas[data-sym]")) { const g = c.getContext("2d"); g.drawImage(symbol(c.dataset.sym), 0, 0); }
    root.querySelectorAll("[data-emote]").forEach((b) => b.addEventListener("click", () => this.emote(b.dataset.emote)));
    root.querySelector("[data-dash]").addEventListener("click", () => this.starteDash());
    this.hud.zoom.addEventListener("click", () => { this.zoomNah = !this.istNah(); this.groesse(); });
    this.hud.aktion.addEventListener("click", () => this.benutzen());
    this.canvas.addEventListener("pointerdown", (e) => this.klick(e));
    new ResizeObserver(() => this.groesse()).observe(this.canvas.parentElement);
    addEventListener("keydown", (e) => this.taste(e, true));
    addEventListener("keyup", (e) => this.taste(e, false));
    addEventListener("blur", () => this.tasten.clear());
    this.groesse();
  }

  zeigen(an) {
    this.sichtbar = an;
    if (an) {
      if (!this.app.beamer && !this.app.vorschau && !speicher("wf-dorf-intro")) this.introZeigen(true);
      this.umfrageAktualisieren();
      this.groesse();
      if (!this.laeuft) { this.laeuft = true; this.t0 = performance.now(); requestAnimationFrame((t) => this.schleife(t)); }
    } else {
      this.tasten.clear();
      this.ziel = null;
      // Ansicht gewechselt: aus dem Katapult aussteigen bzw. sofort landen
      const k = this.katapult;
      if (k?.phase === "laden") this.katAussteigen();
      else if (k) { const f = this.ichF(); this.katapult = null; f.x = k.wurf.x1; f.y = k.wurf.y1; f.hoehe = 0; this.gezogen = true; this.sendePosition(true); }
    }
  }

  introZeigen(an) {
    const el = this.hud?.intro;
    if (!el || el.hidden === !an) return;
    el.hidden = !an;
    if (an) { el.classList.remove("rein"); void el.offsetWidth; el.classList.add("rein"); el.querySelector("[data-intro-zu]")?.focus({ preventScroll: true }); }
    else { speicher("wf-dorf-intro", "1"); this.canvas?.focus?.({ preventScroll: true }); }
  }

  // Kleine Umfrage-Karte im Dorf, solange „Ankommen“ läuft
  umfrageAktualisieren() {
    const el = this.hud?.umfrage;
    if (!el) return;
    const st = this.app.stand;
    const k = st?.programm?.find((x) => x.id === st.aktiv);
    const u = k?.art === "ankommen" ? k.umfrage : null;
    const ms = st?.minispiel;
    const zeigen = u && this.app.ich && !this.app.beamer && this.umfrageWeg !== st.aktiv && !(ms && ms.phase !== "ende");
    if (!zeigen) { el.hidden = true; el.__key = ""; return; }
    const meine = this.app.meineStimme;
    const summe = u.stimmen.reduce((a, b) => a + b, 0);
    const max = Math.max(1, ...u.stimmen);
    const key = JSON.stringify([u.frage, u.optionen, u.stimmen, meine]);
    el.hidden = false;
    if (el.__key === key) return;
    el.__key = key;
    el.innerHTML = `<button class="dorf__umfrage-zu" data-umfrage-zu aria-label="Umfrage ausblenden" title="Ausblenden">×</button>
      <p class="mono">Umfrage · ${summe} ${summe === 1 ? "Stimme" : "Stimmen"}</p>
      <p class="dorf__umfrage-frage">${esc(u.frage)}</p>
      <ul>${u.optionen.map((o, i) => `<li><button class="du-opt ${meine === i ? "du-opt--meins" : ""}" data-stimme="${i}"><span class="du-opt__text">${esc(o)}</span><b class="mono">${meine !== null && meine !== undefined ? u.stimmen[i] : ""}</b><i style="--w:${meine !== null && meine !== undefined ? (u.stimmen[i] / max) * 100 : 0}%"></i></button></li>`).join("")}</ul>
      ${meine !== null && meine !== undefined ? `<p class="dorf__umfrage-danke">Danke! Das Ergebnis siehst du auf der Bühne.</p>` : ""}`;
  }

  istNah() {
    if (this.zoomNah !== null) return this.zoomNah;
    const r = this.canvas.parentElement.getBoundingClientRect();
    return r.width < 760;
  }

  groesse() {
    if (!this.canvas) return;
    const box = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(3, devicePixelRatio || 1);
    const W = Math.max(100, Math.floor(box.width * dpr)), H = Math.max(100, Math.floor(box.height * dpr));
    this.canvas.width = W; this.canvas.height = H;
    this.dpr = dpr;
    const nah = this.istNah();
    let s = Math.floor(Math.min(W / WELT.b, H / WELT.h));
    if (nah) s = Math.max(Math.ceil(Math.min(W / 200, H / 130)), s + 1);
    this.skala = Math.max(1, s);
    this.nah = nah;
    if (this.hud?.zoom) this.hud.zoom.textContent = nah ? (box.width < 520 ? "Weit" : "Ganzes Dorf") : "Nah";
  }

  // ── Daten vom Server ──
  person(pid) { return this.app.person(pid); }

  figur(pid) {
    let f = this.figuren.get(pid);
    if (!f) {
      f = { id: pid, x: SPAWN.x, y: SPAWN.y, vx: 0, vy: 0, kx: 0, ky: 0, seit: 0, rechts: true, schritt: 0, emote: null, spurWeg: 0, alpha: 0, flug: null };
      this.figuren.set(pid, f);
    }
    return f;
  }

  setzePositionen(l) {
    const da = new Set();
    for (const [pid, x, y, vx, vy] of l) {
      const f = this.figur(pid);
      if (pid === this.app.ich && this.ichGesetzt) { da.add(pid); continue; }
      f.x = x; f.y = y; f.vx = vx; f.vy = vy; f.kx = f.ky = 0; f.seit = 0;
      if (pid === this.app.ich) this.ichGesetzt = true;
      da.add(pid);
    }
    for (const pid of [...this.figuren.keys()]) if (!da.has(pid) && pid !== this.app.ich) this.figuren.delete(pid);
  }

  bewegung(m) {
    if (m.p === this.app.ich) return;
    const f = this.figur(m.p);
    const ex = f.x + f.kx, ey = f.y + f.ky;
    if (Math.hypot(ex - m.x, ey - m.y) > 50) { f.kx = 0; f.ky = 0; } else { f.kx = ex - m.x; f.ky = ey - m.y; }
    f.x = m.x; f.y = m.y; f.vx = m.vx; f.vy = m.vy; f.seit = 0;
    if (m.vx) f.rechts = m.vx > 0;
    if (m.d) this.effekte.push({ art: "staub", x: m.x, y: m.y, t: 0 });
  }

  weg(pid) { if (pid !== this.app.ich) this.figuren.delete(pid); }

  teleport(l) {
    for (const [pid, x, y] of l) {
      const f = this.figur(pid);
      f.x = x; f.y = y; f.vx = 0; f.vy = 0; f.kx = 0; f.ky = 0;
      if (pid === this.app.ich) { this.stoss = { x: 0, y: 0 }; this.ziel = null; this.eisRausGesendet = null; this.sinken = null; f.sinkt = 0; this.gezogen = true; this.sendePosition(true); }
    }
  }

  schubs(m) {
    const ziel = this.figuren.get(m.an);
    const von = this.figuren.get(m.von);
    if (von) this.effekte.push({ art: "staub", x: von.x, y: von.y, t: 0 });
    if (!ziel) return;
    this.effekte.push({ art: "stoss", x: ziel.x, y: ziel.y - 6, t: 0 });
    if (m.an === this.app.ich) {
      if (this.meinSchlitten) this.stossGemerkt = { x: m.vx, y: m.vy, t: performance.now() };
      const eis = this.aufEis(ziel.x, ziel.y);
      this.stoss.x += m.vx * (eis ? 1.6 : 1); this.stoss.y += m.vy * (eis ? 1.6 : 1);
      this.ziel = null;
      this.wackeln = 0.25;
      spiele("schubs");
      if (this.sichtbar) this.app.vibrieren?.(30);
    } else {
      // sichtbar wegschieben, die richtige Position kommt gleich vom anderen Gerät
      for (let k = 10; k >= 0; k--) {
        const nx = ziel.x + m.vx * 0.12 * (k / 10), ny = ziel.y + m.vy * 0.12 * (k / 10);
        if (frei(nx, ny) || this.aufEis(nx, ny)) { ziel.kx += ziel.x - nx; ziel.ky += ziel.y - ny; ziel.x = nx; ziel.y = ny; break; }
      }
      ziel.vx = 0; ziel.vy = 0;
      if (this.sichtbar && von && Math.hypot(von.x - this.ichF().x, von.y - this.ichF().y) < 120) spiele("schubs");
    }
  }

  emoteZeigen(m) {
    const f = this.figuren.get(m.p);
    if (!f) return;
    f.emote = { n: m.n, t: 0 };
    if (m.n === "prost" && this.sichtbar) spiele("prost");
  }

  geschenkNeu(g) { this.geschenke.set(g.id, { ...g, t: 0 }); }
  geschenkWeg(m) {
    if (m.id) {
      const g = this.geschenke.get(m.id);
      if (g) this.effekte.push({ art: "funke", x: g.x, y: g.y, t: 0 });
      this.geschenke.delete(m.id);
    }
    if (m.p === this.app.ich) { spiele(m.id ? "geschenk" : "verloren"); }
  }
  // Jemand ist raus: im Wasser geht er unter, an Land war er nur zu spät. Gibt zurück, ob er im Wasser war.
  platsch(pid) {
    const f = this.figuren.get(pid);
    if (!f) return false;
    const nass = imWasser(f.x, f.y);
    if (!nass) return false;
    if (!(f.sinkt && this.zeit - f.sinkt < SINKEN)) f.sinkt = this.zeit;
    if (pid !== this.app.ich) { f.vx = 0; f.vy = 0; }
    this.effekte.push({ art: "platsch", x: f.x, y: f.y, t: 0 });
    if (pid === this.app.ich || this.sichtbar) spiele("platsch");
    return true;
  }

  // Schlitten-Stopp: jemand sitzt auf einem Schlitten (sl+) bzw. wurde runtergeschubst (sl-)
  schlittenNachricht(m) {
    const sl = this.app.stand?.minispiel?.sl;
    const q = sl?.schlitten?.find((x) => x.id === m.id);
    const ich = this.app.ich;
    if (m.t === "sl+") {
      if (q) { q.p = m.p; this.effekte.push({ art: "funke", x: q.x, y: q.y - 4, t: 0 }); }
      if (m.p === ich) {
        this.meinSchlitten = m.id;
        spiele("stempel");
        this.app.vibrieren?.(40);
        if (q) { const f = this.ichF(); f.x = q.x; f.y = q.y; this.ziel = null; this.sendePosition(true); }
      }
    } else {
      if (q && q.p === m.p) q.p = null;
      if (m.p === ich) {
        this.meinSchlitten = null;
        const s = this.stossGemerkt;
        if (s && performance.now() - s.t < 900) { this.stoss.x += s.x; this.stoss.y += s.y; }
        this.stossGemerkt = null;
      }
    }
  }

  // Effekte vom Server, die nur das Dorf betreffen
  fx(m) {
    if (m.art === "ei") {
      const i = (this.app.stand?.teams || []).findIndex((t) => t.id === m.team);
      const h = ORTE.huetten[i];
      if (h) {
        for (let k = 0; k < 6; k++) this.effekte.push({ art: "funke", x: h.x + 4 + k * 8, y: h.y + (k % 2 ? 2 : -4), t: -k * 0.12 });
        this.effekte.push({ art: "wort", x: h.x + h.b / 2, y: h.y - 16, t: 0, dauer: 3, text: "Geheimnis! +1", farbe: GELB });
      }
      return;
    }
    if (m.art === "schlittenMusik") { this.meinSchlitten = null; this.musikSeit = this.zeit; }
    else if (m.art === "schlittenStopp") {
      this.meinSchlitten = null;
      this.schlittenFall = this.zeit;
      this.wackeln = Math.max(this.wackeln, 0.18);
      if (this.sichtbar) spiele("stifte");
      this.app.vibrieren?.([60, 40, 60]);
    } else if (m.art === "schlittenRaus") {
      const o = this.figuren.get(m.p);
      if (o) this.effekte.push({ art: "stoss", x: o.x, y: o.y - 6, t: 0 });
      if (m.p === this.app.ich) { spiele("verloren"); this.app.meldung?.("Kein Schlitten erwischt – du bist raus. Schau den anderen zu!"); }
    }
  }

  sitzPlatz() {
    const sl = this.app.stand?.minispiel?.sl;
    if (!this.meinSchlitten) return null;
    const q = sl?.takt === "greifen" ? sl.schlitten.find((x) => x.id === this.meinSchlitten) : null;
    if (!q || (q.p && q.p !== this.app.ich)) { this.meinSchlitten = null; return null; }
    return q;
  }

  // ── Eingabe ──
  taste(e, runter) {
    const ziel = e.target;
    if (ziel && (ziel.tagName === "INPUT" || ziel.tagName === "TEXTAREA" || ziel.isContentEditable || ziel.tagName === "SELECT")) return;
    if (!this.sichtbar || document.querySelector("dialog[open]")) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const bewegung = ["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    if (runter && !this.hud.intro.hidden && (bewegung.includes(k) || k === "Escape")) this.introZeigen(false);
    if (bewegung.includes(k)) {
      e.preventDefault();
      if (runter) { this.tasten.add(k); this.ziel = null; } else this.tasten.delete(k);
      if (runter && this.katapult?.phase === "laden") this.katAussteigen();
      return;
    }
    if (!runter || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (this.katapult?.phase === "laden" && (k === " " || k === "e" || k === "Enter")) { e.preventDefault(); this.katFeuer(); return; }
    if (this.katapult?.phase === "laden" && k === "Escape") { this.katAussteigen(); return; }
    if (k === " ") { e.preventDefault(); this.starteDash(); }
    else if (k === "e" || k === "Enter") { e.preventDefault(); this.benutzen(); }
    else { const em = EMOTES.find((x) => x.taste === k); if (em) this.emote(em.id); }
  }

  klick(e) {
    if (!this.hud.intro.hidden) this.introZeigen(false);
    if (this.katapult) { if (this.katapult.phase === "laden") this.katFeuer(); return; }
    const r = this.canvas.getBoundingClientRect();
    const sx = (e.clientX - r.left) * this.dpr, sy = (e.clientY - r.top) * this.dpr;
    const w = this.bildschirmZuWelt(sx, sy);
    this.ziel = { x: Math.max(6, Math.min(WELT.b - 6, w.x)), y: Math.max(14, Math.min(WELT.h - 4, w.y)) };
    this.effekte.push({ art: "ziel", x: this.ziel.x, y: this.ziel.y, t: 0 });
  }

  emote(n) {
    if (!this.app.netz.sende({ t: "e", n })) return;
    spiele("emote");
  }

  ichF() { return this.figur(this.app.ich); }

  starteDash() {
    const jetzt = performance.now() / 1000;
    if (jetzt < this.dash.pause || this.flug || this.katapult) return;
    const f = this.ichF();
    let dx = f.vx, dy = f.vy;
    if (Math.hypot(dx, dy) < 1) { dx = this.blick; dy = 0; }
    const d = Math.hypot(dx, dy) || 1;
    this.dash = { bis: jetzt + TEMPO.dashZeit, pause: jetzt + TEMPO.dashPause, dx: dx / d, dy: dy / d, getroffen: new Set() };
    spiele("dash");
    this.effekte.push({ art: "staub", x: f.x, y: f.y, t: 0 });
    this.sendePosition(true, true);
  }

  // Minispiel Eisscholle (von „bereit“ bis zum Ende): See = Wasser, Scholle in der Mitte, Steg bis „Los“
  eisLage() {
    const ms = this.app.stand?.minispiel;
    if (!ms || ms.art !== "eis" || !["bereit", "countdown", "laeuft"].includes(ms.phase)) return null;
    const laeuft = ms.phase === "laeuft";
    const ich = this.app.ich;
    return {
      ms, laeuft, steg: !laeuft,
      s: laeuft ? eisSchrumpf(ms.start, ms.ende, this.app.netz.jetzt()) : SCHOLLE,
      dabei: ms.teilnehmer.includes(ich) && !ms.raus.includes(ich),
      bruch: laeuft ? (this.app.netz.jetzt() - ms.start) / 1000 : -1,
    };
  }

  aufEis(x, y) {
    if (aufEisflaeche(x, y)) return true;
    const W = this.eisLage();
    if (W) return aufSee(x, y, W.s);
    return aufSee(x, y, 1);
  }

  naeheZu() {
    const f = this.ichF();
    const inZone = (z) => f.x >= z.x && f.x <= z.x + z.b && f.y >= z.y && f.y <= z.y + z.h;
    if (inZone(ORTE.leinwand.zone)) return { art: "leinwand", text: "Leinwand: mitmalen" };
    if (inZone(ORTE.buehne.zone)) return { art: "buehne", text: "Zur Bühne" };
    if (inZone(ORTE.stand.zone)) return { art: "stand", text: "Glühwein: Prost!" };
    if (Math.hypot(f.x - ORTE.schneemann.x, f.y - (ORTE.schneemann.y + 6)) < 16) return { art: "schneemann", text: "Schneemann anstupsen" };
    if (Math.hypot(f.x - (KAT.x - 4), f.y - (KAT.y - 4)) < 20 && this.katFrei()) return { art: "katapult", text: "Katapult: einsteigen" };
    const teams = this.app.stand?.teams || [];
    for (let i = 0; i < teams.length && i < ORTE.huetten.length; i++) {
      const tuer = ORTE.huetten[i].tuer;
      if (Math.hypot(f.x - tuer.x, f.y - tuer.y - 2) < 14) {
        const meins = teams[i].mitglieder.includes(this.app.ich);
        return { art: "huette", team: teams[i], text: meins ? `Eure Hütte: ${teams[i].name}` : `Hütte ${teams[i].name}` };
      }
    }
    return null;
  }

  benutzen() {
    if (this.katapult) { if (this.katapult.phase === "laden") this.katFeuer(); return; }
    const n = this.naeheZu();
    if (!n) return;
    if (n.art === "katapult") { this.katEinsteigen(); return; }
    if (n.art === "leinwand") this.app.zeige("leinwand");
    else if (n.art === "buehne") this.app.zeige("buehne");
    else if (n.art === "stand") { this.emote("prost"); this.dampf = 1.2; if (this.app.ich) { this.sendePosition(true); this.app.netz.sende({ t: "gw" }); } }
    else if (n.art === "schneemann") { this.schneemannWackeln = 1; spiele("schubs"); }
    else if (n.art === "huette") {
      if (n.team.mitglieder.includes(this.app.ich)) this.app.zeige("team");
      else this.app.meldung?.(`Das ist die Hütte von ${n.team.name}.`);
    }
  }

  // ── Katapult ──
  // Nur außerhalb der Minispiele (sonst könnte man sich aus dem Spiel schießen)
  katFrei() {
    const ms = this.app.stand?.minispiel;
    return !this.app.beamer && !!this.app.ich && !(ms && ms.phase !== "ende");
  }

  katEinsteigen() {
    if (!this.katFrei() || this.flug || this.sitzPlatz()) return;
    const f = this.ichF();
    this.katapult = { phase: "laden", seit: this.zeit };
    f.x = KAT_SITZ.x; f.y = KAT_SITZ.y; f.vx = f.vy = 0; f.evx = f.evy = 0; f.rechts = true;
    this.ziel = null; this.tasten.clear(); this.stoss.x = this.stoss.y = 0;
    spiele("klick");
    this.sendePosition(true);
  }

  katAussteigen() {
    if (this.katapult?.phase !== "laden") return;
    this.katapult = null;
    const f = this.ichF();
    f.x = KAT.x - 6; f.y = KAT.y + 6;
    this.sendePosition(true);
  }

  // Nadel pendelt 0 → 1 → 0 …; 0,5 = Mitte der Zielscheibe
  katKraft() {
    const k = this.katapult;
    if (!k || k.phase !== "laden") return 0.5;
    const u = ((this.zeit - k.seit) / KAT_PENDEL) % 2;
    return u < 1 ? u : 2 - u;
  }

  katFeuer() {
    const k = this.katapult;
    if (!k || k.phase !== "laden") return;
    const kraft = this.katKraft();
    // Landepunkt: Kraft bestimmt die Weite; liegt dort etwas im Weg, den nächsten freien Platz suchen
    let x1 = Math.max(12, Math.min(WELT.b - 12, ZIEL.x + (kraft - 0.5) * 120)), y1 = ZIEL.y;
    if (!frei(x1, y1)) {
      suche: for (let r = 2; r < 40; r += 2) {
        for (let w = 0; w < 16; w++) {
          const nx = x1 + Math.cos((w * Math.PI) / 8) * r, ny = y1 + Math.sin((w * Math.PI) / 8) * r * 0.6;
          if (frei(nx, ny)) { x1 = nx; y1 = ny; break suche; }
        }
      }
    }
    x1 = Math.round(x1 * 10) / 10; y1 = Math.round(y1 * 10) / 10;
    const weite = Math.abs(x1 - KAT_SITZ.x);
    const wurf = { x1, y1, h: Math.round(40 + weite * 0.16), d: Math.round((0.9 + weite / 190) * 100) / 100 };
    this.katapult = { phase: "flug", seit: this.zeit, wurf };
    this.katSchuss = this.zeit;
    this.app.netz.sende({ t: "k", ...wurf });
    spiele("wusch");
    this.app.vibrieren?.(40);
  }

  // Ein anderer Gast wurde abgeschossen
  katapultFremd(m) {
    if (m.p === this.app.ich) return;
    const o = this.figur(m.p);
    o.kat = { t0: this.zeit, wurf: { x1: m.x1, y1: m.y1, h: m.h, d: m.d } };
    this.katSchuss = this.zeit;
    if (this.sichtbar && Math.hypot(o.x - this.ichF().x, o.y - this.ichF().y) < 160) spiele("wusch");
  }

  katLandung(x, y, ich) {
    const w = katWertung(x, y);
    this.effekte.push({ art: "staub", x, y, t: 0 });
    if (w.stufe >= 2) this.effekte.push({ art: "funke", x, y: y - 4, t: 0 });
    this.effekte.push({ art: "wort", x, y: y - 26, t: 0, dauer: 1.8, text: w.text, farbe: w.farbe });
    if (ich) { spiele(w.ton); spiele("schubs"); this.wackeln = 0.15; }
    else if (this.sichtbar) spiele("schubs");
  }

  // Avatar fliegt zur eigenen Hütte (nach der Auslosung)
  fliegeZuHuette(fertig) {
    const teams = this.app.stand?.teams || [];
    const i = teams.findIndex((t) => t.mitglieder.includes(this.app.ich));
    if (i < 0) { fertig?.(); return; }
    const f = this.ichF();
    const tuer = ORTE.huetten[i].tuer;
    this.flug = { von: { x: f.x, y: f.y }, nach: { x: tuer.x, y: tuer.y + 8 }, t: 0, dauer: 1.8, fertig };
    this.ziel = null;
    spiele("wusch");
  }

  // ── Schleife ──
  schleife(t) {
    if (!this.sichtbar) { this.laeuft = false; return; }
    const dt = Math.max(0, Math.min(0.05, (t - this.t0) / 1000));
    this.t0 = t;
    this.zeit += dt;
    this.update(dt);
    this.zeichne();
    requestAnimationFrame((t2) => this.schleife(t2));
  }

  update(dt) {
    const ich = this.app.ich;
    const f = this.ichF();
    const jetzt = performance.now() / 1000;
    const ms = this.app.stand?.minispiel;
    // Flug
    if (this.flug) {
      const fl = this.flug;
      fl.t += dt;
      const a = Math.min(1, fl.t / fl.dauer);
      const e = a < 0.5 ? 2 * a * a : 1 - (-2 * a + 2) ** 2 / 2;
      f.x = fl.von.x + (fl.nach.x - fl.von.x) * e;
      f.y = fl.von.y + (fl.nach.y - fl.von.y) * e - Math.sin(a * Math.PI) * 60;
      f.hoehe = Math.sin(a * Math.PI) * 60;
      f.rechts = fl.nach.x >= fl.von.x;
      if (a >= 1) { f.y = fl.nach.y; f.hoehe = 0; this.flug = null; this.effekte.push({ art: "staub", x: f.x, y: f.y, t: 0 }); spiele("schubs"); this.gezogen = true; this.sendePosition(true); fl.fertig?.(); }
    } else if (this.katapult) {
      const k = this.katapult;
      this.ziel = null; this.stoss.x = this.stoss.y = 0; f.evx = f.evy = 0;
      if (k.phase === "laden") {
        f.x = KAT_SITZ.x; f.y = KAT_SITZ.y; f.vx = f.vy = 0; f.hoehe = 0;
        if (!this.katFrei()) this.katAussteigen();
        else if (this.zeit - k.seit > KAT_WARTEN) this.katFeuer();
        else this.sendePosition(false);
      } else {
        const b = katBahn(k.wurf, this.zeit - k.seit);
        f.x = b.x; f.y = b.y; f.hoehe = b.hoehe; f.vx = f.vy = 0; f.rechts = true;
        if (b.fertig) {
          this.katapult = null; f.hoehe = 0;
          this.katLandung(f.x, f.y, true);
          this.gezogen = true;
          this.sendePosition(true);
        }
      }
    } else if (this.sinken != null) {
      // Ins Wasser gefallen: untergehen, dann taucht man am Ufer wieder auf
      f.vx = f.vy = 0; this.ziel = null; this.stoss.x = this.stoss.y = 0;
      if (this.zeit - this.sinken > SINKEN) {
        this.sinken = null;
        const s0 = ORTE.see;
        const w = Math.atan2(f.y - s0.y, f.x - s0.x);
        let ufer = null;
        for (let r = WASSERRING + 0.1; r < 2.2 && !ufer; r += 0.05) {
          const x = s0.x + Math.cos(w) * s0.rx * r, y = s0.y + Math.sin(w) * s0.ry * r;
          if (frei(x, y)) ufer = { x, y };
        }
        ufer ||= { x: STEG.x + (Math.random() < 0.5 ? -14 : 14), y: STEG.y1 + 6 };
        f.x = ufer.x; f.y = ufer.y;
        this.effekte.push({ art: "platsch", x: f.x, y: f.y - 2, t: 0.6 });
        this.gezogen = true;
        this.sendePosition(true);
      }
    } else if (this.sitzPlatz()) {
      // Auf dem Schlitten: festsitzen, bis jemand schubst
      const q = this.sitzPlatz();
      f.x = q.x; f.y = q.y; f.vx = 0; f.vy = 0; f.evx = f.evy = 0;
      this.ziel = null; this.stoss.x = this.stoss.y = 0;
      this.sendePosition(false);
    } else {
      // Eingabe
      let ix = 0, iy = 0;
      const k = this.tasten;
      if (k.has("a") || k.has("ArrowLeft")) ix -= 1;
      if (k.has("d") || k.has("ArrowRight")) ix += 1;
      if (k.has("w") || k.has("ArrowUp")) iy -= 1;
      if (k.has("s") || k.has("ArrowDown")) iy += 1;
      const W = this.eisLage();
      if (!ix && !iy && this.ziel) {
        // Eisscholle vor dem Start: wer auf die Scholle tippt, läuft über den Steg
        let zl = this.ziel;
        if (W && W.steg && imWasser(zl.x, zl.y) && !aufSee(f.x, f.y, W.s)) {
          if (!aufSteg(f.x, f.y)) zl = { x: STEG.x, y: STEG.y1 - 2 };
          else if (!aufSee(zl.x, zl.y, W.s)) zl = { x: STEG.x, y: STEG.y0 };
          else if (f.y > STEG.y0 + 3) zl = { x: STEG.x, y: STEG.y0 };
        }
        const dx = zl.x - f.x, dy = zl.y - f.y, d = Math.hypot(dx, dy);
        if (d < 2) { if (zl === this.ziel) this.ziel = null; } else { ix = dx / d; iy = dy / d; }
      }
      const il = Math.hypot(ix, iy);
      if (il > 0) { ix /= il; iy /= il; }
      if (ix) this.blick = ix > 0 ? 1 : -1;
      // vor „Los“ ist die Scholle griffig, damit man sich in Ruhe hinstellen kann
      const eis = this.aufEis(f.x, f.y) && !(W && !W.laeuft && !aufEisflaeche(f.x, f.y));
      const eisSpiel = ms && ms.art === "eis" && ms.phase === "laeuft";
      let vx, vy;
      if (jetzt < this.dash.bis) {
        vx = this.dash.dx * TEMPO.dash; vy = this.dash.dy * TEMPO.dash;
      } else if (eis) {
        f.evx = (f.evx || 0) + ix * TEMPO.eisBeschl * dt;
        f.evy = (f.evy || 0) + iy * TEMPO.eisBeschl * dt;
        const d = Math.exp(-TEMPO.eisDaempf * dt);
        f.evx *= d; f.evy *= d;
        const v = Math.hypot(f.evx, f.evy);
        if (v > TEMPO.eisMax) { f.evx *= TEMPO.eisMax / v; f.evy *= TEMPO.eisMax / v; }
        vx = f.evx; vy = f.evy;
      } else {
        vx = ix * TEMPO.laufen; vy = iy * TEMPO.laufen;
        f.evx = vx * 0.6; f.evy = vy * 0.6;
      }
      // Stoß abklingen
      const abkling = Math.exp(-(eis ? 1.3 : 8) * dt);
      vx += this.stoss.x; vy += this.stoss.y;
      this.stoss.x *= abkling; this.stoss.y *= abkling;
      if (Math.hypot(this.stoss.x, this.stoss.y) < 4) this.stoss.x = this.stoss.y = 0;
      // Bewegen mit Kollision
      const nx = f.x + vx * dt, ny = f.y + vy * dt;
      const geht = (x, y) => {
        if (!W) return frei(x, y);
        if (!imWasser(x, y)) return frei(x, y);
        if (!W.dabei) return false; // wer raus ist oder zuschaut, bleibt an Land
        if (W.laeuft) return x > 6 && x < WELT.b - 6 && y > 14 && y < WELT.h - 4; // ins Wasser rutschen geht
        return aufSee(x, y, W.s) || aufSteg(x, y);
      };
      let bewegt = false;
      if (geht(nx, ny)) { f.x = nx; f.y = ny; bewegt = true; }
      else if (geht(nx, f.y)) { f.x = nx; bewegt = true; vy = 0; }
      else if (geht(f.x, ny)) { f.y = ny; bewegt = true; vx = 0; }
      else { vx = vy = 0; this.stoss.x = this.stoss.y = 0; if (eis) { f.evx = f.evy = 0; } this.ziel = null; }
      f.vx = bewegt ? vx : 0; f.vy = bewegt ? vy : 0;
      if (Math.abs(f.vx) > 3) f.rechts = f.vx > 0;
      // Dash trifft andere
      if (jetzt < this.dash.bis) {
        for (const [pid, o] of this.figuren) {
          if (pid === ich || this.dash.getroffen.has(pid)) continue;
          if (Math.hypot(o.x - f.x, o.y - f.y) < 10) {
            this.dash.getroffen.add(pid);
            const sv = { x: this.dash.dx * 260, y: this.dash.dy * 260 };
            this.app.netz.sende({ t: "s", an: pid, vx: Math.round(sv.x), vy: Math.round(sv.y) });
            this.dash.bis = jetzt;
            this.wackeln = 0.15;
          }
        }
      }
      // Eisscholle: runtergefallen?
      if (eisSpiel && ms.teilnehmer.includes(ich) && !ms.raus.includes(ich) && this.eisRausGesendet !== ms.id) {
        const s = eisSchrumpf(ms.start, ms.ende, this.app.netz.jetzt());
        if (!aufSee(f.x, f.y, s)) {
          this.eisRausGesendet = ms.id;
          this.app.netz.sende({ t: "raus" });
          this.stoss.x = this.stoss.y = 0; f.evx = f.evy = 0; f.vx = f.vy = 0; this.ziel = null;
          // im Wasser: erst untergehen, dann ans Ufer (an Land: nicht rechtzeitig auf der Scholle)
          if (imWasser(f.x, f.y)) { f.sinkt = this.zeit; this.sinken = this.zeit; }
          this.sendePosition(true);
        }
      }
      // Geschenke einsammeln
      if (ms && ms.art === "geschenke" && ms.phase === "laeuft") {
        for (const g of this.geschenke.values()) {
          if (!g.angefragt && Math.hypot(g.x - f.x, g.y + 3 - f.y) < 8) {
            g.angefragt = true;
            this.app.netz.sende({ t: "g", id: g.id, x: Math.round(f.x), y: Math.round(f.y) });
            setTimeout(() => { g.angefragt = false; }, 900);
          }
        }
      }
      // Schlitten-Stopp: freien Schlitten erwischen
      const sl = ms && ms.art === "schlitten" && ms.phase === "laeuft" ? ms.sl : null;
      if (sl?.takt === "greifen" && ms.teilnehmer.includes(ich) && !ms.raus.includes(ich) && !this.meinSchlitten) {
        for (const q of sl.schlitten) {
          if (q.p || this.schlittenAngefragt.has(q.id)) continue;
          const t0 = this.schlittenSeit.get(q.id);
          if (t0 === undefined || this.zeit - t0 < 0.4) continue;
          if (Math.hypot(q.x - f.x, q.y - f.y) < 8) {
            this.schlittenAngefragt.add(q.id);
            this.app.netz.sende({ t: "sl", id: q.id, x: Math.round(f.x), y: Math.round(f.y) });
            setTimeout(() => this.schlittenAngefragt.delete(q.id), 700);
          }
        }
      }
      this.sendePosition(false);
    }
    // andere Figuren voraussagen
    for (const [pid, o] of this.figuren) {
      if (pid === ich) continue;
      if (o.kat) {
        const b = katBahn(o.kat.wurf, this.zeit - o.kat.t0);
        o.x = b.x; o.y = b.y; o.hoehe = b.hoehe; o.kx = o.ky = 0; o.vx = o.vy = 0; o.rechts = true; o.seit = 0;
        if (b.fertig) { o.kat = null; o.hoehe = 0; this.katLandung(o.x, o.y, false); }
        continue;
      }
      o.seit += dt;
      if ((o.vx || o.vy) && o.seit < 2.5) {
        const nx = o.x + o.vx * dt, ny = o.y + o.vy * dt;
        if (frei(nx, ny) || aufSee(nx, ny, WASSERRING + 0.02)) { o.x = nx; o.y = ny; }
        if (Math.abs(o.vx) > 3) o.rechts = o.vx > 0;
      }
      const k = Math.exp(-10 * dt);
      o.kx *= k; o.ky *= k;
    }
    // Animation, Spuren
    for (const o of this.figuren.values()) {
      const bewegt = Math.hypot(o.vx, o.vy) > 3 && (o.id === ich || o.seit < 2.5);
      o.schritt = bewegt ? o.schritt + dt * 9 : 0;
      if (bewegt) {
        o.spurWeg += Math.hypot(o.vx, o.vy) * dt;
        if (o.spurWeg > 5 && !this.aufEis(o.x, o.y)) {
          o.spurWeg = 0;
          this.spuren.push({ x: Math.round(o.x + (o.links ? -1 : 1)), y: Math.round(o.y), t: this.zeit });
          o.links = !o.links;
          if (this.spuren.length > 500) this.spuren.splice(0, 100);
        }
      }
      if (o.emote) { o.emote.t += dt; if (o.emote.t > 2.2) o.emote = null; }
      o.alpha = Math.min(1, (o.alpha || 0) + dt * 3);
    }
    for (const e of this.effekte) e.t += dt;
    this.effekte = this.effekte.filter((e) => e.t < (e.dauer || 1.2));
    for (const fl of this.flocken) {
      fl.y += fl.v * dt; fl.x += Math.sin(this.zeit * 0.8 + fl.p) * 4 * dt;
      if (fl.y > WELT.h) { fl.y = -2; fl.x = Math.random() * WELT.b; }
    }
    if (this.wackeln > 0) this.wackeln -= dt;
    if (this.schneemannWackeln > 0) this.schneemannWackeln -= dt;
    if (this.dampf > 0) this.dampf -= dt;
    this.hudAktualisieren();
  }

  sendePosition(sofort, dash = false) {
    const f = this.ichF();
    const jetzt = performance.now();
    const richtung = `${Math.sign(Math.round(f.vx / 8))},${Math.sign(Math.round(f.vy / 8))}`;
    const bewegt = Math.hypot(f.vx, f.vy) > 3;
    const faellig = sofort || richtung !== this.letzteRichtung || (bewegt && jetzt - this.letzteSendung > 1500);
    if (!faellig || (!sofort && jetzt - this.letzteSendung < 110)) return;
    this.letzteRichtung = richtung;
    this.letzteSendung = jetzt;
    // g = nicht selbst gelaufen (Flug, Katapult, Schlitten, geschubst) – zählt nicht fürs Hütten-Geheimnis
    const g = this.gezogen || this.flug || this.katapult || this.meinSchlitten || Math.hypot(this.stoss.x, this.stoss.y) > 4;
    this.gezogen = false;
    this.app.netz.sende({ t: "m", x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10, vx: Math.round(f.vx), vy: Math.round(f.vy), d: dash ? 1 : undefined, g: g ? 1 : undefined });
  }

  hudAktualisieren() {
    const ms = this.app.stand?.minispiel;
    const jetzt = this.app.netz.jetzt();
    // Countdown
    if (ms && ms.phase === "countdown") {
      const s = Math.ceil((ms.start - jetzt) / 1000);
      const text = s > 0 ? String(s) : "Los!";
      if (this.hud.countdown.textContent !== text) {
        this.hud.countdown.textContent = text;
        this.hud.countdown.classList.remove("puls"); void this.hud.countdown.offsetWidth; this.hud.countdown.classList.add("puls");
        if (this.sichtbar) spiele(s > 0 ? "piep" : "los");
      }
      this.hud.countdown.hidden = false;
    } else if (ms && ms.phase === "laeuft" && jetzt - ms.start < 900) {
      this.hud.countdown.textContent = "Los!"; this.hud.countdown.hidden = false;
    } else this.hud.countdown.hidden = true;
    // Aktion
    const laden = this.katapult?.phase === "laden";
    const n = this.flug || this.katapult || this.sitzPlatz() ? null : this.naeheZu();
    this.naehe = n;
    const text = laden ? "Los!" : n ? `${TOUCH ? "" : "E · "}${n.text}` : "";
    if (this.hud.aktion.textContent !== text) { this.hud.aktion.textContent = text; this.hud.aktion.hidden = !text; }
    if (this.hud.kraft.hidden === laden) this.hud.kraft.hidden = !laden;
    if (laden) this.hud.nadel.style.left = `${(this.katKraft() * 100).toFixed(1)}%`;
    // Ansage in der Mitte: „Macht euch bereit“, „Stopp!“, „Musik!“
    let ansage = "";
    if (ms && ms.phase === "bereit" && ms.art === "eis") {
      ansage = `<p class="mono">Minispiel · Eisscholle</p><b>Ab auf die Scholle!</b><span class="dorf__ansage-zeile">Nur über den Steg</span><span class="dorf__ansage-regel">Bei „Los“ bricht der Steg weg. Wer dann nicht auf der Scholle ist oder ins Wasser fällt, ist raus.</span>`;
    } else if (ms && ms.phase === "bereit") {
      ansage = `<p class="mono">Minispiel</p><b>${SPIELNAMEN[ms.art] || "Minispiel"}</b><span class="dorf__ansage-zeile">Macht euch bereit!</span><span class="dorf__ansage-regel">${SPIELREGELN[ms.art] || ""}</span><span class="mono dorf__ansage-klein">Gleich startet der Countdown.</span>`;
    } else if (ms?.art === "schlitten" && ms.phase === "laeuft") {
      const drin = ms.teilnehmer.includes(this.app.ich) && !ms.raus.includes(this.app.ich);
      if (ms.sl?.takt === "greifen" && this.zeit - this.schlittenFall < 1.3) ansage = `<b class="dorf__ansage-stopp">Stopp!</b><span class="dorf__ansage-zeile">${drin ? "Schnell auf einen Schlitten!" : "Wer erwischt einen Schlitten?"}</span>`;
      else if (ms.sl?.takt === "musik" && this.zeit - this.musikSeit < 1.2) ansage = `<b>Musik!</b><span class="dorf__ansage-zeile">Runde ${ms.sl.runde} – lauft los</span>`;
    }
    if (this.hud.ansage.__html !== ansage) {
      const el = this.hud.ansage;
      el.__html = ansage;
      el.innerHTML = ansage;
      el.hidden = !ansage;
      el.className = `dorf__ansage${ms?.phase === "laeuft" || (ms?.art === "eis" && ms.phase === "bereit") ? " dorf__ansage--kurz" : ""}`;
      if (ansage) { void el.offsetWidth; el.classList.add("rein"); }
    }
  }

  // ── Zeichnen ──
  kamera() {
    const W = this.canvas.width, H = this.canvas.height, s = this.skala;
    const sichtB = W / s, sichtH = H / s;
    let cx, cy;
    if (sichtB >= WELT.b && sichtH >= WELT.h) {
      cx = -(sichtB - WELT.b) / 2; cy = -(sichtH - WELT.h) / 2;
    } else {
      const f = this.ichF();
      cx = f.x - sichtB / 2; cy = f.y - (this.katapult ? 0 : f.hoehe || 0) - sichtH / 2;
      cx = sichtB >= WELT.b ? -(sichtB - WELT.b) / 2 : Math.max(0, Math.min(WELT.b - sichtB, cx));
      cy = sichtH >= WELT.h ? -(sichtH - WELT.h) / 2 : Math.max(0, Math.min(WELT.h - sichtH, cy));
    }
    if (this.wackeln > 0) { cx += (Math.random() - 0.5) * 3; cy += (Math.random() - 0.5) * 2; }
    return { x: cx, y: cy, s };
  }

  bildschirmZuWelt(sx, sy) {
    const k = this.kamera();
    return { x: k.x + sx / k.s, y: k.y + sy / k.s };
  }

  zeichne() {
    const g = this.wg;
    const c = this.ctx;
    const st = this.app.stand;
    const ms = st?.minispiel;
    const jetzt = this.app.netz.jetzt();
    g.drawImage(this.boden, 0, 0);
    // See
    const W = this.eisLage();
    this.wJetzt = W;
    zeichneSee(g, W, this.zeit);
    // Spuren
    for (const sp of this.spuren) {
      const alter = this.zeit - sp.t;
      if (alter > 14) continue;
      g.globalAlpha = Math.max(0, 1 - alter / 14) * 0.9;
      px(g, "#CFC4B0", sp.x, sp.y, 1, 1);
    }
    g.globalAlpha = 1;
    // Geschenke
    for (const gs of this.geschenke.values()) {
      gs.t = (gs.t || 0) + 0.016;
      const hops = Math.abs(Math.sin(this.zeit * 4 + gs.x)) > 0.92 ? -1 : 0;
      px(g, "#D5CBB8", gs.x - 3, gs.y + 3, 7, 1);
      g.drawImage(geschenk(gs.f), gs.x - 3, gs.y - 4 + hops);
    }
    // Ab hier direkt auf den Bildschirm (ganzzahliger Maßstab, Kamera auf ganze Bildpunkte gerundet)
    const k = this.kamera();
    const tx = Math.round(-k.x * k.s), ty = Math.round(-k.y * k.s);
    // Figuren gut 1,4-mal so groß wie die Kulisse, in ganzen Bildpunkten je Kunstpixel
    this.ds = { s: k.s, tx, ty, ps: Math.max(k.s + 1, Math.round(k.s * 1.4)) };
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.globalAlpha = 1;
    c.fillStyle = "#1D1A17";
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(k.s, 0, 0, k.s, tx, ty);
    c.drawImage(this.welt, 0, 0);
    const v = c;
    // Huetten aktualisieren
    const teams = st?.teams || [];
    const key = teams.map((t) => t.id + t.farbe).join();
    if (key !== this.huettenKey || !this.huetten.length) {
      this.huettenKey = key;
      this.huetten = ORTE.huetten.map((_, i) => kulisseHuette(i, teams[i]));
    }
    // Tiefensortierung: Kulissen + Figuren
    const liste = [];
    const K = this.kulissen;
    liste.push({ y: K.billboard.basis, z: () => this.zeichneBillboard(v) });
    liste.push({ y: K.buehne.basis, z: () => this.zeichneBuehne(v) });
    liste.push({ y: K.stand.basis, z: () => { v.drawImage(K.stand.c, K.stand.x, K.stand.y); this.zeichneDampf(v); } });
    liste.push({ y: K.baum.basis, z: () => this.zeichneBaum(v) });
    liste.push({ y: K.schneemann.basis, z: () => { const w = this.schneemannWackeln > 0 ? Math.round(Math.sin(this.zeit * 40) * 1) : 0; v.drawImage(K.schneemann.c, K.schneemann.x + w, K.schneemann.y); } });
    for (let i = 0; i < K.tannen.length; i++) {
      const tn = K.tannen[i];
      if (W && imWasser(TANNEN[i][0], TANNEN[i][1])) continue; // steht im Wasserring des Minispiels
      liste.push({ y: tn.basis, z: () => v.drawImage(tn.c, tn.x, tn.y) });
    }
    const eier = st?.eier || {};
    this.huetten.forEach((h, i) => liste.push({ y: h.basis, z: () => {
      v.drawImage(h.c, h.x, h.y);
      if (teams[i]) { this.zeichneFahne(v, h, teams[i]); if (eier[teams[i].id]) this.zeichneGeheimnis(v, i); }
    } }));
    liste.push({ y: KAT.y + 3, z: () => this.zeichneKatapult(v) });
    // Schlitten
    const sl = ms && ms.art === "schlitten" && ms.phase === "laeuft" ? ms.sl : null;
    const sitzende = new Map();
    if (sl?.takt === "greifen") {
      sl.schlitten.forEach((q, i) => {
        if (!this.schlittenSeit.has(q.id)) this.schlittenSeit.set(q.id, this.zeit + i * 0.05);
        const fall = Math.max(0, Math.min(1, 1 - (this.zeit - this.schlittenSeit.get(q.id)) / 0.4));
        if (fall === 0 && !this.gelandet.has(q.id)) { this.gelandet.add(q.id); this.effekte.push({ art: "staub", x: q.x, y: q.y, t: 0 }); }
        if (q.p) sitzende.set(q.p, q);
        liste.push({ y: q.y - 0.2, z: () => this.zeichneSchlitten(v, q, fall) });
      });
    } else if (this.schlittenSeit.size) { this.schlittenSeit.clear(); this.gelandet.clear(); }
    this.sitzende = sitzende;
    // Elch und Weihnachtsmann tanzen auf der Bühne, solange die Gäste ankommen
    const akt = st?.programm?.find((x) => x.id === st.aktiv);
    this.tanz = !this.app.vorschau && (!st?.aktiv || akt?.art === "ankommen");
    if (this.tanz) liste.push({ y: K.buehne.basis + 0.5, z: () => this.zeichneTaenzer(v) });
    const imEis = (pid) => ms && (ms.art === "eis" || ms.art === "schlitten") && ms.raus?.includes(pid);
    for (const o of this.figuren.values()) {
      const p = this.person(o.id);
      if (!p) continue;
      // Wer fliegt, ist über allem; wer im Katapult sitzt, vor dem Katapult
      const imKat = Math.abs(o.x - KAT_SITZ.x) < 2 && Math.abs(o.y - KAT_SITZ.y) < 2;
      const y = (o.hoehe || 0) > 3 ? 1e4 + o.y : imKat ? KAT.y + 4 : o.y;
      liste.push({ y, z: () => this.zeichneFigur(v, o, p, imEis(o.id)) });
    }
    liste.sort((a, b) => a.y - b.y);
    for (const e of liste) e.z();
    // Obere Ebene in Kunstpixeln: Hervorhebung, Effekte, Schnee
    const og = this.og;
    og.clearRect(0, 0, WELT.b, WELT.h);
    this.zeichneNaehe(og);
    for (const e of this.effekte) this.zeichneEffekt(og, e);
    for (const fl of this.flocken) px(og, fl.v > 12 ? SCHNEE : "#FBF8F2", Math.round(fl.x), Math.round(fl.y), 1, 1);
    c.drawImage(this.oben, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.zeichneTexte(c, k, st);
  }

  // Katapult (Kunstpixel): Rahmen mit Rädern, Arm mit Löffel – schwingt beim Abschuss
  zeichneKatapult(g) {
    const D = KAT.dreh;
    const meins = this.katapult?.phase === "flug" ? this.zeit - this.katapult.seit : null;
    const w = katWinkel(meins ?? this.zeit - this.katSchuss);
    px(g, "#D5CBB8", 14, 127, 34, 1);
    // Pfosten zum Drehpunkt
    linie(g, TINTE, 26, 120, D.x, D.y, 3); linie(g, HOLZ, 26, 120, D.x, D.y, 1);
    linie(g, TINTE, 42, 120, D.x, D.y, 3); linie(g, HOLZ, 42, 120, D.x, D.y, 1);
    // Grundbalken
    px(g, TINTE, 14, 119, 34, 5); px(g, HOLZ, 15, 120, 32, 2); px(g, HOLZ_D, 15, 122, 32, 1);
    // Räder
    for (const rx of [19, 43]) { px(g, TINTE, rx - 2, 122, 5, 5); px(g, TINTE, rx - 3, 123, 7, 3); px(g, HOLZ_D, rx - 1, 123, 3, 3); px(g, GELB, rx, 124, 1, 1); }
    // Arm mit kurzem Gegenstück
    const sp = katSpitze(w);
    const r = (w * Math.PI) / 180;
    const hx = D.x - Math.cos(r) * 4, hy = D.y - Math.sin(r) * 4;
    linie(g, TINTE, hx, hy, sp.x, sp.y, 3); linie(g, HOLZ, hx, hy, sp.x, sp.y, 1);
    // Löffel
    const lx = Math.round(sp.x), ly = Math.round(sp.y);
    px(g, TINTE, lx - 3, ly - 1, 7, 4); px(g, ROT, lx - 2, ly, 5, 2); px(g, "#F6B3A6", lx - 2, ly, 2, 1);
    // Drehpunkt
    px(g, TINTE, D.x - 1, D.y - 1, 3, 3); px(g, GELB, D.x, D.y, 1, 1);
    // Wimpel oben am Pfosten
    px(g, TINTE, 44, 104, 1, 16); px(g, ROT, 45, 104, 4, 2); px(g, ROT, 45, 106, 2, 1);
  }

  zeichneBillboard(g) {
    const K = this.kulissen.billboard;
    g.drawImage(K.c, K.x, K.y);
    const lw = this.app.leinwand?.canvas;
    if (lw) g.drawImage(lw, ORTE.leinwand.bild.x, ORTE.leinwand.bild.y);
    if (this.app.stand?.leinwand?.gesperrt) {
      g.globalAlpha = 0.35; px(g, TINTE, ORTE.leinwand.bild.x, ORTE.leinwand.bild.y, LEINWAND.b, LEINWAND.h); g.globalAlpha = 1;
    }
  }

  zeichneBuehne(g) {
    const K = this.kulissen.buehne;
    g.drawImage(K.c, K.x, K.y);
    const s = K.schirm;
    const st = this.app.stand;
    const k = st?.programm?.find((x) => x.id === st.aktiv);
    const farben = { ankommen: "#00965E", stories: "#1E1C1A", teams: "#F7C51E", quiz: "#2B5CB8", spiel: "#F25C9A", finale: "#E8432E" };
    px(g, k ? farben[k.art] || "#2B5CB8" : "#2A2724", s.x, s.y, s.b, s.h);
    // Rasterzeilen
    for (let y = s.y; y < s.y + s.h; y += 2) { g.globalAlpha = 0.12; px(g, "#000", s.x, y, s.b, 1); }
    g.globalAlpha = 1;
    if (!k) {
      for (let i = 0; i < 5; i++) px(g, Math.floor(this.zeit * 2 + i) % 5 === 0 ? GELB : "#4B443C", s.x + s.b / 2 - 10 + i * 5, s.y + s.h / 2, 2, 2);
    }
  }

  zeichneBaum(g) {
    const K = this.kulissen.baum;
    const fertig = baumFortschritt(this.app.stand) >= 1;
    // Am Ende des Abends leuchtet der Stern
    if (fertig) {
      const p = 0.5 + 0.5 * Math.sin(this.zeit * 3);
      const cx = K.x + K.mx, cy = K.y + 3, l = 7 + Math.round(p * 3);
      g.globalAlpha = 0.2 + 0.15 * p;
      px(g, GELB, cx - 4, cy - 4, 9, 9);
      g.globalAlpha = 0.45 + 0.4 * p;
      px(g, GELB, cx, cy - l, 1, l - 3); px(g, GELB, cx - l, cy, l - 3, 1); px(g, GELB, cx + 4, cy, l - 3, 1);
      for (let i = 4; i < 4 + Math.round(l / 2); i++) { px(g, GELB, cx - i, cy - i, 1, 1); px(g, GELB, cx + i, cy - i, 1, 1); }
      g.globalAlpha = 1;
    }
    g.drawImage(K.c, K.x, K.y);
    const farben = [ROT, GELB, "#2B5CB8", "#F25C9A", "#FFFFFF"];
    BAUMLICHTER.forEach(([dx, dy], i) => {
      const an = fertig || Math.floor(this.zeit * 2 + i * 0.7) % 3 !== 0;
      px(g, an ? farben[i % farben.length] : "#0A3F31", K.x + K.mx + dx, K.y + dy, 1, 1);
    });
    this.zeichneKugeln(g, K);
  }

  zeichneKugeln(g, K) {
    if (!this.app.stand) return;
    const ziel = Math.round(BAUMKUGELN.length * baumFortschritt(this.app.stand));
    if (this.kugeln == null) { this.kugeln = ziel; this.kugelNeu = []; }
    else if (ziel !== this.kugeln) {
      // neue Kugeln fallen nacheinander an ihren Platz
      for (let i = this.kugeln; i < ziel; i++) this.kugelNeu[i] = this.zeit + 0.3 + (i - this.kugeln) * 0.35;
      for (let i = ziel; i < this.kugeln; i++) this.kugelNeu[i] = 0;
      this.kugeln = ziel;
    }
    for (let i = 0; i < this.kugeln; i++) {
      const t0 = this.kugelNeu[i] || 0;
      const a = t0 ? this.zeit - t0 : 9;
      if (a < 0) continue;
      const [dx, dy] = BAUMKUGELN[i];
      const x = K.x + K.mx + dx, y = K.y + dy - (a < 0.35 ? Math.round((1 - a / 0.35) * 8) : 0);
      const [hell, f, dunkel] = KUGELFARBEN[i % KUGELFARBEN.length];
      px(g, "#C9CED6", x, y - 2, 1, 1); // Aufhänger
      px(g, f, x - 1, y - 1, 3, 3);
      px(g, dunkel, x - 1, y + 1, 1, 1); px(g, dunkel, x + 1, y + 1, 1, 1); px(g, dunkel, x, y + 1, 1, 1);
      px(g, hell, x - 1, y - 1, 1, 1);
      // kurzes Funkeln, wenn sie ankommt
      if (a >= 0.35 && a < 1.2) {
        const r = Math.round(2 + (a - 0.35) * 5);
        g.globalAlpha = Math.max(0, 1 - (a - 0.35) / 0.85);
        px(g, "#FFFFFF", x - r - 1, y, 2, 1); px(g, "#FFFFFF", x + r, y, 2, 1);
        px(g, "#FFFFFF", x, y - r - 1, 1, 2); px(g, "#FFFFFF", x, y + r, 1, 2);
        g.globalAlpha = 1;
      }
    }
  }

  // Hütte eines Teams, das das Geheimnis gefunden hat: Lichterkette, leuchtende Fenster, Stern auf dem Dach
  zeichneGeheimnis(g, i) {
    const o = ORTE.huetten[i];
    const p = 0.5 + 0.5 * Math.sin(this.zeit * 3 + i);
    g.globalAlpha = 0.35 + 0.35 * p;
    for (const fx of [o.x + 7, o.x + 35]) px(g, GELB, fx, o.y + 19, 7, 6);
    g.globalAlpha = 0.18 + 0.12 * p;
    for (const fx of [o.x + 4, o.x + 32]) px(g, GELB, fx, o.y + 16, 13, 12);
    g.globalAlpha = 1;
    const farben = [ROT, GELB, "#3D6FD1", "#F25C9A", "#FFFFFF"];
    for (let k = 0, x = o.x + 1; x < o.x + o.b - 1; k++, x += 3) {
      const an = Math.floor(this.zeit * 3 + k * 0.6) % 3 !== 0;
      px(g, an ? farben[k % farben.length] : "#5E3B25", x, o.y + 11 + (k % 2), 1, 1);
    }
    const cx = o.x + Math.round(o.b / 2), cy = o.y - 8;
    g.globalAlpha = 0.25 + 0.25 * p;
    px(g, GELB, cx - 3, cy - 3, 7, 7);
    g.globalAlpha = 1;
    px(g, TINTE, cx - 2, cy - 1, 5, 3); px(g, TINTE, cx - 1, cy - 3, 3, 7);
    px(g, GELB, cx - 1, cy, 3, 1); px(g, GELB, cx, cy - 2, 1, 5);
  }

  zeichneFahne(g, h, team) {
    const w = Math.sin(this.zeit * 3 + h.x) > 0.6 ? 1 : 0;
    g.save();
    for (let y = 0; y < 9; y++) {
      for (let x = 0; x < 12; x++) {
        const c = team.flagge?.[y * 12 + x];
        g.fillStyle = PALETTE[parseInt(c, 16)] || PALETTE[0];
        g.fillRect(h.flagge.x + x, h.flagge.y + y + (x > 6 ? w : 0), 1, 1);
      }
    }
    g.restore();
  }

  zeichneDampf(g) {
    if (this.dampf <= 0 && Math.floor(this.zeit * 2) % 4) return;
    const o = ORTE.stand;
    for (let i = 0; i < 4; i++) {
      const y = o.y - 9 - ((this.zeit * 10 + i * 4) % 14);
      g.globalAlpha = 0.6 - ((this.zeit * 10 + i * 4) % 14) / 25;
      px(g, "#FFFFFF", o.x + 8 + i * 6 + Math.round(Math.sin(this.zeit * 3 + i)), Math.round(y), 1, 2);
    }
    g.globalAlpha = 1;
  }

  zeichneFigur(g, o, p, nass) {
    const { s, tx, ty, ps } = this.ds;
    const sitz = this.sitzende.get(o.id);
    // Fußpunkt in Bildschirmpunkten
    const X = Math.round((sitz ? sitz.x : o.x + o.kx) * s + tx);
    const Y = sitz ? Math.round((sitz.y + 2) * s + ty) - 4 * ps : Math.round((o.y + o.ky) * s + ty);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    const sink = o.sinkt ? this.zeit - o.sinkt : 99;
    const sinkt = sink < SINKEN && imWasser(o.x, o.y);
    // Schatten
    if (!sitz && !sinkt) {
      g.fillStyle = this.aufEis(o.x, o.y) ? "#A9D3E6" : "#D5CBB8";
      g.fillRect(X - Math.round(3.5 * ps), Math.round((o.y + (o.hoehe || 0) + o.ky) * s + ty), 7 * ps, ps);
    }
    const frame = !sitz && o.schritt > 0 ? (Math.floor(o.schritt) % 4) : 0;
    const blinzeln = Math.floor(this.zeit * 1.7 + o.id.charCodeAt(0)) % 9 === 0 && (this.zeit * 1.7) % 1 < 0.15;
    const sp = avatarSprite(p.farbe, p.extra, frame, o.rechts, blinzeln);
    const ax = X - Math.round((SPRITE.ox + 4.5) * ps), ay = Y - (SPRITE.oy + 11) * ps;
    // Eisscholle: ins Wasser gefallen → geht unter (Wasserlinie an den Füßen), Blasen steigen auf
    if (sinkt) {
      const a = Math.min(1, sink / (SINKEN * 0.75));
      const linie = Y - ps;
      g.save();
      g.beginPath(); g.rect(ax - 4 * ps, ay - 12 * ps, (SPRITE.b + 8) * ps, linie - (ay - 12 * ps)); g.clip();
      g.drawImage(sp, ax, ay + Math.round(a * a * (SPRITE.h + 1) * ps) + Math.round(Math.sin(sink * 18) * ps * (1 - a)), SPRITE.b * ps, SPRITE.h * ps);
      g.restore();
      const r = Math.round((2 + sink * 5) * ps);
      g.globalAlpha = Math.max(0, 1 - sink / SINKEN);
      g.strokeStyle = "#E9F5FA"; g.lineWidth = Math.max(1, Math.round(ps / 2));
      g.beginPath(); g.ellipse(X, linie, r, Math.max(1, r * 0.4), 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
      if (a > 0.6) {
        g.fillStyle = "#E9F5FA";
        for (let i = 0; i < 3; i++) {
          const b = (sink * 1.6 + i * 0.33) % 1;
          g.fillRect(X + Math.round((i - 1) * 2 * ps + Math.sin(sink * 9 + i) * ps), linie - Math.round(b * 9 * ps), ps, ps);
        }
      }
      g.restore();
      return;
    }
    if (nass) g.globalAlpha = 0.55;
    g.drawImage(sp, ax, ay, SPRITE.b * ps, SPRITE.h * ps);
    g.globalAlpha = 1;
    // Schlittschuhe auf der Scholle (nur im Eis-Minispiel)
    const W = this.wJetzt;
    if (W && !sitz && !nass && W.ms.teilnehmer.includes(o.id) && !W.ms.raus.includes(o.id) && aufSee(o.x, o.y, W.s) && !(o.hoehe > 1)) {
      // Kufen unter beiden Füßen (Fußmitte bei 4 und 9 Kunstpixeln), vorne hochgebogen
      for (const c of [4, 9]) {
        g.fillStyle = "#3A4654";
        g.fillRect(ax + (c - 2) * ps, Y, 4 * ps, ps);
        g.fillRect(ax + (o.rechts ? c + 2 : c - 3) * ps, Y - ps, ps, ps);
        g.fillStyle = "#C9D3DC";
        g.fillRect(ax + (c - 1) * ps, Y, 2 * ps, Math.max(1, Math.round(ps / 3)));
      }
    }
    // Emote
    if (o.emote && o.emote.t < 2) {
      const hoch = Math.min(4, o.emote.t * 14);
      const ex = X - Math.round(5.5 * ps), ey = Math.round(ay - (6 + hoch) * ps);
      g.fillStyle = TINTE; g.fillRect(ex, ey, 11 * ps, 10 * ps); g.fillRect(X - ps, ey + 10 * ps, 2 * ps, ps);
      g.fillStyle = "#FFFFFF"; g.fillRect(ex + ps, ey + ps, 9 * ps, 8 * ps);
      g.drawImage(symbol(o.emote.n), ex + 2 * ps, ey + 2 * ps, 7 * ps, 7 * ps);
    }
    g.restore();
  }

  zeichneSchlitten(g, q, fall) {
    // in Bildschirmpunkten, im selben Maßstab wie die Figuren
    const { s, tx, ty, ps } = this.ds;
    const X = Math.round(q.x * s + tx) - 7 * ps;
    const unten = Math.round((q.y + 2) * s + ty);
    const Y = unten - 6 * ps - Math.round(fall * fall * 70 * s);
    const P = (f, lx, ly, b, h) => { g.fillStyle = f; g.fillRect(X + Math.round(lx * ps), Y + Math.round(ly * ps), b * ps, h * ps); };
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#D5CBB8";
    g.fillRect(X + Math.round((1 + fall * 3) * ps), unten, Math.max(4, Math.round(13 - fall * 6)) * ps, ps);
    // freie Schlitten blinken gelb mit dunkler Kante, solange man sich einen schnappen kann
    const frei = !q.p && fall === 0;
    if (frei && Math.floor(this.zeit * 5) % 2 === 0) { P(TINTE, -2, -2, 18, 10); P(GELB, -1, -1, 16, 8); }
    g.drawImage(schlitten(), X, Y, 14 * ps, 6 * ps);
    if (frei) {
      // kleiner roter Pfeil darüber, der leicht hüpft
      const ax = 5, ay = -6 + Math.sin(this.zeit * 9) * 1.5;
      P(TINTE, ax - 1, ay - 1, 7, 2); P(TINTE, ax, ay + 1, 5, 1); P(TINTE, ax + 1, ay + 2, 3, 1); P(TINTE, ax + 2, ay + 3, 1, 1);
      P(ROT, ax, ay, 5, 1); P(ROT, ax + 1, ay + 1, 3, 1); P(ROT, ax + 2, ay + 2, 1, 1);
    }
    g.restore();
  }

  zeichneTaenzer(g) {
    const o = ORTE.buehne;
    const takt = 0.42, t = this.zeit;
    const schlag = Math.floor(t / takt);
    const fuss = o.y + 44;
    for (const [art, x0, versatz] of [["elch", o.x + 21, 0], ["weihnachtsmann", o.x + o.b - 21, 2]]) {
      const s = schlag + versatz;
      const rechts = (Math.floor(s / 4) % 2 === 0) === (art === "elch");
      const hop = s % 2 ? -2 : 0;
      const x = x0 + Math.round(Math.sin(((t / takt) * Math.PI) / 2) * 2), y = fuss + hop;
      g.drawImage(sonderFigur(art, ((s % 4) + 4) % 4, rechts), x - Math.round(SPRITE.ox + 4.5), y - (SPRITE.oy + 11));
      const n = (t + versatz * 0.37) % 1.7;
      if (n < 1.2) {
        g.globalAlpha = Math.max(0, 1 - n / 1.2);
        g.drawImage(symbol("note"), x + (rechts ? 3 : -7) + Math.round(Math.sin(n * 5) * 2), Math.round(y - 23 - n * 9));
        g.globalAlpha = 1;
      }
    }
  }

  // Gelbe Ecken um das, was man gerade mit E benutzen kann
  zeichneNaehe(g) {
    const n = this.naehe;
    if (!n || this.flug) return;
    let r = null;
    if (n.art === "leinwand") { const o = ORTE.leinwand; r = { x: o.x - 3, y: o.y - 3, b: o.b + 6, h: o.h + 12 }; }
    else if (n.art === "buehne") { const o = ORTE.buehne; r = { x: o.x - 3, y: o.y - 3, b: o.b + 6, h: 52 }; }
    else if (n.art === "stand") { const o = ORTE.stand; r = { x: o.x - 4, y: o.y - 14, b: o.b + 8, h: o.h + 17 }; }
    else if (n.art === "schneemann") { const o = ORTE.schneemann; r = { x: o.x - 13, y: o.y - 26, b: 26, h: 32 }; }
    else if (n.art === "katapult") r = { x: 9, y: 100, b: 42, h: 30 };
    else if (n.art === "huette") {
      const i = (this.app.stand?.teams || []).findIndex((t) => t.id === n.team.id);
      const h = ORTE.huetten[i];
      if (h) r = { x: h.x - 5, y: h.y - 16, b: h.b + 10, h: h.h + 19 };
    }
    if (!r) return;
    const a = Math.round((Math.sin(this.zeit * 4) + 1) * 0.75);
    const x0 = r.x - a, y0 = r.y - a, x1 = r.x + r.b + a - 1, y1 = r.y + r.h + a - 1, l = 5;
    const ecke = (x, y, dx, dy, f) => { px(g, f, dx > 0 ? x : x - l + 1, y, l, 1); px(g, f, x, dy > 0 ? y : y - l + 1, 1, l); };
    for (const [f, o] of [[TINTE, 1], [GELB, 0]]) {
      ecke(x0 + o, y0 + o, 1, 1, f); ecke(x1 + o, y0 + o, -1, 1, f); ecke(x0 + o, y1 + o, 1, -1, f); ecke(x1 + o, y1 + o, -1, -1, f);
    }
  }

  zeichneEffekt(g, e) {
    const a = e.t;
    if (a < 0) return;
    if (e.art === "staub") {
      for (let i = 0; i < 6; i++) {
        const w = i * 1.05;
        g.globalAlpha = Math.max(0, 1 - a * 2.5);
        px(g, "#CFC4B0", Math.round(e.x + Math.cos(w) * a * 22), Math.round(e.y + Math.sin(w) * a * 10), 2, 1);
      }
    } else if (e.art === "stoss") {
      g.globalAlpha = Math.max(0, 1 - a * 3);
      const r = 3 + a * 20;
      for (let i = 0; i < 8; i++) px(g, i % 2 ? GELB : "#FFFFFF", Math.round(e.x + Math.cos(i * 0.785) * r), Math.round(e.y + Math.sin(i * 0.785) * r * 0.7), 1, 1);
    } else if (e.art === "platsch") {
      g.globalAlpha = Math.max(0, 1 - a);
      g.strokeStyle = "#FFFFFF"; g.lineWidth = 1;
      g.beginPath(); g.ellipse(e.x, e.y, 3 + a * 18, 1.5 + a * 8, 0, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 6; i++) px(g, "#E9F5FA", Math.round(e.x - 6 + i * 2.5), Math.round(e.y - 4 - Math.sin(a * Math.PI) * (6 + (i % 3) * 3)), 1, 1);
    } else if (e.art === "funke") {
      g.globalAlpha = Math.max(0, 1 - a * 2);
      for (let i = 0; i < 6; i++) px(g, i % 2 ? GELB : ROT, Math.round(e.x + Math.cos(i) * a * 16), Math.round(e.y - a * 10 + Math.sin(i) * a * 8), 1, 1);
    } else if (e.art === "ziel") {
      g.globalAlpha = Math.max(0, 1 - a * 2);
      px(g, TINTE, Math.round(e.x) - 2, Math.round(e.y), 5, 1); px(g, TINTE, Math.round(e.x), Math.round(e.y) - 1, 1, 3);
    }
    g.globalAlpha = 1;
  }

  zeichneTexte(c, k, st) {
    const s = k.s, d = this.dpr;
    const f = (wx, wy) => [Math.round((wx - k.x) * s), Math.round((wy - k.y) * s)];
    c.textAlign = "center";
    c.textBaseline = "top";
    // Bühnenbildschirm
    const akt = st?.programm?.find((x) => x.id === st.aktiv);
    const sch = this.kulissen.buehne.schirm;
    const [bx, by] = f(sch.x + sch.b / 2, sch.y + sch.h / 2);
    const fs = Math.max(9 * d, Math.min(s * 4.5, 20 * d));
    c.font = `800 ${fs}px Bricolage, sans-serif`;
    c.fillStyle = akt?.art === "teams" ? "#1D1A17" : "#F4EFE6";
    c.textBaseline = "middle";
    if (akt) {
      const t = akt.titel.length > 22 ? akt.titel.slice(0, 21) + "…" : akt.titel;
      c.fillText(t, bx, by - fs * 0.3, (sch.b - (this.tanz ? 36 : 0)) * s - 8 * d);
      c.font = `${Math.max(8 * d, fs * 0.55)}px Departure, monospace`;
      c.fillText(String(akt.nr).padStart(2, "0") + " / " + String(st.programm.length).padStart(2, "0"), bx, by + fs * 0.7);
    }
    // Namen (am Laptop rund 12–14 px, „Du“ etwas größer und fett)
    const nf = Math.round(d * Math.max(12, Math.min(14, (s / d) * 3.6)));
    const nfIch = Math.round(nf * 1.2);
    c.textBaseline = "top";
    const ich = this.app.ich;
    const meinTeam = st?.teams?.find((t) => t.mitglieder.includes(ich));
    for (const o of this.figuren.values()) {
      const p = this.person(o.id);
      if (!p) continue;
      const [nx, ny] = f(o.x + o.kx, o.y + o.ky + 2);
      const istIch = o.id === ich;
      const name = istIch ? "Du" : p.name.split(" ")[0];
      const team = st?.teams?.find((t) => t.mitglieder.includes(o.id));
      const gr = istIch ? nfIch : nf;
      c.font = istIch ? `bold ${gr}px Departure, monospace` : `${gr}px Departure, monospace`;
      const w = c.measureText(name).width + (istIch ? 10 : 7) * d;
      const imTeam = meinTeam && team && team.id === meinTeam.id;
      c.fillStyle = istIch ? "#1D1A17" : imTeam ? TEAMFARBEN[team.farbe].hex : "rgba(244,239,230,.86)";
      c.fillRect(nx - w / 2, ny, w, gr + 4 * d);
      c.fillStyle = istIch ? "#F4EFE6" : imTeam ? TEAMFARBEN[team.farbe].text : "#1D1A17";
      c.fillText(name, nx, ny + 2 * d);
      if (team && !imTeam && !istIch) { c.fillStyle = TEAMFARBEN[team.farbe].hex; c.fillRect(nx - w / 2, ny + gr + 3 * d, w, 2 * d); }
      // Minispiel: Geschenkezahl
      const ms = st?.minispiel;
      if (ms && ms.art === "geschenke" && ms.punkte?.[o.id] && ms.phase !== "countdown") {
        const n = String(ms.punkte[o.id]);
        const [gx, gy] = f(o.x + o.kx, o.y + o.ky - (SPRITE.h * this.ds.ps) / s - 4);
        c.fillStyle = GELB; c.fillRect(gx - 8 * d, gy - 2 * d, 16 * d, nf + 4 * d);
        c.fillStyle = "#1D1A17"; c.fillText(n, gx, gy);
      }
    }
    // Wörter über der Landestelle des Katapults
    for (const e of this.effekte) {
      if (e.art !== "wort") continue;
      const a = e.t / e.dauer;
      const [wx, wy] = f(e.x, e.y - e.t * 6);
      const gr = Math.round(d * Math.max(15, Math.min(22, (s / d) * 5)));
      c.globalAlpha = a < 0.75 ? 1 : Math.max(0, 1 - (a - 0.75) / 0.25);
      c.font = `800 ${gr}px Bricolage, sans-serif`;
      c.lineWidth = Math.max(3, gr * 0.22); c.strokeStyle = "#1D1A17"; c.lineJoin = "round";
      c.strokeText(e.text, wx, wy);
      c.fillStyle = e.farbe; c.fillText(e.text, wx, wy);
      c.globalAlpha = 1;
    }
    // Hütten-Namen
    const teams = st?.teams || [];
    c.font = `800 ${Math.max(9 * d, Math.min(s * 3.4, 15 * d))}px Bricolage, sans-serif`;
    teams.forEach((t, i) => {
      if (i >= ORTE.huetten.length) return;
      const h = ORTE.huetten[i];
      const [hx, hy] = f(h.x + h.b / 2, h.y + h.h + 7);
      c.fillStyle = "#1D1A17";
      c.fillText(t.name, hx, hy);
    });
  }

}
