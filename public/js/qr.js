// QR-Code-Erzeuger (Byte-Modus, Fehlerkorrektur M) – nach dem Standard ISO/IEC 18004,
// ohne fremde Bibliothek und ohne Server. qrSvg(text) liefert ein fertiges <svg>.

const ECC_PRO_BLOCK = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
};
const BLOECKE = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
};
const FORMAT = { L: 1, M: 0 };

function rohModule(v) {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (v >= 7) n -= 36;
  }
  return n;
}
const datenWoerter = (v, s) => Math.floor(rohModule(v) / 8) - ECC_PRO_BLOCK[s][v] * BLOECKE[s][v];

function mal(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}
function teiler(grad) {
  const r = new Array(grad - 1).fill(0).concat([1]);
  let wurzel = 1;
  for (let i = 0; i < grad; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = mal(r[j], wurzel);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    wurzel = mal(wurzel, 2);
  }
  return r;
}
function rest(daten, div) {
  const r = div.map(() => 0);
  for (const b of daten) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => { r[i] ^= mal(c, f); });
  }
  return r;
}

export function qrMatrix(text, stufe = "M") {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  for (; v <= 40; v++) {
    const bits = 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
    if (bits <= datenWoerter(v, stufe) * 8) break;
  }
  if (v > 40) throw new Error("Text zu lang für einen QR-Code.");
  // Bitstrom
  const bits = [];
  const schreibe = (wert, n) => { for (let i = n - 1; i >= 0; i--) bits.push((wert >>> i) & 1); };
  schreibe(4, 4);
  schreibe(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) schreibe(b, 8);
  const kap = datenWoerter(v, stufe) * 8;
  schreibe(0, Math.min(4, kap - bits.length));
  schreibe(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < kap; pad ^= 0xec ^ 0x11) schreibe(pad, 8);
  const daten = [];
  for (let i = 0; i < bits.length; i += 8) daten.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  // Fehlerkorrektur und Verschränkung
  const anzahl = BLOECKE[stufe][v], eccLen = ECC_PRO_BLOCK[stufe][v];
  const roh = Math.floor(rohModule(v) / 8);
  const kurz = anzahl - (roh % anzahl);
  const kurzLen = Math.floor(roh / anzahl);
  const div = teiler(eccLen);
  const bloecke = [];
  for (let i = 0, k = 0; i < anzahl; i++) {
    const d = daten.slice(k, k + kurzLen - eccLen + (i < kurz ? 0 : 1));
    k += d.length;
    const e = rest(d, div);
    if (i < kurz) d.push(0);
    bloecke.push(d.concat(e));
  }
  const woerter = [];
  for (let i = 0; i < bloecke[0].length; i++) bloecke.forEach((b, j) => { if (i !== kurzLen - eccLen || j >= kurz) woerter.push(b[i]); });

  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fest = Array.from({ length: n }, () => new Array(n).fill(false));
  const setze = (x, y, an) => { m[y][x] = an; fest[y][x] = true; };
  for (let i = 0; i < n; i++) { setze(6, i, i % 2 === 0); setze(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < n && y >= 0 && y < n) setze(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  const pos = [];
  if (v > 1) {
    const a = Math.floor(v / 7) + 2;
    const schritt = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (a * 2 - 2)) * 2;
    pos.push(6);
    for (let p = n - 7; pos.length < a; p -= schritt) pos.splice(1, 0, p);
  }
  pos.forEach((x, i) => pos.forEach((y, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setze(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const format = (maske) => {
    const d = (FORMAT[stufe] << 3) | maske;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    const bit = (i) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) setze(8, i, bit(i));
    setze(8, 7, bit(6)); setze(8, 8, bit(7)); setze(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setze(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setze(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setze(8, n - 15 + i, bit(i));
    setze(8, n - 8, true);
  };
  format(0);
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const an = ((b >>> i) & 1) === 1, a = n - 11 + (i % 3), c = Math.floor(i / 3);
      setze(a, c, an); setze(c, a, an);
    }
  }
  // Daten im Zickzack eintragen
  let i = 0;
  for (let rechts = n - 1; rechts >= 1; rechts -= 2) {
    if (rechts === 6) rechts = 5;
    for (let senk = 0; senk < n; senk++) for (let j = 0; j < 2; j++) {
      const x = rechts - j, hoch = ((rechts + 1) & 2) === 0, y = hoch ? n - 1 - senk : senk;
      if (!fest[y][x] && i < woerter.length * 8) { m[y][x] = ((woerter[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const MASKEN = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const maskiere = (k) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fest[y][x] && MASKEN[k](x, y)) m[y][x] = !m[y][x]; };
  let beste = 0, besteStrafe = Infinity;
  for (let k = 0; k < 8; k++) {
    maskiere(k); format(k);
    const s = strafe(m, n);
    if (s < besteStrafe) { besteStrafe = s; beste = k; }
    maskiere(k);
  }
  maskiere(beste); format(beste);
  return m;
}

// Bewertung nach den vier Regeln des Standards (vereinfachte Mustersuche bei Regel 3)
function strafe(m, n) {
  let s = 0;
  const reihe = (get) => {
    for (let a = 0; a < n; a++) {
      let lauf = 1;
      for (let b = 1; b <= n; b++) {
        if (b < n && get(a, b) === get(a, b - 1)) lauf++;
        else { if (lauf >= 5) s += lauf - 2; lauf = 1; }
      }
      for (let b = 0; b + 10 < n; b++) {
        const muster = [1, 0, 1, 1, 1, 0, 1].every((w, i) => get(a, b + i) === !!w);
        if (muster && ([7, 8, 9, 10].every((i) => !get(a, b + i)) || (b >= 4 && [1, 2, 3, 4].every((i) => !get(a, b - i))))) s += 40;
      }
    }
  };
  reihe((a, b) => m[a][b]);
  reihe((a, b) => m[b][a]);
  let dunkel = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y][x]) dunkel++;
    if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) s += 3;
  }
  const anteil = (dunkel * 100) / (n * n);
  s += Math.floor(Math.abs(anteil - 50) / 5) * 10;
  return s;
}

export function qrSvg(text, { rand = 3, farbe = "#1D1A17", grund = "#FFFFFF" } = {}) {
  const m = qrMatrix(text);
  const n = m.length, g = n + rand * 2;
  let pfad = "";
  m.forEach((zeile, y) => zeile.forEach((an, x) => { if (an) pfad += `M${x + rand} ${y + rand}h1v1h-1z`; }));
  return `<svg class="qr" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g} ${g}" shape-rendering="crispEdges" role="img" aria-label="QR-Code"><rect width="${g}" height="${g}" fill="${grund}"/><path d="${pfad}" fill="${farbe}"/></svg>`;
}
