// Pixel-Figuren: Avatare mit Zubehör, kleine Symbole. Alles von Hand gesetzt, keine Bilddateien.
import { PALETTE, AVATARPALETTE } from "./gemeinsam.js";

export const TINTE = "#1E1C1A";
export const PAPIER = "#F4EFE6";

// Körper (Blick nach rechts), 9 × 11. o = Kontur, b = Farbe, s = Schatten, f = Gesicht, e = Auge, w = Glanz
const KOERPER = [
  "..ooooo..",
  ".obwbbbo.",
  "obwbbbbbo",
  "obbbffffo",
  "obbbfefeo",
  "obbbffffo",
  "obbbbbbbo",
  "osbbbbbso",
  "obbbbbbbo",
  ".obbbbbo.",
];
const FUESSE = [".oo...oo.", "..oo.oo..", ".oo..oo..", "..oo..oo."];

// Zubehör relativ zur linken oberen Ecke des Körpers (dx, dy), Farben als Buchstaben
const ZUBEHOER = {
  muetze: { dx: 1, dy: -4, px: ["....ww", "...rr.", "..rrrr", ".wwwwwww"], farben: { r: "#E8432E", w: "#FFFFFF" } },
  elfe: { dx: 1, dy: -5, px: [".....gy", "....gg.", "...ggg.", "..gggg.", ".yyyyyyy"], farben: { g: "#00965E", y: "#F7C51E" } },
  krone: { dx: 2, dy: -3, px: ["y.y.y", "yyyyy", "yrypy"], farben: { y: "#F7C51E", r: "#E8432E", p: "#2B5CB8" } },
  geweih: { dx: -1, dy: -4, px: ["b.b.....b.b", ".bb.....bb.", "..b.....b..", "..bb...bb.."], farben: { b: "#8A5A3B" } },
  kopfhoerer: { dx: 0, dy: -1, px: ["..ttttt..", ".t.....t.", "t.......t", "", "", "rr.....rr", "rr.....rr"], farben: { t: TINTE, r: "#E8432E" } },
  schal: { dx: 0, dy: 6, px: ["wrwrwrwrw", "......rw.", "......wr."], farben: { r: "#E8432E", w: "#FFFFFF" } },
  brille: { dx: 3, dy: 3, px: ["tttttt", "t.tt.t", "tttttt"], farben: { t: TINTE } },
  stern: { dx: 3, dy: -6, px: ["..y..", ".yyy.", "yyyyy", ".y.y."], farben: { y: "#F7C51E" } },
};

export const SPRITE = { b: 13, h: 17, ox: 2, oy: 6 };   // Fußpunkt: (ox + 4.5, oy + 11)

function dunkler(hex, f = 0.72) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  return `rgb(${r},${g},${b})`;
}

function heller(hex, f = 0.45) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgb(${Math.round(r + (255 - r) * f)},${Math.round(g + (255 - g) * f)},${Math.round(b + (255 - b) * f)})`;
}

const cache = new Map();

// frame: 0..3 (Laufen), rechts: Blickrichtung, blinzeln: Augen zu
export function avatarSprite(farbe, extra, frame = 0, rechts = true, blinzeln = false) {
  const key = `${farbe}|${extra}|${frame}|${rechts}|${blinzeln}`;
  let c = cache.get(key);
  if (c) return c;
  c = baueFigur(AVATARPALETTE[farbe] || PALETTE[4], farbe === 3, [ZUBEHOER[extra]], frame, rechts, blinzeln);
  cache.set(key, c);
  return c;
}

// Sonderfiguren für die Dorfbühne: Elch (mit roter Nase) und Weihnachtsmann (mit Bart und Gürtel)
const SONDER = {
  elch: { basis: "#8A5A3B", teile: [ZUBEHOER.geweih, { dx: 8, dy: 4, px: ["r"], farben: { r: "#E8432E" } }] },
  weihnachtsmann: {
    basis: "#E8432E",
    teile: [
      ZUBEHOER.muetze,
      { dx: 1, dy: 8, px: ["ttttytt"], farben: { t: "#1E1C1A", y: "#F7C51E" } },
      { dx: 3, dy: 5, px: ["wwwwww", "wwwwww", ".wwww.", "..ww.."], farben: { w: "#FFFFFF" } },
    ],
  },
};
export function sonderFigur(art, frame = 0, rechts = true) {
  const key = `sonder|${art}|${frame}|${rechts}`;
  let c = cache.get(key);
  if (c) return c;
  const d = SONDER[art];
  c = baueFigur(d.basis, false, d.teile, frame, rechts, false);
  cache.set(key, c);
  return c;
}

function baueFigur(basis, dunkel, teile, frame, rechts, blinzeln) {
  let c = document.createElement("canvas");
  c.width = SPRITE.b; c.height = SPRITE.h;
  const g = c.getContext("2d");
  const farben = {
    o: TINTE, b: basis, s: dunkler(basis), f: PAPIER, e: TINTE, w: dunkel ? "#55504A" : heller(basis),
  };
  const bob = frame % 2 === 1 ? -1 : 0;
  const zeichne = (zeilen, dx, dy, pal) => {
    zeilen.forEach((z, y) => {
      for (let x = 0; x < z.length; x++) {
        const ch = z[x];
        if (ch === ".") continue;
        let farbe2 = pal[ch];
        if (ch === "e" && blinzeln) farbe2 = pal.f;
        if (!farbe2) continue;
        g.fillStyle = farbe2;
        g.fillRect(SPRITE.ox + dx + x, SPRITE.oy + dy + y, 1, 1);
      }
    });
  };
  zeichne(KOERPER, 0, bob, farben);
  zeichne([FUESSE[frame % 4]], 0, 10, { o: TINTE });
  for (const z of teile) if (z) zeichne(z.px, z.dx, z.dy + bob, z.farben);
  if (!rechts) {
    const s = document.createElement("canvas");
    s.width = c.width; s.height = c.height;
    const sg = s.getContext("2d");
    sg.translate(c.width, 0); sg.scale(-1, 1);
    sg.drawImage(c, 0, 0);
    c = s;
  }
  return c;
}

const bildCache = new Map();
// Avatar als Bild-Adresse (für Listen im DOM)
export function avatarBild(farbe, extra, skala = 4) {
  const key = `${farbe}|${extra}|${skala}`;
  if (bildCache.has(key)) return bildCache.get(key);
  const s = avatarSprite(farbe, extra, 0, true);
  const c = document.createElement("canvas");
  c.width = SPRITE.b * skala; c.height = SPRITE.h * skala;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(s, 0, 0, c.width, c.height);
  const url = c.toDataURL();
  bildCache.set(key, url);
  return url;
}

export function avatarHtml(p, klasse = "") {
  if (!p) return "";
  return `<img class="ava ${klasse}" src="${avatarBild(p.farbe, p.extra)}" alt="" width="${SPRITE.b * 4}" height="${SPRITE.h * 4}">`;
}

// kleine Symbole (7 × 7)
const SYMBOLE = {
  herz: { px: [".rr.rr.", "rrrrrrr", "rrrrrrr", ".rrrrr.", "..rrr..", "...r..."], f: { r: "#E8432E" } },
  stern: { px: ["...y...", "..yyy..", "yyyyyyy", ".yyyyy.", ".yy.yy.", "y.....y"], f: { y: "#F7C51E" } },
  haha: { px: [".ttttt.", "tyyyyyt", "ty.y.yt", "tyyyyyt", "ttttttt", "tyrrryt", ".ttttt."], f: { t: TINTE, y: "#F7C51E", r: "#E8432E" } },
  prost: { px: ["wwwww..", "yyyyytt", "yyyyy.t", "yyyyy.t", "yyyyytt", "yyyyy..", "ttttt.."], f: { w: "#FFFFFF", y: "#F28C28", t: TINTE } },
  ausruf: { px: ["..t..", "..t..", "..t..", "..t..", ".....", "..t.."], f: { t: TINTE } },
  winken: { px: ["y.y.y..", "y.y.y.y", "yyyyy.y", "yyyyyyy", ".yyyyyy", ".yyyyy.", "..yyy.."], f: { y: "#F7C51E" } },
  note: { px: ["..tt", "..tt", "..t.", "..t.", "ttt.", "tt.."], f: { t: "#F7C51E" } },
};

const symbolCache = new Map();
export function symbol(name) {
  if (symbolCache.has(name)) return symbolCache.get(name);
  const s = SYMBOLE[name];
  const c = document.createElement("canvas");
  c.width = 7; c.height = 7;
  const g = c.getContext("2d");
  if (s) s.px.forEach((z, y) => { for (let x = 0; x < z.length; x++) { const f = s.f[z[x]]; if (f) { g.fillStyle = f; g.fillRect(x, y, 1, 1); } } });
  symbolCache.set(name, c);
  return c;
}

const GESCHENKFARBEN = [["#E8432E", "#F7C51E"], ["#2B5CB8", "#FFFFFF"], ["#00965E", "#E8432E"], ["#F25C9A", "#FFFFFF"]];
export function geschenk(f) {
  const key = "g" + f;
  if (symbolCache.has(key)) return symbolCache.get(key);
  const [a, b] = GESCHENKFARBEN[f % 4];
  const px = ["..b.b..", "...b...", "ttttttt", "taabaat", "taabaat", "taabaat", "ttttttt"];
  const c = document.createElement("canvas");
  c.width = 7; c.height = 7;
  const g = c.getContext("2d");
  px.forEach((z, y) => { for (let x = 0; x < 7; x++) { const ch = z[x]; const farbe = ch === "a" ? a : ch === "b" ? b : ch === "t" ? TINTE : null; if (farbe) { g.fillStyle = farbe; g.fillRect(x, y, 1, 1); } } });
  symbolCache.set(key, c);
  return c;
}

// Team-Flagge (12 × 9, Hex-Zeichen je Pixel) auf eine Zeichenfläche
export function zeichneFlagge(g, flagge, x, y, skala = 1) {
  if (!flagge) return;
  for (let i = 0; i < flagge.length; i++) {
    g.fillStyle = PALETTE[parseInt(flagge[i], 16)] || PALETTE[0];
    g.fillRect(x + (i % 12) * skala, y + Math.floor(i / 12) * skala, skala, skala);
  }
}

const flaggenCache = new Map();
export function flaggeBild(flagge, skala = 4) {
  const key = flagge + skala;
  if (flaggenCache.has(key)) return flaggenCache.get(key);
  const c = document.createElement("canvas");
  c.width = 12 * skala; c.height = 9 * skala;
  zeichneFlagge(c.getContext("2d"), flagge, 0, 0, skala);
  const url = c.toDataURL();
  if (flaggenCache.size > 200) flaggenCache.clear();
  flaggenCache.set(key, url);
  return url;
}

export function flaggeHtml(flagge, klasse = "") {
  if (!flagge) return "";
  return `<img class="flagge ${klasse}" src="${flaggeBild(flagge)}" alt="" width="48" height="36">`;
}
