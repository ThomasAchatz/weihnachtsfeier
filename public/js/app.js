// Einstieg für Gäste: Eintrittskarte, Avatar, Ansichten (Bühne, Dorf, Team, Leinwand, Ich).
import { AVATARFARBEN, AVATARPALETTE, EXTRAS, PALETTE, TEAMFARBEN, GW_AUFGABEN, GW_PROST } from "./gemeinsam.js";
import { $, $$, esc, meldung, speicher, dauerText, datumText, zweistellig, frage, konfetti } from "./ui.js";
import { Netz, api } from "./netz.js";
import { spiele, entsperren, stumm, setzeStumm, melodie } from "./ton.js";
import { avatarSprite, avatarHtml, SPRITE, flaggeHtml, symbol } from "./sprites.js";
import { Welt } from "./welt.js";
import { Leinwand } from "./leinwand.js";
import { Buehne, daumenHtml, DAUMEN_TEXT } from "./buehne.js";
import { qrSvg } from "./qr.js";
import * as spotify from "./spotify.js";
import { Team } from "./team.js";

const params = new URLSearchParams(location.search);
const BEAMER = params.has("beamer");
const VORSCHAU = params.has("vorschau");
const ANSICHTEN = ["buehne", "dorf", "team", "leinwand", "ich"];
const NAMEN = { buehne: "Bühne", dorf: "Dorf", team: "Team", leinwand: "Leinwand", ich: "Ich" };

const app = {
  netz: null, stand: null, ich: null, leuteMap: new Map(), nrMap: new Map(),
  ansicht: null, folgen: speicher("wf-folgen") !== "0", meineStimme: null, musikJetzt: null, gwMeine: {}, gwWeg: "",
  person(id) { return this.leuteMap.get(id) || null; },
  personNr(nr) { return this.nrMap.get(nr) || null; },
  ichPerson() { return this.leuteMap.get(this.ich) || null; },
  meldung,
  vibrieren(ms) { try { navigator.vibrate?.(ms); } catch {} },
};
app.beamer = BEAMER;
app.vorschau = VORSCHAU;
window.feier = app; // für Tests und Neugierige

app.welt = new Welt(app);
app.leinwand = new Leinwand(app);
app.buehne = new Buehne(app);
app.team = new Team(app);

// ── Start ──────────────────────────────────────────────────
async function start() {
  document.documentElement.classList.toggle("beamer", BEAMER);
  document.documentElement.classList.toggle("vorschau", VORSCHAU);
  if (VORSCHAU) setzeStumm(true);
  if (BEAMER) return starteApp(null);
  const token = speicher("wf-token");
  if (token) return starteApp(token);
  zeigeEinlass();
}

// ── Eintrittskarte ─────────────────────────────────────────
async function zeigeEinlass(hinweis = "") {
  $("#tuer")?.remove();
  $("#app").hidden = true;
  const box = $("#einlass");
  box.hidden = false;
  let daten = { gaeste: [], offen: true, feier: {} };
  try { daten = await api("/api/gaeste"); } catch (e) { hinweis ||= "Der Server antwortet gerade nicht. Bitte gleich noch mal versuchen."; }
  const f = daten.feier || {};
  const nummer = zweistellig(daten.gaeste.length + 1).padStart(4, "0");
  box.innerHTML = `
    <div class="einlass">
      <header class="einlass__kopf">
        <p class="mono">${esc(f.team || "")}${f.datum ? " · " + esc(datumText(f.datum)) : ""}${f.beginn ? " · ab " + esc(f.beginn) + " Uhr" : ""}</p>
        <h1 class="einlass__titel"><span>Weihnachts-</span><span class="uberdruck" data-text="feier.">feier.</span></h1>
        <p class="einlass__unter">Ein Abend, ein Dorf, sehr viele Fragen. Online, aber mit Glühwein.</p>
      </header>
      <div class="einlass__karte">
      <form class="ticket" data-ticket autocomplete="off">
        <div class="ticket__haupt">
          <p class="mono ticket__zeile"><span>Eintrittskarte</span><span>Nr. ${nummer}</span></p>
          <h2 class="ticket__frage">Wer bist du?</h2>
          ${hinweis ? `<p class="ticket__hinweis">${esc(hinweis)}</p>` : ""}
          <label class="nur-sr" for="ticket-name">Name</label>
          <input class="feld ticket__feld" id="ticket-name" name="name" placeholder="${daten.gaeste.length ? "Namen suchen …" : "Vor- und Nachname"}" maxlength="32" autocomplete="name">
          <ul class="ticket__namen" data-namen></ul>
          <button class="knopf knopf--rot knopf--gross ticket__los" data-neu ${daten.gaeste.length ? "hidden" : ""}>Mit diesem Namen rein</button>
          <p class="ticket__klein">${daten.offen ? "Nicht auf der Liste? Einfach deinen Namen eintippen." : "Bitte wähle deinen Namen aus der Liste."}</p>
        </div>
        <div class="ticket__abriss" aria-hidden="true">
          <span class="mono">Einlass</span>
          <span class="ticket__uhr">${esc(f.beginn || "19:30")}</span>
          <span class="mono">${esc(datumText(f.datum) || "")}</span>
        </div>
      </form>
      <canvas class="einlass__laeufer" data-laeufer aria-hidden="true"></canvas>
      </div>
    </div>`;
  laeuferStarten($("[data-laeufer]", box));
  const feld = $("#ticket-name", box);
  const liste = $("[data-namen]", box);
  const neu = $("[data-neu]", box);
  const zeichne = () => {
    const q = feld.value.trim().toLowerCase();
    const treffer = daten.gaeste.filter((g) => !q || g.name.toLowerCase().includes(q)).slice(0, 60);
    liste.innerHTML = treffer.map((g) => `<li><button type="button" class="ticket__name ${g.dabei ? "ticket__name--dabei" : ""}" data-id="${esc(g.id)}">${esc(g.name)}${g.online ? '<span class="mono">online</span>' : ""}</button></li>`).join("");
    const genau = daten.gaeste.some((g) => g.name.toLowerCase() === q);
    neu.hidden = !(daten.offen && q.length >= 2 && !genau);
    if (!neu.hidden) neu.textContent = `„${feld.value.trim()}“ – das bin ich`;
  };
  feld.addEventListener("input", zeichne);
  zeichne();
  liste.addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b) beitreten({ id: b.dataset.id }); });
  $("[data-ticket]", box).addEventListener("submit", (e) => {
    e.preventDefault();
    const q = feld.value.trim();
    const genau = daten.gaeste.find((g) => g.name.toLowerCase() === q.toLowerCase());
    if (genau) beitreten({ id: genau.id });
    else if (liste.children.length === 1 && q) liste.querySelector("button").click();
    else if (q.length >= 2 && daten.offen) beitreten({ name: q });
  });
  if (!matchMedia("(pointer: coarse)").matches) feld.focus();
}

// Kleine Pixel-Gäste spazieren unter dem Ticket vorbei und winken ab und zu.
function laeuferStarten(c) {
  if (!c) return;
  const g = c.getContext("2d");
  const SKALA = 3, H = 34, BODEN = H - 3;
  const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const farben = [...AVATARFARBEN].sort(() => Math.random() - 0.5);
  const extras = EXTRAS.map((x) => x.id).filter((x) => x !== "keins");
  let n = 0;
  const neu = (x) => ({
    x, v: 15 + Math.random() * 9, farbe: farben[n++ % farben.length], extra: extras[Math.floor(Math.random() * extras.length)],
    schritt: Math.random() * 4, wink: 0, bisWinken: 1.5 + Math.random() * 5,
  });
  const leute = [neu(-14), neu(-80), neu(-150)];
  if (ruhig) leute.forEach((f, i) => { f.x = 40 + i * 50; f.v = 0; });
  let t0 = performance.now();
  const schleife = (t) => {
    if (!c.isConnected || $("#einlass").hidden) return;
    const dt = Math.max(0, Math.min(0.05, (t - t0) / 1000));
    t0 = t;
    const W = Math.max(60, Math.round(c.clientWidth / SKALA));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.clearRect(0, 0, W, H);
    for (let x = 0; x < W; x += 3) { g.fillStyle = x % 6 ? "#E0D6C3" : "#D8CDB8"; g.fillRect(x, BODEN + 1, 2, 1); }
    for (const f of leute) {
      if (f.wink > 0) f.wink -= dt;
      else {
        f.x += f.v * dt; f.schritt += f.v ? dt * 8 : 0; f.bisWinken -= dt;
        if (f.bisWinken <= 0 && f.x > 12 && f.x < W - 12) { f.wink = 1.8; f.bisWinken = 5 + Math.random() * 9; }
      }
      if (f.x > W + 16) Object.assign(f, neu(-16 - Math.random() * 70));
      const winkt = f.wink > 0;
      const hop = winkt && Math.floor(f.wink * 5) % 2 ? -1 : 0;
      const sx = Math.round(f.x - SPRITE.ox - 4.5), sy = BODEN - (SPRITE.oy + 11) + hop;
      g.fillStyle = "#D5CBB8"; g.fillRect(Math.round(f.x) - 3, BODEN, 7, 1);
      g.drawImage(avatarSprite(f.farbe, f.extra, winkt ? 0 : Math.floor(f.schritt) % 4, true), sx, sy);
      if (winkt) {
        const ex = sx + 5 + (Math.floor(f.wink * 6) % 2), ey = sy - 5;
        g.fillStyle = "#1E1C1A"; g.fillRect(ex, ey, 11, 10);
        g.fillStyle = "#FFFFFF"; g.fillRect(ex + 1, ey + 1, 9, 8);
        g.fillStyle = "#1E1C1A"; g.fillRect(ex + 2, ey + 10, 2, 1);
        g.drawImage(symbol("winken"), ex + 2, ey + 2);
      }
    }
    if (!ruhig) requestAnimationFrame(schleife);
  };
  requestAnimationFrame(schleife);
}

async function beitreten(wer, uebernehmen = false) {
  entsperren();
  spiele("klick");
  try {
    const r = await api("/api/beitreten", { ...wer, uebernehmen });
    if (r.belegt) {
      const a = await frage({
        titel: `${r.name} ist schon drin.`,
        text: "Diesen Namen nutzt gerade ein anderes Gerät oder ein anderer Browser. Wenn du das bist, mach einfach hier weiter – das andere Fenster wird dann abgemeldet.",
        knoepfe: [{ text: "Abbrechen", wert: false }, { text: "Hier weitermachen", wert: true, klasse: "knopf--tinte" }],
      });
      if (a.wert) return beitreten(wer, true);
      return;
    }
    speicher("wf-token", r.token);
    const ticket = $("[data-ticket]");
    if (ticket) {
      ticket.classList.add("ticket--entwertet");
      ticket.insertAdjacentHTML("beforeend", `<span class="stempel stempel--entwertet">Entwertet</span>`);
      spiele("stempel");
      await new Promise((ok) => setTimeout(ok, 900));
    }
    if (r.draussen) tuerZeigen({ zu: true, name: r.name });
    starteApp(r.token, { neu: !speicher("wf-avatar"), insDorf: true });
  } catch (e) {
    meldung(e.message || "Das hat nicht geklappt.");
  }
}

// ── Tür: Erst wenn die Spielleitung alle gemeinsam einlässt, geht es rein ──
function tuerZeigen(m = {}) {
  if (BEAMER) return;
  let el = $("#tuer");
  if (m.auf) { if (el) tuerAuf(el); return; }
  if (!el) {
    el = document.createElement("div");
    el.id = "tuer";
    el.className = "tuer";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Vor der Tür");
    el.innerHTML = `
      <div class="tuer__inhalt">
        <p class="mono tuer__oben">Einlass</p>
        <h1 class="tuer__titel">Klopf, klopf!</h1>
        <p class="tuer__text" data-tuer-text></p>
        <button class="tuer__haus" type="button" data-klopf aria-label="Noch mal anklopfen">
          <span class="tuer__dach" aria-hidden="true"></span>
          <span class="tuer__rahmen" aria-hidden="true">
            <span class="tuer__drinnen"><span>Herein!</span></span>
            <span class="tuer__blatt"><span class="tuer__fenster"></span><span class="tuer__kranz"></span><span class="tuer__knauf"></span></span>
          </span>
          <span class="tuer__licht" aria-hidden="true"></span>
          <span class="tuer__blase" data-blase aria-hidden="true">Klopf, klopf!</span>
        </button>
        <p class="mono tuer__zahl" data-tuer-zahl></p>
        <ul class="tuer__leute" data-tuer-leute></ul>
        <p class="tuer__klein">Die Spielleitung lässt alle gemeinsam rein – damit niemand einen Vorsprung hat. Lass dieses Fenster einfach offen. Klopfen darfst du trotzdem.</p>
      </div>`;
    document.body.append(el);
    $("[data-klopf]", el).addEventListener("click", () => { entsperren(); klopfen(el); });
    setTimeout(() => klopfen(el), 300);
  }
  if (m.name) app.tuerName = m.name;
  const vorname = (app.tuerName || "").split(" ")[0];
  $("[data-tuer-text]", el).textContent = `${vorname ? vorname + ", du" : "Du"} stehst vor der Tür. Gleich geht sie auf – für alle gleichzeitig.`;
  if (m.warten) {
    const n = m.warten.length;
    $("[data-tuer-zahl]", el).textContent = n > 1 ? `Vor der Tür warten ${n}` : "Gerade wartest nur du";
    $("[data-tuer-leute]", el).innerHTML = n > 1 ? m.warten.map((x) => `<li>${esc(x)}</li>`).join("") : "";
  }
}

function klopfen(el) {
  if (el.classList.contains("is-auf")) return;
  spiele("klopf");
  const blatt = $(".tuer__blatt", el), blase = $("[data-blase]", el);
  for (const x of [blatt, blase]) { x.classList.remove("is-klopf"); void x.offsetWidth; x.classList.add("is-klopf"); }
}

function tuerAuf(el) {
  if (el.classList.contains("is-auf")) return;
  el.classList.add("is-auf");
  $(".tuer__titel", el).textContent = "Herein!";
  $("[data-tuer-text]", el).textContent = "Die Tür ist auf – alle kommen gemeinsam rein.";
  spiele("tuer");
  setTimeout(() => spiele("glocke"), 900);
  setTimeout(() => el.classList.add("is-weg"), 1700);
  setTimeout(() => el.remove(), 2400);
}

// ── App ───────────────────────────────────────────────────
function starteApp(token, { neu = false, insDorf = false } = {}) {
  $("#einlass").hidden = true;
  $("#app").hidden = false;
  if (!app.gebaut) baueApp();
  app.netz?.schliessen();
  app.netz = new Netz(BEAMER ? { rolle: "zuschauer" } : { token });
  verbindeEreignisse(app.netz);
  app.netz.verbinde();
  // Nach dem Einlass geht es direkt ins Dorf (dort erklärt eine Karte die Steuerung).
  app.ersteAnsicht = insDorf && !BEAMER ? "dorf" : null;
  app.neuerGast = neu;
}

function baueApp() {
  app.gebaut = true;
  const root = $("#app");
  root.innerHTML = `
    <div class="hinweis" data-hinweis hidden><span data-hinweistext></span></div>
    <header class="kopf">
      <div class="kopf__marke"><span class="kopf__stern" aria-hidden="true"></span><div><p class="kopf__titel" data-titel>Weihnachtsfeier</p><p class="mono kopf__unter" data-unter></p></div></div>
      <ol class="zeitleiste" data-zeitleiste aria-label="Programm"></ol>
      <div class="kopf__rechts">
        <div class="uhrchip" data-uhrchip hidden><span class="mono" data-uhrtitel></span><b data-uhr></b></div>
        ${BEAMER ? "" : `<button class="schalter" data-folgen aria-pressed="${app.folgen}" title="Wenn an, springt deine Ansicht automatisch dorthin, wo gerade etwas passiert."><span class="punkt punkt--live"></span>Live folgen</button>`}
        <button class="schalter" data-ton aria-pressed="${!stumm}" title="Ton an oder aus">${stumm ? "Ton aus" : "Ton an"}</button>
      </div>
    </header>
    ${BEAMER ? "" : `<nav class="reiter" data-reiter aria-label="Ansichten">${ANSICHTEN.map((a, i) => `<button class="reiter__knopf" data-zu="${a}"><span class="mono">${String.fromCharCode(65 + i)}</span><span class="reiter__name">${NAMEN[a]}</span><span class="reiter__punkt" data-reiterpunkt="${a}" hidden></span></button>`).join("")}</nav>`}
    <main class="ansichten">${ANSICHTEN.map((a) => `<section class="ansicht ansicht--${a}" data-ansicht="${a}" hidden></section>`).join("")}</main>
    <div class="verbindung" data-verbindung hidden><span class="punkt punkt--live"></span>Verbindung wird wiederhergestellt …</div>
    <div class="tonsperre" data-tonsperre hidden><span>Dein Browser hat den Ton blockiert.</span><button class="knopf knopf--gelb" data-tonfrei>Ton einschalten</button></div>`;
  app.buehne.mount($('[data-ansicht="buehne"]'));
  app.welt.mount($('[data-ansicht="dorf"]'));
  app.team.mount($('[data-ansicht="team"]'));
  app.leinwand.mount($('[data-ansicht="leinwand"]'));
  baueIch($('[data-ansicht="ich"]'));
  $$("[data-zu]").forEach((b) => b.addEventListener("click", () => { spiele("klick"); zeige(b.dataset.zu); }));
  $("[data-folgen]")?.addEventListener("click", (e) => {
    app.folgen = !app.folgen;
    speicher("wf-folgen", app.folgen ? "1" : "0");
    e.currentTarget.setAttribute("aria-pressed", String(app.folgen));
    meldung(app.folgen ? "Du folgst dem Geschehen automatisch." : "Du bleibst, wo du bist.");
  });
  $("[data-ton]").addEventListener("click", (e) => {
    setzeStumm(!stumm);
    entsperren();
    e.currentTarget.setAttribute("aria-pressed", String(!stumm));
    e.currentTarget.textContent = stumm ? "Ton aus" : "Ton an";
    if (!stumm) spiele("glocke");
    if (app.audio) app.audio.muted = stumm;
    if (stumm) spotify.stopp();
  });
  $("[data-tonfrei]").addEventListener("click", () => {
    entsperren();
    $("[data-tonsperre]").hidden = true;
    if (app.musikSperre === "spotify" && app.musikJetzt) { spotify.weiter(); return; }
    if (app.audio && app.audio.paused) { app.audio.play().catch(() => {}); }
  });
  $("[data-zeitleiste]").addEventListener("click", (e) => { if (e.target.closest("[data-kapitel]")) zeige("buehne"); });
  addEventListener("hashchange", () => { const h = location.hash.slice(1); if (ANSICHTEN.includes(h) && h !== app.ansicht) zeige(h, false); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) app.netz?.pruefen(); });
  addEventListener("pointerdown", () => entsperren(), { once: true });
  addEventListener("keydown", tastenkuerzel);
  setInterval(tick, 250);
}

function tastenkuerzel(e) {
  // Hat die Dorf-Steuerung die Taste schon verarbeitet (z. B. E = Hütte benutzen), nicht noch einmal umschalten.
  if (e.defaultPrevented) return;
  if (e.target.closest?.("input,textarea,select,[contenteditable]") || document.querySelector("dialog[open]") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (BEAMER) return;
  if (app.ansicht === "dorf" || app.ansicht === "leinwand") return;
  const i = "abcde".indexOf(e.key.toLowerCase());
  if (i >= 0 && e.key.length === 1) zeige(ANSICHTEN[i]);
}

export function zeige(ansicht, hash = true) {
  if (!ANSICHTEN.includes(ansicht)) ansicht = "buehne";
  if (BEAMER && ansicht !== "buehne" && ansicht !== "dorf") ansicht = "buehne";
  if (ansicht === app.ansicht) return;
  app.ansicht = ansicht;
  for (const el of $$("section[data-ansicht]")) el.hidden = el.dataset.ansicht !== ansicht;
  for (const b of $$("[data-zu]")) b.setAttribute("aria-current", b.dataset.zu === ansicht ? "page" : "false");
  document.documentElement.dataset.sicht = ansicht;
  app.welt.zeigen(ansicht === "dorf");
  app.leinwand.zeigen(ansicht === "leinwand");
  app.buehne.zeigen(ansicht === "buehne");
  app.team.zeigen(ansicht === "team");
  if (ansicht === "team") app.team.update(app.stand);
  if (ansicht === "ich") ichAktualisieren();
  const punkt = $(`[data-reiterpunkt="${ansicht}"]`);
  if (punkt) punkt.hidden = true;
  $(`.reiter__knopf[data-zu="${ansicht}"]`)?.classList.remove("is-neu");
  if (hash && !BEAMER) history.replaceState(null, "", "#" + ansicht);
}
app.zeige = zeige;

// Auf einer anderen Ansicht ist etwas Neues: Reiter blinkt kurz und behält einen Punkt, bis man hinschaut.
function neuAuf(ansicht) {
  if (BEAMER || VORSCHAU || ansicht === app.ansicht) return;
  const knopf = $(`.reiter__knopf[data-zu="${ansicht}"]`);
  if (!knopf) return;
  knopf.classList.remove("is-neu");
  void knopf.offsetWidth; // Animation neu starten
  knopf.classList.add("is-neu");
  const p = $(`[data-reiterpunkt="${ansicht}"]`);
  if (p) p.hidden = false;
}
app.neuAuf = neuAuf;

// ── Ereignisse vom Server ──────────────────────────────────
function verbindeEreignisse(n) {
  n.on("verbunden", () => { $("[data-verbindung]").hidden = true; });
  n.on("getrennt", ({ code }) => { if (code < 4000) $("[data-verbindung]").hidden = false; });
  n.on("abgemeldet", async ({ code }) => {
    $("[data-verbindung]").hidden = true;
    if (BEAMER) { setTimeout(() => starteApp(null), 800); return; }
    if (code === 4002) {
      const a = await frage({ titel: "Du bist woanders angemeldet.", text: "Dein Name wird gerade auf einem anderen Gerät oder in einem anderen Fenster genutzt.", knoepfe: [{ text: "Hier weitermachen", wert: true, klasse: "knopf--tinte" }] });
      const pid = app.ich;
      speicher("wf-token", null);
      if (a.wert && pid) return beitreten({ id: pid }, true);
      return zeigeEinlass();
    }
    speicher("wf-token", null);
    zeigeEinlass(code === 4003 ? "Die Spielleitung hat die Gästeliste geändert. Bitte melde dich neu an." : "");
  });
  n.on("tuer", (m) => tuerZeigen(m));
  n.on("stand", (m) => standNeu(m));
  n.on("pos", (m) => app.welt.setzePositionen(m.l));
  n.on("m", (m) => app.welt.bewegung(m));
  n.on("s", (m) => app.welt.schubs(m));
  n.on("e", (m) => app.welt.emoteZeigen(m));
  n.on("k", (m) => app.welt.katapultFremd(m));
  n.on("weg", (m) => app.welt.weg(m.p));
  n.on("tp", (m) => app.welt.teleport(m.l));
  n.on("g+", (m) => app.welt.geschenkNeu(m.g));
  n.on("sl+", (m) => { app.welt.schlittenNachricht(m); spielAnzeige(); });
  n.on("sl-", (m) => { app.welt.schlittenNachricht(m); spielAnzeige(); });
  n.on("g-", (m) => { app.welt.geschenkWeg(m); const ms = app.stand?.minispiel; if (ms) { ms.punkte[m.p] = m.n; if (m.id) ms.geschenke = (ms.geschenke || []).filter((g) => g.id !== m.id); spielAnzeige(); } });
  n.on("lw", (m) => app.leinwand.laden(m));
  n.on("lwCfg", (m) => app.leinwand.konfig(m));
  n.on("px", (m) => app.leinwand.pixel(m.i, m.c, m.p));
  n.on("pxOk", (m) => app.leinwand.ok(m));
  n.on("pxNein", (m) => app.leinwand.nein(m));
  n.on("fl", (m) => {
    const t = app.stand?.teams?.find((x) => x.id === m.team);
    if (t) { const a = t.flagge.split(""); a[m.i] = m.c.toString(16); t.flagge = a.join(""); }
    app.team.flaggePixel(m);
    clearTimeout(app.flaggenTimer);
    app.flaggenTimer = setTimeout(() => app.team.update(app.stand), 300);
  });
  n.on("an", (m) => app.team.antwortLive(m));
  n.on("tippt", (m) => app.team.tipptLive(m));
  n.on("musik", (m) => musik(m));
  n.on("fx", (m) => effekt(m));
  n.on("info", (m) => meldung(m.text));
  n.on("kt", (m) => { app.karteToken = m.token || null; if (app.stand) { app.buehne.update(app.stand); if (app.ansicht === "ich") ichAktualisieren(); } });
  n.on("fehler", (m) => meldung(m.text));
}

function standNeu(m) {
  const erster = !app.stand;
  const alt = app.stand;
  app.stand = m;
  app.ich = m.ich;
  app.leuteMap = new Map(m.leute.map((p) => [p.id, p]));
  app.nrMap = new Map(m.leute.map((p) => [p.nr, p]));
  app.team.setzeAntworten(m.meinTeam);
  gwKarte();
  // eigene Umfrage-Stimme merken
  if (app.meineStimme === null) { const s = speicher("wf-stimme"); if (s !== null && s !== undefined) app.meineStimme = Number(s); }
  if (m.minispiel?.geschenke && (!alt?.minispiel || alt.minispiel.id !== m.minispiel.id || erster)) {
    app.welt.geschenke.clear();
    for (const g of m.minispiel.geschenke) app.welt.geschenkNeu(g);
  }
  if (!m.minispiel || m.minispiel.phase === "ende") app.welt.geschenke.clear();
  kopfAktualisieren(m);
  app.welt.umfrageAktualisieren();
  rufPruefen(m);
  bewertungPruefen(m);
  if (!app.karteToken && !app.karteAngefragt && !BEAMER && !VORSCHAU) { app.karteAngefragt = true; app.netz.sende({ t: "kt" }); }
  // Musikrunde mit Spotify live: Player-Skript schon vorher laden, damit das erste Lied pünktlich startet
  const live = m.programm?.find((k) => k.id === m.aktiv);
  if (live?.typ === "musik" && live.fragen?.some((f) => f.spotify) && !VORSCHAU) spotify.vorbereiten().catch(() => {});
  if (app.musikJetzt && alt && alt.aktiv !== m.aktiv) { musikAus(); }
  app.buehne.update(m);
  app.team.update(m);
  spielAnzeige();
  if (app.ansicht === "ich") ichAktualisieren();
  // Reiter-Hinweise
  if (!BEAMER) {
    const team = m.teams?.find((t) => t.mitglieder.includes(app.ich));
    $('[data-zu="team"]')?.classList.toggle("reiter__knopf--aus", !team);
  }
  if (erster) {
    const h = location.hash.slice(1);
    let ziel = app.ersteAnsicht || (ANSICHTEN.includes(h) ? h : null);
    if (!ziel) {
      const k = m.programm.find((x) => x.id === m.aktiv);
      ziel = k?.art === "quiz" && k.phase === "fragen" && m.meinTeam ? "team" : m.minispiel && m.minispiel.phase !== "ende" ? "dorf" : "buehne";
    }
    zeige(ziel);
    if (app.neuerGast) setTimeout(() => meldung("Farbe und Mütze kannst du dir unter „Ich“ aussuchen."), 2500);
  }
}

function kopfAktualisieren(st) {
  const f = st.feier;
  $("[data-titel]").textContent = f.titel || "Weihnachtsfeier";
  $("[data-unter]").textContent = [f.team, datumText(f.datum)].filter(Boolean).join(" · ");
  const zl = $("[data-zeitleiste]");
  const html = st.programm.map((k) => `<li class="zeitleiste__punkt zeitleiste__punkt--${k.status} ${k.id === st.aktiv ? "zeitleiste__punkt--jetzt" : ""}" data-kapitel="${esc(k.id)}" title="${esc(k.titel)}"><span class="mono">${zweistellig(k.nr)}</span><span class="zeitleiste__titel">${esc(k.titel)}</span></li>`).join("");
  if (zl.__html !== html) { zl.innerHTML = html; zl.__html = html; const el = zl.querySelector(".zeitleiste__punkt--jetzt");
    // nur die Leiste selbst seitlich verschieben – scrollIntoView würde auch das Regiepult (Vorschau im iframe) bewegen
    if (el) zl.scrollLeft += el.getBoundingClientRect().left - zl.getBoundingClientRect().left - (zl.clientWidth - el.offsetWidth) / 2; }
  const h = $("[data-hinweis]");
  h.hidden = !st.hinweis;
  if (st.hinweis && $("[data-hinweistext]").textContent !== st.hinweis) $("[data-hinweistext]").textContent = st.hinweis;
}

function tick() {
  const st = app.stand;
  if (!st) return;
  const chip = $("[data-uhrchip]");
  if (st.timer?.ende) {
    const rest = st.timer.ende - app.netz.jetzt();
    chip.hidden = rest < -60000;
    $("[data-uhrtitel]").textContent = st.timer.titel || "Timer";
    $("[data-uhr]").textContent = rest > 0 ? dauerText(rest) : "0:00";
    chip.classList.toggle("knapp", rest < 30000);
  } else chip.hidden = true;
  app.buehne.tick();
  app.team.tick();
  spielAnzeige(true);
  // Schlitten-Stopp: Musik läuft, solange der Server „Musik“ sagt
  const ms = st.minispiel;
  melodie(!VORSCHAU && !stumm && !!ms && ms.art === "schlitten" && ms.phase === "laeuft" && ms.sl?.takt === "musik");
}

// ── Ruf der Regie: „Ab in die Teams-Räume“ / „Zurück in den Hauptraum“ ───────
function rufPruefen(st) {
  if (BEAMER || VORSCHAU) return;
  const art = st.raumRuf ? "raum" : st.hauptraumRuf ? "hauptraum" : null;
  const t = st.raumRuf || st.hauptraumRuf;
  const offen = $("[data-ruf]");
  if (!art) { offen?.remove(); return; }
  const schluessel = `wf-ruf-${art}-${t}`;
  if (offen?.dataset.ruf === schluessel) return;
  offen?.remove();
  let gesehen = false;
  try { gesehen = sessionStorage.getItem(schluessel) === "1"; } catch {}
  if (gesehen || app.netz.jetzt() - t > 15 * 60 * 1000) return;
  const team = st.teams?.find((x) => x.mitglieder.includes(app.ich));
  let farbe = "var(--rot)", kopf = "", titel, text, link = null, linkText = "";
  if (art === "raum") {
    if (team) {
      const tf = TEAMFARBEN[team.farbe % TEAMFARBEN.length];
      farbe = tf.hex;
      kopf = `Gleis ${st.teams.indexOf(team) + 1} · ${team.name}`;
      titel = "Ab in euren Teams-Raum!";
      text = "Klick auf den Link – dein Team trifft sich dort. Diese Seite bleibt offen, hier geht’s weiter.";
      if (team.raum?.url) { link = team.raum.url; linkText = `${team.raum.name || "Teams-Raum"} öffnen`; }
      else text = "Den Link bekommst du gleich von der Spielleitung. Diese Seite bleibt offen.";
    } else {
      titel = "Die Teams gehen in ihre Räume.";
      text = "Du bist in keinem Team – bleib einfach im Hauptraum und sag der Spielleitung Bescheid.";
    }
  } else {
    kopf = "Alle zusammen";
    titel = "Alle zurück in den Hauptraum!";
    text = "Verlasst eure Team-Räume und kommt zurück. Gleich geht’s gemeinsam weiter.";
    if (st.hauptraum?.url) { link = st.hauptraum.url; linkText = `${st.hauptraum.name || "Hauptraum"} öffnen`; }
  }
  const box = document.createElement("div");
  box.className = `ruf ruf--${art}`;
  box.dataset.ruf = schluessel;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "ruf-titel");
  box.style.setProperty("--ruf", farbe);
  box.innerHTML = `<div class="ruf__karte">
      ${kopf ? `<p class="mono ruf__kopf">${esc(kopf)}</p>` : ""}
      <h2 class="ruf__titel" id="ruf-titel">${esc(titel)}</h2>
      <p class="ruf__text">${esc(text)}</p>
      ${link ? `<a class="ruf__link" href="${esc(link)}" target="_blank" rel="noopener noreferrer" data-ruf-link><span>${esc(linkText)}</span><span aria-hidden="true">↗</span></a>` : ""}
      <button class="knopf ${link ? "knopf--leise" : "knopf--tinte"} ruf__zu" data-ruf-zu>${link ? "Bin schon drin – schließen" : "Alles klar"}</button>
    </div>`;
  const zu = () => {
    try { sessionStorage.setItem(schluessel, "1"); } catch {}
    box.classList.add("ruf--weg");
    setTimeout(() => box.remove(), 250);
    removeEventListener("keydown", taste);
  };
  const taste = (e) => { if (e.key === "Escape") zu(); };
  box.querySelector("[data-ruf-zu]").addEventListener("click", zu);
  box.querySelector("[data-ruf-link]")?.addEventListener("click", () => setTimeout(zu, 300));
  box.addEventListener("click", (e) => { if (e.target === box) zu(); });
  addEventListener("keydown", taste);
  document.body.appendChild(box);
  spiele(art === "raum" ? "glocke" : "tusch");
  (box.querySelector("[data-ruf-link]") || box.querySelector("[data-ruf-zu]")).focus({ preventScroll: true });
}

// ── Glühwein-Challenge: Ansage für alle, danach Karte zum Bewerten (nur für den Vibe) ──
function gwRuf(m) {
  const a = GW_AUFGABEN[(m.nr || 0) % GW_AUFGABEN.length];
  const ich = m.p === app.ich;
  document.querySelector(".ruf--gw")?.remove();
  const box = document.createElement("div");
  box.className = "ruf ruf--gw";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "gw-titel");
  box.style.setProperty("--ruf", "var(--rot)");
  box.innerHTML = `<div class="ruf__karte">
      <p class="mono ruf__kopf">Glühwein-Challenge · nur für den Vibe</p>
      <h2 class="ruf__titel" id="gw-titel">${esc(a.titel)}</h2>
      <p class="ruf__text">${ich ? esc(a.du) : `<b>${esc(m.name || "Jemand")}</b> ${esc(a.alle)}`}</p>
      <p class="ruf__text gw__klein">${ich ? "Alle anderen bewerten dich danach mit Daumen – keine Punkte, nur Applaus." : "Danach bewertet ihr mit Daumen – keine Punkte, nur Applaus."}</p>
      <button class="knopf knopf--tinte ruf__zu" data-ruf-zu>${ich ? "Okay, ich leg los!" : "Alles klar"}</button>
    </div>`;
  const zu = () => { box.classList.add("ruf--weg"); setTimeout(() => box.remove(), 250); removeEventListener("keydown", taste); };
  const taste = (e) => { if (e.key === "Escape") zu(); };
  box.querySelector("[data-ruf-zu]").addEventListener("click", zu);
  box.addEventListener("click", (e) => { if (e.target === box) zu(); });
  addEventListener("keydown", taste);
  document.body.appendChild(box);
  spiele("tusch");
  if (ich) app.vibrieren?.([80, 60, 80]);
  setTimeout(() => { if (box.isConnected) zu(); }, 20000);
  gwKarte();
}

function gwKarte() {
  const g = app.stand?.gw;
  let box = document.querySelector("[data-gw]");
  const jetzt = app.netz.jetzt();
  const zeigen = g && (g.offen || (g.zu && jetzt - g.zu < 15000)) && app.gwWeg !== `${g.id}:${g.offen}`;
  if (!zeigen) { if (box) box.remove(); return; }
  if (!box) {
    box = document.createElement("aside");
    box.className = "gw";
    box.dataset.gw = "";
    box.addEventListener("click", (e) => {
      const k = e.target.closest("[data-bw]");
      const gg = app.stand?.gw;
      if (k && gg?.offen) {
        app.gwMeine[gg.id] = Number(k.dataset.bw);
        app.netz.sende({ t: "gwb", id: gg.id, n: Number(k.dataset.bw) });
        spiele("piep");
        gwKarte();
      }
      if (e.target.closest("[data-gw-zu]") && gg) { app.gwWeg = `${gg.id}:${gg.offen}`; gwKarte(); }
    });
    document.body.appendChild(box);
  }
  const a = GW_AUFGABEN[(g.nr || 0) % GW_AUFGABEN.length];
  const ich = g.p === app.ich;
  const meine = app.gwMeine[g.id] || 0;
  const schnitt = g.schnitt;
  const html = `<button class="gw__x" data-gw-zu aria-label="Ausblenden">×</button>
    <p class="mono gw__kopf">Glühwein-Challenge · ${g.offen ? "bewertet jetzt" : "Ergebnis"}</p>
    <p class="gw__titel">${esc(a.titel)}</p>
    <p class="gw__text">${ich ? "Du bist dran!" : `<b>${esc(g.name || "Jemand")}</b> ${esc(a.alle)}`}</p>
    ${g.offen
      ? (ich || !app.ich ? `<p class="mono gw__zahl">${g.anzahl} ${g.anzahl === 1 ? "Bewertung" : "Bewertungen"}</p>`
        : `${daumenHtml(meine, true)}<p class="mono gw__zahl">${meine ? "Danke! Du kannst noch ändern. · " : ""}${g.anzahl} ${g.anzahl === 1 ? "Bewertung" : "Bewertungen"}</p>`)
      : `<p class="gw__ergebnis">${schnitt ? `Ø ${String(schnitt).replace(".", ",")} · ${DAUMEN_TEXT[Math.max(1, Math.min(5, Math.round(schnitt))) - 1]}` : "Keine Bewertungen"}</p><p class="mono gw__zahl">Applaus! Keine Punkte – nur für den Vibe.</p>`}`;
  if (box.__html !== html) { box.innerHTML = html; box.__html = html; }
  if (!g.offen) { clearTimeout(app.gwTimer); app.gwTimer = setTimeout(gwKarte, 15500 - (jetzt - g.zu)); }
}

// ── Minispiel-Anzeige im Dorf ───────────────────────────────
function spielAnzeige(nurZeit = false) {
  const box = app.welt.hud?.spiel;
  const st = app.stand;
  if (!box || !st) return;
  const ms = st.minispiel;
  if (!ms) { box.hidden = true; box.__key = ""; return; }
  const jetzt = app.netz.jetzt();
  const titel = { geschenke: "Geschenkejagd", eis: "Eisscholle", schlitten: "Schlitten-Stopp" }[ms.art] || "Minispiel";
  const sl = ms.sl;
  const rest = ms.phase === "bereit" ? "bereit" : ms.phase === "countdown" ? "gleich"
    : ms.phase !== "laeuft" ? "vorbei"
    : ms.art === "schlitten" ? `Runde ${sl?.runde || 1}` : dauerText(ms.ende - jetzt);
  if (nurZeit) { const u = box.querySelector("[data-msuhr]"); if (u && u.textContent !== rest) u.textContent = rest; if (box.__key) return; }
  let inhalt = "";
  const imSpiel = ms.teilnehmer?.includes(app.ich);
  const raus = ms.raus?.includes(app.ich);
  if (ms.phase === "bereit") {
    inhalt = `<p class="ms-regel">${{ geschenke: "Sammle so viele Geschenke wie möglich – auch auf dem See. Wer geschubst wird, verliert eins.", eis: "Bleib auf der Eisscholle. Sie schmilzt. Schubs die anderen runter.", schlitten: "Musik an: herumlaufen. Musik aus: schnell auf einen Schlitten. Es gibt immer einen zu wenig." }[ms.art] || ""}</p><p class="ms-meine">Macht euch bereit – gleich geht’s los.</p>`;
  } else if (ms.art === "schlitten" && ms.phase !== "ende") {
    const drin = ms.teilnehmer.filter((p) => !ms.raus.includes(p)).length;
    const sitzt = sl?.schlitten?.some((q) => q.p === app.ich);
    const takt = sl?.takt === "musik" ? "Musik läuft – lauf herum!" : sl?.takt === "greifen" ? (sitzt ? "Du sitzt. Halt dich fest!" : raus || !imSpiel ? "Stopp! Alle suchen einen Schlitten." : "Stopp! Schnell auf einen Schlitten!") : sl?.takt === "pause" ? "Kurze Pause …" : "Gleich geht’s los.";
    inhalt = `<p class="ms-takt ms-takt--${sl?.takt || "warten"}">${takt}</p>
      <p class="ms-meine">Noch im Spiel: <b>${drin}</b>${imSpiel ? (raus ? " · du bist raus" : " · du auch") : ""}</p>
      ${sl?.takt === "greifen" ? `<p class="ms-regel">${sl.schlitten.filter((q) => q.p).length} von ${sl.schlitten.length} Schlitten besetzt</p>` : ""}`;
  } else if (ms.phase === "ende" && ms.ergebnis) {
    const meinPlatz = ms.ergebnis.rang.findIndex((r) => r.p === app.ich);
    inhalt = `${meinPlatz >= 5 ? `<p class="ms-meine">Du: Platz <b>${meinPlatz + 1}</b> von ${ms.teilnehmer.length}</p>` : ""}<ol class="ms-rang">${ms.ergebnis.rang.slice(0, 5).map((r, i) => { const p = app.person(r.p); return p ? `<li class="${r.p === app.ich ? "ist-ich" : ""}"><span class="mono">${i + 1}</span>${avatarHtml(p)}<span>${esc(p.name)}</span><b>${ms.art === "geschenke" ? r.n : ""}</b></li>` : ""; }).join("")}</ol>
      ${ms.ergebnis.teams?.some((t) => t.bonus) ? `<p class="mono">Team-Bonus</p><ol class="ms-teams">${ms.ergebnis.teams.filter((t) => t.bonus).map((t) => { const tm = st.teams?.find((x) => x.id === t.team); return tm ? `<li style="--team:${TEAMFARBEN[tm.farbe].hex}"><span>${esc(tm.name)}</span><b>+${t.bonus}</b></li>` : ""; }).join("")}</ol>` : ""}`;
  } else if (ms.art === "geschenke") {
    const rang = Object.entries(ms.punkte || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const meine = ms.punkte?.[app.ich] || 0;
    inhalt = `<p class="ms-regel">Sammle Geschenke ein. Wer geschubst wird, verliert eins.</p>${app.ich ? `<p class="ms-meine">Du: <b>${meine}</b></p>` : ""}
      <ol class="ms-rang">${rang.map(([pid, n], i) => { const p = app.person(pid); return p ? `<li class="${pid === app.ich ? "ist-ich" : ""}"><span class="mono">${i + 1}</span><span>${esc(p.name)}</span><b>${n}</b></li>` : ""; }).join("")}</ol>`;
  } else {
    const drauf = ms.teilnehmer.filter((p) => !ms.raus.includes(p)).length;
    const ichDrin = ms.teilnehmer.includes(app.ich) && !ms.raus.includes(app.ich);
    inhalt = `<p class="ms-regel">Bleib auf der Eisscholle. Sie schmilzt. Schubs die anderen runter.</p><p class="ms-meine">Noch auf dem Eis: <b>${drauf}</b>${ms.teilnehmer.includes(app.ich) ? (ichDrin ? " · du auch" : " · du bist raus") : ""}</p>`;
  }
  const key = JSON.stringify([ms.id, ms.phase, ms.punkte, ms.raus, ms.ergebnis ? 1 : 0, st.teams?.length, sl?.takt, sl?.runde, sl?.schlitten?.map((q) => q.p)]);
  if (box.__key === key) return;
  box.__key = key;
  box.hidden = false;
  box.innerHTML = `<div class="ms-kopf"><span class="mono">Minispiel</span><b>${titel}</b><span class="ms-uhr mono" data-msuhr>${rest}</span></div>${inhalt}`;
}

// ── Effekte ────────────────────────────────────────────────
function folge(ziel) {
  if (!app.folgen && !BEAMER) {
    neuAuf(ziel);
    return;
  }
  if (ziel === "team" && !app.stand?.teams?.some((t) => t.mitglieder.includes(app.ich))) ziel = "buehne";
  if (BEAMER && ziel === "team") ziel = "buehne";
  if (app.flugLaeuft) return;
  zeige(ziel);
}

function effekt(m) {
  app.buehne.fx(m);
  app.welt.fx(m);
  switch (m.art) {
    case "folgen": folge(m.ziel); if (!m.leise) spiele("wusch"); break;
    case "kapitel": spiele("glocke"); folge(m.ziel || "buehne"); break;
    case "stempel": spiele("stempel"); setTimeout(() => spiele(m.wert), 120); break;
    case "buzz": spiele("buzz"); if (m.p === app.ich) app.vibrieren(80); break;
    case "karte": spiele("wusch"); break;
    case "loesung": spiele("tusch"); break;
    case "jubel": spiele("jubel"); if (app.ansicht === "buehne") konfetti(undefined, m.p === app.ich ? 200 : 90); break;
    case "aufdecken": spiele(m.stufe === 0 ? "klick" : m.stufe === 1 ? "stempel" : "trommel"); break;
    case "stifte": spiele("stifte"); break;
    case "platsch": {
      const nass = app.welt.platsch(m.p);
      if (m.p === app.ich) meldung(nass ? "Platsch! Du bist ins Wasser gefallen und untergegangen – du bist raus." : "Zu spät – du warst bei „Los“ nicht auf der Scholle.", 4500);
      break;
    }
    case "spielEnde": spiele("jubel"); melodie(false); break;
    case "bereit": spiele("tusch"); break;
    case "schlittenStopp": melodie(false); break;
    case "bsLos": spiele("los"); break;
    case "bsTipp": spiele("piep"); break;
    case "raum": case "hauptraum": break; // Hinweis kommt über den Stand (rufPruefen)
    case "gwProst": meldung(GW_PROST[Math.min(GW_PROST.length, m.n || 1) - 1], 2600); break;
    case "gw": gwRuf(m); break;
    case "ei": {
      const t = app.stand?.teams?.find((x) => x.id === m.team);
      const meins = t?.mitglieder.includes(app.ich);
      spiele(meins ? "jubel" : "tusch");
      meldung(meins ? `Geheimnis gefunden! Ihr seid alle zusammen zur Hütte gelaufen – +1 Punkt für ${t?.name || "euer Team"}.`
        : `${m.name || "Ein Team"} hat das Geheimnis der Hütte gefunden – +1 Punkt!`, 6000);
      if (meins) { konfetti(undefined, 160); app.vibrieren?.([60, 40, 120]); }
      break;
    }
    case "spielLink": spiele("glocke"); app.neuAuf?.("buehne"); meldung("Neuer Spiel-Link – auf der Bühne anklicken.", 5000); break;
    case "weltreise": {
      spiele("tusch");
      const t = app.stand?.teams?.find((x) => x.id === m.team);
      const meins = t?.mitglieder.includes(app.ich);
      if (m.p === app.ich) { app.vibrieren(120); meldung(`Du warst am nächsten dran! +${m.n} für ${t?.name || "dein Team"}`, 5000); }
      else if (meins) meldung(`${app.person(m.p)?.name || "Jemand"} holt +${m.n} für euer Team!`, 4000);
      if (app.ansicht === "buehne" && meins) konfetti(undefined, 120);
      app.neuAuf?.("buehne");
      break;
    }
  }
}

app.fliegeZumTeam = () => {
  app.flugGemacht = true;
  app.flugLaeuft = true;
  zeige("dorf");
  setTimeout(() => app.welt.fliegeZuHuette(() => {
    app.flugLaeuft = false;
    const t = app.stand?.teams?.find((x) => x.mitglieder.includes(app.ich));
    if (t) meldung(`Willkommen bei ${t.name}!`);
    setTimeout(() => zeige("team"), 1200);
  }), 350);
};

app.stimme = (i) => {
  app.meineStimme = i;
  speicher("wf-stimme", String(i));
  app.netz.sende({ t: "um", i });
  spiele("klick");
};
app.buzz = () => { app.netz.sende({ t: "bz" }); spiele("buzz"); };

// ── Black Stories: Bewertung mit Daumen ─────────────────────
app.bewertungVon = (runde) => { try { return Number(sessionStorage.getItem("wf-bw-" + runde)) || 0; } catch { return app.bewertungen?.[runde] || 0; } };
app.bewerten = (runde, n) => {
  (app.bewertungen ||= {})[runde] = n;
  try { sessionStorage.setItem("wf-bw-" + runde, String(n)); } catch {}
  app.netz.sende({ t: "bw", r: n });
  spiele(n >= 4 ? "ja" : n <= 2 ? "nein" : "egal");
  app.buehne.update(app.stand);
  const box = $("[data-bwbox]");
  if (box) {
    box.querySelector(".bw__karte").innerHTML = `<p class="bw__danke">Danke!</p><p class="mono">${esc(DAUMEN_TEXT[n - 1])} – du kannst es auf der Bühne noch ändern.</p>`;
    setTimeout(() => { box.classList.add("ruf--weg"); setTimeout(() => box.remove(), 250); }, 1100);
  }
};

function bewertungPruefen(st) {
  if (BEAMER || VORSCHAU || !st.karten) return;
  const kt = st.karten;
  const r = kt.runden.find((x) => x.id === kt.aktiv);
  const offen = $("[data-bwbox]");
  const ichTeam = st.teams?.find((x) => x.mitglieder.includes(app.ich))?.id;
  const zeigen = r && r.phase === "bewertung" && app.ich && ichTeam !== r.team && !app.bewertungVon(r.id) && !app.bwWeg?.[r.id];
  if (!zeigen) { if (offen && !offen.querySelector(".bw__danke")) offen.remove(); return; }
  if (offen?.dataset.bwbox === r.id) return;
  offen?.remove();
  const t = st.teams?.find((x) => x.id === r.team);
  const box = document.createElement("div");
  box.className = "ruf bw";
  box.dataset.bwbox = r.id;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "Bewertung");
  if (t) box.style.setProperty("--ruf", TEAMFARBEN[t.farbe % TEAMFARBEN.length].hex);
  box.innerHTML = `<div class="ruf__karte bw__karte">
      <p class="mono ruf__kopf">Black Stories · ${r.geloest ? "gelöst" : "nicht gelöst"}</p>
      <h2 class="ruf__titel bw__titel">Wie gut hat ${esc(t?.name || "das Team")} gerätselt?</h2>
      ${daumenHtml(0)}
      <button class="knopf knopf--leise ruf__zu" data-bw-zu>Nicht bewerten</button>
    </div>`;
  box.querySelectorAll("[data-bw]").forEach((b) => b.addEventListener("click", () => app.bewerten(r.id, Number(b.dataset.bw))));
  box.querySelector("[data-bw-zu]").addEventListener("click", () => { (app.bwWeg ||= {})[r.id] = true; box.remove(); });
  document.body.appendChild(box);
  spiele("glocke");
}

// ── Musik synchron ─────────────────────────────────────────
function musikAus() {
  clearTimeout(app.musikTimer);
  if (app.audio) { app.audio.pause(); app.audio = null; }
  spotify.stopp();
  app.musikJetzt = null;
  $("[data-tonsperre]").hidden = true;
}

function musik(m) {
  musikAus();
  if (m.aktion === "stop") { app.buehne.update(app.stand); return; }
  const fertig = () => { if (app.musikJetzt?.frage === m.frage) { app.musikJetzt = null; app.buehne.update(app.stand); } };
  app.musikJetzt = { k: m.k, frage: m.frage, nr: m.nr || 0, von: m.von || 0, quelle: m.spotify ? "spotify" : "mp3", start: m.start, dauer: m.dauer || 0 };
  app.team?.schnipselAus?.();
  app.buehne.update(app.stand);
  if (m.spotify) {
    if (stumm) { meldung("Dein Ton ist aus – die Musik läuft gerade bei den anderen."); return; }
    spotify.spiele(m.spotify, {
      start: m.start, ab: m.ab || 0, dauer: m.dauer || 0, jetzt: () => app.netz.jetzt(), ende: fertig,
      blockiert: () => { if (app.musikJetzt?.frage === m.frage) { app.musikSperre = "spotify"; $("[data-tonsperre]").hidden = false; } },
    });
    return;
  }
  const a = new Audio(m.url);
  a.preload = "auto";
  a.muted = stumm;
  app.audio = a;
  app.musikSperre = "mp3";
  const ab = m.ab || 0;
  // schon vorher an die Startstelle springen, damit dort gepuffert wird
  if (ab > 0) a.addEventListener("loadedmetadata", () => { if (a.paused && a.currentTime < ab) a.currentTime = ab; }, { once: true });
  const los = () => {
    if (app.audio !== a) return;
    const spaet = Math.max(0, (app.netz.jetzt() - m.start) / 1000);
    const ziel = ab + spaet;
    const setze = () => { if (ziel > 0.15 && (!Number.isFinite(a.duration) || ziel < a.duration)) a.currentTime = ziel; };
    if (a.readyState >= 1) setze(); else a.addEventListener("loadedmetadata", setze, { once: true });
    a.volume = 1;
    a.play().then(() => { $("[data-tonsperre]").hidden = true; }).catch(() => { $("[data-tonsperre]").hidden = false; });
    if (m.dauer > 0) {
      const rest = (m.dauer - spaet) * 1000;
      // sanft ausblenden in der letzten Sekunde
      app.musikTimer = setTimeout(() => {
        if (app.audio !== a) return;
        const t0 = performance.now();
        const blende = () => {
          if (app.audio !== a) return;
          const x = (performance.now() - t0) / 900;
          if (x >= 1) { a.pause(); fertig(); return; }
          a.volume = Math.max(0, 1 - x);
          requestAnimationFrame(blende);
        };
        blende();
      }, Math.max(0, rest - 900));
    }
  };
  const warte = m.start - app.netz.jetzt();
  if (warte > 0) setTimeout(los, warte); else los();
  a.addEventListener("ended", () => { if (app.audio === a) fertig(); });
}

app.hoerprobe = (url) => {
  musikAus();
  const a = new Audio(url);
  a.muted = stumm;
  app.audio = a;
  a.play().catch(() => meldung("Der Browser hat den Ton blockiert."));
};

// ── Ich: Avatar ────────────────────────────────────────────
function baueIch(root) {
  root.innerHTML = `
    <div class="ich">
      <div class="ich__vorschau">
        <canvas width="${SPRITE.b * 12}" height="${SPRITE.h * 12}" data-ichcanvas></canvas>
        <p class="ich__name" data-ichname></p>
        <p class="mono" data-ichteam></p>
      </div>
      <div class="ich__wahl">
        <p class="mono">So siehst du im Dorf aus</p>
        <h1 class="ich__titel">Dein Avatar.</h1>
        <fieldset class="ich__gruppe"><legend class="mono">Farbe</legend><div class="ich__farben" data-farben>
          ${AVATARFARBEN.map((f) => `<button type="button" class="ich__farbe" data-farbe="${f}" style="--f:${AVATARPALETTE[f]}" aria-label="Farbe ${f}"></button>`).join("")}
        </div></fieldset>
        <fieldset class="ich__gruppe"><legend class="mono">Auf dem Kopf (und drumherum)</legend><div class="ich__extras" data-extras>
          ${EXTRAS.map((x) => `<button type="button" class="ich__extra" data-extra="${x.id}"><canvas width="${SPRITE.b * 4}" height="${SPRITE.h * 4}" data-extracanvas="${x.id}"></canvas><span>${esc(x.name)}</span></button>`).join("")}
        </div></fieldset>
        <div class="ich__los"><button class="knopf knopf--rot knopf--gross" data-insdorf>Ab ins Dorf</button></div>
        <details class="ich__hilfe"><summary class="mono">So funktioniert der Abend</summary>
          <ul>
            <li><b>Bühne</b> – hier passiert das Programm. Mit „Live folgen“ springst du automatisch hin.</li>
            <li><b>Dorf</b> – laufen mit WASD oder Pfeilen, Leertaste schubst, E benutzt Dinge, 1–4 sind Emotes. Am Handy: tippen, wohin du willst.</li>
            <li><b>Team</b> – nach der Auslosung: euer Teams-Raum, eure Flagge und der gemeinsame Antwortbogen.</li>
            <li><b>Leinwand</b> – alle malen zusammen. Ein Pixel, dann kurz warten.</li>
          </ul>
        </details>
        <section class="ich__karten" data-ichkarten hidden></section>
        <p class="ich__abmelden"><button class="knopf knopf--leise" data-abmelden>Abmelden</button></p>
      </div>
    </div>`;
  app.ichRoot = root;
  root.querySelectorAll("[data-farbe]").forEach((b) => b.addEventListener("click", () => avatarSetzen({ farbe: Number(b.dataset.farbe) })));
  root.querySelectorAll("[data-extra]").forEach((b) => b.addEventListener("click", () => avatarSetzen({ extra: b.dataset.extra })));
  root.querySelector("[data-insdorf]").addEventListener("click", () => { speicher("wf-avatar", "1"); app.neuerGast = false; zeige("dorf"); });
  root.querySelector("[data-abmelden]").addEventListener("click", async () => {
    const a = await frage({ titel: "Abmelden?", text: "Du kannst dich jederzeit wieder mit deinem Namen anmelden.", knoepfe: [{ text: "Abbrechen", wert: false }, { text: "Abmelden", wert: true, klasse: "knopf--tinte" }] });
    if (!a.wert) return;
    speicher("wf-token", null);
    app.netz?.schliessen();
    app.stand = null;
    zeigeEinlass();
  });
  let frame = 0;
  setInterval(() => {
    if (app.ansicht !== "ich") return;
    frame = (frame + 1) % 8;
    zeichneIch(frame < 4 ? frame : 0);
  }, 160);
}

function avatarSetzen(neu) {
  const p = app.ichPerson();
  if (!p) return;
  Object.assign(p, neu);
  app.netz.sende({ t: "av", farbe: p.farbe, extra: p.extra });
  speicher("wf-avatar", "1");
  spiele("klick");
  ichAktualisieren();
}

function zeichneIch(frame = 0) {
  const p = app.ichPerson();
  const c = app.ichRoot?.querySelector("[data-ichcanvas]");
  if (!p || !c) return;
  const g = c.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, c.width, c.height);
  g.drawImage(avatarSprite(p.farbe, p.extra, frame, true), 0, 0, c.width, c.height);
}

function ichAktualisieren() {
  const p = app.ichPerson();
  const root = app.ichRoot;
  if (!p || !root) return;
  root.querySelector("[data-ichname]").textContent = p.name;
  const t = app.stand?.teams?.find((x) => x.mitglieder.includes(app.ich));
  root.querySelector("[data-ichteam]").textContent = t ? `Team ${t.name}` : "Noch ohne Team";
  // Farben, die schon jemand anderes hat, sind gesperrt (jede Person möglichst eine eigene)
  const belegt = new Map((app.stand?.leute || []).filter((x) => !x.bot && x.id !== p.id).map((x) => [x.farbe, x.name]));
  root.querySelectorAll("[data-farbe]").forEach((b) => {
    const f = Number(b.dataset.farbe);
    b.setAttribute("aria-pressed", String(f === p.farbe));
    const wer = belegt.get(f);
    b.disabled = !!wer && f !== p.farbe;
    b.title = b.disabled ? `Schon vergeben an ${wer}` : "";
  });
  root.querySelectorAll("[data-extra]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.extra === p.extra)));
  root.querySelectorAll("[data-extracanvas]").forEach((c) => {
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(avatarSprite(p.farbe, c.dataset.extracanvas, 0, true), 0, 0, c.width, c.height);
  });
  zeichneIch(0);
  ichKarten(root);
}

// Black Stories: eigener QR-Code zum Hochladen der Karten vom Handy
function ichKarten(root) {
  const box = root.querySelector("[data-ichkarten]");
  const st = app.stand;
  const k = st?.programm?.find((x) => x.art === "stories");
  const an = !!(k && st.karten && st.karten.modus !== "digital" && app.karteToken);
  box.hidden = !an;
  if (!an) return;
  const meine = st.karten.liste.filter((c) => c.p === app.ich).length;
  const key = app.karteToken + ":" + meine;
  if (box.__key === key) return;
  box.__key = key;
  box.innerHTML = `<div class="ich__qr">${qrSvg(`${location.origin}/karte#${app.karteToken}`, { rand: 2 })}</div>
    <div class="ich__kartentext">
      <p class="mono">Black Stories · deine Karten</p>
      <h2>Kennst du das Spiel?</h2>
      <p>Dann scanne den Code mit dem Handy und fotografiere bis zu 3 Karten – <b>nur die Vorderseite</b>. Du liest sie später vor, ein anderes Team rät.</p>
      <p class="mono">${meine ? `Du hast ${meine} von 3 geschickt.` : "Noch keine geschickt."} Der Code gehört nur dir.</p>
    </div>`;
}

start();
