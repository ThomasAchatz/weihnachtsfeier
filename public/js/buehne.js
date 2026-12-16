// Die Bühne: zeigt allen dasselbe – je nach Programmpunkt und Regie-Modus.
import { TEAMFARBEN, LEINWAND } from "./gemeinsam.js";
import { esc, zweistellig, dauerText, setzeBloecke, konfetti, datumText, speicher } from "./ui.js";
import { avatarHtml, flaggeHtml } from "./sprites.js";
import { Tafel } from "./fallblatt.js";
import { zeitraffer } from "./leinwand.js";
import { spiele } from "./ton.js";
import { qrSvg } from "./qr.js";
import { einbettenHtml } from "./spotify.js";

const nr2 = (n) => zweistellig(n);
const BS_MAX = 3;
const teamFarbe = (t) => TEAMFARBEN[(t?.farbe ?? 0) % TEAMFARBEN.length];

// Daumen in 5 Stufen (1 = runter … 5 = hoch), gezeichnet als Pixel
const DAUMEN_PX = [
  ".....##.....",
  "....#yy#....",
  "....#yy#....",
  "...#yyy#....",
  "..#yyyy#####",
  "##yyyyyyyyy#",
  "#cyyyyy#####",
  "#cyyyyyyyyy#",
  "#cyyyy######",
  "#cyyyyyyyyy#",
  "##yyyyy####.",
  ".#######....",
];
const DAUMEN_SVG = (() => {
  let r = "";
  DAUMEN_PX.forEach((z, y) => [...z].forEach((c, x) => {
    if (c === ".") return;
    r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${c === "#" ? "var(--tinte)" : c === "c" ? "var(--papier-3)" : "var(--daumen, var(--gelb))"}"/>`;
  }));
  return `<svg viewBox="0 0 12 12" class="daumen__bild" aria-hidden="true" shape-rendering="crispEdges">${r}</svg>`;
})();
export const DAUMEN_TEXT = ["Mies", "Naja", "Geht so", "Gut", "Spitze!"];
export function daumenHtml(gewaehlt = 0, klein = false) {
  return `<div class="daumen ${klein ? "daumen--klein" : ""}" role="radiogroup" aria-label="Bewertung">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="daumen__k daumen__k--${n}" data-bw="${n}" role="radio" aria-checked="${n === gewaehlt}" title="${DAUMEN_TEXT[n - 1]}">${DAUMEN_SVG}<span>${DAUMEN_TEXT[n - 1]}</span></button>`).join("")}</div>`;
}
export const minSek = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${zweistellig(s % 60)}`; };

// gleiche Punkte = gleicher Platz (1, 2, 2, 4)
export function rangPlaetze(werte) {
  return werte.map((w, i) => werte.findIndex((x) => x === w) + 1 || i + 1);
}

function kurzName(name, max = 14) {
  const teile = String(name || "").trim().split(/\s+/);
  let n = teile[0] || "";
  if (teile.length > 1) n += " " + teile[teile.length - 1][0] + ".";
  return n.length > max ? n.slice(0, max) : n;
}

const ZOOM_MIN = 0.6;   // kleiner wird die Bühne nie – lieber scrollen

export class Buehne {
  constructor(app) {
    this.app = app;
    this.modusKey = "";
    this.letztePunkte = {};
    this.timers = [];
  }

  mount(root) {
    this.root = root;
    root.innerHTML = `<div class="bn-uhr" data-bnuhr hidden><p class="mono" data-bnuhrtitel></p><b data-bnuhrzeit></b></div><div class="bn" data-bn></div>`;
    this.bn = root.querySelector("[data-bn]");
    this.uhr = root.querySelector("[data-bnuhr]");
    // Bilder und Schriften ändern die Höhe erst nach dem Laden
    this.bn.addEventListener("load", () => this.planePassend(), true);
    addEventListener("resize", () => this.planePassend());
    document.fonts?.ready?.then(() => this.planePassend());
  }

  zeigen(an) {
    this.sichtbar = an;
    if (an) this.planePassend();
  }

  // Am Laptop soll jede Bühne ganz in den Bildschirm passen. Was nicht passt, wird stufenlos etwas kleiner
  // (CSS zoom, der Text bricht dabei neu um). Am Handy (schmal) bleibt es beim Scrollen.
  planePassend() {
    if (this.passendPlan) return;
    this.passendPlan = requestAnimationFrame(() => { this.passendPlan = 0; this.passend(); });
  }

  passend() {
    const bn = this.bn, sc = bn?.closest(".ansichten");
    if (!bn || !sc || !this.sichtbar || !sc.clientHeight) return;
    const vorher = parseFloat(bn.style.zoom) || 1;
    if (innerWidth < 900 || innerHeight < 420) {
      if (vorher !== 1) { bn.style.zoom = ""; delete bn.dataset.zoom; }
      bn.style.removeProperty("--bh");
      return;
    }
    const platz = sc.clientHeight;
    // Schriften und Abstände richten sich nach der sichtbaren Höhe (CSS: var(--bh)); die große Uhr geht davon ab
    if (this.uhr && this.uhr.style.getPropertyValue("--bh") !== platz + "px") this.uhr.style.setProperty("--bh", platz + "px");
    const bh = platz - (this.uhr && !this.uhr.hidden ? this.uhr.offsetHeight : 0);
    if (bn.style.getPropertyValue("--bh") !== bh + "px") bn.style.setProperty("--bh", bh + "px");
    bn.style.zoom = "";
    let z = 1;
    for (let i = 0; i < 6 && sc.scrollHeight > platz; i++) {
      z = Math.max(ZOOM_MIN, Math.floor(z * (platz / sc.scrollHeight) * 1000) / 1000 - 0.004 * i);
      bn.style.zoom = String(z);
      if (z === ZOOM_MIN) break;
    }
    if (z === 1) delete bn.dataset.zoom; else bn.dataset.zoom = z.toFixed(3);
  }

  aufraeumen() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.zeitrafferStopp?.();
    this.zeitrafferStopp = null;
  }

  spaeter(ms, fn) { this.timers.push(setTimeout(fn, ms)); }

  // Scrollt nur den Bereich der Ansichten – nie das Fenster drumherum (wichtig für die Vorschau im Regiepult).
  rollen(el, rand = 24) {
    const sc = this.bn?.closest(".ansichten");
    if (!sc) return;
    const top = el ? el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - rand : 0;
    sc.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  update(st) {
    if (!this.bn || !st) return;
    const k = st.programm.find((x) => x.id === st.aktiv) || null;
    const modus = st.buehne?.modus || null;
    let key, rendern;
    if (modus === "auslosung" && st.teams) { key = `auslosung:${st.buehne.t}`; rendern = () => this.auslosung(st, true); }
    else if (modus === "stand") { key = `stand:${st.buehne.t}`; rendern = () => this.punktestand(st, st.buehne.k); }
    else if (modus === "zeitraffer") { key = `zeitraffer:${st.buehne.t}`; rendern = () => this.zeitrafferAnsicht(st); }
    else if (modus === "ablauf") { key = `ablauf:${st.buehne.t}`; rendern = () => this.ablauf(st); }
    else if (modus === "bsErgebnis" && st.karten) { key = `bsErgebnis:${st.buehne.t}`; rendern = () => this.bsErgebnis(st); }
    else if (modus === "podium" || (k?.art === "finale" && st.finale?.stufe > 0)) { key = `podium`; rendern = () => this.podium(st); }
    else if (!k) { key = "warten"; rendern = () => this.warten(st); }
    else if (k.art === "quiz") { key = `quiz:${k.id}:${k.phase === "aufloesung" ? "a" : k.phase}`; rendern = () => this.quiz(st, k); }
    else if (k.art === "teams" && st.teams) { key = `teams-fertig:${k.id}`; rendern = () => this.auslosung(st, false); }
    else { key = `${k.art}:${k.id}`; rendern = () => (typeof this[k.art] === "function" ? this[k.art](st, k) : this.warten(st)); }
    let alt = null;
    if (key !== this.modusKey) {
      const vorher = this.modusKey;
      // weich überblenden: das alte Bild legt sich kurz darüber und verblasst
      if (vorher && this.sichtbar && this.bn.childElementCount && !this.app.vorschau && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        alt = this.bn.cloneNode(true);
        alt.removeAttribute("data-bn");
        alt.classList.add("bn-alt");
        alt.setAttribute("aria-hidden", "true");
        alt.inert = true;
      }
      this.aufraeumen();
      this.modusKey = key;
      this.bn.className = "bn";
      this.bn.innerHTML = "";
      this.neu = true;
      const sc = this.bn.closest(".ansichten");
      if (sc && this.sichtbar) sc.scrollTop = 0; // neues Bild beginnt oben
      if (vorher) this.app.neuAuf?.("buehne");
    }
    rendern();
    this.neu = false;
    this.planePassend();
    if (alt) {
      this.root.querySelector(".bn-alt")?.remove();
      this.root.appendChild(alt);
      this.bn.classList.add("bn--rein");
      alt.addEventListener("animationend", () => alt.remove(), { once: true });
      this.spaeter(900, () => { alt.remove(); this.bn.classList.remove("bn--rein"); this.planePassend(); });
    }
    this.uhrAktualisieren(st);
  }

  // Große Uhr oben auf der Bühne, solange die Regie einen Countdown laufen lässt (z. B. Pause)
  uhrAktualisieren(st) {
    if (!this.uhr) return;
    const t = st?.timer;
    const rest = t?.ende ? t.ende - this.app.netz.jetzt() : -1;
    const an = !!t?.ende && rest > -60000;
    if (this.uhr.hidden === an) { this.uhr.hidden = !an; this.planePassend(); }
    if (!an) return;
    const titel = t.titel || "Countdown";
    const tEl = this.uhr.querySelector("[data-bnuhrtitel]");
    if (tEl.textContent !== titel) tEl.textContent = titel;
    const z = rest > 0 ? dauerText(rest) : "0:00";
    const zEl = this.uhr.querySelector("[data-bnuhrzeit]");
    if (zEl.textContent !== z) zEl.textContent = z;
    this.uhr.classList.toggle("knapp", rest < 30000);
    this.uhr.classList.toggle("um", rest <= 0);
  }

  kopf(nr, titel, unter = "", gesamt = 0, klein = false) {
    return `<div class="bn-kopf${klein ? " bn-kopf--klein" : ""}">
      <span class="bn-kopf__nr" aria-hidden="true">${nr2(nr)}</span>
      <div class="bn-kopf__text">
        <p class="mono">${nr2(nr)} / ${nr2(gesamt)}${unter ? " · " + esc(unter) : ""}</p>
        <h1 class="bn-kopf__titel">${esc(titel)}</h1>
      </div>
    </div>`;
  }

  // ── Warten ──────────────────────────────────────────────
  warten(st) {
    const f = st.feier;
    const da = st.leute.filter((p) => p.online && !p.bot);
    this.bn.classList.add("bn--warten");
    setzeBloecke(this.bn, [
      { id: "plakat", klasse: "bn-plakat", html: `
        <p class="mono">${esc(f.team || "")} · ${esc(datumText(f.datum))} · ${esc(f.beginn)}–${esc(f.ende)} Uhr</p>
        <h1 class="bn-plakat__titel"><span>Gleich</span><span class="uberdruck" data-text="geht's los.">geht's los.</span></h1>
        <p class="bn-plakat__unter">Lauf schon mal durchs Dorf, zieh deinem Avatar eine Mütze an oder mal ein Pixel auf die Leinwand.</p>` },
      { id: "da", klasse: "bn-da", html: this.wand(da, "Schon da") },
      { id: "programm", klasse: "bn-programm", html: `<p class="mono">Programm</p><ol>${st.programm.map((k) => `<li class="bn-programm__punkt bn-programm__punkt--${k.status}"><span class="mono">${nr2(k.nr)}</span><span>${esc(k.titel)}</span></li>`).join("")}</ol>` },
    ]);
  }

  wand(leute, titel) {
    return `<div class="wand__kopf"><p class="mono">${esc(titel)}</p><span class="wand__zahl">${leute.length}</span></div>
      <ul class="wand">${leute.map((p) => `<li class="wand__p" title="${esc(p.name)}">${avatarHtml(p)}<span>${esc(kurzName(p.name, 12))}</span></li>`).join("")}</ul>`;
  }

  // ── Ankommen ──────────────────────────────────────────
  ankommen(st, k) {
    const da = st.leute.filter((p) => p.online);
    const u = k.umfrage;
    const summe = u ? u.stimmen.reduce((a, b) => a + b, 0) : 0;
    const max = u ? Math.max(1, ...u.stimmen) : 1;
    const meine = this.app.meineStimme;
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, k.untertitel, st.programm.length) + `<p class="bn-text">${esc(k.text)}</p>` },
      u ? { id: "umfrage", klasse: "bn-umfrage", html: `
        <h2 class="bn-umfrage__frage">${esc(u.frage)}</h2>
        <ol class="bn-umfrage__liste">${u.optionen.map((o, i) => `
          <li><button class="umfrage ${meine === i ? "umfrage--meins" : ""}" data-stimme="${i}" ${this.app.ich ? "" : "disabled"}>
            <span class="umfrage__text">${esc(o)}</span>
            <span class="umfrage__balken" style="--anteil:${u.stimmen[i] / max}"></span>
            <span class="umfrage__zahl mono">${u.stimmen[i]}</span>
          </button></li>`).join("")}</ol>
        <p class="mono bn-umfrage__summe">${summe} ${summe === 1 ? "Stimme" : "Stimmen"}</p>`, danach: (el) => el.querySelectorAll("[data-stimme]").forEach((b) => b.addEventListener("click", () => this.app.stimme(Number(b.dataset.stimme)))) } : null,
      { id: "da", klasse: "bn-da", html: this.wand(da, "Im Dorf") },
    ].filter(Boolean));
  }

  // ── Black Stories ─────────────────────────────────────
  stories(st, k) {
    if (k.modus === "karten" && st.karten) return this.karten(st, k);
    this.bn.classList.add("bn--nacht");
    const s = k.story;
    const ich = this.app.ich;
    const buzz = st.buzz || [];
    const habGebuzzt = buzz.some((b) => b.p === ich);
    const kannBuzzen = ich && k.karte && !s?.loesung && !habGebuzzt;
    const geloest = s?.geloest ? this.app.person(s.geloest) : null;
    const striche = (n) => {
      let h = "";
      for (let i = 0; i < Math.floor(n / 5); i++) h += '<span class="strich strich--5"></span>';
      for (let i = 0; i < n % 5; i++) h += '<span class="strich"></span>';
      return h;
    };
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, s ? `Geschichte ${s.i + 1} von ${k.anzahl}` : "", st.programm.length) },
      { id: "karte", klasse: "bs", html: s ? `
        <div class="bs-karte ${k.karte ? "bs-karte--offen" : ""} ${s.loesung ? "bs-karte--loesung" : ""}" data-karte>
          <div class="bs-karte__innen">
            <div class="bs-karte__seite bs-karte__ruecken">
              <span class="bs-karte__fragezeichen" aria-hidden="true">?</span>
              <p class="mono">Black Story</p><h2>${esc(s.titel)}</h2>
            </div>
            <div class="bs-karte__seite bs-karte__vorne">
              <p class="mono">Black Story · ${esc(s.titel)}</p>
              <p class="bs-karte__text">${esc(s.text || "")}</p>
            </div>
            <div class="bs-karte__seite bs-karte__aufloesung">
              <p class="mono">Lösung</p>
              <p class="bs-karte__text">${esc(s.loesung || "")}</p>
            </div>
          </div>
        </div>` : `<p class="bn-text">Noch keine Geschichte gewählt.</p>` },
      s?.loesung && (geloest || s.geloest === "") ? { id: "geloest-" + (s.geloest || "niemand"), klasse: "bs-wer", html: geloest ? `<p class="bs-geloest">${avatarHtml(geloest)}<span>Gelöst von <b>${esc(geloest.name)}</b></span></p>` : `<p class="bs-geloest"><span>Diesmal hat's keiner geknackt.</span></p>` } : null,
      { id: "seite", klasse: "bs-seite", html: `
        <div class="bs-zaehler"><p class="mono">Fragen gestellt</p><div class="bs-zaehler__zahl">${k.fragen}</div><div class="striche">${striche(Math.min(k.fragen, 60))}</div></div>
        <div class="bs-stempelplatz" data-stempelplatz>${k.letzter ? `<span class="stempel stempel--${k.letzter.wert} stempel--ruhig">${{ ja: "Ja", nein: "Nein", egal: "Egal" }[k.letzter.wert]}</span>` : `<p class="mono bs-regel">Fragt in Teams. Die Antwort kommt als Stempel: Ja, Nein oder Egal.</p>`}</div>
        ${s?.tipps?.length ? `<div class="bs-tipps"><p class="mono">Tipps</p><ol>${s.tipps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol></div>` : ""}` },
      { id: "buzz", klasse: "bs-buzz", html: `
        ${kannBuzzen ? `<button class="buzzer" data-buzz><span>Ich hab's!</span><small>Melde dich, die Spielleitung ruft dich auf.</small></button>` : habGebuzzt && !s?.loesung ? `<p class="bs-buzz__ok">Du bist auf der Liste. Halt dich bereit.</p>` : ""}
        ${buzz.length ? `<ol class="bs-buzzliste">${buzz.map((b, i) => { const p = this.app.person(b.p); return p ? `<li class="${b.p === ich ? "ist-ich" : ""}"><span class="mono">${i + 1}</span>${avatarHtml(p)}<span>${esc(p.name)}</span></li>` : ""; }).join("")}</ol>` : ""}`, danach: (el) => el.querySelector("[data-buzz]")?.addEventListener("click", () => this.app.buzz()) },
      k.erledigt?.length ? { id: "erledigt", klasse: "bs-erledigt", html: `<p class="mono">Gelöst</p><ul>${k.erledigt.map((e) => { const p = e.von ? this.app.person(e.von) : null; return `<li><b>${esc(e.titel)}</b> ${p ? "· " + esc(p.name) : "· niemand"}</li>`; }).join("")}</ul>` } : null,
    ].filter(Boolean));
  }

  // ── Black Stories mit echten Karten ─────────────────
  karten(st, k) {
    this.bn.classList.add("bn--nacht", "bn--karten");
    const kt = st.karten;
    const r = kt.runden.find((x) => x.id === kt.aktiv) || null;
    const team = (id) => st.teams?.find((t) => t.id === id) || null;
    const karte = (id) => kt.liste.find((c) => c.id === id) || null;
    // Laufende Runde: Foto links, Uhr und Bewertung rechts daneben, kleiner Kopf – alles auf einem Bildschirm
    this.bn.classList.toggle("bn--runde", !!r);
    const bloecke = [{ id: "kopf" + (r ? "-klein" : ""), html: this.kopf(k.nr, k.titel, k.untertitel || "Mit euren eigenen Karten", st.programm.length, !!r) }];
    if (!r) {
      const meine = kt.liste.filter((c) => c.p === this.app.ich).length;
      const leute = [...new Set(kt.liste.map((c) => c.p))].map((pid) => this.app.person(pid)).filter(Boolean);
      bloecke.push({
        id: "einladung-" + kt.liste.length + ":" + leute.length, klasse: "bk-einladung",
        html: `<h2 class="bk-titel">Habt ihr Black Stories zu Hause?</h2>
          <ol class="bk-regeln">
            <li><b>Nur wenn du das Spiel kennst:</b> Fotografiere bis zu ${BS_MAX} Karten – <b>nur die Vorderseite</b>. Die Lösung behältst du für dich.</li>
            <li>Du <b>liest deine Karte vor</b> und beantwortest die Fragen mit Ja, Nein oder Egal.</li>
            <li><b>Ein anderes Team rät</b> – jedes Team ist einmal dran. ${minSek(kt.limit)} Minuten Zeit, jeder Tipp kostet ${Math.round(kt.strafe / 1000)} Sekunden.</li>
            <li>Danach bewerten alle anderen mit dem Daumen, wie gut das Team gerätselt hat.</li>
          </ol>
          <div class="bk-stapel"><p class="mono">Schon eingegangen · ${kt.liste.length} ${kt.liste.length === 1 ? "Karte" : "Karten"}</p>
            ${leute.length ? `<ul class="bk-leute">${leute.map((p) => `<li>${avatarHtml(p)}<span>${esc(kurzName(p.name, 12))}</span><b class="mono">${kt.liste.filter((c) => c.p === p.id).length}×</b></li>`).join("")}</ul>` : `<p class="bn-text">Noch keine – du kannst die erste schicken.</p>`}
          </div>`,
      });
      bloecke.push({ id: "qr-" + (this.app.karteToken || "") + meine, klasse: "bk-qr", html: this.qrHtml(meine, kt) });
    } else {
      const c = karte(r.karte);
      const erzaehler = c ? this.app.person(c.p) : null;
      const t = team(r.team);
      const tf = t ? teamFarbe(t) : null;
      const strafe = (r.tipps || 0) * kt.strafe;
      const phaseText = { bereit: "Gleich geht’s los", laeuft: "Die Uhr läuft", pause: "Pause", bewertung: r.geloest ? "Gelöst!" : "Nicht gelöst", fertig: r.geloest ? "Gelöst!" : "Nicht gelöst" }[r.phase];
      bloecke.push({
        id: "karte-" + r.karte, klasse: "bk-karte",
        html: `${erzaehler ? `<p class="bk-erzaehler">${avatarHtml(erzaehler)}<span><small class="mono">liest vor</small><b>${esc(erzaehler.name)}</b></span></p>` : ""}
          <figure class="bk-foto">${c?.bild ? `<img src="${esc(c.bild)}" alt="Black-Stories-Karte von ${esc(erzaehler?.name || "")}">` : `<div class="bk-foto__leer">?</div>`}</figure>`,
      });
      const ende = r.phase === "bewertung" || r.phase === "fertig";
      bloecke.push({
        id: `runde-${r.id}-${r.phase}-${r.tipps}-${r.lauf}-${r.start}`, klasse: `bk-runde bk-runde--${r.phase}`,
        html: `<div class="bk-team" style="--team:${tf?.hex || "var(--rot)"};--team-text:${tf?.text || "#fff"}"><small class="mono">Es rät</small>${t ? flaggeHtml(t.flagge, "flagge--gross") : ""}<b>${esc(t?.name || "?")}</b></div>
          <div class="bk-uhr"><p class="mono">${esc(phaseText)}</p>
            ${ende ? `<b class="bk-uhr__zeit">${minSek((r.zeit || 0) + strafe)}</b>` : `<b class="bk-uhr__zeit" data-bslauf data-lauf="${r.lauf || 0}" data-start="${r.phase === "laeuft" ? r.start : ""}" data-limit="${kt.limit}">${minSek(kt.limit - (r.lauf || 0))}</b>`}
            <p class="bk-uhr__unter mono">${ende ? (r.geloest ? `${r.tipps || 0} ${r.tipps === 1 ? "Tipp" : "Tipps"} · davon ${minSek(strafe)} Strafzeit` : esc(r.grund || "Lösung kommt vom Erzähler")) : "noch übrig · Strafzeit zählt extra"}</p>
          </div>
          ${ende ? "" : `<div class="bk-tipps"><p class="mono">Tipps</p><div class="bk-tipps__reihe">${Array.from({ length: Math.max(3, r.tipps || 0) }, (_, i) => `<span class="bk-tipp ${i < (r.tipps || 0) ? "is-an" : ""}">${i < (r.tipps || 0) ? "+" + Math.round(kt.strafe / 1000) + "s" : ""}</span>`).join("")}</div></div>`}
          ${ende ? `<div class="bk-ergebnis bk-ergebnis--${r.geloest ? "ja" : "nein"}"><span class="stempel stempel--${r.geloest ? "ja" : "nein"} stempel--ruhig">${r.geloest ? "Gelöst" : "Nicht gelöst"}</span></div>` : ""}`,
      });
      if (r.phase === "bewertung") {
        const ichTeam = st.teams?.find((x) => x.mitglieder.includes(this.app.ich))?.id;
        const darf = this.app.ich && ichTeam !== r.team && !this.app.vorschau;
        const meins = this.app.bewertungVon?.(r.id) || 0;
        bloecke.push({
          id: "bewertung-" + r.id + ":" + meins + ":" + darf, klasse: "bk-bewertung",
          html: `<p class="mono">Bewertung · ${r.stimmen} ${r.stimmen === 1 ? "Stimme" : "Stimmen"}</p>
            <h3>Wie gut hat ${esc(t?.name || "das Team")} gerätselt?</h3>
            ${darf ? daumenHtml(meins, true) : `<p class="bn-text">${ichTeam === r.team ? "Die anderen bewerten euch gerade. Daumen drücken!" : "Die Gäste bewerten gerade."}</p>`}`,
          danach: (el) => el.querySelectorAll("[data-bw]").forEach((b) => b.addEventListener("click", () => this.app.bewerten?.(r.id, Number(b.dataset.bw)))),
        });
      }
    }
    const fertig = kt.runden.filter((x) => (x.phase === "bewertung" || x.phase === "fertig") && x.id !== kt.aktiv);
    if (fertig.length) {
      bloecke.push({
        id: "bisher-" + fertig.map((x) => x.id + x.geloest).join(","), klasse: "bk-bisher",
        html: `<p class="mono">Schon gespielt</p><ol>${fertig.map((x) => { const t = team(x.team); return `<li style="--team:${t ? teamFarbe(t).hex : "#888"}"><span class="qz-mini__punkt"></span><b>${esc(t?.name || "?")}</b><span class="mono">${x.geloest ? "gelöst" : "nicht gelöst"}</span></li>`; }).join("")}</ol>
          ${r ? "" : `<p class="bn-text bk-bisher__hinweis">Wer wie viele Punkte bekommt, deckt die Spielleitung am Ende mit Trommelwirbel auf.</p>`}`,
      });
    }
    setzeBloecke(this.bn, bloecke);
  }

  qrHtml(meine, kt) {
    const token = this.app.karteToken;
    if (this.app.vorschau || this.app.beamer) return `<p class="mono">Dein persönlicher QR-Code</p><p class="bn-text">Jeder Gast sieht hier seinen eigenen Code.</p>`;
    if (!token) return `<p class="mono">Dein persönlicher QR-Code</p><p class="bn-text">Wird geladen …</p>`;
    const url = `${location.origin}/karte#${token}`;
    return `<p class="mono">Dein persönlicher QR-Code</p>
      <div class="bk-qr__code">${qrSvg(url, { rand: 2 })}</div>
      <p class="bk-qr__text">Mit dem Handy scannen. Das Handy weiß dann, dass du es bist.</p>
      <p class="mono bk-qr__stand">${meine ? `Du hast ${meine} von ${BS_MAX} Karten geschickt` : `Höchstens ${BS_MAX} Karten pro Person`}</p>`;
  }

  // ── Black Stories: Ergebnis mit Trommelwirbel ─────────
  bsErgebnis(st) {
    this.bn.classList.add("bn--nacht");
    const kt = st.karten;
    const erg = kt.ergebnis || {};
    const teams = [...(st.teams || [])].sort((a, b) => (erg[b.id]?.gesamt ?? -1) - (erg[a.id]?.gesamt ?? -1) || (erg[a.id]?.zeit ?? 1e12) - (erg[b.id]?.zeit ?? 1e12));
    const raenge = rangPlaetze(teams.map((t) => erg[t.id]?.gesamt ?? -1));
    const aufdecken = this.neu && teams.length > 1 && !this.app.vorschau;
    const html = `<div class="ps-kopf"><p class="mono">Black Stories · Auswertung</p><h1 class="ps-titel">Wer hat’s geknackt?</h1>
        <p class="bn-text">Gelöst nach Zeit (mit ${Math.round(kt.strafe / 1000)} s je Tipp): 4 · 3 · 2 · 1 Punkte. Dazu bis zu +2 aus eurer Daumen-Wertung.</p></div>
      <ol class="bse-liste">${teams.map((t, i) => {
        const e = erg[t.id];
        const tf = teamFarbe(t);
        const was = !e ? "hat nicht geraten" : e.geloest ? `gelöst in ${minSek(e.zeit)}${e.tipps ? ` · ${e.tipps} ${e.tipps === 1 ? "Tipp" : "Tipps"}` : " · ohne Tipp"}` : "nicht gelöst";
        const wertung = e?.schnitt != null ? `Daumen ⌀ ${e.schnitt.toFixed(1).replace(".", ",")} → +${e.bonus}` : e ? "keine Wertung" : "";
        return `<li class="bse-zeile ${aufdecken ? "ps-team--zu" : ""}" data-platz="${i}" style="--team:${tf.hex};--i:${i}">
          <span class="bse-rang">${raenge[i]}</span>
          ${flaggeHtml(t.flagge, "flagge--gross")}
          <span class="bse-name"><b>${esc(t.name)}</b><small class="mono">${esc(was)}</small></span>
          <span class="bse-teile mono">${e ? `<span>Zeit ${e.punkte}</span><span>Daumen +${e.bonus}</span>` : ""}${wertung ? `<small>${esc(wertung)}</small>` : ""}</span>
          <span class="bse-zahl" data-zahl="${e?.gesamt || 0}" data-von="0">0</span>
        </li>`;
      }).join("")}</ol>`;
    setzeBloecke(this.bn, [{
      id: "bse-" + JSON.stringify(erg), klasse: "ps bse", html,
      danach: (el) => { if (aufdecken) this.trommelwirbel(el, null, { abstand: 1300, wirbel: 2600 }); else el.querySelectorAll("[data-zahl]").forEach((z) => this.zahlRollen(z)); },
    }]);
  }

  stempel(wert) {
    const platz = this.bn.querySelector("[data-stempelplatz]");
    if (!platz) return;
    platz.innerHTML = `<span class="stempel stempel--${wert}">${{ ja: "Ja", nein: "Nein", egal: "Egal" }[wert]}</span>`;
  }

  // ── Teams: Auslosung als Fallblatt-Tafel ────────────────
  teams(st, k) {
    const n = k.anzahl || 4;
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, k.untertitel, st.programm.length) + `<p class="bn-text">${esc(k.text)}</p>` },
      { id: "tafel", klasse: "fb-tafel fb-tafel--leer", html: `
        <div class="fb-tafel__kopf"><span>Abfahrt</span><span class="mono">Gleis</span><span class="mono" data-uhr></span></div>
        <div class="fb-gleise" style="--n:${n}">${Array.from({ length: n }, (_, i) => `<div class="fb-gleis"><div class="fb-gleis__nr">${i + 1}</div><div class="fb-zeile fb-zeile--leer">${"<span class='fb-zelle'><span class='fb-zeichen'> </span></span>".repeat(12)}</div></div>`).join("")}</div>
        <p class="mono fb-tafel__fuss">Bitte zurückbleiben – die Auslosung beginnt gleich.</p>` },
    ]);
  }

  auslosung(st, animiert) {
    const teams = st.teams || [];
    const ich = this.app.ich;
    const meinTeam = teams.find((t) => t.mitglieder.includes(ich));
    const key = `wf-los-${st.buehne?.t || 0}`;
    const schonGesehen = !animiert || speicher(key) === "1" || !this.neu;
    if (!this.neu) {
      // nur Kopfzeile/Teamnamen aktualisieren, Tafel bleibt
      return;
    }
    const k = st.programm.find((x) => x.art === "teams");
    const max = Math.max(1, ...teams.map((t) => t.mitglieder.length));
    this.bn.classList.add("bn--tafel");
    this.bn.innerHTML = `
      ${this.kopf(k?.nr || 0, "Auslosung", "Abfahrt", st.programm.length)}
      <div class="fb-tafel">
        <div class="fb-tafel__kopf"><span>Abfahrt</span><span class="mono">${teams.length} Teams · ${teams.reduce((a, t) => a + t.mitglieder.length, 0)} Leute</span></div>
        <div class="fb-gleise" style="--n:${teams.length}">
          ${teams.map((t, i) => `<div class="fb-gleis" style="--team:${teamFarbe(t).hex};--team-text:${teamFarbe(t).text}">
            <div class="fb-gleis__nr">${i + 1}</div>
            <div data-team="${i}"></div>
            <div class="fb-gleis__liste">${Array.from({ length: max }, (_, j) => `<div data-platz="${i}-${j}" class="${t.mitglieder[j] === ich ? "fb-ich" : ""}"></div>`).join("")}</div>
          </div>`).join("")}
        </div>
      </div>
      <div class="fb-du" data-du hidden></div>`;
    const tafel = new Tafel();
    const zeilenTeam = teams.map((t, i) => tafel.zeile(this.bn.querySelector(`[data-team="${i}"]`), 12));
    const zeilen = new Map();
    teams.forEach((t, i) => { for (let j = 0; j < max; j++) zeilen.set(`${i}-${j}`, tafel.zeile(this.bn.querySelector(`[data-platz="${i}-${j}"]`), 14)); });
    const zeigeDu = () => {
      const du = this.bn.querySelector("[data-du]");
      if (!du || !meinTeam) return;
      const nrT = teams.indexOf(meinTeam) + 1;
      const f = teamFarbe(meinTeam);
      du.innerHTML = `<div class="fb-du__karte" style="--team:${f.hex};--team-text:${f.text}">
        <p class="mono">Dein Gleis</p>
        <div class="fb-du__nr">${nrT}</div>
        <div class="fb-du__team">${flaggeHtml(meinTeam.flagge, "flagge--gross")}<h2>${esc(meinTeam.name)}</h2></div>
        <p>Bitte einsteigen. Deine Hütte im Dorf ist ab jetzt euer Treffpunkt – dort findet ihr auch euren Teams-Raum.</p>
        <button class="knopf knopf--tinte knopf--gross" data-flieg>Zur Hütte fliegen</button>
      </div>`;
      du.hidden = false;
      du.querySelector("[data-flieg]").addEventListener("click", () => { du.hidden = true; this.app.fliegeZumTeam(); });
    };
    if (schonGesehen) {
      teams.forEach((t, i) => zeilenTeam[i].setze(t.name, { sofort: true }));
      teams.forEach((t, i) => t.mitglieder.forEach((pid, j) => zeilen.get(`${i}-${j}`)?.setze(kurzName(this.app.person(pid)?.name), { sofort: true })));
      if (animiert && meinTeam && !this.app.flugGemacht) this.spaeter(400, zeigeDu);
      return;
    }
    speicher(key, "1");
    spiele("trommel");
    teams.forEach((t, i) => this.spaeter(300 + i * 260, () => zeilenTeam[i].setze(t.name)));
    // Namen reihum ziehen
    const reihenfolge = [];
    for (let j = 0; j < max; j++) teams.forEach((t, i) => { if (t.mitglieder[j]) reihenfolge.push([i, j, t.mitglieder[j]]); });
    const start = 1400 + teams.length * 260;
    const takt = Math.max(170, Math.min(420, 9000 / Math.max(1, reihenfolge.length)));
    reihenfolge.forEach(([i, j, pid], n) => {
      this.spaeter(start + n * takt, () => {
        zeilen.get(`${i}-${j}`)?.setze(kurzName(this.app.person(pid)?.name));
        if (pid === ich) this.spaeter(700, () => { spiele("jubel"); this.bn.querySelector(`[data-platz="${i}-${j}"]`)?.classList.add("fb-ich--da"); });
      });
    });
    this.spaeter(start + reihenfolge.length * takt + 1600, zeigeDu);
  }

  // ── Quiz ──────────────────────────────────────────────
  quiz(st, k) {
    const teams = st.teams || [];
    if (k.phase === "zu") {
      setzeBloecke(this.bn, [
        { id: "kopf", html: this.kopf(k.nr, k.titel, k.untertitel, st.programm.length) },
        { id: "intro", klasse: "qz-intro", html: `
          <p class="bn-text">${esc(k.text)}</p>
          <dl class="qz-intro__fakten"><div><dt class="mono">Fragen</dt><dd>${k.anzahl}</dd></div><div><dt class="mono">Punkte</dt><dd>${k.maxPunkte}</dd></div><div><dt class="mono">Art</dt><dd>${{ text: "Wissen", bild: "Bilder", musik: "Musik" }[k.typ] || "Wissen"}</dd></div></dl>
          <p class="mono">${k.typ === "musik" ? "Gut zuhören: Erst laufen alle Lieder nacheinander. Danach schreibt ihr gemeinsam im Team – nochmal reinhören geht dann nur 3 Sekunden." : "Ihr antwortet gemeinsam im Team-Bereich. Ein Bogen pro Team, alle können tippen."}</p>` },
        k.typ === "musik" ? { id: "musik", klasse: "qz-musik", html: this.musikHtml(k) } : null,
      ].filter(Boolean));
      return;
    }
    if (k.phase === "fragen" || k.phase === "gesperrt") {
      const laeuft = k.phase === "fragen";
      const fortschritt = new Map((k.fortschritt || []).map((f) => [f.team, f.n]));
      setzeBloecke(this.bn, [
        { id: "kopf", html: this.kopf(k.nr, k.titel, k.untertitel, st.programm.length) },
        { id: "status", klasse: `qz-status ${laeuft ? "" : "qz-status--zu"}`, html: laeuft
          ? `<h2 class="qz-status__titel">Die Teams schreiben.</h2>${k.ende ? `<div class="qz-uhr" data-ende="${k.ende}"></div>` : ""}${this.app.ich ? `<button class="knopf knopf--rot knopf--gross" data-zumteam>Zum Antwortbogen</button>` : ""}`
          : `<h2 class="qz-status__titel qz-status__titel--zu">Stifte weg.</h2><p class="bn-text">Gleich kommt die Auflösung – Frage für Frage.</p>`,
          danach: (el) => { el.querySelector("[data-zumteam]")?.addEventListener("click", () => this.app.zeige("team")); this.tick(); } },
        teams.length ? { id: "fortschritt", klasse: "qz-fortschritt", html: teams.map((t) => {
          const n = fortschritt.get(t.id) || 0;
          const f = teamFarbe(t);
          return `<div class="qz-fortschritt__team" style="--team:${f.hex}">${flaggeHtml(t.flagge)}<span class="qz-fortschritt__name">${esc(t.name)}</span><span class="qz-fortschritt__balken"><i style="--anteil:${n / Math.max(1, k.anzahl)}"></i></span><span class="mono">${n}/${k.anzahl}</span></div>`;
        }).join("") } : null,
        k.typ === "bild" ? { id: "bilder", klasse: "qz-galerie", html: (k.fragen || []).map((f, i) => `<figure><span class="mono">${nr2(i + 1)}</span>${f.bild ? `<img src="${esc(f.bild)}" alt="Bild ${i + 1}" loading="lazy">` : ""}</figure>`).join("") } : null,
        k.typ === "musik" ? { id: "musik", klasse: "qz-musik", html: this.musikHtml(k) } : null,
      ].filter(Boolean));
      return;
    }
    if (k.phase === "aufloesung" || k.phase === "fertig") return this.aufloesung(st, k);
  }

  musikHtml(k) {
    const m = this.app.musikJetzt;
    const aktiv = m && m.k === k.id;
    const f = aktiv ? (k.fragen || []).find((x) => x.id === m.frage) : null;
    const nr = f ? (k.fragen || []).indexOf(f) + 1 : aktiv ? m.nr || 0 : 0;
    const von = (k.fragen || []).length || (aktiv ? m.von : 0) || k.anzahl || 0;
    const laeuft = aktiv && nr > 0;
    const ruhe = k.phase === "zu" ? "Die Spielleitung spielt alle Lieder nacheinander bei allen gleichzeitig. Danach geht’s in den Antwortbogen."
      : "Jetzt schreibt ihr im Team. Im Antwortbogen könnt ihr jedes Lied 3 Sekunden lang anspielen.";
    return `<div class="platte ${laeuft ? "platte--dreht" : ""}"><span></span></div>
      <div class="qz-musik__text">
        <p class="mono">${laeuft ? `${m.quelle === "spotify" ? "Über Spotify" : "Läuft"} · Lied ${nr}${von ? ` von ${von}` : ""}` : "Musikrunde"}</p>
        <p class="qz-musik__frage">${laeuft ? `Lied ${nr}` : ruhe}</p>
        ${laeuft && m.dauer ? `<div class="qz-musik__balken"><i data-musikbalken data-start="${m.start}" data-dauer="${m.dauer}"></i></div>` : ""}
      </div>`;
  }

  aufloesung(st, k) {
    const teams = st.teams || [];
    const fragen = k.fragen || [];
    const i = k.phase === "fertig" ? fragen.length - 1 : k.frage;
    const f = fragen[i];
    if (!f) return;
    const stufe = k.phase === "fertig" ? 2 : k.stufe;
    const teamName = (id) => teams.find((t) => t.id === id);
    const urteil = (n) => n === null || n === undefined ? "offen" : n > 0 ? "richtig" : "falsch";
    const ergebnisse = (f.ergebnisse || []).filter((e) => teamName(e.team));
    // Bild neben die Antwort, Teams zweispaltig: so passt die Auflösung auf einen Laptop-Bildschirm
    this.bn.classList.add("bn--aufl");
    this.bn.classList.toggle("bn--aufl-bild", !!f.bild);
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, "Auflösung", st.programm.length, true) },
      { id: "seite", klasse: "qz-seite", html: `<nav class="qz-schiene" aria-label="Fragen"><ol>${fragen.map((x, j) => `<li class="${j < i ? "fertig" : j === i ? "jetzt" : ""}"><span class="mono">${nr2(j + 1)}</span>${j < i && x.antwort ? `<span>${esc(x.antwort)}</span>` : ""}</li>`).join("")}</ol></nav>
        <div class="qz-mini">${this.miniStand(teams)}</div>` },
      { id: `frage-${f.id}`, klasse: "qz-frage", html: `
        <p class="mono">Frage ${i + 1} von ${fragen.length} · ${f.punkte} ${f.punkte === 1 ? "Punkt" : "Punkte"}</p>
        <h2 class="qz-frage__text">${esc(f.text)}</h2>
        ${f.audio ? `<p class="mono qz-frage__audio">Hörprobe · <button class="knopf knopf--leise" data-hoer="${esc(f.audio)}">noch mal anhören</button></p>` : ""}`,
        danach: (el) => el.querySelector("[data-hoer]")?.addEventListener("click", (e) => this.app.hoerprobe(e.currentTarget.dataset.hoer)) },
      f.bild ? { id: `bild-${f.id}`, klasse: "qz-bild", tag: "figure", html: `<img class="qz-frage__bild" src="${esc(f.bild)}" alt="">` } : null,
      stufe >= 1 ? { id: `antwort-${f.id}`, klasse: "qz-antwort", html: `<p class="mono">Richtig ist</p><p class="qz-antwort__text"><mark>${esc(f.antwort || "")}</mark></p>${f.spotifyUri && !this.app.vorschau ? einbettenHtml(f.spotifyUri) : ""}` } : { id: "antwort-wartet", klasse: "qz-antwort qz-antwort--wartet", html: `<p class="mono">Richtig ist</p><p class="qz-antwort__text">…</p>` },
      stufe >= 2 ? { id: `teams-${f.id}`, klasse: "qz-teams", html: `<ol style="--spalten:${ergebnisse.length > 4 ? 3 : ergebnisse.length > 1 ? 2 : 1}">${ergebnisse.map((e, j) => {
        const t = teamName(e.team);
        const tf = teamFarbe(t);
        const u = urteil(e.n);
        return `<li class="qz-team qz-team--${u}" style="--team:${tf.hex};--team-text:${tf.text};--i:${j}">
          ${flaggeHtml(t.flagge)}<span class="qz-team__name">${esc(t.name)}</span>
          <span class="qz-team__antwort">${e.v ? esc(e.v) : "<i>keine Antwort</i>"}</span>
          <span class="qz-team__urteil">${u === "richtig" ? `+${e.n}` : u === "falsch" ? "0" : "?"}</span>
        </li>`;
      }).join("")}</ol>` } : null,
    ].filter(Boolean));
  }

  miniStand(teams) {
    const sortiert = [...teams].sort((a, b) => (b.punkte?.gesamt || 0) - (a.punkte?.gesamt || 0));
    return `<p class="mono">Stand</p><ol>${sortiert.map((t) => `<li style="--team:${teamFarbe(t).hex}"><span class="qz-mini__punkt"></span><span>${esc(t.name)}</span><b>${t.punkte?.gesamt || 0}</b></li>`).join("")}</ol>`;
  }

  // ── Punktestand ──────────────────────────────────────
  // Beim ersten Zeigen wird von hinten nach vorn aufgedeckt, Platz 1 mit Trommelwirbel.
  punktestand(st, kid) {
    const teams = st.teams || [];
    const sortiert = [...teams].sort((a, b) => (b.punkte?.gesamt || 0) - (a.punkte?.gesamt || 0));
    const max = Math.max(1, ...teams.map((t) => t.punkte?.gesamt || 0));
    const k = st.programm.find((x) => x.id === kid);
    const raenge = rangPlaetze(sortiert.map((t) => t.punkte?.gesamt || 0));
    const aufdecken = this.neu && sortiert.length > 1 && !this.app.vorschau;
    if (!sortiert.length) {
      setzeBloecke(this.bn, [{ id: "stand-leer", klasse: "ps", html: `<div class="ps-kopf"><p class="mono">Zwischenstand</p><h1 class="ps-titel">Noch keine Teams.</h1><p class="bn-text">Sobald ausgelost ist, steht hier, wer vorne liegt.</p></div>` }]);
      return;
    }
    const html = `<div class="ps-kopf"><p class="mono">${k ? esc(k.titel) + " ist vorbei" : "Zwischenstand"}</p><h1 class="ps-titel">Stand der Dinge.</h1></div>
      <ol class="ps-liste">${sortiert.map((t, i) => {
        const tf = teamFarbe(t);
        const n = t.punkte?.gesamt || 0;
        const vorher = this.letztePunkte[t.id] ?? 0;
        return `<li class="ps-team ${aufdecken ? "ps-team--zu" : ""}" data-platz="${i}" style="--team:${tf.hex};--team-text:${tf.text};--i:${i};--anteil:${n / max};--vorher:${Math.min(1, vorher / max)}">
          <span class="ps-team__rang">${raenge[i]}</span>
          ${flaggeHtml(t.flagge, "flagge--gross")}
          <span class="ps-team__name">${esc(t.name)}</span>
          <span class="ps-team__balken"><i></i></span>
          <span class="ps-team__zahl" data-zahl="${n}" data-von="${vorher}">${vorher}</span>
          ${n > vorher ? `<span class="ps-team__plus mono">+${n - vorher}</span>` : ""}
        </li>`;
      }).join("")}</ol>`;
    setzeBloecke(this.bn, [{
      id: "stand-" + sortiert.map((t) => t.id + ":" + (t.punkte?.gesamt || 0)).join(","), klasse: "ps", html,
      danach: (el) => { if (aufdecken) this.trommelwirbel(el, teams); else this.zaehleHoch(el, teams); },
    }]);
  }

  // Deckt Zeilen ([data-platz]) von hinten nach vorn auf. Vor Platz 1: Wirbel, dann Tusch und Konfetti.
  trommelwirbel(el, teams = null, { abstand = 1100, wirbel = 2400 } = {}) {
    const zeilen = [...el.querySelectorAll("[data-platz]")].sort((a, b) => Number(b.dataset.platz) - Number(a.dataset.platz));
    if (teams) for (const t of teams) this.letztePunkte[t.id] = t.punkte?.gesamt || 0;
    let zeit = 700;
    zeilen.forEach((z, i) => {
      const letzte = i === zeilen.length - 1;
      if (letzte) {
        this.spaeter(zeit, () => { z.classList.add("ps-team--spannung"); spiele("wirbel"); });
        zeit += wirbel;
      }
      this.spaeter(zeit, () => {
        z.classList.remove("ps-team--zu", "ps-team--spannung");
        z.classList.add("ps-team--auf");
        this.zahlRollen(z.querySelector("[data-zahl]"));
        if (letzte) { spiele("tusch"); if (this.sichtbar) konfetti(undefined, 160); }
        else spiele("stempel");
      });
      zeit += abstand;
    });
  }

  zahlRollen(z) {
    if (!z) return;
    const ziel = Number(z.dataset.zahl), von = Number(z.dataset.von || 0);
    if (ziel === von) { z.textContent = ziel; return; }
    const t0 = performance.now() + 150;
    const schritt = (t) => {
      const a = Math.max(0, Math.min(1, (t - t0) / 1100));
      z.textContent = Math.round(von + (ziel - von) * (1 - (1 - a) ** 3));
      if (a < 1) requestAnimationFrame(schritt);
    };
    requestAnimationFrame(schritt);
  }

  zaehleHoch(el, teams) {
    for (const t of teams) this.letztePunkte[t.id] = t.punkte?.gesamt || 0;
    el.querySelectorAll("[data-zahl]").forEach((z) => {
      const ziel = Number(z.dataset.zahl), von = Number(z.dataset.von);
      if (ziel === von) { z.textContent = ziel; return; }
      const t0 = performance.now() + 600;
      const schritt = (t) => {
        const a = Math.max(0, Math.min(1, (t - t0) / 1400));
        z.textContent = Math.round(von + (ziel - von) * (1 - (1 - a) ** 3));
        if (a < 1) requestAnimationFrame(schritt);
      };
      requestAnimationFrame(schritt);
    });
    spiele("trommel");
  }

  // ── Ablauf des Abends ────────────────────────────────
  ablauf(st) {
    const f = st.feier || {};
    const [h, m] = String(f.beginn || "19:30").split(":").map(Number);
    let minute = (h || 0) * 60 + (m || 0);
    const uhr = (x) => `${zweistellig(Math.floor(x / 60) % 24)}:${zweistellig(x % 60)}`;
    const zeilen = st.programm.map((k) => {
      const von = minute;
      minute += Number(k.dauer) || 0;
      const zustand = k.id === st.aktiv ? "jetzt" : k.status === "fertig" ? "fertig" : "spaeter";
      return { k, von, zustand };
    });
    const fertig = zeilen.filter((z) => z.zustand === "fertig").length;
    const jetzt = zeilen.findIndex((z) => z.zustand === "jetzt");
    const spalte = Math.ceil((zeilen.length + 1) / 2); // so viele Zeilen hat die linke Spalte (mit „Ausklang“)
    const html = `<div class="ab-kopf">
        <p class="mono">${esc(f.team || "")} · ${esc(datumText(f.datum))} · ${esc(f.beginn || "")}–${esc(f.ende || "")} Uhr</p>
        <h1 class="ab-titel">Der Abend.</h1>
        <p class="bn-text">${jetzt >= 0 ? `Gerade läuft <b>${esc(zeilen[jetzt].k.titel)}</b>.` : fertig ? `${fertig} von ${zeilen.length} Programmpunkten geschafft.` : "So ungefähr läuft’s – die Zeiten sind grob geplant."}</p>
      </div>
      <ol class="ab-liste" style="--zeilen:${spalte}">${zeilen.map(({ k, von, zustand }, i) => `<li class="ab-punkt ab-punkt--${zustand}${i === 0 || i === spalte ? " ab-punkt--anfang" : ""}" style="--i:${i}">
          <span class="ab-punkt__zeit mono">${uhr(von)}</span>
          <span class="ab-punkt__marke" aria-hidden="true">${zustand === "fertig" ? "✓" : zustand === "jetzt" ? "" : ""}</span>
          <span class="ab-punkt__text"><b>${esc(k.titel)}</b>${k.untertitel ? `<small>${esc(k.untertitel)}</small>` : ""}</span>
          <span class="ab-punkt__dauer mono">${zustand === "jetzt" ? "jetzt" : `${k.dauer} min`}</span>
        </li>`).join("")}
        <li class="ab-punkt ab-punkt--ende${zeilen.length === spalte ? " ab-punkt--anfang" : ""}"><span class="ab-punkt__zeit mono">${uhr(minute)}</span><span class="ab-punkt__marke" aria-hidden="true"></span><span class="ab-punkt__text"><b>Ausklang</b><small>offenes Ende im Dorf</small></span><span></span></li>
      </ol>`;
    setzeBloecke(this.bn, [{ id: "ablauf-" + zeilen.map((z) => z.zustand[0] + z.k.dauer).join(""), klasse: "ab", html }]);
  }

  // ── Spiel (externe Spiele) ───────────────────────────
  spiel(st, k) {
    const teams = st.teams || [];
    const team = (id) => teams.find((t) => t.id === id);
    // Neuer Link: Knopf pulsiert, bis man ihn angeklickt hat (oder 15 Minuten vergangen sind)
    const geklickt = Number(speicher("wf-link-" + k.id) || 0);
    const neu = k.linkNeu && k.linkNeu > geklickt && this.app.netz.jetzt() - k.linkNeu < 15 * 60 * 1000;
    const wr = k.weltreise || [];
    const letzte = wr[wr.length - 1];
    const summe = {};
    for (const e of wr) summe[e.team] = (summe[e.team] || 0) + e.n;
    for (const [id, n] of Object.entries(k.punkte || {})) summe[id] = (summe[id] || 0) + n;
    const tl = (t) => t ? `style="--team:${teamFarbe(t).hex};--team-text:${teamFarbe(t).text}"` : "";
    // Punkte und bisherige Runden rechts daneben – so passt alles auf einen Bildschirm
    this.bn.classList.toggle("bn--zwei", wr.length > 1 || !!(teams.length && Object.keys(summe).length));
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, k.untertitel, st.programm.length) + `<p class="bn-text">${esc(k.text)}</p>` },
      {
        id: "links-" + (neu ? k.linkNeu : "alt"), klasse: "sp-links",
        html: (k.links || []).map((l, i) => `<a class="sp-link ${neu ? "sp-link--neu" : ""}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" data-splink><span class="mono">${nr2(i + 1)}</span><span class="sp-link__name">${esc(l.text || l.url)}</span><span class="sp-link__pfeil" aria-hidden="true">↗</span>${neu ? `<span class="sp-link__neu mono">Neuer Link</span>` : ""}</a>`).join("") || `<p class="mono">Die Links folgen.</p>`,
        danach: (el) => el.querySelectorAll("[data-splink]").forEach((a) => a.addEventListener("click", () => { speicher("wf-link-" + k.id, String(this.app.netz.jetzt())); a.classList.remove("sp-link--neu"); a.querySelector(".sp-link__neu")?.remove(); })),
      },
      letzte ? {
        id: "wr-letzte-" + letzte.runde + "-" + wr.length, klasse: "wr-banner",
        html: `<p class="mono">Runde ${letzte.runde} · am nächsten dran</p>
          <div class="wr-banner__zeile" ${tl(team(letzte.team))}>${this.app.person(letzte.p) ? avatarHtml(this.app.person(letzte.p)) : ""}
            <b>${esc(this.app.person(letzte.p)?.name || "Jemand")}</b>
            <span class="wr-banner__team">${team(letzte.team) ? flaggeHtml(team(letzte.team).flagge) : ""}${esc(team(letzte.team)?.name || "")}</span>
            <span class="wr-banner__plus">+${letzte.n}</span></div>`,
      } : null,
      wr.length > 1 ? {
        id: "wr-liste-" + wr.length, klasse: "wr-liste",
        html: `<p class="mono">Bisherige Runden</p><ol>${wr.slice(0, -1).reverse().map((e) => `<li ${tl(team(e.team))}><span class="mono">Runde ${e.runde}</span><b>${esc(this.app.person(e.p)?.name || "Jemand")}</b><span>${esc(team(e.team)?.name || "")}</span><b class="mono">+${e.n}</b></li>`).join("")}</ol>`,
      } : null,
      teams.length && Object.keys(summe).length ? { id: "punkte-" + JSON.stringify(summe), klasse: "sp-punkte", html: `<p class="mono">Punkte in diesem Spiel</p><ol>${[...teams].sort((a, b) => (summe[b.id] || 0) - (summe[a.id] || 0)).map((t) => `<li style="--team:${teamFarbe(t).hex}"><span class="qz-mini__punkt"></span><span>${esc(t.name)}</span><b>${summe[t.id] ?? "–"}</b></li>`).join("")}</ol>` } : null,
    ].filter(Boolean));
  }

  // ── Finale ────────────────────────────────────────────
  finale(st, k) {
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, k.untertitel, st.programm.length) },
      { id: "trommel", klasse: "fi-warten", html: `<h2 class="fi-warten__titel">Trommelwirbel.</h2><p class="bn-text">${esc(k.text)}</p>` },
    ]);
  }

  podium(st) {
    const fi = st.finale || { stufe: 0 };
    const teams = st.teams || [];
    const stufe = fi.stufe || 0;
    const rang = (fi.rang || []).map((r) => ({ ...r, t: teams.find((t) => t.id === r.id) })).filter((r) => r.t);
    this.bn.classList.add("bn--podium");
    const platz = (r, i, sichtbar) => {
      const tf = teamFarbe(r.t);
      return `<div class="pd-platz pd-platz--${i + 1} ${sichtbar ? "pd-platz--offen" : ""}" style="--team:${tf.hex};--team-text:${tf.text}">
        <div class="pd-platz__team">${sichtbar ? `${flaggeHtml(r.t.flagge, "flagge--gross")}<h2>${esc(r.t.name)}</h2><p class="pd-platz__punkte">${r.n} ${r.n === 1 ? "Punkt" : "Punkte"}</p>
          <ul class="pd-platz__leute">${r.t.mitglieder.map((pid) => this.app.person(pid)).filter(Boolean).map((p) => `<li>${avatarHtml(p)}</li>`).join("")}</ul>` : `<span class="pd-platz__frage">?</span>`}</div>
        <div class="pd-platz__sockel"><span>${i + 1}</span></div>
      </div>`;
    };
    const top = rang.slice(0, 3);
    const offen = (i) => (i === 2 && stufe >= 1) || (i === 1 && stufe >= 2) || (i === 0 && stufe >= 3);
    this.bn.classList.toggle("bn--kompakt", stufe === 4);
    if (stufe >= 5) {
      // Schlussbild: nur noch alle zusammen – gut für ein Bildschirmfoto in Teams.
      const alle = st.leute.filter((p) => !p.bot);
      const sieger = top[0]?.t;
      setzeBloecke(this.bn, [
        { id: "kopf-ende", klasse: "pd-kopf", html: `<p class="mono">${esc(st.feier.team || "")} · ${esc(datumText(st.feier.datum))}</p><h1 class="pd-titel pd-titel--ende"><span>Frohe</span> <span class="uberdruck" data-text="Weihnachten.">Weihnachten.</span></h1>${sieger ? `<p class="pd-ende__sieger">Sieger des Abends: <b style="--team:${teamFarbe(sieger).hex};--team-text:${teamFarbe(sieger).text}">${esc(sieger.name)}</b></p>` : ""}` },
        { id: "foto", klasse: "pd-foto", html: `<figure class="gruppenbild"><ul>${alle.map((p, i) => `<li style="--i:${i}">${avatarHtml(p, "ava--gross")}<span>${esc(kurzName(p.name, 12))}</span></li>`).join("")}</ul><figcaption class="mono">Gruppenbild · ${alle.length} ${alle.length === 1 ? "Person" : "Leute"} · jetzt Bildschirmfoto machen</figcaption></figure>` },
      ]);
      if (this.letzteStufe !== undefined && stufe > this.letzteStufe) { spiele("jubel"); this.rollen(null); }
      this.letzteStufe = stufe;
      return;
    }
    const bloecke = [
      { id: "kopf", klasse: "pd-kopf", html: `<p class="mono">Siegerehrung</p><h1 class="pd-titel">${stufe >= 3 ? "Gewonnen haben …" : "Und auf dem Podium …"}</h1>` },
      { id: "podium-" + [0, 1, 2].map(offen).join(""), klasse: "pd-podium", html: [1, 0, 2].map((i) => top[i] ? platz(top[i], i, offen(i)) : "").join("") },
    ];
    if (rang.length > 3 && stufe >= 1) bloecke.push({ id: "rest", klasse: "pd-rest", html: `<ol start="4">${rang.slice(3).map((r) => `<li><span>${esc(r.t.name)}</span><b>${r.n}</b></li>`).join("")}</ol>` });
    if (stufe >= 4 && fi.auszeichnungen?.length) {
      bloecke.push({ id: "preise", klasse: "pd-preise", html: `<p class="mono">Auszeichnungen</p><ul>${fi.auszeichnungen.map((a, i) => { const p = this.app.person(a.p); return p ? `<li class="preis" style="--i:${i}"><span class="preis__titel">${esc(a.titel)}</span>${avatarHtml(p, "ava--gross")}<b>${esc(p.name)}</b><span class="preis__text">${esc(a.text)} (${a.n})</span></li>` : ""; }).join("")}</ul>` });
    }
    setzeBloecke(this.bn, bloecke);
    if (this.letzteStufe !== undefined && stufe > this.letzteStufe) {
      if (stufe === 4) setTimeout(() => { const el = this.bn.querySelector('[data-block="preise"]'); if (el) this.rollen(el, 80); }, 200);
      if (stufe === 3) { spiele("tusch"); setTimeout(() => konfetti(top[0] ? [teamFarbe(top[0].t).hex, "#F7C51E", "#1D1A17", "#FFFFFF"] : undefined, 220), 300); }
      else if (stufe <= 2) spiele("trommel");
      else spiele("jubel");
    }
    this.letzteStufe = stufe;
  }

  // ── Zeitraffer der Leinwand ─────────────────────────
  zeitrafferAnsicht(st) {
    if (!this.neu) return;
    const maler = new Set();
    this.bn.classList.add("bn--nacht");
    this.bn.innerHTML = `
      <div class="zr">
        <div class="zr__kopf"><p class="mono">Zeitraffer</p><h1 class="zr__titel">Ein Abend, Pixel für Pixel.</h1><p class="mono" data-zr-info>Lädt …</p></div>
        <div class="zr__rahmen"><canvas width="${LEINWAND.b * 12}" height="${LEINWAND.h * 12}" data-zr></canvas><i class="zr__balken" data-zr-balken></i></div>
      </div>`;
    const c = this.bn.querySelector("[data-zr]");
    zeitraffer(c, { dauer: 16000, fertig: (n) => { const i = this.bn.querySelector("[data-zr-info]"); if (i) i.textContent = `${n.toLocaleString("de-DE")} Pixel · fertig`; } }).then(({ n, stopp }) => {
      this.zeitrafferStopp = stopp;
      const info = this.bn.querySelector("[data-zr-info]");
      if (info) info.textContent = `${n.toLocaleString("de-DE")} Pixel`;
      const balken = this.bn.querySelector("[data-zr-balken]");
      const lauf = () => { if (!c.isConnected) return; balken.style.transform = `scaleX(${c.dataset.fortschritt || 0})`; requestAnimationFrame(lauf); };
      lauf();
    }).catch(() => {});
  }

  // ── Effekte ─────────────────────────────────────────
  fx(m) {
    if (m.art === "stempel") this.stempel(m.wert);
  }

  tick() {
    this.uhrAktualisieren(this.app.stand);
    // falls etwas nachträglich gewachsen ist (z. B. Schrift geladen): wieder einpassen
    const sc = this.sichtbar && innerWidth >= 900 ? this.bn?.closest(".ansichten") : null;
    if (sc && sc.scrollHeight > sc.clientHeight + 1 && this.bn.dataset.zoom !== ZOOM_MIN.toFixed(3)) this.planePassend();
    this.bn?.querySelectorAll("[data-musikbalken]").forEach((el) => {
      const x = (this.app.netz.jetzt() - Number(el.dataset.start)) / (Number(el.dataset.dauer) * 1000);
      el.style.width = `${Math.max(0, Math.min(1, x)) * 100}%`;
    });
    // Black Stories: Restzeit der Runde (ohne Strafzeit)
    this.bn?.querySelectorAll("[data-bslauf]").forEach((el) => {
      const start = Number(el.dataset.start || 0);
      const lauf = Number(el.dataset.lauf || 0) + (start ? this.app.netz.jetzt() - start : 0);
      const rest = Number(el.dataset.limit) - lauf;
      const t = minSek(rest);
      if (el.textContent !== t) el.textContent = t;
      el.classList.toggle("knapp", rest < 60000);
    });
    // Uhren auf der Bühne
    this.bn?.querySelectorAll("[data-ende]").forEach((el) => {
      const rest = Number(el.dataset.ende) - this.app.netz.jetzt();
      const t = dauerText(rest);
      if (el.textContent !== t) el.textContent = t;
      el.classList.toggle("knapp", rest < 30000);
    });
  }
}
