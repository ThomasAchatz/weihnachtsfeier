// Spotify in der Musikrunde: unsichtbarer Player über die offizielle iFrame-API von Spotify.
// Ohne Spotify-Anmeldung spielt Spotify nur eine Hörprobe von 30 Sekunden.
// Titel und Cover bleiben verborgen, bis die Regie die Lösung aufdeckt.

const API = "https://open.spotify.com/embed/iframe-api/v1";
let api = null, laden = null, ctrl = null, box = null, geladen = "", bereit = null;
let fehlerAm = 0;        // letzter gescheiterter Ladeversuch: nicht bei jeder Zustandsänderung neu versuchen
let lauf = 0;            // zählt die Abspielaufträge, damit alte Zeitgeber nichts mehr tun
let spieltSeit = 0;      // Zeitpunkt, ab dem Spotify „läuft“ gemeldet hat
const timer = new Set();

const spaeter = (ms, fn) => { const t = setTimeout(() => { timer.delete(t); fn(); }, Math.max(0, ms)); timer.add(t); return t; };
const aufraeumen = () => { for (const t of timer) clearTimeout(t); timer.clear(); };

export function trackId(uri) {
  const m = String(uri || "").match(/(?:track[:/])([A-Za-z0-9]{22})/);
  return m ? m[1] : "";
}

// Lädt nur das Skript von Spotify (z. B. sobald die Musikrunde live ist).
export function vorbereiten({ jetzt = false } = {}) {
  if (api) return Promise.resolve(api);
  if (laden) return laden;
  if (!jetzt && Date.now() - fehlerAm < 30000) return Promise.reject(new Error("Spotify lässt sich gerade nicht laden."));
  laden = new Promise((ok, fehl) => {
    const vorher = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (IFrameAPI) => { api = IFrameAPI; ok(api); if (typeof vorher === "function") vorher(IFrameAPI); };
    const s = document.createElement("script");
    s.src = API;
    s.async = true;
    s.onerror = () => { laden = null; fehlerAm = Date.now(); s.remove(); fehl(new Error("Spotify lässt sich nicht laden.")); };
    document.head.appendChild(s);
    setTimeout(() => { if (!api && laden) { laden = null; fehlerAm = Date.now(); fehl(new Error("Spotify antwortet nicht.")); } }, 12000);
  });
  return laden;
}

function verstecktesFeld() {
  if (box?.isConnected) return box;
  box = document.createElement("div");
  box.className = "spotify-versteck";
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = `<div data-spotify-ziel></div>`;
  document.body.appendChild(box);
  return box;
}

// Player für einen Titel bereitstellen. Gibt den Controller zurück, sobald Spotify „ready“ meldet.
async function player(uri) {
  await vorbereiten({ jetzt: true });
  if (ctrl && geladen === uri) return bereit;
  if (ctrl) {
    geladen = uri;
    bereit = new Promise((ok) => {
      let fertig = false;
      const los = () => { if (!fertig) { fertig = true; ok(ctrl); } };
      ctrl.addListener?.("ready", los);
      ctrl.loadUri(uri);
      setTimeout(los, 2500);
    });
    return bereit;
  }
  geladen = uri;
  bereit = new Promise((ok) => {
    const ziel = verstecktesFeld().querySelector("[data-spotify-ziel]");
    api.createController(ziel, { uri, width: 300, height: 80 }, (c) => {
      ctrl = c;
      const iframe = box.querySelector("iframe");
      if (iframe && !/autoplay/.test(iframe.getAttribute("allow") || "")) iframe.setAttribute("allow", "autoplay; encrypted-media; clipboard-write");
      c.addListener("playback_update", (e) => {
        const d = e?.data || {};
        if (!d.isPaused && !d.isBuffering && d.position > 0 && !spieltSeit) spieltSeit = Date.now();
        if (d.isPaused) spieltSeit = 0;
        zustand.position = d.position || 0;
        zustand.pausiert = !!d.isPaused;
      });
      let fertig = false;
      const los = () => { if (!fertig) { fertig = true; ok(c); } };
      c.addListener("ready", los);
      setTimeout(los, 3000);
    });
  });
  return bereit;
}

export const zustand = { position: 0, pausiert: true };

/**
 * Titel synchron abspielen.
 * start: Serverzeit (ms), zu der alle gleichzeitig starten · ab: Startsekunde · dauer: Sekunden (0 = bis Ende)
 * jetzt(): Serverzeit · blockiert(): wird gerufen, wenn der Browser den Ton nicht startet
 */
export async function spiele(uri, { start, ab = 0, dauer = 0, jetzt = Date.now, blockiert = () => {}, ende = () => {} } = {}) {
  const meinLauf = ++lauf;
  aufraeumen();
  spieltSeit = 0;
  let c;
  try { c = await player(uri); } catch (err) { blockiert(err.message || "Spotify lässt sich nicht laden."); return; }
  if (meinLauf !== lauf) return;
  const los = () => {
    if (meinLauf !== lauf) return;
    const spaet = Math.max(0, (jetzt() - start) / 1000);
    c.play?.();
    // Startsekunde: erst springen, wenn Spotify wirklich läuft (Hörproben ohne Anmeldung lassen das oft nicht zu)
    if (ab + spaet > 1) spaeter(700, () => { if (meinLauf === lauf) c.seek?.(Math.round(ab + Math.max(0, (jetzt() - start) / 1000))); });
    spaeter(4500, () => { if (meinLauf === lauf && !spieltSeit) blockiert("Spotify startet nicht von selbst."); });
    if (dauer > 0) spaeter(dauer * 1000 - spaet * 1000, () => { if (meinLauf === lauf) { c.pause?.(); ende(); } });
  };
  spaeter(start - jetzt(), los);
}

// Nach einem Klick auf „Musik starten“ (der Browser hat den Ton erst dann erlaubt)
export function weiter() { ctrl?.resume?.(); ctrl?.play?.(); }

export function stopp() {
  lauf++;
  aufraeumen();
  spieltSeit = 0;
  try { ctrl?.pause?.(); } catch { /* Player schon weg */ }
}

export const laeuft = () => !!spieltSeit;

// Sichtbarer Player für die Auflösung (Titel und Cover dürfen dann alle sehen)
export function einbettenHtml(uri) {
  const id = trackId(uri);
  if (!id) return "";
  return `<iframe class="spotify-sichtbar" src="https://open.spotify.com/embed/track/${id}?utm_source=generator&theme=0" width="100%" height="152" frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Lied bei Spotify"></iframe>`;
}
