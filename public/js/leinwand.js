// Gemeinsame Pixel-Leinwand (wie r/place): ein Pixel, dann kurze Pause. Dazu der Zeitraffer.
import { LEINWAND, PALETTE, FARBNAMEN } from "./gemeinsam.js";
import { esc, speicher } from "./ui.js";
import { spiele } from "./ton.js";

const N = LEINWAND.b * LEINWAND.h;

function ausB64(s) {
  const bin = atob(s || "");
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

export class Leinwand {
  constructor(app) {
    this.app = app;
    this.daten = new Uint8Array(N);
    this.wer = new Uint16Array(N);
    this.canvas = document.createElement("canvas");
    this.canvas.width = LEINWAND.b; this.canvas.height = LEINWAND.h;
    this.g = this.canvas.getContext("2d");
    this.bild = this.g.createImageData(LEINWAND.b, LEINWAND.h);
    this.rgb = PALETTE.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    this.farbe = Number(speicher("wf-farbe") ?? 4) || 4;
    this.wieder = 0;
    this.gesperrt = false;
    this.abklingzeit = LEINWAND.abklingzeit;
    this.hoerer = new Set();
    this.zoom = 1;
  }

  // ── Daten ──
  laden(m) {
    this.daten = ausB64(m.d);
    if (this.daten.length !== N) this.daten = new Uint8Array(N);
    const w = ausB64(m.w);
    this.wer = w.length === N * 2 ? new Uint16Array(w.buffer) : new Uint16Array(N);
    this.gesperrt = !!m.gesperrt;
    this.abklingzeit = m.abklingzeit ?? this.abklingzeit;
    this.allesMalen();
  }

  konfig(m) { this.gesperrt = !!m.gesperrt; this.abklingzeit = m.abklingzeit; this.ansichtAktualisieren(); }

  pixel(i, c, p) {
    this.daten[i] = c;
    if (p) this.wer[i] = p;
    this.punkt(i, c);
    this.g.putImageData(this.bild, 0, 0);
    this.zeichneAnsicht(i);
  }

  punkt(i, c) {
    const [r, g, b] = this.rgb[c] || this.rgb[0];
    const o = i * 4;
    this.bild.data[o] = r; this.bild.data[o + 1] = g; this.bild.data[o + 2] = b; this.bild.data[o + 3] = 255;
  }

  allesMalen() {
    for (let i = 0; i < N; i++) this.punkt(i, this.daten[i]);
    this.g.putImageData(this.bild, 0, 0);
    this.zeichneAnsicht();
  }

  // ── Ansicht ──
  mount(root) {
    this.root = root;
    root.innerHTML = `
      <div class="lw">
        <header class="lw__kopf">
          <div>
            <p class="mono">Gemeinsame Leinwand · ${LEINWAND.b} × ${LEINWAND.h}</p>
            <h2 class="lw__titel">Malt zusammen.</h2>
          </div>
          <p class="lw__regel">Ein Pixel, dann <b data-abkling>${this.abklingzeit}</b> Sekunden Pause. Am Ende läuft das ganze Bild als Zeitraffer. <span class="nur-maus">Mit dem Mausrad zoomst du hinein.</span></p>
        </header>
        <div class="lw__buehne" data-buehne>
          <div class="lw__rahmen" data-rahmen>
            <canvas class="lw__canvas" data-canvas width="${LEINWAND.b * 12}" height="${LEINWAND.h * 12}"></canvas>
            <div class="lw__info mono" data-info hidden></div>
            <div class="lw__gesperrt" data-gesperrt hidden><span>Pinsel weg – die Leinwand ist gerade zu.</span></div>
          </div>
        </div>
        <div class="lw__werkzeug">
          <div class="lw__palette" role="radiogroup" aria-label="Farbe">
            ${PALETTE.map((f, i) => `<button class="lw__farbe" role="radio" data-farbe="${i}" style="--f:${f}" title="${esc(FARBNAMEN[i])}" aria-label="${esc(FARBNAMEN[i])}"><span>${i.toString(16).toUpperCase()}</span></button>`).join("")}
          </div>
          <div class="lw__status">
            <div class="lw__uhr" data-uhr><span data-uhrtext>Bereit</span><i data-balken></i></div>
            <button class="knopf lw__zoomknopf" data-lwzoom title="Auch mit dem Mausrad über dem Bild">Zoom</button>
          </div>
        </div>
      </div>`;
    this.ansicht = root.querySelector("[data-canvas]");
    this.ag = this.ansicht.getContext("2d");
    root.querySelectorAll("[data-farbe]").forEach((b) => b.addEventListener("click", () => this.waehle(Number(b.dataset.farbe))));
    this.ansicht.addEventListener("pointermove", (e) => this.zeige(e));
    this.ansicht.addEventListener("pointerleave", () => { this.hover = -1; this.zeichneAnsicht(); root.querySelector("[data-info]").hidden = true; });
    this.ansicht.addEventListener("click", (e) => this.malen(e));
    root.querySelector("[data-lwzoom]").addEventListener("click", () => this.setzeZoom(this.zoom === 1 ? 2 : this.zoom === 2 ? 3 : 1));
    // Mausrad: zwei Stufen rein, zwei wieder raus – der Punkt unter der Maus bleibt stehen
    let rad = 0, radZeit = 0;
    this.ansicht.addEventListener("wheel", (e) => {
      if (e.ctrlKey) return; // Browser-Zoom per Trackpad-Geste nicht stören
      const jetzt = performance.now();
      if (jetzt - radZeit > 400) rad = 0;
      rad += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      const ziel = rad < 0 ? Math.min(3, this.zoom + 1) : Math.max(1, this.zoom - 1);
      if (ziel === this.zoom) return; // am Rand darf die Seite normal scrollen
      e.preventDefault();
      if (Math.abs(rad) < 50 || jetzt - radZeit < 260) return;
      radZeit = jetzt;
      rad = 0;
      this.setzeZoom(ziel, e);
    }, { passive: false });
    addEventListener("keydown", (e) => {
      if (!this.sichtbar || e.target.closest?.("input,textarea,select") || document.querySelector("dialog[open]")) return;
      const n = parseInt(e.key, 16);
      if (e.key.length === 1 && Number.isInteger(n) && !e.metaKey && !e.ctrlKey) this.waehle(n);
    });
    this.waehle(this.farbe);
    this.allesMalen();
    this.ansichtAktualisieren();
    this.uhrSchleife();
  }

  zeigen(an) { this.sichtbar = an; if (an) this.ansichtAktualisieren(); }

  setzeZoom(z, e = null) {
    const rahmen = this.root.querySelector("[data-rahmen]");
    const buehne = this.root.querySelector("[data-buehne]");
    const vorher = this.ansicht.getBoundingClientRect();
    const mx = e ? e.clientX : vorher.left + vorher.width / 2;
    const my = e ? e.clientY : vorher.top + vorher.height / 2;
    const fx = (mx - vorher.left) / vorher.width, fy = (my - vorher.top) / vorher.height;
    this.zoom = z;
    rahmen.style.setProperty("--zoom", z);
    const versatz = () => { const r = this.ansicht.getBoundingClientRect(); return [r.left + fx * r.width - mx, r.top + fy * r.height - my]; };
    let [dx, dy] = versatz();
    buehne.scrollLeft += dx; buehne.scrollTop += dy;
    // was die Bühne nicht schafft, scrollt der Vorfahr (meist die Seite)
    [dx, dy] = versatz();
    let el = buehne.parentElement;
    while (el && el !== document.body && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    const vorfahr = el && el !== document.body ? el : document.scrollingElement;
    vorfahr.scrollLeft += dx; vorfahr.scrollTop += dy;
    const knopf = this.root.querySelector("[data-lwzoom]");
    knopf.textContent = z === 1 ? "Zoom" : `Zoom ${z}×`;
    knopf.classList.toggle("is-an", z > 1);
  }

  waehle(i) {
    this.farbe = Math.max(0, Math.min(15, i));
    speicher("wf-farbe", String(this.farbe));
    this.root?.querySelectorAll("[data-farbe]").forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.farbe) === this.farbe)));
  }

  index(e) {
    const r = this.ansicht.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * LEINWAND.b);
    const y = Math.floor(((e.clientY - r.top) / r.height) * LEINWAND.h);
    if (x < 0 || y < 0 || x >= LEINWAND.b || y >= LEINWAND.h) return -1;
    return y * LEINWAND.b + x;
  }

  zeige(e) {
    const i = this.index(e);
    if (i === this.hover) return;
    this.hover = i;
    this.zeichneAnsicht();
    const info = this.root.querySelector("[data-info]");
    if (i < 0) { info.hidden = true; return; }
    const nr = this.wer[i];
    const p = nr ? this.app.personNr(nr) : null;
    info.textContent = `${i % LEINWAND.b},${Math.floor(i / LEINWAND.b)}${p ? " · " + p.name : nr ? " · jemand" : ""}`;
    info.hidden = false;
  }

  malen(e) {
    const i = this.index(e);
    if (i < 0) return;
    if (this.gesperrt) { this.app.meldung("Die Leinwand ist gerade gesperrt."); return; }
    const jetzt = this.app.netz.jetzt();
    if (jetzt < this.wieder) { this.wackeln(); return; }
    if (this.daten[i] === this.farbe) return;
    const alt = this.daten[i], altWer = this.wer[i];
    this.ausstehend = { i, alt, altWer };
    this.pixel(i, this.farbe, this.app.ichPerson()?.nr);
    this.wieder = jetzt + this.abklingzeit * 1000;
    this.app.netz.sende({ t: "px", i, c: this.farbe });
    spiele("pixel");
  }

  ok(m) { this.ausstehend = null; this.wieder = m.wieder; }
  nein(m) {
    if (this.ausstehend) { const { i, alt, altWer } = this.ausstehend; this.daten[i] = alt; this.wer[i] = altWer; this.punkt(i, alt); this.g.putImageData(this.bild, 0, 0); this.zeichneAnsicht(); }
    this.ausstehend = null;
    if (m.wieder) this.wieder = m.wieder;
    if (m.text) this.app.meldung(m.text);
  }

  wackeln() {
    const u = this.root?.querySelector("[data-uhr]");
    if (!u) return;
    u.classList.remove("wackeln"); void u.offsetWidth; u.classList.add("wackeln");
  }

  ansichtAktualisieren() {
    if (!this.root) return;
    this.root.querySelector("[data-gesperrt]").hidden = !this.gesperrt;
    this.root.querySelector("[data-abkling]").textContent = this.abklingzeit;
  }

  uhrSchleife() {
    const schritt = () => {
      if (this.root && this.sichtbar) {
        const rest = this.wieder - this.app.netz.jetzt();
        const t = this.root.querySelector("[data-uhrtext]");
        const b = this.root.querySelector("[data-balken]");
        const bereit = rest <= 0;
        const text = this.gesperrt ? "Gesperrt" : bereit ? "Bereit – klick ein Pixel" : `Pinsel trocknet … ${Math.ceil(rest / 1000)} s`;
        if (t.textContent !== text) t.textContent = text;
        b.style.transform = `scaleX(${bereit ? 1 : 1 - rest / (this.abklingzeit * 1000 || 1)})`;
        this.root.querySelector("[data-uhr]").classList.toggle("lw__uhr--bereit", bereit && !this.gesperrt);
      }
      requestAnimationFrame(schritt);
    };
    requestAnimationFrame(schritt);
  }

  zeichneAnsicht(nur) {
    if (!this.ag) return;
    const g = this.ag, s = 12;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.canvas, 0, 0, LEINWAND.b * s, LEINWAND.h * s);
    // feines Raster
    g.fillStyle = "rgba(30,28,26,.06)";
    for (let x = 1; x < LEINWAND.b; x++) g.fillRect(x * s, 0, 1, LEINWAND.h * s);
    for (let y = 1; y < LEINWAND.h; y++) g.fillRect(0, y * s, LEINWAND.b * s, 1);
    if (this.hover >= 0 && !this.gesperrt) {
      const x = (this.hover % LEINWAND.b) * s, y = Math.floor(this.hover / LEINWAND.b) * s;
      g.fillStyle = PALETTE[this.farbe];
      g.fillRect(x + 2, y + 2, s - 4, s - 4);
      g.strokeStyle = "#1E1C1A"; g.lineWidth = 2;
      g.strokeRect(x + 1, y + 1, s - 2, s - 2);
    }
  }
}

// Zeitraffer: spielt alle Pixel in Reihenfolge ab (dauer in ms). Gibt eine Stopp-Funktion zurück.
export async function zeitraffer(canvas, { dauer = 14000, fertig } = {}) {
  const r = await fetch("/api/verlauf");
  const j = await r.json();
  const u = ausB64(j.d);
  const n = j.n;
  const g = canvas.getContext("2d");
  const s = canvas.width / LEINWAND.b;
  g.imageSmoothingEnabled = false;
  g.fillStyle = PALETTE[0];
  g.fillRect(0, 0, canvas.width, canvas.height);
  let k = 0, aktiv = true;
  const t0 = performance.now();
  const schritt = (t) => {
    if (!aktiv) return;
    const soll = Math.min(n, Math.floor(((t - t0) / dauer) * n));
    for (; k < soll; k++) {
      const v = (u[k * 2] << 8) | u[k * 2 + 1];
      const i = v >> 4, c = v & 15;
      g.fillStyle = PALETTE[c];
      g.fillRect((i % LEINWAND.b) * s, Math.floor(i / LEINWAND.b) * s, s, s);
    }
    canvas.dataset.fortschritt = String(n ? k / n : 1);
    if (k < n) requestAnimationFrame(schritt); else fertig?.(n);
  };
  requestAnimationFrame(schritt);
  return { n, stopp: () => { aktiv = false; } };
}
