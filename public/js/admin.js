// Regiepult: steuert den ganzen Abend. Zugang nur mit Passwort (Cloudflare-Geheimnis ADMIN_PASSWORT).
import { $, $$, esc, zweistellig, dauerText, datumText, setzeBloecke, meldung, frage } from "./ui.js";
import { Netz } from "./netz.js";
import { TEAMFARBEN, TEAMNAMEN, PALETTE, LEINWAND, KAPITELARTEN, BS, bsAuswertung, GW_AUFGABEN } from "./gemeinsam.js";
import { avatarHtml, flaggeHtml } from "./sprites.js";
import { Redaktion } from "./admin-redaktion.js";

// ───────────────────────── Zustand ─────────────────────────
const sitzung = (k, v) => {
  try {
    if (v === undefined) return sessionStorage.getItem(k);
    if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
  } catch { return null; }
  return v;
};
const merk = (k, v) => {
  try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; }
  return v;
};

const TABS = [
  ["abend", "Abend"], ["gaeste", "Gäste"], ["punkte", "Punkte"],
  ["spiele", "Spiele & Leinwand"], ["redaktion", "Redaktion"], ["system", "System & Test"],
];
const PHASEN = [
  ["zu", "Zu", "Noch nicht gestartet"],
  ["fragen", "Fragen offen", "Teams tippen ihre Antworten"],
  ["gesperrt", "Stifte weg", "Antwortbögen gesperrt – jetzt bewerten"],
  ["aufloesung", "Auflösung", "Schritt für Schritt aufdecken"],
  ["fertig", "Fertig", "Runde abgeschlossen"],
];
const STUFEN = ["Frage", "Antwort", "Team-Antworten"];
const FINALE = [
  [0, "Aus", "Bühne zeigt den Programmpunkt"],
  [1, "Platz 3", "Das Podium erscheint, Platz 3 wird aufgedeckt"],
  [2, "Platz 2", "Platz 2 wird aufgedeckt"],
  [3, "Sieger", "Platz 1 – mit Fanfare und Konfetti"],
  [4, "Auszeichnungen", "Detektiv*in, Abrissbirne, Pixel-Picasso …"],
  [5, "Gruppenbild", "Alle Avatare zum Abschluss"],
];

const R = {
  netz: null,
  pw: sitzung("rg-pw") || "",
  inhalt: null,
  a: null,
  s: null,
  leute: new Map(),
  tab: TABS.some(([t]) => t === merk("rg-tab")) ? merk("rg-tab") : "abend",
  wahl: merk("rg-wahl") || null,
  entwurf: null,
  los: { nurOnline: true, bots: true, anzahl: null },
  log: [],
  online: null,
  lw: new Uint8Array(LEINWAND.b * LEINWAND.h),
  gebaut: false,
};
window.regie = R;

const jetzt = () => (R.netz ? R.netz.jetzt() : Date.now());
const X = (o) => `data-x="${esc(JSON.stringify(o))}"`;
const person = (id) => R.leute.get(id);
const nameVon = (id) => person(id)?.name || "Unbekannt";
const kapitel = (id) => R.inhalt?.programm.find((k) => k.id === id) || null;
const farbe = (t) => TEAMFARBEN[(t?.farbe ?? 0) % TEAMFARBEN.length];
const nr2 = (n) => zweistellig(n);
const pkt = (n) => {
  if (n == null || n === "") return "–";
  const ganz = Math.trunc(n), rest = Math.abs(n - ganz);
  if (Math.abs(rest - 0.5) < 1e-9) return `${ganz === 0 ? (n < 0 ? "−" : "") : ganz}½`;
  return String(Math.round(n * 100) / 100).replace(".", ",").replace("-", "−");
};
const uhrzeit = (t) => { const d = new Date(t); return `${nr2(d.getHours())}:${nr2(d.getMinutes())}:${nr2(d.getSeconds())}`; };
const quizStand = (id) => R.s?.quiz?.[id] || { phase: "zu", frage: 0, stufe: 0, ende: null };
const storyStand = (id) => R.s?.stories?.[id] || { i: 0, karte: false, loesung: false, fragen: 0, tipps: 0, geloest: {} };
const teams = () => R.s?.teams || [];
const teamVon = (pid) => teams().find((t) => t.mitglieder.includes(pid)) || null;

function aktion(o) {
  if (!R.netz) return;
  if (o.a === "musik" && o.aktion === "stop" && R.liederLauf) { R.liederLauf = null; R.liederStand = null; planeRender(); }
  R.netz.sende({ t: "a", ...o });
}

// ───────────────────────── Anmeldung & Verbindung ─────────────────────────
function start() {
  $("[data-login]").addEventListener("submit", (e) => {
    e.preventDefault();
    R.pw = $("#pw").value;
    sitzung("rg-pw", R.pw);
    $("[data-login-fehler]").hidden = true;
    if (R.netz?.verbunden) R.netz.sende({ t: "login", pw: R.pw });
    else verbinde();
  });
  if (R.pw) verbinde(); else zeigeTuer();
}

function zeigeTuer(fehler) {
  $("#tuer").hidden = false;
  $("#pult").hidden = true;
  const f = $("[data-login-fehler]");
  f.hidden = !fehler;
  f.textContent = fehler || "";
  setTimeout(() => $("#pw").focus(), 50);
}

function verbinde() {
  if (R.netz) { R.netz.pruefen(); return; }
  const n = new Netz({ rolle: "admin" });
  R.netz = n;
  n.on("login?", () => { if (R.pw) n.sende({ t: "login", pw: R.pw }); else zeigeTuer(); });
  n.on("fehler", (m) => {
    if (m.login) { R.pw = ""; sitzung("rg-pw", null); zeigeTuer(m.text); return; }
    meldung("Fehler: " + m.text, 5000);
  });
  n.on("info", (m) => meldung(m.text));
  n.on("inhalt", (m) => { R.inhalt = m.inhalt; R.redaktion?.setzeInhalt(m.inhalt); planeRender(); });
  n.on("admin", (m) => {
    R.a = m;
    R.s = m.s;
    const vorher = R.online;
    R.leute = new Map(m.leute.map((p) => [p.id, p]));
    const jetztOnline = new Set(m.leute.filter((p) => p.online && !p.bot).map((p) => p.id));
    if (vorher) {
      for (const id of jetztOnline) if (!vorher.has(id)) protokoll(`${nameVon(id)} ist da`, "da");
      for (const id of vorher) if (!jetztOnline.has(id) && R.leute.has(id)) protokoll(`${nameVon(id)} ist weg`, "weg");
    }
    R.online = jetztOnline;
    const draussen = new Set((m.draussen || []).map((p) => p.id));
    if (R.draussenVorher) for (const p of m.draussen || []) if (!R.draussenVorher.has(p.id)) protokoll(`${p.name} klopft an`, "da");
    R.draussenVorher = draussen;
    // Wird ein anderer Programmpunkt live (z. B. über „Weiter“), springt die Steuerung mit – samt Kopf mit allen Knöpfen.
    if (R.letztesAktiv !== undefined && m.s.aktiv && m.s.aktiv !== R.letztesAktiv && R.wahl !== m.s.aktiv) {
      R.wahl = m.s.aktiv; merk("rg-wahl", m.s.aktiv); R.nachOben = true;
    }
    R.letztesAktiv = m.s.aktiv || null;
    if (!R.gebaut) baue();
    planeRender();
  });
  n.on("an", (m) => {
    if (!R.s) return;
    ((R.s.antworten[m.k] ||= {})[m.team] ||= {})[m.f] = { v: m.v, p: m.p, t: jetzt() };
    // Nur melden, wenn ein Team seinen Bogen komplett ausgefüllt hat – sonst läuft das Protokoll voll.
    const k = kapitel(m.k);
    const bogen = R.s.antworten[m.k][m.team];
    const voll = k?.fragen?.length && k.fragen.every((f) => String(bogen[f.id]?.v || "").trim());
    const schluessel = `${m.k}:${m.team}`;
    R.fertig ||= new Set();
    if (voll && !R.fertig.has(schluessel)) {
      R.fertig.add(schluessel);
      const t = teams().find((x) => x.id === m.team);
      protokoll(`${t?.name || "Team"}: ${k.titel || "Runde"} komplett beantwortet (${k.fragen.length} Fragen)`, "antwort");
    }
    planeRender();
  });
  n.on("fx", (m) => {
    if (m.art === "buzz") protokoll(`Idee! ${nameVon(m.p)} meldet sich`, "buzz");
    if (m.art === "jubel") protokoll(m.bs ? "Black Story gelöst" : `Gelöst von ${nameVon(m.p)}`, "jubel");
    if (m.art === "platsch") protokoll(`${nameVon(m.p)} ist ins Wasser gefallen`, "spiel");
    if (m.art === "spielEnde") protokoll("Minispiel ausgewertet", "spiel");
    if (m.art === "stifte") protokoll("Stifte weg – Antwortbögen gesperrt", "quiz");
  });
  n.on("lw", (m) => { R.lw = ausB64(m.d, LEINWAND.b * LEINWAND.h); malLeinwand(); });
  n.on("px", (m) => { R.lw[m.i] = m.c; malPixel(m.i); });
  n.on("verbunden", () => netzAnzeige(true));
  n.on("getrennt", () => netzAnzeige(false));
  addEventListener("visibilitychange", () => { if (!document.hidden) n.pruefen(); });
  addEventListener("online", () => n.pruefen());
  n.verbinde();
}

function ausB64(s, n) {
  const bin = atob(s || "");
  const u = new Uint8Array(n);
  for (let i = 0; i < Math.min(n, bin.length); i++) u[i] = bin.charCodeAt(i);
  return u;
}

function netzAnzeige(ok) {
  const el = $("[data-netz]");
  if (!el) return;
  el.classList.toggle("is-weg", !ok);
  el.innerHTML = ok ? `<span class="punkt"></span>Verbunden` : `<span class="punkt"></span>Getrennt – verbinde neu …`;
}

function protokoll(text, art = "") {
  R.log.unshift({ t: Date.now(), text, art });
  R.log.length = Math.min(R.log.length, 60);
  planeRender();
}

// ───────────────────────── Grundgerüst ─────────────────────────
function baue() {
  R.gebaut = true;
  $("#tuer").hidden = true;
  const pult = $("#pult");
  pult.hidden = false;
  pult.innerHTML = `
    <header class="rk">
      <div class="rk__marke"><span class="rk__rec" aria-hidden="true"></span><div><p class="rk__titel">Regie</p><p class="mono" data-feier></p></div></div>
      <div class="rk__uhr"><span class="rk__zeit" data-uhr>--:--:--</span><span class="mono" data-rest></span></div>
      <div class="rk__live" data-livezeile></div>
      <div class="rk__rechts">
        <span class="mono rk__zahl" data-zahlen></span>
        <span class="mono rk__netz" data-netz></span>
        <a class="knopf knopf--klein knopf--dunkel" href="/?beamer" target="_blank" rel="noopener" title="Für die Bildschirmfreigabe in Teams">Beamer&nbsp;↗</a>
        <a class="knopf knopf--klein knopf--dunkel" href="/" target="_blank" rel="noopener">Gäste&nbsp;↗</a>
      </div>
    </header>
    <nav class="rt" aria-label="Bereiche">${TABS.map(([t, n], i) => `<button class="rt__knopf" data-tab="${t}"><span class="mono">${i + 1}</span>${esc(n)}</button>`).join("")}<button class="rt__knopf rt__hilfe" data-tu="hilfe" title="Tastenkürzel">?</button></nav>
    <main class="rm" data-main></main>`;
  netzAnzeige(R.netz.verbunden);
  R.redaktion = new Redaktion({ aktion, pw: () => R.pw, inhalt: R.inhalt, geaendert: () => planeRender() });
  pult.addEventListener("click", klick);
  pult.addEventListener("change", aenderung);
  document.addEventListener("keydown", taste);
  addEventListener("beforeunload", (e) => { if (R.redaktion?.dirty) { e.preventDefault(); e.returnValue = ""; } });
  setInterval(tick, 500);
  tick();
}

let geplant = false;
function planeRender() {
  if (geplant || !R.gebaut) return;
  geplant = true;
  requestAnimationFrame(() => { geplant = false; render(); });
}

function render() {
  if (!R.s || !R.inhalt) return;
  for (const b of $$("[data-tab]")) b.setAttribute("aria-current", b.dataset.tab === R.tab ? "page" : "false");
  $("[data-feier]").textContent = `${R.inhalt.titel} · ${datumText(R.inhalt.datum)} · ${R.inhalt.beginn}–${R.inhalt.ende}`;
  kopfLive();
  const main = $("[data-main]");
  main.dataset.bereich = R.tab;
  if (R.tab === "abend") renderAbend(main);
  else if (R.tab === "gaeste") setzeBloecke(main, gaesteBloecke());
  else if (R.tab === "punkte") setzeBloecke(main, punkteBloecke());
  else if (R.tab === "spiele") setzeBloecke(main, spieleBloecke());
  else if (R.tab === "system") setzeBloecke(main, systemBloecke());
  else if (R.tab === "redaktion") {
    setzeBloecke(main, [{ id: "redaktion", klasse: "rd-wurzel", html: "", danach: (el) => R.redaktion.mount(el) }]);
    R.redaktion.update(R);
  }
  if (R.tab === "spiele") malLeinwand();
  tick();
}

function kopfLive() {
  const s = R.s;
  const k = kapitel(s.aktiv);
  const live = $("[data-livezeile]");
  let html = `<span class="mono rk__label">Live</span><span class="rk__kapitel">Noch nichts live – Bühne zeigt „Gleich geht’s los“</span>`;
  if (k) {
    let zusatz = "";
    if (k.art === "quiz") {
      const q = quizStand(k.id);
      zusatz = q.phase === "fragen" && q.ende ? `Fragen offen · <b data-ende="${q.ende}"></b>` : q.phase === "aufloesung" ? `Auflösung · Frage ${q.frage + 1}/${(k.fragen || []).length} · ${STUFEN[q.stufe]}` : PHASEN.find((p) => p[0] === q.phase)?.[1] || "";
    }
    if (k.art === "stories" && (R.s.bsModus || "karten") === "karten") {
      const kt = R.s.karten || {};
      const r = kt.aktiv ? kt.runden.find((x) => x.id === kt.aktiv) : null;
      const tn = r ? teams().find((t) => t.id === r.team)?.name || "Team" : "";
      zusatz = !r ? `${(kt.liste || []).length} Karten · ${(kt.runden || []).filter((x) => x.phase === "bewertung" || x.phase === "fertig").length} Runden gespielt`
        : r.phase === "laeuft" ? `${esc(tn)} rät · <b data-bsrest data-lauf="${r.lauf || 0}" data-start="${r.start || ""}"></b>`
        : `${esc(tn)} · ${PHASE_BS[r.phase] || r.phase}`;
    } else if (k.art === "stories") { const st = storyStand(k.id); const story = k.stories?.[st.i]; zusatz = story ? `${esc(story.titel)} · ${st.fragen} Fragen` : ""; }
    html = `<span class="mono rk__label is-live"><span class="punkt punkt--live"></span>Live</span><span class="rk__kapitel">${esc(k.titel)}${zusatz ? ` <small>${zusatz}</small>` : ""}</span>`;
  }
  const modus = s.buehne?.modus;
  if (modus && modus !== "auslosung") html += `<span class="etikett etikett--gelb">Bühne: ${esc({ stand: "Punktestand", zeitraffer: "Zeitraffer", podium: "Siegerehrung", ablauf: "Ablauf", bsErgebnis: "Black-Stories-Ergebnis" }[modus] || modus)}</span>`;
  if (s.minispiel && s.minispiel.phase !== "ende") html += `<span class="etikett etikett--rot">${s.minispiel.phase === "bereit" ? "Minispiel wartet auf Start" : "Minispiel läuft"}</span>`;
  if (live.__html !== html) { live.innerHTML = html; live.__html = html; }
  const leute = [...R.leute.values()];
  const gaeste = leute.filter((p) => !p.bot);
  const online = gaeste.filter((p) => p.online).length;
  const bots = leute.filter((p) => p.bot).length;
  $("[data-zahlen]").innerHTML = `<b>${online}</b> online · ${gaeste.filter((p) => p.dabei).length} angemeldet${bots ? ` · ${bots} Bots` : ""}`;
}

function tick() {
  const t = jetzt();
  const uhr = $("[data-uhr]");
  if (!uhr) return;
  const d = new Date(t);
  uhr.textContent = `${nr2(d.getHours())}:${nr2(d.getMinutes())}:${nr2(d.getSeconds())}`;
  if (R.inhalt) {
    const heute = `${d.getFullYear()}-${nr2(d.getMonth() + 1)}-${nr2(d.getDate())}`;
    const beginn = new Date(`${heute}T${R.inhalt.beginn || "19:30"}:00`).getTime();
    const ende = new Date(`${heute}T${R.inhalt.ende || "22:00"}:00`).getTime();
    let text = "";
    if (t < beginn) text = `Beginn in ${dauerText(beginn - t)}`;
    else if (t < ende) text = `noch ${dauerText(ende - t)} bis ${R.inhalt.ende}`;
    else text = `${R.inhalt.ende} ist vorbei`;
    if (heute !== R.inhalt.datum) text += " · Probe";
    $("[data-rest]").textContent = text;
  }
  for (const el of $$("[data-ende]")) {
    const rest = Number(el.dataset.ende) - t;
    el.textContent = rest > 0 ? dauerText(rest) : "0:00";
    el.classList.toggle("is-knapp", rest > 0 && rest < 30000);
  }
  for (const el of $$("[data-bsrest]")) {
    const lauf = Number(el.dataset.lauf || 0) + (el.dataset.start ? t - Number(el.dataset.start) : 0);
    const rest = Math.max(0, BS.limit - lauf);
    const s = Math.ceil(rest / 1000);
    el.textContent = `${Math.floor(s / 60)}:${nr2(s % 60)}`;
    el.classList.toggle("is-knapp", rest < 60000);
  }
  for (const el of $$("[data-seit]")) {
    const s = Math.max(0, Math.round((t - Number(el.dataset.seit)) / 1000));
    el.textContent = s < 60 ? `vor ${s} s` : `vor ${Math.floor(s / 60)} min`;
  }
}

// ───────────────────────── Ereignisse ─────────────────────────
async function klick(e) {
  const tab = e.target.closest("button[data-tab]");
  if (tab) { wechsleTab(tab.dataset.tab); return; }
  const x = e.target.closest("[data-x]");
  if (x && !x.disabled) {
    const o = JSON.parse(x.dataset.x);
    if (x.dataset.ok) {
      const r = await frage({ titel: x.dataset.ok, text: x.dataset.oktext || "", knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: x.dataset.okknopf || "Ja", wert: true, klasse: "knopf--rot" }] });
      if (!r.wert) return;
    }
    aktion(o);
    x.classList.remove("is-gesendet");
    void x.offsetWidth;
    x.classList.add("is-gesendet");
    return;
  }
  const tu = e.target.closest("[data-tu]");
  if (tu && !tu.disabled) {
    const fn = TUN[tu.dataset.tu];
    if (fn) fn(tu.dataset.arg, tu, e);
  }
}

function aenderung(e) {
  const el = e.target;
  if (el.matches("[data-los]")) {
    const key = el.dataset.los;
    R.los[key] = el.type === "checkbox" ? el.checked : Number(el.value);
    if (key === "anzahl" && R.entwurf) R.entwurf = null;
    planeRender();
  }
  if (el.matches("[data-verschieben]")) {
    const pid = el.dataset.verschieben;
    if (el.dataset.entwurf != null && R.entwurf) {
      for (const t of R.entwurf) { const i = t.indexOf(pid); if (i >= 0) t.splice(i, 1); }
      if (el.value !== "") R.entwurf[Number(el.value)].push(pid);
      planeRender();
    } else {
      aktion({ a: "teamMitglied", team: el.value, p: pid });
    }
  }
  if (el.matches("[data-feld-aktion]")) {
    const o = JSON.parse(el.dataset.feldAktion);
    o[el.dataset.feldName || "wert"] = el.type === "checkbox" ? el.checked : el.value;
    aktion(o);
  }
}

function wechsleTab(t) {
  if (R.tab === t) return;
  R.tab = t;
  merk("rg-tab", t);
  $("[data-main]").scrollTop = 0;
  scrollTo(0, 0);
  render();
}

function tippt(e) {
  const el = e.target;
  return el.closest?.("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]");
}

function taste(e) {
  if (!R.gebaut || e.metaKey || e.ctrlKey || e.altKey) return;
  if (tippt(e)) return;
  if (/^[1-6]$/.test(e.key)) { wechsleTab(TABS[Number(e.key) - 1][0]); return; }
  if (e.key === "?") { TUN.hilfe(); return; }
  if (R.tab !== "abend") return;
  const k = kapitel(gewaehlt());
  if (!k) return;
  const key = e.key.toLowerCase();
  if (k.art === "stories" && (R.s.bsModus || "karten") === "karten") {
    const r = R.s.karten?.aktiv ? R.s.karten.runden.find((x) => x.id === R.s.karten.aktiv) : null;
    if (!r) return;
    if (e.key === " " && r.phase !== "bewertung" && r.phase !== "fertig") { e.preventDefault(); aktion({ a: r.phase === "laeuft" ? "kartePause" : "karteStart" }); blitz('[data-kurz=" "]'); return; }
    if (key === "t" && r.phase !== "bewertung" && r.phase !== "fertig") { e.preventDefault(); aktion({ a: "karteTipp", n: 1 }); blitz("[data-kurz=t]"); return; }
    if (key === "g" && (r.phase === "laeuft" || r.phase === "pause")) { e.preventDefault(); aktion({ a: "karteEnde", geloest: true }); blitz("[data-kurz=g]"); return; }
    return;
  }
  if (k.art === "stories") {
    const st = storyStand(k.id);
    const map = {
      j: { a: "stempel", id: k.id, wert: "ja" }, n: { a: "stempel", id: k.id, wert: "nein" }, e: { a: "stempel", id: k.id, wert: "egal" },
      k: { a: "storyKarte", id: k.id, an: !st.karte }, l: { a: "storyLoesung", id: k.id, an: !st.loesung },
      t: { a: "storyTipp", id: k.id, n: 1 }, b: { a: "buzzWeg", id: k.id },
    };
    if (map[key]) { e.preventDefault(); aktion(map[key]); blitz(`[data-kurz="${key}"]`); return; }
    if (key === "+" || key === "=") { aktion({ a: "storyFragen", id: k.id, n: st.fragen + 1 }); return; }
    if (key === "-") { aktion({ a: "storyFragen", id: k.id, n: Math.max(0, st.fragen - 1) }); return; }
  }
  if (k.art === "quiz") {
    if (e.key === "ArrowRight" || e.key === " ") {
      const q = quizStand(k.id);
      if (q.phase === "aufloesung" || q.phase === "gesperrt") { e.preventDefault(); aktion({ a: "quizSchritt", id: k.id }); blitz("[data-kurz=weiter]"); }
      return;
    }
    if (e.key === "ArrowLeft") { e.preventDefault(); aktion({ a: "quizSchritt", id: k.id, richtung: -1 }); blitz("[data-kurz=zurueck]"); return; }
  }
  if (k.art === "finale" && (e.key === "ArrowRight" || e.key === " ")) {
    e.preventDefault();
    aktion({ a: "finale", stufe: Math.min(5, (R.s.finale?.stufe || 0) + 1) });
    return;
  }
}

function blitz(sel) {
  const el = $(sel);
  if (!el) return;
  el.classList.remove("is-gesendet");
  void el.offsetWidth;
  el.classList.add("is-gesendet");
}

// Lokale Aktionen (ohne Server)
const TUN = {
  wahl(id) { if (R.wahl !== id) R.nachOben = true; R.wahl = id; merk("rg-wahl", id); render(); },
  hilfe() {
    frage({
      titel: "Tastenkürzel",
      html: `<dl class="kuerzel">
        <dt>1 – 6</dt><dd>Bereich wechseln (Abend, Gäste, Punkte …)</dd>
        <dt>J · N · E</dt><dd>Black Stories: Stempel Ja · Nein · Egal</dd>
        <dt>K · L · T</dt><dd>Black Stories: Karte · Lösung · Tipp</dd>
        <dt>+ · −</dt><dd>Black Stories: Fragen zählen</dd>
        <dt>B</dt><dd>Black Stories: Meldungen leeren</dd>
        <dt>→ · Leertaste</dt><dd>Quiz-Auflösung: nächster Schritt · Siegerehrung: weiter</dd>
        <dt>←</dt><dd>Quiz-Auflösung: einen Schritt zurück</dd>
      </dl>`,
      knoepfe: [{ text: "Alles klar", wert: true, klasse: "knopf--tinte" }],
    });
  },
  async hinweis(_, el) {
    const feld = el.closest("[data-block]").querySelector("[data-hinweis]");
    aktion({ a: "hinweis", text: feld.value });
  },
  hinweisWeg(_, el) {
    el.closest("[data-block]").querySelector("[data-hinweis]").value = "";
    aktion({ a: "hinweis", text: "" });
  },
  timer(min, el) {
    const titel = el.closest("[data-block]").querySelector("[data-timertitel]")?.value || "";
    aktion({ a: "timer", sekunden: Number(min) * 60, titel });
  },
  auslosen() {
    const n = R.los.anzahl || kapitel(gewaehlt())?.anzahl || 4;
    const kandidaten = losKandidaten();
    if (kandidaten.length < n) { meldung(`Zu wenige Leute für ${n} Teams (${kandidaten.length} dabei).`); }
    R.entwurf = verteile(kandidaten, n);
    render();
  },
  entwurfWeg() { R.entwurf = null; render(); },
  async festlegen(_, el) {
    if (!R.entwurf) return;
    if (R.s.teams.length) {
      const r = await frage({ titel: "Teams ersetzen?", text: "Es gibt schon Teams. Die neue Auslosung ersetzt sie. Punkte bleiben am Team-Platz (Team 1, Team 2 …) hängen.", knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Ersetzen", wert: true, klasse: "knopf--rot" }] });
      if (!r.wert) return;
    }
    aktion({ a: "teamsSetzen", teams: R.entwurf.map((m) => ({ mitglieder: m })), namenBehalten: false });
    R.entwurf = null;
    blitz("[data-festlegen]");
    el?.blur();
  },
  nachzuegler() {
    const ohne = losKandidaten().filter((p) => !teamVon(p));
    const groesse = teams().map((t) => t.mitglieder.length);
    for (const p of ohne) {
      const i = groesse.indexOf(Math.min(...groesse));
      groesse[i] += 1;
      aktion({ a: "teamMitglied", team: teams()[i].id, p });
    }
    if (!ohne.length) meldung("Alle sind schon in einem Team.");
  },
  async teamName(id) {
    const t = teams().find((x) => x.id === id);
    if (!t) return;
    const r = await frage({ titel: "Teamname", html: `<label class="dialog__feld"><span class="mono">Name (höchstens 24 Zeichen)</span><input class="feld" name="name" maxlength="24" value="${esc(t.name)}" autofocus></label>`, knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Speichern", wert: true, klasse: "knopf--tinte" }] });
    if (r.wert && r.daten.name?.trim()) aktion({ a: "teamName", team: id, name: r.daten.name.trim() });
  },
  async spielPunkte(arg) {
    const [kid, team] = arg.split("|");
    const alt = R.s.spiel?.[kid]?.[team];
    const r = await frage({ titel: "Punkte für dieses Spiel", html: `<label class="dialog__feld"><span class="mono">Punkte (leer = keine Wertung)</span><input class="feld" name="n" type="number" step="0.5" min="-50" max="100" value="${alt ?? ""}" autofocus></label>`, knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Speichern", wert: true, klasse: "knopf--tinte" }] });
    if (r.wert) aktion({ a: "spielPunkte", id: kid, team, n: r.daten.n === "" ? null : Number(r.daten.n) });
  },
  async punkteFrei(arg) {
    const [kid, fid, team] = arg.split("|");
    const alt = R.s.punkte?.[kid]?.[team]?.[fid];
    const r = await frage({ titel: "Punkte von Hand", html: `<label class="dialog__feld"><span class="mono">Punkte (leer = nicht bewertet)</span><input class="feld" name="n" type="number" step="0.5" min="-10" max="20" value="${alt ?? ""}" autofocus></label>`, knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Speichern", wert: true, klasse: "knopf--tinte" }] });
    if (r.wert) aktion({ a: "bewerten", id: kid, frage: fid, team, n: r.daten.n === "" ? null : Number(r.daten.n) });
  },
  gaeste(_, el) {
    const feld = el.closest("[data-block]").querySelector("[data-namen]");
    const namen = feld.value.split(/[\n;,\t]+/).map((n) => n.trim()).filter((n) => n.length >= 2);
    if (!namen.length) { meldung("Bitte Namen eintragen – eine Zeile pro Person."); return; }
    aktion({ a: "gaeste", namen: [...new Set(namen)] });
    feld.value = "";
  },
  async umbenennen(id) {
    const p = person(id);
    if (!p) return;
    const r = await frage({ titel: "Umbenennen", html: `<label class="dialog__feld"><span class="mono">Name</span><input class="feld" name="name" maxlength="32" value="${esc(p.name)}" autofocus></label>`, knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Speichern", wert: true, klasse: "knopf--tinte" }] });
    if (r.wert && r.daten.name?.trim()) aktion({ a: "gastName", p: id, name: r.daten.name.trim() });
  },
  extra(_, el) {
    const b = el.closest("[data-block]");
    const team = b.querySelector("[data-extra-team]").value;
    const n = Number(b.querySelector("[data-extra-n]").value);
    const grund = b.querySelector("[data-extra-grund]").value.trim();
    if (!team || !Number.isFinite(n) || n === 0) { meldung("Bitte Team und Punkte angeben."); return; }
    aktion({ a: "extra", team, n, grund: grund || "Bonus" });
    b.querySelector("[data-extra-grund]").value = "";
  },
  minispiel(art, el) {
    const b = el.closest("[data-block]");
    const dauer = Number(b.querySelector(`[data-dauer="${art}"]`)?.value || 60);
    const zaehlt = b.querySelector(`[data-zaehlt="${art}"]`)?.checked !== false;
    aktion({ a: "minispiel", art, dauer, teams: zaehlt });
  },
  schnellspiel(art) { aktion({ a: "minispiel", art, dauer: art === "eis" ? 90 : 60, teams: true }); },
  async allesLoeschen() {
    const r = await frage({ titel: "Wirklich alles löschen?", text: "Löscht alle Gäste, Teams, Punkte, Antworten und die Leinwand. Inhalte (Fragen, Geschichten) bleiben. Alle Gäste müssen sich neu anmelden.", html: `<label class="dialog__feld"><span class="mono">Zum Bestätigen LÖSCHEN eintippen</span><input class="feld" name="ok" autocomplete="off"></label>`, knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Alles löschen", wert: true, klasse: "knopf--rot" }] });
    if (r.wert && r.daten.ok?.trim().toUpperCase() === "LÖSCHEN") aktion({ a: "zuruecksetzen", was: "alles" });
    else if (r.wert) meldung("Nicht gelöscht – das Wort war nicht richtig.");
  },
  abmelden() { sitzung("rg-pw", null); location.reload(); },
  musik(arg) { const [kid, fid, quelle] = arg.split("|"); R.liederLauf = null; R.liederStand = null; aktion({ a: "musik", id: kid, frage: fid, aktion: "play", quelle: quelle || "mp3" }); },
  // Musikrunde: alle Lieder nacheinander bei allen abspielen (Pause dazwischen), dann Fragen öffnen
  async alleLieder(kid) {
    const k = kapitel(kid);
    const lieder = (k?.fragen || []).filter((f) => f.audio || f.spotify);
    if (!lieder.length) { meldung("In dieser Runde sind keine Lieder hinterlegt."); return; }
    const lauf = {};
    R.liederLauf = lauf;
    for (let i = 0; i < lieder.length; i++) {
      if (R.liederLauf !== lauf) return;
      const f = lieder[i];
      const mp3 = !!f.audio;
      R.liederStand = { kid, nr: (k.fragen || []).indexOf(f) + 1, von: (k.fragen || []).length };
      planeRender();
      const dauer = f.audioDauer || (mp3 ? Math.max(3, (await liedLaenge(f.audio)) - (f.audioStart || 0)) : 30);
      if (R.liederLauf !== lauf) return;
      aktion({ a: "musik", id: kid, frage: f.id, aktion: "play", quelle: mp3 ? "mp3" : "spotify" });
      await new Promise((r) => setTimeout(r, (dauer + (mp3 ? 1.8 : 3.5) + LIED_PAUSE) * 1000));
    }
    if (R.liederLauf === lauf) { R.liederLauf = null; R.liederStand = null; planeRender(); meldung("Alle Lieder sind gelaufen – jetzt „Fragen öffnen“."); }
  },
  liederStopp(kid) { aktion({ a: "musik", id: kid, aktion: "stop" }); R.liederLauf = null; R.liederStand = null; planeRender(); },
};

// ───────────────────────── Auslosung ─────────────────────────
function losKandidaten() {
  return [...R.leute.values()].filter((p) => {
    if (p.bot) return R.los.bots;
    if (!p.dabei) return false;
    // Wer vor der Tür wartet, ist auch da und kommt mit in die Auslosung.
    return R.los.nurOnline ? p.online || !!R.draussenVorher?.has(p.id) : true;
  }).map((p) => p.id);
}

function zufall(n) {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] % n;
}

function mische(liste) {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) { const j = zufall(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Menschen zuerst reihum verteilen, Bots danach auffüllen – so bleiben die Teams ausgeglichen.
function verteile(ids, n) {
  const teamsN = Array.from({ length: n }, () => []);
  const menschen = mische(ids.filter((id) => !person(id)?.bot));
  const bots = mische(ids.filter((id) => person(id)?.bot));
  let i = zufall(n);
  for (const id of [...menschen, ...bots]) {
    const kleinst = Math.min(...teamsN.map((t) => t.length));
    while (teamsN[i % n].length > kleinst) i++;
    teamsN[i % n].push(id);
    i++;
  }
  return teamsN;
}

// ───────────────────────── Abend ─────────────────────────
function gewaehlt() {
  const ids = R.inhalt.programm.map((k) => k.id);
  if (R.wahl && ids.includes(R.wahl)) return R.wahl;
  return R.s.aktiv || ids[0];
}

function renderAbend(main) {
  setzeBloecke(main, [{
    id: "abend", klasse: "ab",
    html: `<aside class="ab__links" data-sp="ablauf"></aside><section class="ab__mitte" data-sp="steuerung"></section><aside class="ab__rechts" data-sp="rechts"></aside>`,
  }]);
  setzeBloecke($("[data-sp=ablauf]"), ablaufBloecke());
  setzeBloecke($("[data-sp=steuerung]"), steuerBloecke());
  setzeBloecke($("[data-sp=rechts]"), rechtsBloecke());
  // Neuer Programmpunkt gewählt: nach oben, damit „Live schalten“ sichtbar ist.
  if (R.nachOben) { R.nachOben = false; scrollTo({ top: 0, behavior: "smooth" }); }
}

function statusVon(k) {
  if (R.s.aktiv === k.id) return "live";
  return R.s.status[k.id] || "zu";
}
const STATUSTEXT = { live: "Live", offen: "Offen", fertig: "Fertig", zu: "Zu" };

function kapitelZusatz(k) {
  if (k.art === "quiz") {
    const q = quizStand(k.id);
    if (q.phase === "fragen") return q.ende ? `Fragen offen · <span data-ende="${q.ende}"></span>` : "Fragen offen";
    if (q.phase === "aufloesung") return `Auflösung ${q.frage + 1}/${(k.fragen || []).length}`;
    if (q.phase !== "zu") return PHASEN.find((p) => p[0] === q.phase)?.[1] || "";
    return `${(k.fragen || []).length} Fragen`;
  }
  if (k.art === "stories" && (R.s.bsModus || "karten") === "karten") {
    const kt = R.s.karten || {};
    const gespielt = (kt.runden || []).filter((x) => x.phase === "bewertung" || x.phase === "fertig").length;
    return `${gespielt}/${R.s.teams.length || "–"} Runden · ${(kt.liste || []).length} Karten`;
  }
  if (k.art === "stories") {
    const st = storyStand(k.id);
    const n = (k.stories || []).length;
    const geloest = Object.keys(st.geloest || {}).length;
    return `${geloest}/${n} Geschichten`;
  }
  if (k.art === "teams") return R.s.teams.length ? `${R.s.teams.length} Teams${R.s.teamsSichtbar ? " · sichtbar" : " · geheim"}` : `${k.anzahl || 4} Teams`;
  return KAPITELARTEN[k.art] || "";
}

function ablaufBloecke() {
  const wahl = gewaehlt();
  const liste = R.inhalt.programm.map((k, i) => {
    const st = statusVon(k);
    return `<li><button class="al ${k.id === wahl ? "is-wahl" : ""} al--${st}" data-tu="wahl" data-arg="${esc(k.id)}">
      <span class="al__nr mono">${nr2(i + 1)}</span>
      <span class="al__text"><b>${esc(k.titel)}</b><small>${kapitelZusatz(k)}</small></span>
      <span class="al__status mono">${STATUSTEXT[st]}</span>
    </button></li>`;
  }).join("");
  const idx = R.inhalt.programm.findIndex((k) => k.id === R.s.aktiv);
  const naechstes = R.inhalt.programm[idx + 1];
  const s = R.s;
  const modus = s.buehne?.modus || "";
  const bl = [
    { id: "liste", klasse: "rp rp--ablauf", html: `<p class="rp__kopf mono">Ablauf</p><ol class="al-liste">${liste}</ol>${naechstes && idx >= 0 ? `<button class="knopf knopf--gelb knopf--breit" ${X({ a: "kapitel", id: naechstes.id })}>Weiter: ${esc(naechstes.titel)} ▸</button>` : ""}` },
    {
      id: "fueralle", klasse: "rp",
      html: `<p class="rp__kopf mono">Bühne zeigt</p>
        <div class="seg">${[["", "Programmpunkt"], ["stand", "Punktestand"], ["ablauf", "Ablauf"], ["zeitraffer", "Zeitraffer"]].map(([m, t]) => `<button class="seg__k ${modus === m || (!m && !modus) ? "is-an" : ""}" ${X({ a: "buehne", modus: m || null })}>${t}</button>`).join("")}</div>
        <p class="rp__kopf mono">Alle holen nach</p>
        <div class="seg">${[["buehne", "Bühne"], ["dorf", "Dorf"], ["team", "Team"], ["leinwand", "Leinwand"]].map(([z, t]) => `<button class="seg__k" ${X({ a: "folgen", ziel: z })}>${t}</button>`).join("")}</div>`,
    },
    raeumeBlock(s),
    {
      id: "hinweis", klasse: "rp",
      html: `<p class="rp__kopf mono">Laufband für alle</p>
        <input class="feld feld--dunkel" data-hinweis maxlength="200" placeholder="z. B. 5 Minuten Pause – Glühwein nachfüllen">
        <div class="reihe"><button class="knopf knopf--klein knopf--gelb" data-tu="hinweis">Anzeigen</button><button class="knopf knopf--klein knopf--dunkel" data-tu="hinweisWeg">Weg</button></div>`,
      danach: (el) => { el.querySelector("[data-hinweis]").value = R.s.hinweis || ""; },
    },
    { id: "hinweis-jetzt", klasse: "rp-info", html: s.hinweis ? `<span class="mono">Läuft gerade:</span> ${esc(s.hinweis)}` : "" },
    {
      id: "timer", klasse: "rp",
      html: `<p class="rp__kopf mono">Countdown für alle</p>
        <input class="feld feld--dunkel" data-timertitel maxlength="60" placeholder="Titel, z. B. Pause">
        <div class="seg">${[1, 3, 5, 10, 15].map((m) => `<button class="seg__k" data-tu="timer" data-arg="${m}">${m} min</button>`).join("")}</div>`,
    },
    { id: "timer-jetzt", klasse: "rp-info", html: s.timer ? `<span class="mono">Countdown:</span> ${esc(s.timer.titel || "ohne Titel")} · <b data-ende="${s.timer.ende}"></b> <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "timer", sekunden: 0 })}>Stopp</button>` : "" },
    {
      id: "zwischendurch" + (s.minispiel ? s.minispiel.id + s.minispiel.phase + (s.minispiel.sl?.runde || "") + (s.minispiel.sl?.takt || "") : ""), klasse: s.minispiel && s.minispiel.phase !== "ende" ? "rp rp--wichtig" : "rp",
      html: s.minispiel ? minispielKarteHtml(s.minispiel, true) : `<p class="rp__kopf mono">Minispiel zwischendurch</p>
        <div class="reihe"><button class="knopf knopf--klein knopf--dunkel" data-tu="schnellspiel" data-arg="geschenke">Geschenkejagd · 60 s</button><button class="knopf knopf--klein knopf--dunkel" data-tu="schnellspiel" data-arg="eis">Eisscholle · 90 s</button><button class="knopf knopf--klein knopf--dunkel" data-tu="schnellspiel" data-arg="schlitten">Schlitten-Stopp</button></div>
        <p class="rp__hilfe">Holt alle ins Dorf („Macht euch bereit“). Den Countdown startest du hier. Die besten Teams bekommen 3 · 2 · 1 Bonuspunkte.</p>`,
    },
  ];
  // läuft ein Minispiel, gehört seine Steuerung nach oben
  if (s.minispiel && s.minispiel.phase !== "ende") bl.unshift(bl.pop());
  return bl;
}

// Teams-Räume: alle in ihre Räume schicken bzw. zurück in den Hauptraum holen
function raeumeBlock(s) {
  const raeume = R.inhalt.raeume || [];
  const nTeams = (s.teams || []).length;
  const mitLink = raeume.slice(0, nTeams).filter((r) => r?.url).length;
  const haupt = R.inhalt.hauptraum?.url;
  const ruf = s.raumRuf ? "raum" : s.hauptraumRuf ? "hauptraum" : null;
  const warn = [];
  if (nTeams && mitLink < nTeams) warn.push(`${nTeams - mitLink} von ${nTeams} Team-Räumen ohne Link`);
  if (!haupt) warn.push("Hauptraum-Link fehlt");
  return {
    id: "raeume-" + (ruf || "") + nTeams + mitLink + (haupt ? 1 : 0), klasse: "rp" + (ruf ? " rp--wichtig" : ""),
    html: `<p class="rp__kopf mono">Teams-Räume</p>
      ${ruf ? `<p class="rp__status"><span class="punkt punkt--live"></span>${ruf === "raum" ? "Alle sehen: „Ab in euren Teams-Raum“" : "Alle sehen: „Zurück in den Hauptraum“"}</p>` : ""}
      <div class="reihe reihe--spalte">
        <button class="knopf ${ruf === "raum" ? "knopf--gelb" : "knopf--dunkel"}" ${X({ a: "raumRuf" })} ${nTeams ? "" : "disabled"}>Ab in die Teams-Räume</button>
        <button class="knopf ${ruf === "hauptraum" ? "knopf--gelb" : "knopf--dunkel"}" ${X({ a: "hauptraumRuf" })}>Alle zurück in den Hauptraum</button>
        ${ruf ? `<button class="knopf knopf--klein knopf--dunkel" ${X({ a: "rufWeg" })}>Hinweis ausblenden</button>` : ""}
      </div>
      <p class="rp__hilfe">${nTeams ? `Raum n gehört zum Team auf Gleis n.` : "Erst nach der Auslosung."} ${warn.length ? `<b class="rp__warn">${warn.join(" · ")}</b> – in der Redaktion eintragen.` : ""}</p>`,
  };
}

function steuerBloecke() {
  const k = kapitel(gewaehlt());
  if (!k) return [{ id: "leer", klasse: "rp", html: `<p>Kein Programm. Bitte in der Redaktion Programmpunkte anlegen.</p>` }];
  const st = statusVon(k);
  const nr = R.inhalt.programm.indexOf(k) + 1;
  const knoepfe = [];
  const naechstes = R.inhalt.programm[nr];
  if (st !== "live") knoepfe.push(`<button class="knopf knopf--rot knopf--gross" ${X({ a: "kapitel", id: k.id })}>▶ Live schalten</button>`);
  else if (naechstes) knoepfe.push(`<button class="knopf knopf--gelb" ${X({ a: "kapitel", id: naechstes.id })} title="Schaltet den nächsten Programmpunkt live">Weiter: ${esc(naechstes.titel)} ▸</button>`);
  if (st === "zu") knoepfe.push(`<button class="knopf knopf--dunkel" ${X({ a: "kapitelStatus", id: k.id, status: "offen" })} title="Freischalten, ohne alle auf die Bühne zu holen">Nur freischalten</button>`);
  if (st === "live" || st === "offen") knoepfe.push(`<button class="knopf knopf--dunkel" ${X({ a: "kapitelStatus", id: k.id, status: "fertig" })}>Abschließen</button>`);
  if (st !== "zu") knoepfe.push(`<button class="knopf knopf--dunkel knopf--leise-d" ${X({ a: "kapitelStatus", id: k.id, status: "zu" })} data-ok="${esc(k.titel)} wieder sperren?" data-oktext="Die Gäste sehen den Programmpunkt dann wieder als „Zu“. Antworten und Punkte bleiben erhalten." data-okknopf="Sperren">Sperren</button>`);
  const kopf = {
    id: "kopf-" + k.id + st, klasse: `sk sk--${st}`,
    html: `<div class="sk__text"><p class="mono">${nr2(nr)} · ${esc(KAPITELARTEN[k.art] || k.art)} · <span class="sk__status">${STATUSTEXT[st]}</span>${st !== "live" && R.s.aktiv && kapitel(R.s.aktiv) ? ` · gerade live: <button class="sk__live" data-tu="wahl" data-arg="${esc(R.s.aktiv)}">${esc(kapitel(R.s.aktiv).titel)}</button>` : ""}</p>
      <h1 class="sk__titel">${esc(k.titel)}</h1>${k.untertitel ? `<p class="sk__unter">${esc(k.untertitel)}</p>` : ""}</div>
      <div class="sk__knoepfe">${knoepfe.join("")}</div>`,
  };
  const fn = { ankommen: ankommenBloecke, stories: storyBloecke, teams: teamsBloecke, quiz: quizBloecke, spiel: spielBloecke, finale: finaleBloecke }[k.art];
  return [kopf, ...(fn ? fn(k) : [])];
}

// Ankommen ───────────────
function ankommenBloecke(k) {
  const bl = [];
  bl.push({ id: "text", klasse: "rp rp--text", html: `<p class="rp__kopf mono">Text auf der Bühne</p><p>${esc(k.text || "–")}</p>` });
  if (k.umfrage) {
    const stimmen = k.umfrage.optionen.map(() => 0);
    for (const i of Object.values(R.s.umfrage || {})) if (stimmen[i] != null) stimmen[i]++;
    const max = Math.max(1, ...stimmen);
    const summe = stimmen.reduce((a, b) => a + b, 0);
    bl.push({ id: "umfrage", klasse: "rp", html: `<p class="rp__kopf mono">Umfrage · ${summe} Stimmen</p><p class="rp__frage">${esc(k.umfrage.frage)}</p><ul class="balken">${k.umfrage.optionen.map((o, i) => `<li><span>${esc(o)}</span><b>${stimmen[i]}</b><i style="--w:${(stimmen[i] / max) * 100}%"></i></li>`).join("")}</ul>` });
  }
  const da = [...R.leute.values()].filter((p) => p.online && !p.bot);
  bl.push({ id: "da", klasse: "rp", html: `<p class="rp__kopf mono">Schon da · ${da.length}</p><ul class="kopfreihe">${da.map((p) => `<li title="${esc(p.name)}">${avatarHtml(p, "ava--s")}<span>${esc(p.name)}</span></li>`).join("") || "<li class='leer'>Noch niemand online.</li>"}</ul>` });
  bl.push({ id: "tipps", klasse: "rp rp--tipp", html: `<p class="rp__kopf mono">So geht’s weiter</p><ol class="schritte"><li>Live schalten – alle sehen die Begrüßung und die Umfrage.</li><li>Unter <b>Spiele & Leinwand</b> kannst du die Leinwand sperren oder ein Minispiel starten.</li><li>Dann <b>Black Stories</b> live schalten.</li></ol>` });
  return bl;
}

// Black Stories ───────────────
function storyBloecke(k) {
  const modus = R.s.bsModus || "karten";
  const wahl = {
    id: "bs-modus-" + modus, klasse: "rp rp--flach",
    html: `<div class="bs-modus"><span class="mono">Spielweise</span><div class="seg">
      <button class="seg__k ${modus === "karten" ? "is-an" : ""}" ${X({ a: "bsModus", modus: "karten" })}>Echte Karten der Gäste</button>
      <button class="seg__k ${modus === "digital" ? "is-an" : ""}" ${X({ a: "bsModus", modus: "digital" })}>Digitale Geschichten (Ersatz)</button>
    </div></div>`,
  };
  if (modus === "karten") return [wahl, ...kartenBloecke(k)];
  return [wahl, ...digitalBloecke(k)];
}

// Laufzeit einer Kartenrunde ohne Strafzeit
const bsLauf = (r) => (r.lauf || 0) + (r.phase === "laeuft" && r.start ? jetzt() - r.start : 0);
const minSek = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${nr2(s % 60)}`; };
const PHASE_BS = { bereit: "Bereit – Uhr steht", laeuft: "Uhr läuft", pause: "Pause", bewertung: "Bewertung läuft", fertig: "Fertig" };

function kartenBloecke(k) {
  const kt = R.s.karten || { liste: [], runden: [], aktiv: null, aufgedeckt: false };
  const alleTeams = teams();
  const bl = [];
  if (!alleTeams.length) {
    bl.push({ id: "bs-keine-teams", klasse: "rp rp--wichtig", html: `<p class="rp__kopf mono">Erst Teams auslosen</p><p class="rp__hilfe">Bei den echten Karten rät immer ein <b>anderes Team</b> als das der Person, die vorliest. Bitte zuerst die Teams auslosen und zeigen.</p>` });
  }
  const liste = kt.liste || [];
  const runden = kt.runden || [];
  const nrVon = (id) => liste.findIndex((c) => c.id === id) + 1;
  const karteVon = (id) => liste.find((c) => c.id === id) || null;
  const rundeMit = (kid) => runden.find((r) => r.karte === kid) || null;
  const teamName = (id) => alleTeams.find((t) => t.id === id)?.name || "Team";
  const teamObj = (id) => alleTeams.find((t) => t.id === id) || null;
  const aktiv = kt.aktiv ? runden.find((r) => r.id === kt.aktiv) || null : null;
  const laeuft = aktiv && (aktiv.phase === "laeuft" || aktiv.phase === "pause");
  const erg = bsAuswertung(runden);
  const geraten = new Set(Object.keys(erg));

  // Vorschlag: nächstes Team, das noch nicht geraten hat, und eine Karte aus einem anderen Team
  const offeneTeams = alleTeams.filter((t) => !geraten.has(t.id) && !runden.some((r) => r.team === t.id && r.phase !== "bereit"));
  R.bsWahl ||= { karte: null, team: null };
  const w = R.bsWahl;
  if (w.karte && (!karteVon(w.karte) || rundeMit(w.karte))) w.karte = null;
  if (w.team && !teamObj(w.team)) w.team = null;
  if (!w.team && offeneTeams.length) w.team = offeneTeams[0].id;
  if (!w.karte && w.team) {
    const frei = liste.filter((c) => !rundeMit(c.id));
    const passend = frei.find((c) => teamVon(c.p)?.id !== w.team) || null;
    w.karte = passend?.id || null;
  }

  // 1 · Aktive Runde
  if (aktiv) {
    const c = karteVon(aktiv.karte);
    const erz = c ? person(c.p) : null;
    const t = teamObj(aktiv.team);
    const lauf = bsLauf(aktiv);
    const straf = (aktiv.tipps || 0) * BS.strafe;
    const e = erg[aktiv.team];
    const zuschauer = [...R.leute.values()].filter((p) => (p.online || p.bot) && !t?.mitglieder.includes(p.id)).length;
    const knoepfe = [];
    if (aktiv.phase === "bereit" || aktiv.phase === "pause") knoepfe.push(`<button class="knopf knopf--gruen bs-los" data-kurz=" " ${X({ a: "karteStart" })}><span class="taste">␣</span>${aktiv.phase === "bereit" ? "Uhr starten" : "Weiter"}</button>`);
    if (aktiv.phase === "laeuft") knoepfe.push(`<button class="knopf knopf--gelb" data-kurz=" " ${X({ a: "kartePause" })}><span class="taste">␣</span>Pause</button>`);
    if (aktiv.phase !== "bewertung" && aktiv.phase !== "fertig") {
      knoepfe.push(`<button class="knopf knopf--dunkel" data-kurz="t" ${X({ a: "karteTipp", n: 1 })}><span class="taste">T</span>Tipp gegeben · +30 s</button>`);
      if (aktiv.tipps > 0) knoepfe.push(`<button class="knopf knopf--mini knopf--dunkel" ${X({ a: "karteTipp", n: -1 })} title="Letzten Tipp zurücknehmen">−</button>`);
    }
    const ende = aktiv.phase === "bewertung" || aktiv.phase === "fertig" ? "" : `<div class="reihe reihe--gross">
        <button class="knopf knopf--gruen knopf--gross" data-kurz="g" ${X({ a: "karteEnde", geloest: true })}><span class="taste">G</span>Gelöst!</button>
        <button class="knopf knopf--rot" ${X({ a: "karteEnde", geloest: false })} data-ok="Runde als „nicht gelöst“ beenden?" data-oktext="Die Uhr stoppt, ${esc(t?.name || "das Team")} bekommt für diese Runde keine Zeitpunkte. Die Bewertung startet trotzdem." data-okknopf="Nicht gelöst">Nicht gelöst</button>
      </div>`;
    const stimmen = Object.keys(aktiv.bewertungen || {}).length;
    bl.push({
      id: `bs-aktiv-${aktiv.id}-${aktiv.phase}-${aktiv.tipps}-${aktiv.geloest}-${stimmen}-${aktiv.lauf}-${aktiv.start}`, klasse: `rp rp--wichtig bs-aktiv bs-aktiv--${aktiv.phase}`,
      html: `<div class="bs-aktiv__kopf">
          <p class="rp__kopf mono">Karte ${nrVon(aktiv.karte)} · ${PHASE_BS[aktiv.phase] || aktiv.phase}</p>
          <span class="bs-teamchip" style="--team:${farbe(t).hex};--team-text:${farbe(t).text}">${esc(t?.name || "Team")} rät</span>
        </div>
        <div class="bs-aktiv__inhalt">
          ${c ? `<a class="bs-aktiv__bild" href="${esc(c.bild)}" target="_blank" rel="noopener" title="Karte groß öffnen"><img src="${esc(c.bild)}" alt="Karte ${nrVon(aktiv.karte)}" loading="lazy"></a>` : `<div class="bs-aktiv__bild bs-aktiv__bild--leer">?</div>`}
          <div class="bs-aktiv__steuer">
            <p class="bs-aktiv__erz">${erz ? avatarHtml(erz, "ava--s") : ""}<span><small class="mono">liest vor</small><b>${esc(erz?.name || "Unbekannt")}</b>${teamVon(c?.p) ? ` <small class="mono">· ${esc(teamVon(c.p).name)}</small>` : ""}</span></p>
            <div class="bs-uhr">
              ${aktiv.phase === "bewertung" || aktiv.phase === "fertig"
                ? `<b class="bs-uhr__zeit">${minSek(aktiv.zeit ?? lauf)}</b><span class="mono">${aktiv.geloest ? "gelöst" : "nicht gelöst"}${straf ? ` · + ${minSek(straf)} Tipps = <b>${minSek((aktiv.zeit ?? lauf) + straf)}</b>` : ""}</span>`
                : `<b class="bs-uhr__zeit" data-bsrest data-lauf="${aktiv.lauf || 0}" data-start="${aktiv.phase === "laeuft" ? aktiv.start || "" : ""}">${minSek(BS.limit - lauf)}</b><span class="mono">noch von 5:00 · Tipps: ${aktiv.tipps || 0}${straf ? ` (+ ${minSek(straf)} Strafzeit)` : ""}</span>`}
            </div>
            <div class="reihe">${knoepfe.join("")}</div>
            ${ende}
            ${aktiv.phase === "bewertung" ? `<div class="bs-bewertung">
                <p><b>${stimmen}</b> von etwa ${zuschauer} haben bewertet${e?.schnitt != null ? ` · Schnitt ${String(Math.round(e.schnitt * 10) / 10).replace(".", ",")} → Bonus +${e.bonus}` : ""}</p>
                <button class="knopf knopf--gelb" ${X({ a: "karteBewertungZu" })}>Bewertung schließen</button>
              </div>` : ""}
            ${aktiv.phase === "fertig" ? `<p class="rp__hilfe">Runde abgeschlossen. Unten die nächste Karte und das nächste Team wählen.</p>` : ""}
          </div>
        </div>`,
    });
  }

  // 2 · Nächste Runde vorbereiten
  const wk = karteVon(w.karte);
  const wt = teamObj(w.team);
  const warnungen = [];
  if (wk && wt && teamVon(wk.p)?.id === wt.id) warnungen.push(`${esc(nameVon(wk.p))} ist selbst in ${esc(wt.name)} – das Team kennt die Lösung womöglich.`);
  if (wt && geraten.has(wt.id)) warnungen.push(`${esc(wt.name)} hat schon geraten. Die neue Runde ersetzt die alte Wertung.`);
  if (laeuft) warnungen.push("Es läuft noch eine Runde – erst mit „Gelöst“ oder „Nicht gelöst“ beenden.");
  bl.push({
    id: `bs-neu-${w.karte}-${w.team}-${laeuft}-${alleTeams.map((t) => t.id + (geraten.has(t.id) ? 1 : 0)).join("")}-${liste.length}`, klasse: "rp",
    html: `<p class="rp__kopf mono">${aktiv ? "Nächste Runde" : "Runde vorbereiten"}</p>
      <div class="bs-neu">
        <div class="bs-neu__teil"><span class="mono">Ratendes Team</span>
          <div class="seg">${alleTeams.map((t) => `<button class="seg__k bs-teamk ${t.id === w.team ? "is-an" : ""}" data-tu="bsTeam" data-arg="${esc(t.id)}" style="--team:${farbe(t).hex}">${esc(t.name)}${geraten.has(t.id) ? " ✓" : ""}</button>`).join("") || `<span class="rp__hilfe">Noch keine Teams.</span>`}</div>
        </div>
        <div class="bs-neu__teil"><span class="mono">Karte</span>
          ${wk ? `<p class="bs-neu__karte"><img src="${esc(wk.bild)}" alt=""><span><b>Karte ${nrVon(wk.id)}</b> von ${esc(nameVon(wk.p))}${teamVon(wk.p) ? ` · ${esc(teamVon(wk.p).name)}` : ""}</span></p>` : `<p class="rp__hilfe">${liste.some((c) => !rundeMit(c.id)) ? "Bitte unten eine Karte anklicken." : "Noch keine freie Karte – Gäste schicken sie über den QR-Code."}</p>`}
        </div>
      </div>
      ${warnungen.map((t) => `<p class="rp__warn">${t}</p>`).join("")}
      <button class="knopf knopf--gelb knopf--breit" ${X({ a: "karteRunde", karte: w.karte, team: w.team })} ${!wk || !wt || laeuft ? "disabled" : ""}>Karte auf die Bühne · ${esc(wt?.name || "Team")} rät ▸</button>
      <p class="rp__hilfe">Die Bühne zeigt das Foto, wer vorliest und welches Team rät. Die Uhr startest du, sobald die Geschichte vorgelesen ist.${offeneTeams.length ? ` Noch nicht dran: <b>${offeneTeams.map((t) => esc(t.name)).join(", ")}</b>.` : alleTeams.length ? " Alle Teams haben geraten." : ""}</p>`,
  });

  // 3 · Kartenstapel
  bl.push({
    id: `bs-stapel-${liste.map((c) => c.id + (rundeMit(c.id) ? "g" : "")).join("")}-${w.karte}`, klasse: "rp",
    html: `<p class="rp__kopf mono">Eingeschickte Karten · ${liste.length}</p>
      ${liste.length ? `<ul class="bs-stapel">${liste.map((c, i) => {
        const r = rundeMit(c.id);
        const tm = teamVon(c.p);
        return `<li class="bs-k ${c.id === w.karte ? "is-an" : ""} ${r ? "is-gespielt" : ""}">
          <button class="bs-k__bild" data-tu="bsKarte" data-arg="${esc(c.id)}" ${r ? "disabled" : ""} title="${r ? "schon gespielt" : "Für die nächste Runde wählen"}"><img src="${esc(c.bild)}" alt="Karte ${i + 1}" loading="lazy"><span class="bs-k__nr mono">${i + 1}</span></button>
          <span class="bs-k__wer">${avatarHtml(person(c.p) || { name: "?" }, "ava--s")}<span><b>${esc(nameVon(c.p))}</b><small class="mono">${tm ? esc(tm.name) : "ohne Team"}</small></span></span>
          ${r ? `<span class="bs-k__stand mono">gespielt · ${esc(teamName(r.team))}</span>` : `<button class="knopf knopf--mini knopf--dunkel" ${X({ a: "karteLoeschen", karte: c.id })} data-ok="Karte ${i + 1} löschen?" data-oktext="Das Foto von ${esc(nameVon(c.p))} wird gelöscht." data-okknopf="Löschen">Löschen</button>`}
        </li>`;
      }).join("")}</ul>` : `<p class="rp__hilfe">Noch keine Karten. Jeder Gast hat im Reiter <b>Ich</b> und auf der Bühne einen eigenen QR-Code: Handy drauf, Karte fotografieren, fertig. Höchstens ${BS.maxKarten} pro Person.</p>`}`,
  });

  // 4 · Runden und Wertung
  const fertige = runden.filter((r) => r.phase !== "bereit");
  bl.push({
    id: `bs-runden-${fertige.map((r) => [r.id, r.phase, r.tipps, r.geloest, r.zeit, Object.keys(r.bewertungen || {}).length].join(".")).join("-")}-${kt.aktiv}-${kt.aufgedeckt}`, klasse: "rp",
    html: `<p class="rp__kopf mono">Runden und Wertung (nur du siehst die Punkte)</p>
      ${fertige.length ? `<div class="bs-runden">${fertige.map((r) => {
        const e = erg[r.team];
        const zaehlt = e?.runde === r.id;
        const t = teamObj(r.team);
        const lauf = r.zeit ?? bsLauf(r);
        return `<div class="bs-r ${zaehlt ? "" : "is-alt"} ${r.id === kt.aktiv ? "is-aktiv" : ""}">
          <span class="bs-r__team" style="--team:${farbe(t).hex}">${esc(t?.name || "Team")}</span>
          <span class="mono">Karte ${nrVon(r.karte)}</span>
          <span class="bs-r__zeit"><b>${minSek(lauf + (r.tipps || 0) * BS.strafe)}</b><small class="mono">${minSek(lauf)}${r.tipps ? ` + ${r.tipps}×30 s` : ""}</small></span>
          <span class="mono">${r.geloest == null ? PHASE_BS[r.phase] : r.geloest ? "gelöst" : "nicht gelöst"}</span>
          <span class="mono">${e && zaehlt ? `${e.stimmen} Daumen${e.schnitt != null ? ` · ⌀ ${String(Math.round(e.schnitt * 10) / 10).replace(".", ",")}` : ""}` : zaehlt ? "" : "ersetzt"}</span>
          <b class="bs-r__punkte">${e && zaehlt ? `${e.punkte}${e.bonus ? ` + ${e.bonus}` : ""} = ${e.gesamt}` : "–"}</b>
          <span class="bs-r__knoepfe">
            <button class="knopf knopf--mini knopf--dunkel" data-tu="bsZeit" data-arg="${esc(r.id)}" title="Zeit von Hand ändern">Zeit</button>
            ${r.id !== kt.aktiv ? `<button class="knopf knopf--mini knopf--dunkel" ${X({ a: "karteAktiv", runde: r.id })} title="Wieder auf der Bühne zeigen">Zeigen</button>` : ""}
            <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "karteRundeWeg", runde: r.id })} data-ok="Runde von ${esc(t?.name || "Team")} löschen?" data-oktext="Zeit, Tipps und Bewertungen dieser Runde gehen verloren. Die Karte ist danach wieder frei." data-okknopf="Löschen">✕</button>
          </span>
        </div>`;
      }).join("")}</div>
      <p class="rp__hilfe">Gelöste Runden nach Zeit (inkl. 30 s je Tipp): <b>4 · 3 · 2 · 1</b> Punkte, nicht gelöst 0. Dazu bis zu <b>+2</b> aus den Daumen der anderen (⌀ ab 3,5 → +1, ab 4,5 → +2).</p>
      <div class="reihe">
        ${kt.aufgedeckt
          ? `<button class="knopf knopf--dunkel" ${X({ a: "kartenAufdecken", an: false })}>Ergebnis wieder verdecken</button><span class="rp__hilfe">Die Punkte zählen jetzt im Gesamtstand.</span>`
          : `<button class="knopf knopf--rot" ${X({ a: "kartenAufdecken", an: true })} ${laeuft ? "disabled" : ""} data-ok="Ergebnis mit Trommelwirbel aufdecken?" data-oktext="Die Bühne zeigt die Wertung von Platz ${Object.keys(erg).length || "x"} bis 1, danach zählen die Punkte im Gesamtstand." data-okknopf="Aufdecken">🥁 Ergebnis aufdecken</button>`}
      </div>` : `<p class="rp__hilfe">Noch keine Runde gespielt.</p>`}`,
  });
  return bl;
}
TUN.bsTeam = (id) => { R.bsWahl ||= {}; R.bsWahl.team = id; R.bsWahl.karte = null; planeRender(); };
TUN.bsKarte = (id) => { R.bsWahl ||= {}; R.bsWahl.karte = id; planeRender(); };
TUN.bsZeit = async (rid) => {
  const r = R.s.karten?.runden.find((x) => x.id === rid);
  if (!r) return;
  const lauf = Math.round((r.zeit ?? bsLauf(r)) / 1000);
  const res = await frage({
    titel: "Zeit korrigieren",
    text: "Gemessene Zeit ohne Strafzeit für Tipps (höchstens 5:00).",
    html: `<div class="dialog__felder"><label class="mono">Minuten <input class="feld" name="min" type="number" min="0" max="5" value="${Math.floor(lauf / 60)}"></label>
      <label class="mono">Sekunden <input class="feld" name="sek" type="number" min="0" max="59" value="${lauf % 60}"></label>
      ${r.zeit != null ? `<label class="haken"><input type="checkbox" name="geloest" ${r.geloest ? "checked" : ""}> gelöst</label>` : ""}</div>`,
    knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Speichern", wert: true, klasse: "knopf--tinte" }],
  });
  if (!res.wert) return;
  const sek = Math.min(300, (Number(res.daten.min) || 0) * 60 + (Number(res.daten.sek) || 0));
  aktion({ a: "karteZeit", runde: rid, sekunden: sek, ...(r.zeit != null ? { geloest: res.daten.geloest === "on" } : {}) });
};

function digitalBloecke(k) {
  const st = storyStand(k.id);
  const stories = k.stories || [];
  const story = stories[st.i];
  const bl = [];
  bl.push({
    id: "wahl", klasse: "rp rp--flach",
    html: `<div class="story-wahl">${stories.map((s, i) => {
      const geloest = st.geloest?.[s.id];
      return `<button class="sw ${i === st.i ? "is-an" : ""}" ${X({ a: "story", id: k.id, i })}><span class="mono">${nr2(i + 1)}</span>${esc(s.titel)}${geloest !== undefined ? `<span class="sw__ok mono">${geloest ? "gelöst" : "aufgelöst"}</span>` : ""}</button>`;
    }).join("")}</div>`,
  });
  if (!story) return [...bl, { id: "keine", klasse: "rp", html: "<p>Keine Geschichten angelegt. Bitte in der Redaktion ergänzen.</p>" }];
  const tipps = story.tipps || [];
  bl.push({
    id: "pult-" + story.id, klasse: "story-pult",
    html: `
      <div class="karte-adm">
        <p class="mono">Geschichte ${st.i + 1} von ${stories.length}</p>
        <h2>${esc(story.titel)}</h2>
        <p class="karte-adm__text">${esc(story.text)}</p>
        <details class="karte-adm__loesung"><summary class="mono">Lösung (nur du siehst sie)</summary><p>${esc(story.loesung)}</p></details>
      </div>
      <div class="stempelreihe">
        <button class="stp stp--ja" data-kurz="j" ${X({ a: "stempel", id: k.id, wert: "ja" })}><span class="mono">J</span>Ja</button>
        <button class="stp stp--nein" data-kurz="n" ${X({ a: "stempel", id: k.id, wert: "nein" })}><span class="mono">N</span>Nein</button>
        <button class="stp stp--egal" data-kurz="e" ${X({ a: "stempel", id: k.id, wert: "egal" })}><span class="mono">E</span>Egal</button>
      </div>`,
  });
  bl.push({
    id: "steuer", klasse: "rp",
    html: `<div class="reihe reihe--gross">
        <button class="knopf ${st.karte ? "knopf--dunkel" : "knopf--gelb"}" data-kurz="k" ${X({ a: "storyKarte", id: k.id, an: !st.karte })}><span class="taste">K</span>${st.karte ? "Karte verdecken" : "Karte aufdecken"}</button>
        <button class="knopf knopf--dunkel" data-kurz="t" ${X({ a: "storyTipp", id: k.id, n: 1 })} ${st.tipps >= tipps.length ? "disabled" : ""}><span class="taste">T</span>Tipp geben · ${st.tipps}/${tipps.length}</button>
        ${st.tipps > 0 ? `<button class="knopf knopf--mini knopf--dunkel" ${X({ a: "storyTipp", id: k.id, n: -1 })} title="Letzten Tipp zurücknehmen">−</button>` : ""}
        <button class="knopf ${st.loesung ? "knopf--dunkel" : "knopf--rot"}" data-kurz="l" ${X({ a: "storyLoesung", id: k.id, an: !st.loesung })}><span class="taste">L</span>${st.loesung ? "Lösung verbergen" : "Lösung zeigen"}</button>
      </div>
      <div class="zaehler-reihe">
        <span class="mono">Fragen gestellt</span>
        <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "storyFragen", id: k.id, n: Math.max(0, st.fragen - 1) })}>−</button>
        <b class="zaehler-reihe__n">${st.fragen}</b>
        <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "storyFragen", id: k.id, n: st.fragen + 1 })}>+</button>
        <span class="rp__hilfe">Jeder Stempel zählt automatisch eine Frage.</span>
      </div>
      ${tipps.length ? `<ol class="tippliste">${tipps.map((t, i) => `<li class="${i < st.tipps ? "is-an" : ""}"><span class="mono">${i < st.tipps ? "gezeigt" : "Tipp " + (i + 1)}</span>${esc(t)}</li>`).join("")}</ol>` : ""}`,
  });
  const buzz = R.s.buzz || [];
  const geloest = st.geloest?.[story.id];
  const optionen = [...R.leute.values()].filter((p) => p.dabei || p.bot).sort((a, b) => a.name.localeCompare(b.name, "de"));
  bl.push({
    id: "buzz", klasse: "rp",
    html: `<p class="rp__kopf mono">Meldungen („Ich hab’s!“) · ${buzz.length}</p>
      ${buzz.length ? `<ol class="buzzliste">${buzz.map((b, i) => `<li>
        <span class="buzzliste__nr mono">${i + 1}</span>${avatarHtml(person(b.p), "ava--s")}<b>${esc(nameVon(b.p))}</b><span class="mono" data-seit="${b.t}"></span>
        <button class="knopf knopf--mini knopf--gruen" ${X({ a: "storyGeloest", id: k.id, p: b.p })}>Hat’s gelöst</button>
        <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "buzzWeg", id: k.id, p: b.p })} title="Falsch – aus der Liste nehmen">✕</button>
      </li>`).join("")}</ol><button class="knopf knopf--klein knopf--dunkel" data-kurz="b" ${X({ a: "buzzWeg", id: k.id })}><span class="taste">B</span>Alle Meldungen leeren</button>` : `<p class="rp__hilfe">Gäste melden sich mit dem Knopf „Ich hab’s!“ – hier erscheint die Reihenfolge.</p>`}`,
  });
  bl.push({
    id: "geloest-" + story.id, klasse: "rp",
    html: `<p class="rp__kopf mono">Wer hat’s gelöst?</p>
      ${geloest ? `<p class="geloest">${avatarHtml(person(geloest), "ava--s")}<b>${esc(nameVon(geloest))}</b> <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "storyGeloest", id: k.id })}>zurücknehmen</button></p>` : geloest === "" ? `<p class="geloest">Niemand – aufgelöst. <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "storyGeloest", id: k.id })}>zurücknehmen</button></p>` : ""}
      <div class="reihe">
        <select class="feld feld--dunkel feld--klein" data-geloest-wahl><option value="">Person wählen …</option>${optionen.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select>
        <button class="knopf knopf--klein knopf--gruen" data-tu="geloestVon" data-arg="${esc(k.id)}">Eintragen</button>
        <button class="knopf knopf--klein knopf--dunkel" ${X({ a: "storyGeloest", id: k.id, p: "" })}>Niemand</button>
      </div>
      ${st.i < stories.length - 1 ? `<button class="knopf knopf--gelb knopf--breit" ${X({ a: "story", id: k.id, i: st.i + 1 })}>Nächste Geschichte: ${esc(stories[st.i + 1].titel)} ▸</button>` : `<p class="rp__hilfe">Das war die letzte Geschichte. Weiter mit der Auslosung im Ablauf.</p>`}`,
  });
  return bl;
}
TUN.geloestVon = (kid, el) => {
  const p = el.closest("[data-block]").querySelector("[data-geloest-wahl]").value;
  if (!p) { meldung("Bitte eine Person wählen."); return; }
  aktion({ a: "storyGeloest", id: kid, p });
};

// Teams ───────────────
function teamsBloecke(k) {
  const bl = [];
  const anzahl = R.los.anzahl || k.anzahl || 4;
  const kand = losKandidaten();
  const teamsJetzt = teams();
  bl.push({
    id: "los-einst", klasse: "rp",
    html: `<p class="rp__kopf mono">1 · Auslosen (bleibt geheim, bis du es zeigst)</p>
      <div class="los-zeile">
        <label class="mono">Teams <select class="feld feld--dunkel feld--klein" data-los="anzahl">${[2, 3, 4, 5, 6].map((n) => `<option ${n === anzahl ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label class="haken"><input type="checkbox" data-los="nurOnline" ${R.los.nurOnline ? "checked" : ""}> nur wer gerade online ist</label>
        <label class="haken"><input type="checkbox" data-los="bots" ${R.los.bots ? "checked" : ""}> Test-Bots mitlosen</label>
        <span class="mono los-zeile__n">${kand.length} Personen · ca. ${Math.ceil(kand.length / anzahl) || 0} pro Team</span>
      </div>
      <div class="reihe"><button class="knopf knopf--gelb" data-tu="auslosen">${R.entwurf ? "Neu mischen" : "Auslosen"}</button>${R.entwurf ? `<button class="knopf knopf--rot" data-festlegen data-tu="festlegen">Diese Teams festlegen</button><button class="knopf knopf--dunkel" data-tu="entwurfWeg">Verwerfen</button>` : ""}</div>`,
  });
  if (R.entwurf) {
    const opt = (i) => `<option value="">ohne Team</option>${R.entwurf.map((_, j) => `<option value="${j}" ${j === i ? "selected" : ""}>${esc(TEAMNAMEN[j])}</option>`).join("")}`;
    bl.push({
      id: "entwurf", klasse: "teamraster",
      html: R.entwurf.map((m, i) => `<div class="tk" style="--tf:${TEAMFARBEN[i].hex};--tt:${TEAMFARBEN[i].text}">
        <div class="tk__kopf"><b>${esc(TEAMNAMEN[i])}</b><span class="mono">${m.length}</span></div>
        <ul>${m.map((p) => `<li>${avatarHtml(person(p), "ava--s")}<span>${esc(nameVon(p))}</span><select class="mini-wahl" data-verschieben="${esc(p)}" data-entwurf aria-label="Team ändern">${opt(i)}</select></li>`).join("")}</ul>
      </div>`).join(""),
    });
  }
  if (teamsJetzt.length) {
    const ohne = [...R.leute.values()].filter((p) => (p.dabei || p.bot) && !teamVon(p.id));
    const ohneOnline = ohne.filter((p) => p.online);
    const opt = (tid) => `<option value="">ohne Team</option>${teamsJetzt.map((t) => `<option value="${t.id}" ${t.id === tid ? "selected" : ""}>${esc(t.name)}</option>`).join("")}`;
    bl.push({
      id: "zeigen", klasse: `rp ${R.s.teamsSichtbar ? "" : "rp--wichtig"}`,
      html: `<p class="rp__kopf mono">2 · Zeigen</p>
        ${R.s.teamsSichtbar
          ? `<p class="rp__status"><span class="punkt punkt--gruen"></span>Die Teams sind für alle sichtbar. Jeder sieht seinen Team-Bereich und seine Hütte im Dorf.</p>
             <div class="reihe"><button class="knopf knopf--gelb" ${X({ a: "auslosungZeigen" })}>Auslosung noch einmal abspielen</button><button class="knopf knopf--dunkel" ${X({ a: "teamsVerstecken" })} data-ok="Teams wieder verstecken?" data-okknopf="Verstecken">Verstecken</button></div>`
          : `<p class="rp__status">Die Teams stehen fest, sind aber noch geheim. Der Knopf startet die Fallblatt-Animation auf der Bühne – danach fliegt jede*r zur eigenen Hütte.</p>
             <button class="knopf knopf--rot knopf--gross" ${X({ a: "auslosungZeigen" })}>Auslosung auf der Bühne zeigen</button>`}`,
    });
    bl.push({
      id: "teams-jetzt", klasse: "teamraster",
      html: teamsJetzt.map((t, i) => {
        const f = farbe(t);
        const raum = R.inhalt.raeume?.[i];
        return `<div class="tk" style="--tf:${f.hex};--tt:${f.text}">
          <div class="tk__kopf">${flaggeHtml(t.flagge, "flagge--s")}<b>${esc(t.name)}</b><button class="tk__stift" data-tu="teamName" data-arg="${t.id}" title="Umbenennen">✎</button><span class="mono">${t.mitglieder.length}</span></div>
          <p class="tk__raum mono">${raum?.url ? `<a href="${esc(raum.url)}" target="_blank" rel="noopener">${esc(raum.name)} ↗</a>` : `<span class="warn">${esc(raum?.name || "Raum")}: kein Teams-Link</span>`}</p>
          <ul>${t.mitglieder.map((p) => `<li class="${person(p)?.online ? "" : "is-off"}">${avatarHtml(person(p), "ava--s")}<span>${esc(nameVon(p))}</span><select class="mini-wahl" data-verschieben="${esc(p)}" aria-label="Team ändern">${opt(t.id)}</select></li>`).join("")}</ul>
        </div>`;
      }).join(""),
    });
    bl.push({
      id: "ohne", klasse: "rp",
      html: `<p class="rp__kopf mono">Ohne Team · ${ohne.length}${ohneOnline.length ? ` (davon ${ohneOnline.length} online)` : ""}</p>
        ${ohne.length ? `<ul class="ohneliste">${ohne.map((p) => `<li class="${p.online ? "" : "is-off"}">${avatarHtml(p, "ava--s")}<span>${esc(p.name)}</span><select class="mini-wahl" data-verschieben="${esc(p.id)}" aria-label="Team wählen">${opt("")}</select></li>`).join("")}</ul>
        <button class="knopf knopf--klein knopf--gelb" data-tu="nachzuegler">Nachzügler auf die kleinsten Teams verteilen</button>` : `<p class="rp__hilfe">Alle Angemeldeten haben ein Team.</p>`}
        <p class="rp__hilfe">Teams-Links trägst du in der <b>Redaktion</b> unter „Teams-Räume“ ein.</p>`,
    });
  }
  return bl;
}

// Quiz ───────────────
const LIED_PAUSE = 4; // Sekunden Pause zwischen den Liedern
const liedLaengen = new Map();
function liedLaenge(url) {
  if (liedLaengen.has(url)) return Promise.resolve(liedLaengen.get(url));
  return new Promise((fertig) => {
    const a = new Audio();
    a.preload = "metadata";
    const t = setTimeout(() => fertig(30), 6000);
    a.addEventListener("loadedmetadata", () => { clearTimeout(t); const d = Number.isFinite(a.duration) ? a.duration : 30; liedLaengen.set(url, d); fertig(d); }, { once: true });
    a.addEventListener("error", () => { clearTimeout(t); fertig(30); }, { once: true });
    a.src = url;
  });
}

function quizBloecke(k) {
  const q = quizStand(k.id);
  const fragen = k.fragen || [];
  const ts = teams();
  const ant = R.s.antworten?.[k.id] || {};
  const punkte = R.s.punkte?.[k.id] || {};
  const bl = [];
  const pi = PHASEN.findIndex((p) => p[0] === q.phase);
  bl.push({
    id: "phasen", klasse: "rp rp--flach",
    html: `<ol class="phasen">${PHASEN.map(([id, name, text], i) => `<li><button class="ph ${i === pi ? "is-an" : ""} ${i < pi ? "is-vorbei" : ""}" ${X(id === "aufloesung" ? { a: "quizPhase", id: k.id, phase: id, frage: 0, stufe: 0 } : { a: "quizPhase", id: k.id, phase: id })} title="${esc(text)}"><span class="mono">${i + 1}</span>${esc(name)}</button></li>`).join("")}</ol>
      <p class="rp__hilfe">${esc(PHASEN[pi]?.[2] || "")}${!ts.length ? " · <b class='warn'>Noch keine Teams – erst auslosen.</b>" : !R.s.teamsSichtbar ? " · <b class='warn'>Teams sind noch geheim.</b>" : ""}</p>`,
  });
  if (k.typ === "musik" && (q.phase === "zu" || q.phase === "fragen")) {
    const st = R.liederStand?.kid === k.id ? R.liederStand : null;
    bl.push({
      id: "lieder", klasse: "rp rp--wichtig",
      html: `<p class="rp__kopf mono">Musikrunde · Ablauf</p>
        <p class="rp__hilfe">1. Hier <b>alle Lieder nacheinander</b> bei allen abspielen (${LIED_PAUSE} s Pause dazwischen, die Bühne zeigt „Lied 1 von ${fragen.length}“ …). 2. Danach unten „Fragen öffnen“. Im Antwortbogen können die Teams jedes Lied nur noch <b>3 Sekunden</b> anspielen.</p>
        ${st ? `<p class="aufdeck-stand">Läuft: Lied <b>${st.nr}</b> von ${st.von}</p>` : ""}
        <div class="reihe">
          <button class="knopf knopf--gelb" data-tu="alleLieder" data-arg="${esc(k.id)}" ${st ? "disabled" : ""}>▶ Alle Lieder nacheinander abspielen</button>
          <button class="knopf knopf--dunkel" data-tu="liederStopp" data-arg="${esc(k.id)}">■ Stopp</button>
        </div>
        <p class="rp__hilfe">Einzeln geht weiterhin über „Bei allen abspielen“ bei jeder Frage unten.</p>`,
    });
  }
  if (q.phase === "zu" || q.phase === "fragen") {
    bl.push({
      id: "zeit", klasse: "rp",
      html: `<p class="rp__kopf mono">Zeit zum Antworten</p>
        ${q.phase === "fragen" && q.ende ? `<p class="grossuhr"><span data-ende="${q.ende}"></span><small class="mono">danach schließen die Bögen automatisch</small></p>` : ""}
        <div class="seg">${[2, 3, 5, 8, 10].map((m) => `<button class="seg__k" ${X({ a: "quizTimer", id: k.id, sekunden: m * 60 })} ${q.phase !== "fragen" ? "disabled" : ""}>${m} min</button>`).join("")}<button class="seg__k" ${X({ a: "quizTimer", id: k.id, sekunden: 0 })} ${q.phase !== "fragen" ? "disabled" : ""}>ohne</button></div>
        ${q.phase === "zu" ? `<button class="knopf knopf--rot knopf--gross" ${X({ a: "quizPhase", id: k.id, phase: "fragen" })}>Fragen öffnen – alle in die Teams</button>` : `<button class="knopf knopf--gelb" ${X({ a: "quizPhase", id: k.id, phase: "gesperrt" })}>Stifte weg – jetzt sperren</button>`}`,
    });
  }
  if (ts.length && q.phase !== "zu") {
    bl.push({
      id: "fortschritt", klasse: "rp",
      html: `<p class="rp__kopf mono">Fortschritt der Teams</p><ul class="fortschritt">${ts.map((t) => {
        const n = Object.values(ant[t.id] || {}).filter((a) => a.v).length;
        const f = farbe(t);
        return `<li style="--tf:${f.hex}"><span>${esc(t.name)}</span><i><em style="width:${fragen.length ? (n / fragen.length) * 100 : 0}%"></em></i><b class="mono">${n}/${fragen.length}</b></li>`;
      }).join("")}</ul>`,
    });
  }
  if (q.phase === "gesperrt" || q.phase === "aufloesung" || q.phase === "fertig") {
    const n = fragen.length;
    let naechst = "Auflösung starten: Frage 1";
    if (q.phase === "aufloesung") {
      if (q.stufe < 2) naechst = `Frage ${q.frage + 1}: ${STUFEN[q.stufe + 1]} zeigen`;
      else if (q.frage < n - 1) naechst = `Weiter zu Frage ${q.frage + 2}`;
      else naechst = "Runde beenden · Punktestand zeigen";
    }
    const aktuelle = fragen[q.frage];
    const offen = aktuelle && q.phase === "aufloesung" && q.stufe === 1 ? ts.filter((t) => typeof punkte[t.id]?.[aktuelle.id] !== "number") : [];
    bl.push({
      id: "aufdecken", klasse: "rp rp--wichtig",
      html: `<p class="rp__kopf mono">Auflösung auf der Bühne</p>
        ${q.phase === "aufloesung" ? `<p class="aufdeck-stand">Frage <b>${q.frage + 1}</b>/${n} · zeigt <b>${STUFEN[q.stufe]}</b></p>
          <ol class="stufen">${STUFEN.map((s, i) => `<li class="${i <= q.stufe ? "is-an" : ""}">${s}</li>`).join("")}</ol>` : q.phase === "fertig" ? `<p class="aufdeck-stand">Runde ist fertig.</p>` : ""}
        ${offen.length ? `<p class="warn">Noch nicht bewertet: ${offen.map((t) => esc(t.name)).join(", ")} – die Punkte erscheinen im nächsten Schritt.</p>` : ""}
        <div class="reihe reihe--gross">
          <button class="knopf knopf--dunkel" data-kurz="zurueck" ${X({ a: "quizSchritt", id: k.id, richtung: -1 })} ${q.phase !== "aufloesung" ? "disabled" : ""}><span class="taste">←</span>Zurück</button>
          ${q.phase !== "fertig" ? `<button class="knopf knopf--rot knopf--gross" data-kurz="weiter" ${X({ a: "quizSchritt", id: k.id })}>${esc(naechst)}<span class="taste">→</span></button>` : `<button class="knopf knopf--gelb" ${X({ a: "buehne", modus: "stand", k: k.id })}>Punktestand auf die Bühne</button>`}
        </div>`,
    });
  }
  if (q.phase !== "zu" && ts.length) {
    const bewertet = fragen.reduce((s, f) => s + ts.filter((t) => typeof punkte[t.id]?.[f.id] === "number").length, 0);
    bl.push({
      id: "bewerten-kopf", klasse: "rp rp--flach",
      html: `<div class="bw-kopf"><p class="rp__kopf mono">Antworten & Punkte · ${bewertet}/${fragen.length * ts.length} bewertet</p>
        <button class="knopf knopf--klein knopf--gelb" ${X({ a: "autoBewerten", id: k.id })} title="Bewertet nur, was noch offen ist: leer = 0, passt zur Lösung (Tippfehler erlaubt) = volle Punkte. Rest bleibt für dich.">Automatisch vorbewerten</button></div>`,
    });
  }
  fragen.forEach((f, i) => {
    const istAktuell = q.phase === "aufloesung" && q.frage === i;
    const medien = [
      f.bild ? `<img class="fr__bild" src="${esc(f.bild)}" alt="" loading="lazy">` : "",
      f.audio || f.spotify ? `<div class="reihe fr__musik">
        ${f.spotify ? `<button class="knopf knopf--mini knopf--gelb" data-tu="musik" data-arg="${esc(k.id)}|${esc(f.id)}|spotify" title="Startet bei allen gleichzeitig über Spotify (ohne Spotify-Anmeldung nur 30 s Hörprobe)">▶ Spotify bei allen</button>` : ""}
        ${f.audio ? `<button class="knopf knopf--mini ${f.spotify ? "knopf--dunkel" : "knopf--gelb"}" data-tu="musik" data-arg="${esc(k.id)}|${esc(f.id)}|mp3">▶ ${f.spotify ? "MP3 (Ersatz)" : "Bei allen abspielen"}</button>` : ""}
        <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "musik", id: k.id, aktion: "stop" })}>■ Stopp</button>
        ${f.audioStart || f.audioDauer ? `<span class="mono fr__ab">ab ${Math.floor((f.audioStart || 0) / 60)}:${nr2((f.audioStart || 0) % 60)}${f.audioDauer ? ` · ${f.audioDauer} s` : ""}</span>` : ""}
        ${f.audio ? `<audio src="${esc(f.audio)}" controls preload="none" class="fr__audio"></audio>` : ""}
      </div>` : "",
    ].join("");
    const zellen = q.phase === "zu" || !ts.length ? "" : `<div class="fr__teams">${ts.map((t) => {
      const a = ant[t.id]?.[f.id];
      const n = punkte[t.id]?.[f.id];
      const voll = f.punkte || 1;
      const werte = voll >= 1 ? [0, voll / 2, voll] : [0, voll];
      const tf = farbe(t);
      return `<div class="zelle ${typeof n === "number" ? (n >= voll ? "is-voll" : n > 0 ? "is-halb" : "is-null") : ""}" style="--tf:${tf.hex}">
        <p class="zelle__team mono">${esc(t.name)}</p>
        <p class="zelle__antwort">${a?.v ? esc(a.v) : `<span class="leer">—</span>`}</p>
        <div class="zelle__pkt">${werte.map((w) => `<button class="pk ${n === w ? "is-an" : ""}" ${X({ a: "bewerten", id: k.id, frage: f.id, team: t.id, n: n === w ? null : w })}>${pkt(w)}</button>`).join("")}<button class="pk pk--frei" data-tu="punkteFrei" data-arg="${esc(k.id)}|${esc(f.id)}|${t.id}" title="Andere Punktzahl">±</button></div>
      </div>`;
    }).join("")}</div>`;
    bl.push({
      id: "f-" + f.id, klasse: `fr ${istAktuell ? "is-aktuell" : ""}`,
      html: `<div class="fr__frage">
          <p class="mono fr__nr">Frage ${i + 1} · ${pkt(f.punkte || 1)} ${f.punkte === 1 ? "Punkt" : "Punkte"}${istAktuell ? ` · <span class="is-live">auf der Bühne: ${STUFEN[q.stufe]}</span>` : ""}</p>
          <p class="fr__text">${esc(f.text)}</p>${medien}
          <p class="fr__loesung"><span class="mono">Lösung</span> <b>${esc(f.antwort)}</b>${f.alternativen?.length ? ` <small>· auch: ${f.alternativen.map(esc).join(", ")}</small>` : ""}</p>
          ${q.phase === "aufloesung" || q.phase === "fertig" ? `<button class="knopf knopf--mini knopf--dunkel" ${X({ a: "quizSchritt", id: k.id, frage: i, stufe: 0 })}>Hierhin springen</button>` : ""}
        </div>${zellen}`,
    });
  });
  return bl;
}

// Spiel ───────────────
function spielBloecke(k) {
  const ts = teams();
  const p = R.s.spiel?.[k.id] || {};
  const wr = R.s.weltreise?.[k.id] || [];
  const wrSumme = (tid) => wr.filter((e) => e.team === tid).reduce((s, e) => s + e.n, 0);
  return [
    { id: "text", klasse: "rp rp--text", html: `<p class="rp__kopf mono">Text auf der Bühne</p><p>${esc(k.text || "–")}</p>` },
    {
      id: "links-" + JSON.stringify(k.links || []), klasse: "rp",
      html: `<p class="rp__kopf mono">Links für die Gäste · live änderbar</p>
        <div class="splinks">${[...(k.links || []), null].slice(0, 6).map((l, i) => `<div class="splink" data-splink="${i}">
          <input class="feld feld--dunkel feld--klein splink__name" data-splink-name value="${esc(l?.text || "")}" placeholder="${l ? "Name" : "Neuer Link: Name"}" maxlength="40">
          <input class="feld feld--dunkel feld--klein splink__url" data-splink-url type="url" value="${esc(l?.url || "")}" placeholder="https://… (z. B. neue Lobby)">
          <button class="knopf knopf--mini ${l ? "knopf--gelb" : "knopf--dunkel"}" data-tu="spielLink" data-arg="${esc(k.id)}|${i}">${l ? "Live ändern" : "Hinzufügen"}</button>
          ${l ? `<a class="splink__auf" href="${esc(l.url)}" target="_blank" rel="noopener" title="Selbst öffnen">↗</a>` : ""}
        </div>`).join("")}</div>
        <p class="rp__hilfe">Neue Lobby? Link einfügen und „Live ändern“ – bei allen pulsiert der Knopf auf der Bühne, bis sie ihn anklicken.</p>`,
    },
    weltreiseBlock(k),
    {
      id: "punkte", klasse: "rp",
      html: `<p class="rp__kopf mono">${wr.length ? "Weitere Punkte von Hand · zusätzlich zu den Runden" : "Punkte für dieses Spiel"}</p>${ts.length ? `<ul class="spielpunkte">${ts.map((t) => {
        const n = p[t.id];
        const f = farbe(t);
        return `<li style="--tf:${f.hex}"><span>${esc(t.name)}${wr.length ? ` <small class="mono spielpunkte__wr">Runden +${pkt(wrSumme(t.id))}</small>` : ""}</span>
          <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "spielPunkte", id: k.id, team: t.id, n: (n || 0) - 1 })}>−</button>
          <button class="spielpunkte__n" data-tu="spielPunkte" data-arg="${esc(k.id)}|${t.id}" title="Zahl eingeben">${pkt(n)}</button>
          <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "spielPunkte", id: k.id, team: t.id, n: (n || 0) + 1 })}>+</button></li>`;
      }).join("")}</ul>` : "<p class='rp__hilfe'>Noch keine Teams.</p>"}
      <div class="reihe"><button class="knopf knopf--gelb" ${X({ a: "buehne", modus: "stand" })}>Punktestand auf die Bühne</button></div>`,
    },
  ];
}

// Wer war am nächsten? Ein Tipp auf die Person gibt ihrem Team Punkte (je Runde).
function weltreiseBlock(k) {
  const wr = R.s.weltreise?.[k.id] || [];
  const ts = teams();
  R.wrPunkte ||= 2;
  const leute = (t) => t.mitglieder.map((id) => person(id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, "de"));
  return {
    id: `weltreise-${wr.length}-${wr.map((e) => e.p + e.n).join("")}-${R.wrPunkte}-${ts.map((t) => t.mitglieder.length).join(".")}`, klasse: "rp rp--wichtig",
    html: `<div class="rp__kopfzeile"><p class="rp__kopf mono">Runde ${wr.length + 1} · Wer war am nächsten dran?</p>
        <div class="seg seg--klein">${[1, 2, 3].map((n) => `<button class="seg__k ${R.wrPunkte === n ? "is-an" : ""}" data-tu="wrPunkte" data-arg="${n}">+${n}</button>`).join("")}</div></div>
      ${ts.length ? `<div class="wr-wahl">${ts.map((t) => `<div class="wr-team" style="--tf:${farbe(t).hex}"><p class="mono">${esc(t.name)}</p>
        <div class="wr-leute">${leute(t).map((p) => `<button class="wr-p" ${X({ a: "weltreisePunkt", id: k.id, p: p.id, n: R.wrPunkte })} title="${esc(p.name)}: +${R.wrPunkte} für ${esc(t.name)}">${avatarHtml(p, "ava--s")}<span>${esc(p.name)}</span></button>`).join("")}</div></div>`).join("")}</div>` : "<p class='rp__hilfe'>Noch keine Teams.</p>"}
      ${wr.length ? `<ol class="wr-runden">${wr.slice().reverse().map((e, j) => {
        const t = ts.find((x) => x.id === e.team);
        return `<li style="--tf:${farbe(t).hex}"><span class="mono">Runde ${e.runde}</span><b>${esc(nameVon(e.p))}</b><span>${esc(t?.name || "")}</span><b class="mono">+${e.n}</b>
          <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "weltreiseWeg", id: k.id, i: wr.length - 1 - j })} title="Runde löschen">✕</button></li>`;
      }).join("")}</ol>` : `<p class="rp__hilfe">Nach jeder Runde: Person antippen, die am nächsten dran war. Die Bühne zeigt „Runde n: Name · Team +${R.wrPunkte}“ und die Punkte zählen sofort.</p>`}`,
  };
}
TUN.wrPunkte = (n) => { R.wrPunkte = Number(n); planeRender(); };
TUN.spielLink = (arg, el) => {
  const [kid, i] = arg.split("|");
  const zeile = el.closest("[data-splink]");
  const url = zeile.querySelector("[data-splink-url]").value.trim();
  const text = zeile.querySelector("[data-splink-name]").value.trim();
  if (!/^https?:\/\//i.test(url)) { meldung("Bitte einen vollständigen Link mit https:// eintragen."); return; }
  aktion({ a: "spielLink", id: kid, i: Number(i), url, text });
  meldung("Link ist live – bei allen pulsiert jetzt der Knopf.");
};

// Finale ───────────────
function finaleBloecke() {
  const fi = R.a.finale || { stufe: 0, rang: [], auszeichnungen: [] };
  const stufe = R.s.finale?.stufe || 0;
  const intern = R.a.punkte || {};
  const sichtbar = R.a.punkteSichtbar || {};
  const abweichung = teams().some((t) => (intern[t.id]?.gesamt || 0) !== (sichtbar[t.id]?.gesamt || 0));
  return [
    {
      id: "stufen", klasse: "rp rp--wichtig",
      html: `<p class="rp__kopf mono">Siegerehrung · Schritt für Schritt</p>
        <ol class="finstufen">${FINALE.map(([n, t, text]) => `<li><button class="fs ${n === stufe ? "is-an" : ""} ${n < stufe ? "is-vorbei" : ""}" ${X({ a: "finale", stufe: n })}><span class="mono">${n}</span><b>${t}</b><small>${esc(text)}</small></button></li>`).join("")}</ol>
        <div class="reihe reihe--gross"><button class="knopf knopf--rot knopf--gross" ${X({ a: "finale", stufe: Math.min(5, stufe + 1) })} ${stufe >= 5 ? "disabled" : ""}>Weiter <span class="taste">→</span></button></div>
        ${abweichung ? `<p class="warn">Achtung: Nicht alle Punkte sind schon aufgedeckt. Das Podium zählt nur, was auf der Bühne gezeigt wurde.</p>` : ""}`,
    },
    {
      id: "rang", klasse: "rp",
      html: `<p class="rp__kopf mono">So steht es (aufgedeckte Punkte)</p><ol class="rangliste">${(fi.rang || []).map((r, i) => { const t = teams().find((x) => x.id === r.id); return t ? `<li style="--tf:${farbe(t).hex}"><span class="mono">${i + 1}.</span><b>${esc(t.name)}</b><span>${pkt(r.n)}</span></li>` : ""; }).join("") || "<li>Noch keine Teams.</li>"}</ol>`,
    },
    {
      id: "preise", klasse: "rp",
      html: `<p class="rp__kopf mono">Auszeichnungen (automatisch)</p><ul class="preisliste">${(fi.auszeichnungen || []).map((a) => `<li>${avatarHtml(person(a.p), "ava--s")}<span><b>${esc(a.titel)}</b> · ${esc(nameVon(a.p))}<small>${esc(a.text)} (${a.n})</small></span></li>`).join("") || "<li class='rp__hilfe'>Noch keine – sie entstehen aus Schubsen, Pixeln, Geschenken, Lösungen.</li>"}</ul>`,
    },
    { id: "zeitraffer", klasse: "rp", html: `<p class="rp__kopf mono">Zum Schluss</p><button class="knopf knopf--gelb" ${X({ a: "zeitraffer" })}>Zeitraffer der Leinwand zeigen</button>` },
  ];
}

// Rechte Spalte: Vorschau, Stand, Protokoll ───────────────
function rechtsBloecke() {
  const ts = teams();
  const sichtbar = R.a.punkteSichtbar || {};
  const intern = R.a.punkte || {};
  const sortiert = [...ts].sort((a, b) => (intern[b.id]?.gesamt || 0) - (intern[a.id]?.gesamt || 0));
  const gw = R.s.gw?.ch;
  const gwWerte = gw ? Object.values(gw.bw || {}) : [];
  const gwSchnitt = gwWerte.length ? (gwWerte.reduce((x, y) => x + y, 0) / gwWerte.length).toFixed(1).replace(".", ",") : "–";
  const draussen = R.a.draussen || [];
  const tuerOffen = !!R.s.tuerOffen;
  return [
    {
      id: "tuer", klasse: `rp ${draussen.length && !tuerOffen ? "rp--wichtig" : ""}`,
      html: `<p class="rp__kopf mono">Einlass · Tür ${tuerOffen ? "offen" : "zu"}</p>
        ${draussen.length ? `<p><b>${draussen.length}</b> ${draussen.length === 1 ? "wartet" : "warten"} vor der Tür</p><ul class="tuerliste">${draussen.map((p) => `<li>${esc(p.name)}</li>`).join("")}</ul>` : `<p class="rp__hilfe">Gerade wartet niemand vor der Tür.</p>`}
        <div class="reihe">
          ${tuerOffen ? "" : `<button class="knopf knopf--gelb" ${X({ a: "einlassen" })} ${draussen.length ? "" : "disabled"}>Alle einlassen${draussen.length ? ` (${draussen.length})` : ""}</button>`}
          <button class="knopf knopf--dunkel" ${X({ a: "tuer", offen: !tuerOffen })}>${tuerOffen ? "Tür wieder schließen" : "Tür offen lassen"}</button>
        </div>
        <p class="rp__hilfe">${tuerOffen ? "Wer jetzt kommt, ist sofort drin. Schließen gilt nur für neue Gäste." : "Wer sich anmeldet, klopft an und sieht nichts vom Abend, bis du alle gemeinsam einlässt. Für Nachzügler später: „Tür offen lassen“."}</p>`,
    },
    gw ? {
      id: "gw", klasse: `rp ${gw.offen ? "rp--wichtig" : ""}`,
      html: `<p class="rp__kopf mono">Glühwein-Challenge · nur für den Vibe</p>
        <p><b>${esc(gw.name || "?")}</b> – ${esc(GW_AUFGABEN[(gw.nr || 0) % GW_AUFGABEN.length].titel)}</p>
        <p class="rp__hilfe">${esc(GW_AUFGABEN[(gw.nr || 0) % GW_AUFGABEN.length].du)}</p>
        <p class="aufdeck-stand">${gwWerte.length} ${gwWerte.length === 1 ? "Bewertung" : "Bewertungen"} · Ø ${gwSchnitt}${gw.offen ? "" : " · geschlossen"}</p>
        <div class="reihe">
          ${gw.offen ? `<button class="knopf knopf--gelb" ${X({ a: "gwZu" })}>Bewertung schließen</button>` : ""}
          <button class="knopf knopf--dunkel" ${X({ a: "gwWeg" })}>Ausblenden</button>
        </div>
        <p class="rp__hilfe">Nächste Challenge frühestens 30 Minuten nach dieser – wer am Stand 3–4 Glühwein trinkt.</p>`,
    } : null,
    {
      id: "vorschau", klasse: "rp rp--vorschau",
      html: `<div class="rp__kopfzeile"><p class="rp__kopf mono">Beamer – so sehen es alle</p><a class="mono" href="/?beamer" target="_blank" rel="noopener">öffnen ↗</a></div>
        <div class="vorschau"><iframe src="/?beamer&vorschau" title="Vorschau der Bühne" tabindex="-1"></iframe></div>`,
      danach: (el) => skaliereVorschau(el.querySelector(".vorschau")),
    },
    {
      id: "stand", klasse: "rp",
      html: `<p class="rp__kopf mono">Punkte · intern (aufgedeckt)</p>${sortiert.length ? `<ol class="minirang">${sortiert.map((t) => `<li style="--tf:${farbe(t).hex}"><b>${esc(t.name)}</b><span>${pkt(intern[t.id]?.gesamt || 0)} <small>(${pkt(sichtbar[t.id]?.gesamt || 0)})</small></span></li>`).join("")}</ol>` : `<p class="rp__hilfe">Noch keine Teams.</p>`}`,
    },
    {
      id: "log", klasse: "rp rp--log",
      html: `<p class="rp__kopf mono">Was gerade passiert</p><ol class="log">${R.log.slice(0, 30).map((l) => `<li class="log--${l.art}"><span class="mono">${uhrzeit(l.t).slice(0, 5)}</span>${esc(l.text)}</li>`).join("") || "<li class='rp__hilfe'>Noch ruhig.</li>"}</ol>`,
    },
  ].filter(Boolean);
}

const beobachter = new ResizeObserver((eintraege) => {
  for (const e of eintraege) {
    const f = e.target.querySelector("iframe");
    if (f) f.style.transform = `scale(${e.contentRect.width / 1280})`;
  }
});
function skaliereVorschau(el) { if (el) beobachter.observe(el); }

// ───────────────────────── Gäste ─────────────────────────
function gaesteBloecke() {
  const alle = [...R.leute.values()].sort((a, b) => (a.bot - b.bot) || a.name.localeCompare(b.name, "de"));
  const suche = (R.suche || "").toLowerCase();
  const liste = suche ? alle.filter((p) => p.name.toLowerCase().includes(suche)) : alle;
  const gaeste = alle.filter((p) => !p.bot);
  return [
    {
      id: "kopf", klasse: "seite-kopf",
      html: `<h1>Gäste</h1><p class="seite-kopf__zahlen mono"><b>${gaeste.length}</b> Namen · <b>${gaeste.filter((p) => p.dabei).length}</b> angemeldet · <b>${gaeste.filter((p) => p.online).length}</b> online${alle.length > gaeste.length ? ` · ${alle.length - gaeste.length} Bots` : ""}</p>`,
    },
    {
      id: "eintragen", klasse: "rp",
      html: `<p class="rp__kopf mono">Namen eintragen</p>
        <p class="rp__hilfe">Eine Zeile pro Person (Komma oder Semikolon geht auch). Die Namen stehen dann zur Auswahl, wenn sich jemand anmeldet. Sie liegen nur im Speicher des Servers – nicht im öffentlichen Code.</p>
        <textarea class="feld feld--dunkel" data-namen rows="6" placeholder="Anna Beispiel&#10;Ben Muster&#10;…"></textarea>
        <div class="reihe"><button class="knopf knopf--gelb" data-tu="gaeste">Namen hinzufügen</button></div>`,
    },
    {
      id: "offen", klasse: "rp rp--flach",
      html: `<label class="haken"><input type="checkbox" data-feld-aktion='{"a":"beitretenOffen"}' data-feld-name="offen" ${R.s.beitretenOffen !== false ? "checked" : ""}> Neue Namen dürfen sich selbst eintragen <span class="rp__hilfe">(aus = nur Namen aus der Liste)</span></label>`,
    },
    { id: "suche", klasse: "rp rp--flach", html: `<input class="feld feld--dunkel" type="search" placeholder="Suchen …" data-suche aria-label="Gäste suchen">`, danach: (el) => { const s = el.querySelector("input"); s.value = R.suche || ""; s.addEventListener("input", () => { R.suche = s.value; planeRender(); }); } },
    {
      id: "liste", klasse: "gastliste",
      html: liste.map((p) => {
        const t = teamVon(p.id);
        const zust = p.bot ? ["bot", "Bot"] : p.online ? ["online", "Online"] : p.dabei ? ["dabei", "Angemeldet"] : ["fehlt", "Noch nicht da"];
        return `<div class="gast">
          ${avatarHtml(p, "ava--s")}
          <span class="gast__name"><b>${esc(p.name)}</b><small class="mono">#${p.nr}${t ? ` · ${esc(t.name)}` : ""}</small></span>
          <span class="gast__zust gast__zust--${zust[0]} mono">${zust[1]}</span>
          <span class="gast__knoepfe">
            <button class="knopf knopf--mini knopf--dunkel" data-tu="umbenennen" data-arg="${esc(p.id)}">Umbenennen</button>
            ${p.dabei && !p.bot ? `<button class="knopf knopf--mini knopf--dunkel" ${X({ a: "gastFreigeben", p: p.id })} data-ok="${esc(p.name)} abmelden?" data-oktext="Das Gerät wird abgemeldet. Die Person kann sich danach auf einem anderen Gerät mit demselben Namen anmelden." data-okknopf="Abmelden">Abmelden</button>` : ""}
            <button class="knopf knopf--mini knopf--dunkel" ${X({ a: "gastLoeschen", p: p.id })} data-ok="${esc(p.name)} löschen?" data-oktext="Name, Avatar und Team-Zuordnung verschwinden. Punkte des Teams bleiben." data-okknopf="Löschen">Löschen</button>
          </span>
        </div>`;
      }).join("") || `<p class="rp__hilfe">${suche ? "Kein Treffer." : "Noch keine Gäste. Trag oben Namen ein oder öffne die Gästeseite."}</p>`,
    },
  ];
}

// ───────────────────────── Punkte ─────────────────────────
function punkteBloecke() {
  const ts = teams();
  const intern = R.a.punkte || {};
  const sichtbar = R.a.punkteSichtbar || {};
  const runden = R.inhalt.programm.filter((k) => k.art === "quiz" || k.art === "spiel");
  const sortiert = [...ts].sort((a, b) => (intern[b.id]?.gesamt || 0) - (intern[a.id]?.gesamt || 0));
  const bl = [{ id: "kopf", klasse: "seite-kopf", html: `<h1>Punkte</h1><div class="reihe"><button class="knopf knopf--gelb" ${X({ a: "buehne", modus: "stand" })}>Punktestand auf die Bühne</button><button class="knopf knopf--dunkel" ${X({ a: "buehne", modus: null })}>Bühne zurück zum Programm</button></div>` }];
  if (!ts.length) return [...bl, { id: "leer", klasse: "rp", html: `<p>Noch keine Teams. Die Auslosung findest du im Ablauf unter „Auslosung“.</p>` }];
  bl.push({
    id: "karten", klasse: "punktkarten",
    html: sortiert.map((t, i) => {
      const f = farbe(t);
      const p = intern[t.id] || { gesamt: 0, runden: {}, extra: 0 };
      return `<div class="pkk" style="--tf:${f.hex};--tt:${f.text}">
        <div class="pkk__kopf"><span class="mono">${i + 1}.</span>${flaggeHtml(t.flagge, "flagge--s")}<b>${esc(t.name)}</b></div>
        <p class="pkk__summe">${pkt(p.gesamt)}<small class="mono">aufgedeckt ${pkt(sichtbar[t.id]?.gesamt || 0)}</small></p>
        <ul>${runden.map((k) => `<li><span>${esc(k.titel)}</span><b>${pkt(p.runden?.[k.id])}</b></li>`).join("")}<li><span>Extra & Minispiele</span><b>${pkt(p.extra)}</b></li></ul>
      </div>`;
    }).join(""),
  });
  bl.push({
    id: "extra-form", klasse: "rp",
    html: `<p class="rp__kopf mono">Extrapunkte vergeben</p>
      <div class="los-zeile">
        <select class="feld feld--dunkel feld--klein" data-extra-team>${ts.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select>
        <input class="feld feld--dunkel feld--klein feld--zahl" data-extra-n type="number" step="0.5" value="1" aria-label="Punkte">
        <input class="feld feld--dunkel feld--klein" data-extra-grund maxlength="40" placeholder="Grund, z. B. Bester Teamname">
        <button class="knopf knopf--klein knopf--gelb" data-tu="extra">Vergeben</button>
      </div>`,
  });
  const extras = R.s.extra || [];
  bl.push({
    id: "extra-liste", klasse: "rp",
    html: `<p class="rp__kopf mono">Vergebene Extrapunkte · ${extras.length}</p>${extras.length ? `<ol class="extraliste">${extras.map((e, i) => { const t = ts.find((x) => x.id === e.team); return `<li style="--tf:${farbe(t).hex}"><b>${esc(t?.name || e.team)}</b><span>${esc(e.grund)}</span><b>${e.n > 0 ? "+" : ""}${pkt(e.n)}</b><button class="knopf knopf--mini knopf--dunkel" ${X({ a: "extraWeg", i })} data-ok="Extrapunkte entfernen?" data-okknopf="Entfernen">✕</button></li>`; }).join("")}</ol>` : "<p class='rp__hilfe'>Noch keine.</p>"}`,
  });
  return bl;
}

// ───────────────────────── Spiele & Leinwand ─────────────────────────
const SPIELNAME = { geschenke: "Geschenkejagd", eis: "Eisscholle", schlitten: "Schlitten-Stopp" };
const SPIELPHASE = { bereit: "wartet auf deinen Start", countdown: "Countdown", laeuft: "läuft", ende: "vorbei" };
const SL_TAKT = { warten: "gleich", musik: "Musik läuft", greifen: "Stopp – alle suchen einen Schlitten", pause: "kurze Pause", ende: "vorbei" };

// Steuerkarte für ein laufendes Minispiel – in der Regie und im Reiter „Spiele“ gleich
function minispielKarteHtml(ms, kompakt = false) {
  const drin = ms.teilnehmer.filter((p) => !(ms.raus || []).includes(p));
  const rang = ms.phase === "ende" ? (ms.ergebnis?.rang || []) : ms.art === "geschenke"
    ? ms.teilnehmer.map((p) => ({ p, n: ms.punkte?.[p] || 0 })).sort((a, b) => b.n - a.n)
    : drin.map((p) => ({ p, n: ms.art === "eis" ? "auf dem Eis" : "im Spiel" }));
  let mitte = "";
  if (ms.phase === "bereit") {
    mitte = `<p class="ms-bereit">Alle sind im Dorf und sehen „Macht euch bereit“. ${ms.teilnehmer.length} spielen mit – wer jetzt noch kommt, ist auch dabei.${ms.art === "eis" ? " <b>Eisscholle:</b> Starte erst, wenn alle über den Steg auf der Scholle stehen (im Dorf zu sehen). Wer beim Start nicht drauf ist, ist raus." : ""}</p>
      <button class="knopf knopf--gelb knopf--gross knopf--breit ms-los" ${X({ a: "minispielLos" })}>▶ Countdown starten</button>`;
  } else if (ms.phase === "countdown" || ms.phase === "laeuft") {
    const ziel = ms.phase === "countdown" ? ms.start : ms.art === "schlitten" ? null : ms.ende;
    if (ziel) mitte = `<p class="grossuhr"><span data-ende="${ziel}"></span><small class="mono">${ms.phase === "countdown" ? "bis zum Start" : "bis zum Ende"}</small></p>`;
    if (ms.art === "schlitten" && ms.phase === "laeuft" && ms.sl) {
      const frei = (ms.sl.schlitten || []).filter((x) => !x.p).length;
      mitte += `<p class="ms-sl"><b>Runde ${ms.sl.runde || 1}</b> · ${esc(SL_TAKT[ms.sl.takt] || "")}${ms.sl.takt === "greifen" ? ` · ${frei} frei` : ""}<br><small class="mono">${drin.length} noch im Spiel · ${ms.raus.length} raus</small></p>`;
    }
  }
  const liste = kompakt && ms.phase !== "ende" ? "" : `<ol class="msrang">${rang.slice(0, kompakt ? 5 : 12).map((r, i) => `<li>${avatarHtml(person(r.p), "ava--s")}<span>${i + 1}. ${esc(nameVon(r.p))}</span><b>${typeof r.n === "number" ? r.n : esc(r.n)}</b></li>`).join("")}</ol>`;
  const bonus = ms.phase === "ende" && ms.ergebnis?.teams?.length ? `<p class="rp__hilfe">Bonus: ${ms.ergebnis.teams.filter((t) => t.bonus).map((t) => `${esc(teams().find((x) => x.id === t.team)?.name || t.team)} +${t.bonus}`).join(" · ") || "keiner"}</p>` : "";
  const knopf = ms.phase === "bereit"
    ? `<button class="knopf knopf--dunkel knopf--klein" ${X({ a: "minispielStopp" })}>Abbrechen</button>`
    : ms.phase !== "ende"
      ? `<button class="knopf knopf--rot ${kompakt ? "knopf--klein" : ""}" ${X({ a: "minispielStopp" })} data-ok="Minispiel jetzt beenden?" data-oktext="Es wird sofort ausgewertet." data-okknopf="Beenden">Jetzt beenden & auswerten</button>`
      : `<button class="knopf knopf--dunkel ${kompakt ? "knopf--klein" : ""}" ${X({ a: "minispielWeg" })}>Ergebnis ausblenden</button>`;
  return `<p class="rp__kopf mono">${SPIELNAME[ms.art] || ms.art} · ${SPIELPHASE[ms.phase] || ms.phase}</p>${mitte}${liste}${bonus}<div class="reihe">${knopf}</div>`;
}

function spielKarteHtml(art, text, dauern, vorgabe, gesperrt) {
  const dauer = dauern ? `<label class="mono">Dauer <select class="feld feld--dunkel feld--klein" data-dauer="${art}">${dauern.map((d) => `<option value="${d}" ${d === vorgabe ? "selected" : ""}>${d} s</option>`).join("")}</select></label>` : `<span class="mono rp__hilfe">so lange, bis eine*r übrig ist</span>`;
  return `<div class="rp spk">
      <p class="rp__kopf mono">Minispiel · ${SPIELNAME[art]}</p>
      <p>${text}</p>
      <div class="los-zeile">${dauer}
      <label class="haken"><input type="checkbox" data-zaehlt="${art}" checked> Bonus für Teams (3 · 2 · 1)</label></div>
      <button class="knopf knopf--gelb" data-tu="minispiel" data-arg="${art}" ${gesperrt ? "disabled" : ""}>Alle ins Dorf holen</button>
    </div>`;
}

function spieleBloecke() {
  const ms = R.s.minispiel;
  const lw = R.s.leinwand || {};
  const bl = [{ id: "kopf", klasse: "seite-kopf", html: `<h1>Spiele & Leinwand</h1><p class="rp__hilfe">Ein Klick holt alle ins Dorf und zeigt „Macht euch bereit“. Den Countdown startest du, wenn alle da sind.</p>` }];
  if (ms) bl.push({ id: "ms-" + ms.id + ms.phase + (ms.sl?.runde || ""), klasse: "rp rp--wichtig", html: minispielKarteHtml(ms) });
  const gesperrt = ms && ms.phase !== "ende";
  bl.push({
    id: "spiele" + (gesperrt ? "-zu" : ""), klasse: "spielkarten",
    html: spielKarteHtml("geschenke", "Überall im Dorf liegen Geschenke – auch auf der Eisscholle. Wer drüberläuft, sammelt ein. Wer geschubst wird, verliert eins.", [30, 45, 60, 90, 120], 60, gesperrt)
      + spielKarteHtml("eis", "Alle stehen auf dem zugefrorenen See. Das Eis schmilzt. Schubst euch runter – wer zuletzt steht, gewinnt.", [45, 60, 90, 120], 90, gesperrt)
      + spielKarteHtml("schlitten", "Reise nach Jerusalem mit Schlitten: Musik läuft, alle laufen um den Baum. Bei Stopp fallen Schlitten vom Himmel – einer weniger als Leute. Schubsen ist erlaubt.", null, null, gesperrt),
  });
  bl.push({
    id: "leinwand", klasse: "rp lwk",
    html: `<div><p class="rp__kopf mono">Gemeinsame Leinwand · ${R.a.pixel || 0} Pixel gemalt</p><canvas class="lw-mini" width="${LEINWAND.b}" height="${LEINWAND.h}" data-lwmini></canvas></div>
      <div class="lwk__steuer">
        <p class="rp__status"><span class="punkt ${lw.gesperrt ? "" : "punkt--gruen"}"></span>${lw.gesperrt ? "Gesperrt – niemand kann malen." : `Offen · ${lw.abklingzeit} s Pause zwischen zwei Pixeln`}</p>
        <button class="knopf ${lw.gesperrt ? "knopf--gelb" : "knopf--dunkel"}" ${X({ a: "leinwand", gesperrt: !lw.gesperrt })}>${lw.gesperrt ? "Leinwand öffnen" : "Leinwand sperren"}</button>
        <p class="rp__kopf mono">Pause zwischen zwei Pixeln</p>
        <div class="seg">${[0, 2, 4, 8, 15, 30].map((s) => `<button class="seg__k ${lw.abklingzeit === s ? "is-an" : ""}" ${X({ a: "leinwand", abklingzeit: s })}>${s} s</button>`).join("")}</div>
        <div class="reihe"><button class="knopf knopf--gelb" ${X({ a: "zeitraffer" })}>Zeitraffer auf die Bühne</button>
        <button class="knopf knopf--dunkel" ${X({ a: "leinwandLeeren" })} data-ok="Leinwand leeren?" data-oktext="Alle Pixel und der Zeitraffer werden gelöscht." data-okknopf="Leeren">Leinwand leeren</button></div>
      </div>`,
    danach: () => malLeinwand(),
  });
  const ergebnisse = R.s.ergebnisse || [];
  if (ergebnisse.length) {
    bl.push({
      id: "verlauf", klasse: "rp",
      html: `<p class="rp__kopf mono">Bisherige Minispiele</p><ol class="extraliste">${ergebnisse.map((e) => `<li><b>${SPIELNAME[e.art] || e.art}</b><span>${uhrzeit(e.t).slice(0, 5)} · Sieg: ${esc(nameVon(e.rang?.[0]?.p))}</span><span>${(e.teams || []).filter((t) => t.bonus).map((t) => `${esc(teams().find((x) => x.id === t.team)?.name || "")} +${t.bonus}`).join(" · ")}</span></li>`).join("")}</ol>`,
    });
  }
  return bl;
}

function malLeinwand() {
  const c = $("[data-lwmini]");
  if (!c) return;
  const g = c.getContext("2d");
  const img = g.createImageData(LEINWAND.b, LEINWAND.h);
  const rgb = PALETTE.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  for (let i = 0; i < R.lw.length; i++) {
    const [r, gg, b] = rgb[R.lw[i]] || rgb[0];
    img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
function malPixel(i) {
  const c = $("[data-lwmini]");
  if (!c) return;
  const g = c.getContext("2d");
  g.fillStyle = PALETTE[R.lw[i]] || PALETTE[0];
  g.fillRect(i % LEINWAND.b, Math.floor(i / LEINWAND.b), 1, 1);
}

// ───────────────────────── System & Test ─────────────────────────
function systemBloecke() {
  const z = R.a.zaehler || { n: 0 };
  const bots = [...R.leute.values()].filter((p) => p.bot).length;
  return [
    { id: "kopf", klasse: "seite-kopf", html: `<h1>System & Test</h1>` },
    {
      id: "test", klasse: "rp",
      html: `<p class="rp__kopf mono">Den Abend proben</p>
        <ol class="schritte">
          <li><b>Test-Bots</b> holen: Sie laufen durchs Dorf, malen, melden sich bei Black Stories, beantworten Quizfragen und spielen Minispiele mit.</li>
          <li>Die <a href="/" target="_blank" rel="noopener">Gästeseite</a> in einem <b>privaten Fenster</b> öffnen und mit einem Testnamen anmelden. Für eine zweite Person ein weiteres privates Fenster oder das Handy nehmen.</li>
          <li>Den <a href="/?beamer" target="_blank" rel="noopener">Beamer</a> in einem eigenen Fenster öffnen – das teilst du am Abend in Teams.</li>
          <li>Im Bereich <b>Abend</b> den Ablauf von oben nach unten durchklicken.</li>
          <li>Danach hier <b>Abend zurücksetzen</b> und die Bots auf 0 stellen.</li>
        </ol>
        <p class="rp__kopf mono">Test-Bots · gerade ${bots}</p>
        <div class="seg">${[0, 3, 6, 9, 12].map((n) => `<button class="seg__k ${n === bots ? "is-an" : ""}" ${X({ a: "bots", n })}>${n}</button>`).join("")}</div>`,
    },
    {
      id: "zaehler", klasse: "rp",
      html: `<p class="rp__kopf mono">Verbrauch bei Cloudflare (Gratis-Tarif)</p>
        <p class="grosszahl">${z.n.toLocaleString("de-DE")} <small class="mono">Nachrichten heute (UTC)</small></p>
        <p class="rp__hilfe">Grenze: 100.000 Anfragen pro Tag. 20 Nachrichten über die Live-Verbindung zählen wie 1 Anfrage – heute also etwa ${Math.ceil(z.n / 20).toLocaleString("de-DE")} Anfragen. Ein Abend mit 40 Gästen braucht grob 15.000–30.000. Der Zähler beginnt um 1 Uhr nachts (deutsche Zeit) bei null.</p>`,
    },
    {
      id: "reset", klasse: "rp rp--gefahr",
      html: `<p class="rp__kopf mono">Zurücksetzen</p>
        <div class="reset">
          <div><b>Abend zurücksetzen</b><p class="rp__hilfe">Programm, Teams, Antworten, Punkte, Minispiele → wie am Anfang. Gäste, Avatare und Leinwand bleiben. Das Richtige nach der Probe.</p>
          <button class="knopf knopf--dunkel" ${X({ a: "zuruecksetzen", was: "abend" })} data-ok="Abend zurücksetzen?" data-oktext="Teams, Antworten, Punkte und der Stand aller Programmpunkte werden gelöscht. Gäste und Leinwand bleiben." data-okknopf="Zurücksetzen">Abend zurücksetzen</button></div>
          <div><b>Alles löschen</b><p class="rp__hilfe">Zusätzlich alle Gäste und die Leinwand. Fragen und Geschichten bleiben.</p>
          <button class="knopf knopf--rot" data-tu="allesLoeschen">Alles löschen …</button></div>
        </div>`,
    },
    {
      id: "abmelden", klasse: "rp",
      html: `<p class="rp__kopf mono">Regiepult</p><p class="rp__hilfe">Du bleibst angemeldet, bis du dieses Fenster schließt. Ein zweites Gerät (z. B. Handy als Fernbedienung für die Stempel) kann sich gleichzeitig anmelden.</p><button class="knopf knopf--dunkel" data-tu="abmelden">Abmelden</button>`,
    },
  ];
}

start();
