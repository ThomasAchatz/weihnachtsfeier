// Fallblatt-Anzeige wie am Bahnhof: jede Zelle blättert durch die Zeichen bis zum Ziel.
import { spiele } from "./ton.js";

const ZEICHEN = " ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789·-.:&'";
const SCHRITT = 42; // ms je Blatt

function norm(text) {
  return String(text || "").toUpperCase().replace(/ẞ/g, "SS").normalize("NFC");
}

export class Tafel {
  constructor() {
    this.zellen = [];
    this.laeuft = false;
    this.letzterTon = 0;
  }

  // Erzeugt eine Zeile mit „breite“ Zellen im Element el
  zeile(el, breite) {
    el.classList.add("fb-zeile");
    el.innerHTML = "";
    const zellen = [];
    for (let i = 0; i < breite; i++) {
      const z = document.createElement("span");
      z.className = "fb-zelle";
      z.innerHTML = '<span class="fb-zeichen"> </span>';
      el.appendChild(z);
      const zelle = { el: z, inhalt: z.firstChild, ist: " ", ziel: " ", rest: 0, naechste: 0 };
      zellen.push(zelle);
      this.zellen.push(zelle);
    }
    return {
      setze: (text, { sofort = false, verzoegerung = 0, minBlaetter = 4 } = {}) => {
        const t = norm(text).padEnd(breite, " ").slice(0, breite);
        const jetzt = performance.now();
        zellen.forEach((z, i) => {
          z.ziel = t[i];
          if (sofort) { z.ist = z.ziel; z.inhalt.textContent = z.ziel; z.rest = 0; return; }
          if (z.ist === z.ziel && z.ziel === " ") { z.rest = 0; return; }
          z.rest = minBlaetter + Math.floor(Math.random() * 6);
          z.naechste = jetzt + verzoegerung + i * 18;
        });
        if (!sofort) this.start();
      },
    };
  }

  start() {
    if (this.laeuft) return;
    this.laeuft = true;
    const schritt = (t) => {
      let aktiv = 0, geblaettert = 0;
      for (const z of this.zellen) {
        if (z.rest <= 0) continue;
        aktiv++;
        if (t < z.naechste) continue;
        z.naechste = t + SCHRITT;
        z.rest -= 1;
        if (z.rest <= 0) z.ist = z.ziel;
        else {
          const i = ZEICHEN.indexOf(z.ist);
          z.ist = ZEICHEN[(i + 1 + Math.floor(Math.random() * 3)) % ZEICHEN.length];
        }
        z.inhalt.textContent = z.ist;
        z.el.classList.remove("fb-zelle--klapp");
        void z.el.offsetWidth;
        z.el.classList.add("fb-zelle--klapp");
        geblaettert++;
      }
      if (geblaettert && t - this.letzterTon > 55) { this.letzterTon = t; spiele("flap"); }
      if (aktiv) requestAnimationFrame(schritt); else this.laeuft = false;
    };
    requestAnimationFrame(schritt);
  }
}
