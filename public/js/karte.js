// Handy-Seite für Black-Stories-Karten: /karte#<persönlicher Code>
// Der Code kommt aus dem QR-Code, den jede Person am Rechner sieht. Damit weiß der Server,
// wer die Karte geschickt hat – ohne Anmeldung am Handy.
import { esc } from "./ui.js";

const root = document.getElementById("karte");
const MAX_SEITE = 1600;
let code = (location.hash || "").slice(1).trim();
try {
  if (code) localStorage.setItem("karte-code", code);
  else code = localStorage.getItem("karte-code") || "";
} catch { /* privates Fenster */ }

const zustand = { name: "", karten: [], max: 3, team: null, fehler: "", bild: null, drehung: 0, sendet: false, fertig: false };

async function api(methode, pfad, body, typ) {
  const r = await fetch(pfad, { method: methode, headers: { "x-karte": code, ...(typ ? { "content-type": typ } : {}) }, body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.fehler || "Das hat nicht geklappt. Bitte noch einmal versuchen.");
  return d;
}

async function laden() {
  if (code.length < 12) return zeigeFehler("Kein gültiger Code. Bitte den QR-Code am Rechner (Reiter „Ich“) mit dem Handy scannen.");
  try {
    const d = await api("GET", "/api/karte");
    Object.assign(zustand, { name: d.name, karten: d.karten || [], max: d.max || 3, team: d.team });
    zeige();
  } catch (e) { zeigeFehler(e.message); }
}

function zeigeFehler(text) {
  root.innerHTML = `<section class="kt__karte kt__karte--fehler"><h1>Hoppla</h1><p>${esc(text)}</p></section>`;
}

function zeige() {
  const z = zustand;
  const voll = z.karten.length >= z.max;
  const vorschau = z.bild ? `
    <figure class="kt__vorschau">
      <div class="kt__bildrahmen"><img src="${z.bild.url}" alt="Vorschau deines Fotos" style="--dreh:${z.drehung}deg"></div>
      <figcaption>Ist der Text gut lesbar? Und ist es wirklich nur die Vorderseite?</figcaption>
      <div class="kt__reihe">
        <button class="kt__knopf kt__knopf--leise" data-k="drehen" type="button">↻ Drehen</button>
        <button class="kt__knopf kt__knopf--leise" data-k="neu" type="button">Anderes Foto</button>
      </div>
      <button class="kt__knopf kt__knopf--los" data-k="senden" type="button" ${z.sendet ? "disabled" : ""}>${z.sendet ? "Wird geschickt …" : "Karte abschicken"}</button>
    </figure>` : "";
  const waehlen = !z.bild && !voll ? `
    <div class="kt__wahl">
      <label class="kt__knopf kt__knopf--los">
        <input type="file" accept="image/*" capture="environment" data-datei hidden>
        📷 Vorderseite fotografieren
      </label>
      <label class="kt__link">
        <input type="file" accept="image/*" data-datei hidden>
        oder ein Foto aus der Galerie wählen
      </label>
    </div>` : "";
  const fertig = z.fertig && !z.bild ? `<p class="kt__ok" role="status">Angekommen – danke! Die Spielleitung sieht deine Karte jetzt im Regiepult.</p>` : "";
  const liste = z.karten.length ? `
    <section class="kt__liste">
      <h2>Deine Karten <span>${z.karten.length} von ${z.max}</span></h2>
      <ul>${z.karten.map((k) => `
        <li>
          <img src="${esc(k.bild)}" alt="Deine Karte" loading="lazy">
          <span>${k.gespielt ? "Schon gespielt" : "Wartet auf ihren Auftritt"}</span>
          ${k.gespielt ? "" : `<button class="kt__knopf kt__knopf--mini" data-k="weg" data-id="${esc(k.id)}" type="button">Zurückziehen</button>`}
        </li>`).join("")}</ul>
    </section>` : "";
  root.innerHTML = `
    <section class="kt__karte">
      <p class="kt__marke">Black Stories · Weihnachtsfeier</p>
      <h1>Hallo ${esc(z.name)}!</h1>
      ${z.team ? `<p class="kt__team">Du spielst im Team <b>${esc(z.team)}</b>.</p>` : ""}
      <ol class="kt__regeln">
        <li><b>Nur, wenn du das Spiel kennst.</b> Du liest deine Karte nachher vor und beantwortest die Fragen mit Ja oder Nein.</li>
        <li><b>Nur die Vorderseite fotografieren.</b> Die Lösung auf der Rückseite kennst nur du – sie bleibt geheim.</li>
        <li>Ein anderes Team rätselt. Höchstens ${z.max} Karten pro Person.</li>
      </ol>
      ${fertig}
      ${voll && !z.bild ? `<p class="kt__hinweis">Du hast schon ${z.max} Karten geschickt. Zieh eine zurück, wenn du tauschen möchtest.</p>` : ""}
      ${waehlen}${vorschau}
      ${z.fehler ? `<p class="kt__fehler" role="alert">${esc(z.fehler)}</p>` : ""}
    </section>
    ${liste}`;
}

// Foto verkleinern (längste Seite 1600 px) und als JPEG schicken – spart Datenvolumen und Speicher.
async function verkleinern(url, drehung) {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  const f = Math.min(1, MAX_SEITE / Math.max(img.naturalWidth, img.naturalHeight));
  const b = Math.round(img.naturalWidth * f), h = Math.round(img.naturalHeight * f);
  const quer = drehung % 180 !== 0;
  const c = document.createElement("canvas");
  c.width = quer ? h : b; c.height = quer ? b : h;
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2);
  g.rotate((drehung * Math.PI) / 180);
  g.drawImage(img, -b / 2, -h / 2, b, h);
  return new Promise((ok, nein) => c.toBlob((x) => (x ? ok(x) : nein(new Error("Das Foto ließ sich nicht verarbeiten."))), "image/jpeg", 0.86));
}

root.addEventListener("change", (e) => {
  const input = e.target.closest("[data-datei]");
  const datei = input?.files?.[0];
  if (!datei) return;
  if (!datei.type.startsWith("image/")) { zustand.fehler = "Bitte ein Foto wählen."; return zeige(); }
  if (zustand.bild) URL.revokeObjectURL(zustand.bild.url);
  zustand.bild = { url: URL.createObjectURL(datei) };
  zustand.drehung = 0; zustand.fehler = ""; zustand.fertig = false;
  zeige();
});

root.addEventListener("click", async (e) => {
  const k = e.target.closest("[data-k]");
  if (!k) return;
  const was = k.dataset.k;
  if (was === "drehen") { zustand.drehung = (zustand.drehung + 90) % 360; return zeige(); }
  if (was === "neu") { URL.revokeObjectURL(zustand.bild.url); zustand.bild = null; return zeige(); }
  if (was === "senden" && zustand.bild && !zustand.sendet) {
    zustand.sendet = true; zustand.fehler = ""; zeige();
    try {
      const blob = await verkleinern(zustand.bild.url, zustand.drehung);
      const d = await api("POST", "/api/karte", blob, "image/jpeg");
      zustand.karten = d.karten || zustand.karten;
      URL.revokeObjectURL(zustand.bild.url);
      zustand.bild = null; zustand.fertig = true;
    } catch (err) { zustand.fehler = err.message; }
    zustand.sendet = false;
    return zeige();
  }
  if (was === "weg") {
    if (!confirm("Diese Karte zurückziehen?")) return;
    try { const d = await api("DELETE", `/api/karte/${encodeURIComponent(k.dataset.id)}`); zustand.karten = d.karten || []; zustand.fertig = false; }
    catch (err) { zustand.fehler = err.message; }
    return zeige();
  }
});

window.addEventListener("hashchange", () => { const neu = location.hash.slice(1).trim(); if (neu && neu !== code) { code = neu; laden(); } });
laden();
