// Einstieg für Gäste: Eintrittskarte, Avatar, Ansichten (Bühne, Dorf, Team, Leinwand, Ich).
import { AVATARFARBEN, EXTRAS, PALETTE, TEAMFARBEN } from "./gemeinsam.js";
import { $, $$, esc, meldung, speicher, dauerText, datumText, zweistellig, frage, konfetti } from "./ui.js";
import { Netz, api } from "./netz.js";
import { spiele, entsperren, stumm, setzeStumm } from "./ton.js";
import { avatarSprite, avatarHtml, SPRITE, flaggeHtml } from "./sprites.js";
import { Welt } from "./welt.js";
import { Leinwand } from "./leinwand.js";
import { Buehne } from "./buehne.js";
import { Team } from "./team.js";

const params = new URLSearchParams(location.search);
const BEAMER = params.has("beamer");
const VORSCHAU = params.has("vorschau");
const ANSICHTEN = ["buehne", "dorf", "team", "leinwand", "ich"];
const NAMEN = { buehne: "Bühne", dorf: "Dorf", team: "Team", leinwand: "Leinwand", ich: "Ich" };

const app = {
  netz: null, stand: null, ich: null, leuteMap: new Map(), nrMap: new Map(),
  ansicht: null, folgen: speicher("wf-folgen") !== "0", meineStimme: null, musikJetzt: null,
  person(id) { return this.leuteMap.get(id) || null; },
  personNr(nr) { return this.nrMap.get(nr) || null; },
  ichPerson() { return this.leuteMap.get(this.ich) || null; },
  meldung,
  vibrieren(ms) { try { navigator.vibrate?.(ms); } catch {} },
};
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
    </div>`;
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
    starteApp(r.token, { neu: !speicher("wf-avatar") });
  } catch (e) {
    meldung(e.message || "Das hat nicht geklappt.");
  }
}

// ── App ───────────────────────────────────────────────────
function starteApp(token, { neu = false } = {}) {
  $("#einlass").hidden = true;
  $("#app").hidden = false;
  if (!app.gebaut) baueApp();
  app.netz?.schliessen();
  app.netz = new Netz(BEAMER ? { rolle: "zuschauer" } : { token });
  verbindeEreignisse(app.netz);
  app.netz.verbinde();
  app.ersteAnsicht = neu ? "ich" : null;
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
  });
  $("[data-tonfrei]").addEventListener("click", () => {
    entsperren();
    $("[data-tonsperre]").hidden = true;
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
  if (hash && !BEAMER) history.replaceState(null, "", "#" + ansicht);
}
app.zeige = zeige;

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
  n.on("stand", (m) => standNeu(m));
  n.on("pos", (m) => app.welt.setzePositionen(m.l));
  n.on("m", (m) => app.welt.bewegung(m));
  n.on("s", (m) => app.welt.schubs(m));
  n.on("e", (m) => app.welt.emoteZeigen(m));
  n.on("weg", (m) => app.welt.weg(m.p));
  n.on("tp", (m) => app.welt.teleport(m.l));
  n.on("g+", (m) => app.welt.geschenkNeu(m.g));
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
  n.on("musik", (m) => musik(m));
  n.on("fx", (m) => effekt(m));
  n.on("info", (m) => meldung(m.text));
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
  // eigene Umfrage-Stimme merken
  if (app.meineStimme === null) { const s = speicher("wf-stimme"); if (s !== null && s !== undefined) app.meineStimme = Number(s); }
  if (m.minispiel?.geschenke && (!alt?.minispiel || alt.minispiel.id !== m.minispiel.id || erster)) {
    app.welt.geschenke.clear();
    for (const g of m.minispiel.geschenke) app.welt.geschenkNeu(g);
  }
  if (!m.minispiel || m.minispiel.phase === "ende") app.welt.geschenke.clear();
  kopfAktualisieren(m);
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
    if (app.neuerGast) meldung("Willkommen! Such dir Farbe und Mütze aus.");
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
}

// ── Minispiel-Anzeige im Dorf ───────────────────────────────
function spielAnzeige(nurZeit = false) {
  const box = app.welt.hud?.spiel;
  const st = app.stand;
  if (!box || !st) return;
  const ms = st.minispiel;
  if (!ms) { box.hidden = true; box.__key = ""; return; }
  const jetzt = app.netz.jetzt();
  const titel = ms.art === "geschenke" ? "Geschenkejagd" : "Eisscholle";
  const rest = ms.phase === "laeuft" ? dauerText(ms.ende - jetzt) : ms.phase === "countdown" ? "gleich" : "vorbei";
  if (nurZeit) { const u = box.querySelector("[data-msuhr]"); if (u && u.textContent !== rest) u.textContent = rest; if (box.__key) return; }
  let inhalt = "";
  if (ms.phase === "ende" && ms.ergebnis) {
    inhalt = `<ol class="ms-rang">${ms.ergebnis.rang.slice(0, 5).map((r, i) => { const p = app.person(r.p); return p ? `<li class="${r.p === app.ich ? "ist-ich" : ""}"><span class="mono">${i + 1}</span>${avatarHtml(p)}<span>${esc(p.name)}</span><b>${ms.art === "geschenke" ? r.n : ""}</b></li>` : ""; }).join("")}</ol>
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
  const key = JSON.stringify([ms.id, ms.phase, ms.punkte, ms.raus, ms.ergebnis ? 1 : 0, st.teams?.length]);
  if (box.__key === key) return;
  box.__key = key;
  box.hidden = false;
  box.innerHTML = `<div class="ms-kopf"><span class="mono">Minispiel</span><b>${titel}</b><span class="ms-uhr mono" data-msuhr>${rest}</span></div>${inhalt}`;
}

// ── Effekte ────────────────────────────────────────────────
function folge(ziel) {
  if (!app.folgen && !BEAMER) {
    if (ziel !== app.ansicht) { const p = $(`[data-reiterpunkt="${ziel}"]`); if (p) p.hidden = false; }
    return;
  }
  if (ziel === "team" && !app.stand?.teams?.some((t) => t.mitglieder.includes(app.ich))) ziel = "buehne";
  if (BEAMER && ziel === "team") ziel = "buehne";
  if (app.flugLaeuft) return;
  zeige(ziel);
}

function effekt(m) {
  app.buehne.fx(m);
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
    case "platsch": app.welt.platsch(m.p); if (m.p === app.ich) meldung("Platsch! Du bist im Wasser gelandet."); break;
    case "spielEnde": spiele("jubel"); break;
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

// ── Musik synchron ─────────────────────────────────────────
function musik(m) {
  if (m.aktion === "stop") {
    app.audio?.pause();
    app.musikJetzt = null;
    app.buehne.update(app.stand);
    return;
  }
  app.audio?.pause();
  const a = new Audio(m.url);
  a.preload = "auto";
  a.muted = stumm;
  app.audio = a;
  app.musikJetzt = { k: m.k, frage: m.frage };
  const los = () => {
    const spaet = (app.netz.jetzt() - m.start) / 1000;
    if (spaet > 0.15 && Number.isFinite(a.duration) && spaet < a.duration) a.currentTime = spaet;
    a.play().then(() => { $("[data-tonsperre]").hidden = true; }).catch(() => { $("[data-tonsperre]").hidden = false; });
  };
  const warte = m.start - app.netz.jetzt();
  if (warte > 0) setTimeout(los, warte); else los();
  a.addEventListener("ended", () => { if (app.audio === a) { app.musikJetzt = null; app.buehne.update(app.stand); } });
  app.buehne.update(app.stand);
}

app.hoerprobe = (url) => {
  app.audio?.pause();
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
          ${AVATARFARBEN.map((f) => `<button type="button" class="ich__farbe" data-farbe="${f}" style="--f:${PALETTE[f]}" aria-label="Farbe ${f}"></button>`).join("")}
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
  root.querySelectorAll("[data-farbe]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.farbe) === p.farbe)));
  root.querySelectorAll("[data-extra]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.extra === p.extra)));
  root.querySelectorAll("[data-extracanvas]").forEach((c) => {
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(avatarSprite(p.farbe, c.dataset.extracanvas, 0, true), 0, 0, c.width, c.height);
  });
  zeichneIch(0);
}

start();
