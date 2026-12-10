// Redaktion im Regiepult: Inhalte des Abends bearbeiten (Programm, Geschichten, Fragen, Teams-Räume, Medien).
// Gespeichert wird nur im Speicher des Servers – das Repo ist öffentlich.
import { $, $$, esc, zweistellig, meldung, frage } from "./ui.js";
import { KAPITELARTEN } from "./gemeinsam.js";

const nr2 = (n) => zweistellig(n);
const neueId = (vor) => vor + Math.random().toString(36).slice(2, 6);
const hol = (obj, pfad) => pfad.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
function setze(obj, pfad, wert) {
  const teile = pfad.split(".");
  const letzt = teile.pop();
  const ziel = teile.reduce((o, k, i) => (o[k] ??= /^\d+$/.test(teile[i + 1] ?? letzt) ? [] : {}), obj);
  ziel[letzt] = wert;
}
const groesse = (b) => (b > 1e6 ? `${(b / 1e6).toFixed(1).replace(".", ",")} MB` : `${Math.round(b / 1000)} kB`);

const NEU = {
  ankommen: () => ({ id: neueId("k"), art: "ankommen", titel: "Ankommen", text: "", umfrage: { frage: "Wie kommst du heute an?", optionen: ["Option A", "Option B"] } }),
  stories: () => ({ id: neueId("k"), art: "stories", titel: "Black Stories", text: "", stories: [NEU_STORY()] }),
  teams: () => ({ id: neueId("k"), art: "teams", titel: "Auslosung", text: "", anzahl: 4 }),
  quiz: () => ({ id: neueId("k"), art: "quiz", typ: "text", titel: "Quizrunde", untertitel: "", text: "", fragen: [NEU_FRAGE()] }),
  spiel: () => ({ id: neueId("k"), art: "spiel", titel: "Spiel", text: "", links: [] }),
  finale: () => ({ id: neueId("k"), art: "finale", titel: "Siegerehrung", text: "" }),
};
const NEU_STORY = () => ({ id: neueId("s"), titel: "Neue Geschichte", text: "", loesung: "", tipps: [] });
const NEU_FRAGE = () => ({ id: neueId("f"), text: "", antwort: "", alternativen: [], punkte: 1, hinweis: "", bild: "", audio: "" });

export class Redaktion {
  constructor({ aktion, pw, inhalt, geaendert }) {
    this.aktion = aktion;
    this.pw = pw;
    this.entwurf = inhalt ? structuredClone(inhalt) : null;
    this.server = inhalt;
    this.dirty = false;
    this.wartet = false;
    this.geaendertCb = geaendert;
    this.medien = null;
    this.offen = new Set();
  }

  setzeInhalt(inhalt) {
    this.server = inhalt;
    if (this.wartet || !this.dirty || !this.entwurf) {
      this.entwurf = structuredClone(inhalt);
      this.dirty = false;
      this.wartet = false;
      this.render();
    } else {
      this.kopf();
    }
  }

  mount(el) {
    this.root = el;
    el.addEventListener("input", (e) => this.eingabe(e));
    el.addEventListener("change", (e) => this.eingabe(e, true));
    el.addEventListener("click", (e) => this.klick(e));
    this.render();
    if (!this.medien) this.ladeMedien();
  }

  update() { this.kopf(); }

  markiere() {
    if (!this.dirty) { this.dirty = true; this.kopf(); }
  }

  kopf() {
    const k = this.root?.querySelector("[data-rd-status]");
    if (!k) return;
    k.className = `rd-status mono ${this.dirty ? "is-dirty" : ""}`;
    k.textContent = this.dirty ? "Ungespeicherte Änderungen" : "Alles gespeichert";
    const s = this.root.querySelector("[data-rd=speichern]");
    if (s) s.disabled = !this.dirty;
    const v = this.root.querySelector("[data-rd=verwerfen]");
    if (v) v.disabled = !this.dirty;
  }

  // ───────────── Darstellung ─────────────
  render() {
    if (!this.root || !this.entwurf) return;
    const y = scrollY;
    const e = this.entwurf;
    this.root.innerHTML = `
      <div class="rd-leiste">
        <div><h1>Redaktion</h1><p class="rd-status mono" data-rd-status></p></div>
        <div class="reihe">
          <button class="knopf knopf--rot" data-rd="speichern">Speichern</button>
          <button class="knopf knopf--dunkel" data-rd="verwerfen">Verwerfen</button>
          <button class="knopf knopf--dunkel" data-rd="export" title="Als JSON-Datei sichern">Exportieren</button>
          <label class="knopf knopf--dunkel" title="JSON-Datei laden">Importieren<input type="file" accept="application/json,.json" data-rd-import hidden></label>
        </div>
      </div>
      <p class="rd-warnung"><b>Das Code-Repository ist öffentlich.</b> Echte Fragen, Lösungen und Namen gehören nur hierher: Sie werden im Speicher des Servers abgelegt, nicht im Code. Tipp: Nach dem Speichern einmal <b>Exportieren</b> – dann hast du eine Sicherung.</p>
      <div class="rd">
        <nav class="rd-nav">
          <a href="#rd-allgemein">Allgemein</a><a href="#rd-raeume">Teams-Räume</a>
          ${e.programm.map((k, i) => `<a href="#rd-k-${esc(k.id)}"><span class="mono">${nr2(i + 1)}</span>${esc(k.titel || "Ohne Titel")}</a>`).join("")}
          <a href="#rd-medien">Medien</a>
        </nav>
        <div class="rd-inhalt">
          ${this.allgemein(e)}
          ${this.raeume(e)}
          ${e.programm.map((k, i) => this.kapitel(k, i)).join("")}
          <section class="rd-karte rd-karte--neu"><p class="mono">Programmpunkt hinzufügen</p><div class="reihe">${Object.entries(KAPITELARTEN).map(([art, name]) => `<button class="knopf knopf--klein knopf--dunkel" data-rd="kapitelNeu" data-art="${art}">+ ${esc(name)}</button>`).join("")}</div></section>
          <section class="rd-karte" id="rd-medien"><h2>Medien</h2><div data-medien>${this.medienHtml()}</div></section>
        </div>
      </div>`;
    this.kopf();
    requestAnimationFrame(() => scrollTo(0, y));
  }

  feld(pfad, label, { typ = "text", art = "", wert, rows = 3, platz = "", breit = false, max } = {}) {
    const v = wert ?? hol(this.entwurf, pfad) ?? "";
    let anzeige = v;
    if (art === "zeilen") anzeige = (v || []).join("\n");
    if (art === "komma") anzeige = (v || []).join(", ");
    if (art === "links") anzeige = (v || []).map((l) => `${l.text} | ${l.url}`).join("\n");
    const attr = `data-pfad="${esc(pfad)}" ${art ? `data-art="${art}"` : ""} placeholder="${esc(platz)}" ${max ? `maxlength="${max}"` : ""}`;
    const input = typ === "textarea"
      ? `<textarea class="feld feld--dunkel" rows="${rows}" ${attr}>${esc(anzeige)}</textarea>`
      : `<input class="feld feld--dunkel" type="${typ}" ${attr} value="${esc(anzeige)}">`;
    return `<label class="rd-feld ${breit ? "rd-feld--breit" : ""}"><span class="mono">${esc(label)}</span>${input}</label>`;
  }

  allgemein(e) {
    return `<section class="rd-karte" id="rd-allgemein"><h2>Allgemein</h2><div class="rd-raster">
      ${this.feld("titel", "Titel", { max: 60 })}
      ${this.feld("team", "Team", { max: 60 })}
      ${this.feld("datum", "Datum", { typ: "date" })}
      ${this.feld("beginn", "Beginn", { typ: "time" })}
      ${this.feld("ende", "Ende", { typ: "time" })}
    </div></section>`;
  }

  raeume(e) {
    const r = Array.from({ length: 6 }, (_, i) => e.raeume?.[i] || { name: `Raum ${i + 1}`, url: "" });
    const h = e.hauptraum || { name: "Hauptraum", url: "" };
    const teams = window.regie?.s?.teams || [];
    return `<section class="rd-karte" id="rd-raeume"><h2>Teams-Räume</h2>
      <p class="rp__hilfe">Link in Teams: Besprechung öffnen → „Link zur Besprechung kopieren“. Raum 1 gehört zum Team auf Gleis 1, Raum 2 zum Team auf Gleis 2 usw. Die Links erscheinen im Team-Bereich der Gäste, sobald die Teams sichtbar sind – und im großen Hinweis, wenn du in der Regie „Ab in die Teams-Räume“ drückst.</p>
      <div class="rd-raum rd-raum--haupt"><span class="mono">★</span>${this.feld("hauptraum.name", "Hauptraum · Name", { wert: h.name, max: 40 })}${this.feld("hauptraum.url", "Link zum Hauptraum (alle zusammen)", { typ: "url", wert: h.url, breit: true })}</div>
      <div class="rd-raeume">${r.map((x, i) => `<div class="rd-raum"><span class="mono" title="${teams[i] ? esc(teams[i].name) : ""}">Gleis ${i + 1}${teams[i] ? `<br><small>${esc(teams[i].name)}</small>` : ""}</span>${this.feld(`raeume.${i}.name`, "Name", { wert: x.name, max: 40 })}${this.feld(`raeume.${i}.url`, "Link (https://teams.microsoft.com/…)", { typ: "url", wert: x.url, breit: true })}</div>`).join("")}</div>
    </section>`;
  }

  kapitel(k, i) {
    const p = `programm.${i}`;
    const n = this.entwurf.programm.length;
    let teil = "";
    if (k.art === "ankommen") {
      teil = `<div class="rd-raster">${this.feld(`${p}.umfrage.frage`, "Umfrage: Frage", { max: 100 })}${this.feld(`${p}.umfrage.optionen`, "Antworten (eine pro Zeile, 2–6)", { typ: "textarea", art: "zeilen", rows: 4 })}</div>`;
    } else if (k.art === "stories") {
      teil = `<div class="rd-liste">${(k.stories || []).map((s, j) => this.story(p, s, j, k.stories.length)).join("")}</div>
        <button class="knopf knopf--klein knopf--gelb" data-rd="storyNeu" data-pfad="${p}">+ Geschichte</button>`;
    } else if (k.art === "teams") {
      teil = `<label class="rd-feld"><span class="mono">Anzahl Teams</span><select class="feld feld--dunkel" data-pfad="${p}.anzahl" data-art="zahl">${[2, 3, 4, 5, 6].map((x) => `<option ${x === (k.anzahl || 4) ? "selected" : ""}>${x}</option>`).join("")}</select></label>`;
    } else if (k.art === "quiz") {
      teil = `<label class="rd-feld"><span class="mono">Art der Runde</span><select class="feld feld--dunkel" data-pfad="${p}.typ" data-neu-zeichnen>${[["text", "Text-Fragen"], ["bild", "Bilderrunde"], ["musik", "Musikrunde"]].map(([w, t]) => `<option value="${w}" ${k.typ === w ? "selected" : ""}>${t}</option>`).join("")}</select></label>
        <div class="rd-liste">${(k.fragen || []).map((f, j) => this.quizfrage(p, k, f, j)).join("")}</div>
        <div class="reihe"><button class="knopf knopf--klein knopf--gelb" data-rd="frageNeu" data-pfad="${p}">+ Frage</button>
        <button class="knopf knopf--klein knopf--dunkel" data-rd="fragenEinfuegen" data-pfad="${p}" title="Viele Fragen auf einmal aus einer Liste oder aus Excel">Fragen einfügen …</button></div>`;
    } else if (k.art === "spiel") {
      teil = this.feld(`${p}.links`, "Links (eine Zeile: Name | https://…)", { typ: "textarea", art: "links", rows: 3, platz: "City Guesser | https://virtualvacation.us/guess" });
    }
    return `<section class="rd-karte rd-kapitel" id="rd-k-${esc(k.id)}">
      <div class="rd-kapitel__kopf">
        <span class="rd-nr mono">${nr2(i + 1)}</span><span class="etikett">${esc(KAPITELARTEN[k.art] || k.art)}</span>
        <span class="rd-knoepfe">
          <button class="knopf knopf--mini knopf--dunkel" data-rd="hoch" data-pfad="programm" data-i="${i}" ${i === 0 ? "disabled" : ""} title="Nach oben">↑</button>
          <button class="knopf knopf--mini knopf--dunkel" data-rd="runter" data-pfad="programm" data-i="${i}" ${i === n - 1 ? "disabled" : ""} title="Nach unten">↓</button>
          <button class="knopf knopf--mini knopf--dunkel" data-rd="weg" data-pfad="programm" data-i="${i}" data-was="den Programmpunkt „${esc(k.titel)}“" title="Löschen">✕</button>
        </span>
      </div>
      <div class="rd-raster">${this.feld(`${p}.titel`, "Titel", { max: 60 })}${this.feld(`${p}.untertitel`, "Untertitel (optional)", { max: 80 })}</div>
      ${this.feld(`${p}.text`, "Text auf der Bühne", { typ: "textarea", rows: 2, breit: true })}
      ${teil}
    </section>`;
  }

  story(p, s, j, n) {
    const sp = `${p}.stories.${j}`;
    return `<div class="rd-eintrag">
      <div class="rd-eintrag__kopf"><span class="mono">Geschichte ${j + 1}</span><span class="rd-knoepfe">
        <button class="knopf knopf--mini knopf--dunkel" data-rd="hoch" data-pfad="${p}.stories" data-i="${j}" ${j === 0 ? "disabled" : ""}>↑</button>
        <button class="knopf knopf--mini knopf--dunkel" data-rd="runter" data-pfad="${p}.stories" data-i="${j}" ${j === n - 1 ? "disabled" : ""}>↓</button>
        <button class="knopf knopf--mini knopf--dunkel" data-rd="weg" data-pfad="${p}.stories" data-i="${j}" data-was="die Geschichte „${esc(s.titel)}“">✕</button></span></div>
      ${this.feld(`${sp}.titel`, "Titel", { max: 60 })}
      ${this.feld(`${sp}.text`, "Rätsel (das sehen alle)", { typ: "textarea", rows: 3 })}
      ${this.feld(`${sp}.loesung`, "Lösung (erst sichtbar, wenn du sie zeigst)", { typ: "textarea", rows: 3 })}
      ${this.feld(`${sp}.tipps`, "Tipps (einer pro Zeile)", { typ: "textarea", art: "zeilen", rows: 2 })}
    </div>`;
  }

  quizfrage(p, k, f, j) {
    const fp = `${p}.fragen.${j}`;
    const n = k.fragen.length;
    const bild = k.typ === "bild" || f.bild;
    const audio = k.typ === "musik" || f.audio || f.spotify;
    return `<div class="rd-eintrag">
      <div class="rd-eintrag__kopf"><span class="mono">Frage ${j + 1}</span><span class="rd-knoepfe">
        <button class="knopf knopf--mini knopf--dunkel" data-rd="hoch" data-pfad="${p}.fragen" data-i="${j}" ${j === 0 ? "disabled" : ""}>↑</button>
        <button class="knopf knopf--mini knopf--dunkel" data-rd="runter" data-pfad="${p}.fragen" data-i="${j}" ${j === n - 1 ? "disabled" : ""}>↓</button>
        <button class="knopf knopf--mini knopf--dunkel" data-rd="weg" data-pfad="${p}.fragen" data-i="${j}" data-was="Frage ${j + 1}">✕</button></span></div>
      ${this.feld(`${fp}.text`, "Frage", { typ: "textarea", rows: 2 })}
      <div class="rd-raster">
        ${this.feld(`${fp}.antwort`, "Lösung", { max: 160 })}
        ${this.feld(`${fp}.alternativen`, "Auch richtig (mit Komma)", { art: "komma" })}
        ${this.feld(`${fp}.punkte`, "Punkte", { typ: "number", art: "zahl" })}
        ${this.feld(`${fp}.hinweis`, "Hinweis (optional)", { max: 160 })}
      </div>
      ${bild ? this.medienFeld(`${fp}.bild`, "Bild", f.bild, "image/*") : ""}
      ${audio ? `<div class="rd-musik">
        <p class="rp__hilfe"><b>Spotify:</b> Lied in Spotify öffnen → „Teilen“ → „Songlink kopieren“. Läuft bei allen gleichzeitig; ohne Spotify-Anmeldung spielt Spotify nur eine 30-Sekunden-Hörprobe. Titel und Cover sehen die Gäste erst bei der Auflösung. <b>MP3</b> (bis 10 MB) geht immer und dient als Ersatz.</p>
        ${this.feld(`${fp}.spotify`, "Spotify-Link (https://open.spotify.com/track/…)", { breit: true, platz: "https://open.spotify.com/track/…" })}
        ${this.medienFeld(`${fp}.audio`, "MP3", f.audio, "audio/*")}
        <div class="rd-raster">
          ${this.feld(`${fp}.audioStart`, "Start bei Sekunde", { typ: "number", art: "zahl" })}
          ${this.feld(`${fp}.audioDauer`, "Länge in Sekunden (leer = bis Ende)", { typ: "number", art: "zahl" })}
        </div>
      </div>` : ""}
    </div>`;
  }

  medienFeld(pfad, label, wert, accept) {
    const vorschau = !wert ? "" : accept.startsWith("image") ? `<img src="${esc(wert)}" alt="" class="rd-medium">` : `<audio src="${esc(wert)}" controls preload="none" class="rd-medium"></audio>`;
    return `<div class="rd-mfeld">
      ${this.feld(pfad, `${label} (Link oder hochladen)`, { typ: "text", breit: true })}
      <label class="knopf knopf--klein knopf--dunkel">Hochladen<input type="file" accept="${accept}" data-rd-hoch="${esc(pfad)}" hidden></label>
      <span class="rd-mfeld__vorschau" data-vorschau="${esc(pfad)}">${vorschau}</span>
    </div>`;
  }

  medienHtml() {
    if (!this.medien) return `<p class="rp__hilfe">Lädt …</p>`;
    return `<p class="rp__hilfe">Bilder (PNG, JPG, WebP, GIF, SVG, bis 4 MB) und Audio (MP3, WAV, OGG, M4A, bis 10 MB). Große Fotos werden beim Hochladen automatisch verkleinert. Bei langen Liedern in der Frage „Start bei Sekunde“ und „Länge“ eintragen.</p>
      <label class="knopf knopf--gelb">Dateien hochladen<input type="file" multiple accept="image/*,audio/*" data-rd-hoch="" hidden></label>
      <ul class="rd-medien">${this.medien.map((m) => `<li>
        ${m.typ.startsWith("image") ? `<img src="/medien/${esc(m.id)}" alt="" loading="lazy">` : `<audio src="/medien/${esc(m.id)}" controls preload="none"></audio>`}
        <span><b>${esc(m.name || m.id)}</b><small class="mono">${groesse(m.groesse)} · /medien/${esc(m.id)}</small></span>
        <button class="knopf knopf--mini knopf--dunkel" data-rd="kopieren" data-url="/medien/${esc(m.id)}">Link kopieren</button>
        <button class="knopf knopf--mini knopf--dunkel" data-rd="medienWeg" data-id="${esc(m.id)}">✕</button>
      </li>`).join("") || "<li class='rp__hilfe'>Noch keine Dateien.</li>"}</ul>`;
  }

  // ───────────── Eingaben ─────────────
  eingabe(e, change = false) {
    const el = e.target;
    if (el.matches("[data-rd-import]") && change) return this.importieren(el);
    if (el.matches("[data-rd-hoch]") && change) return this.hochladenAus(el);
    const pfad = el.dataset.pfad;
    if (!pfad) return;
    const art = el.dataset.art;
    let v = el.value;
    if (art === "zeilen") v = v.split("\n").map((x) => x.trim()).filter(Boolean);
    else if (art === "komma") v = v.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    else if (art === "zahl") v = v === "" ? 0 : Number(v);
    else if (art === "links") v = v.split("\n").map((z) => { const [t, ...u] = z.split("|"); return { text: (t || "").trim(), url: u.join("|").trim() }; }).filter((l) => l.text || l.url);
    setze(this.entwurf, pfad, v);
    this.markiere();
    if (change && el.hasAttribute("data-neu-zeichnen")) this.render();
    if (pfad.endsWith(".titel") && /^programm\.\d+\.titel$/.test(pfad)) {
      const i = Number(pfad.split(".")[1]);
      const a = this.root.querySelectorAll(".rd-nav a")[i + 2];
      if (a) a.innerHTML = `<span class="mono">${nr2(i + 1)}</span>${esc(v || "Ohne Titel")}`;
    }
    if (change && /\.(bild|audio)$/.test(pfad)) this.vorschau(pfad, v);
  }

  vorschau(pfad, url) {
    const ort = this.root.querySelector(`[data-vorschau="${CSS.escape(pfad)}"]`);
    if (!ort) return;
    ort.innerHTML = !url ? "" : pfad.endsWith(".bild") ? `<img src="${esc(url)}" alt="" class="rd-medium">` : `<audio src="${esc(url)}" controls preload="none" class="rd-medium"></audio>`;
  }

  async klick(e) {
    const b = e.target.closest("[data-rd]");
    if (!b || b.disabled) return;
    const was = b.dataset.rd;
    const pfad = b.dataset.pfad;
    const i = Number(b.dataset.i);
    if (was === "speichern") return this.speichern();
    if (was === "verwerfen") {
      const r = await frage({ titel: "Änderungen verwerfen?", text: "Alles seit dem letzten Speichern geht verloren.", knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Verwerfen", wert: true, klasse: "knopf--rot" }] });
      if (r.wert) { this.entwurf = structuredClone(this.server); this.dirty = false; this.render(); }
      return;
    }
    if (was === "export") return this.exportieren();
    if (was === "hoch" || was === "runter") {
      const liste = hol(this.entwurf, pfad);
      const j = was === "hoch" ? i - 1 : i + 1;
      if (!liste || j < 0 || j >= liste.length) return;
      [liste[i], liste[j]] = [liste[j], liste[i]];
      this.markiere();
      return this.render();
    }
    if (was === "weg") {
      const r = await frage({ titel: "Löschen?", text: `Soll ${b.dataset.was || "der Eintrag"} gelöscht werden? Erst „Speichern“ macht es endgültig.`, knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Löschen", wert: true, klasse: "knopf--rot" }] });
      if (!r.wert) return;
      hol(this.entwurf, pfad).splice(i, 1);
      this.markiere();
      return this.render();
    }
    if (was === "kapitelNeu") {
      const k = NEU[b.dataset.art]();
      this.entwurf.programm.push(k);
      this.markiere();
      this.render();
      requestAnimationFrame(() => this.root.querySelector(`#rd-k-${CSS.escape(k.id)}`)?.scrollIntoView({ block: "start" }));
      return;
    }
    if (was === "storyNeu") { (hol(this.entwurf, pfad).stories ||= []).push(NEU_STORY()); this.markiere(); return this.render(); }
    if (was === "frageNeu") { (hol(this.entwurf, pfad).fragen ||= []).push(NEU_FRAGE()); this.markiere(); return this.render(); }
    if (was === "fragenEinfuegen") return this.fragenEinfuegen(pfad);
    if (was === "kopieren") {
      const url = location.origin + b.dataset.url;
      try { await navigator.clipboard.writeText(b.dataset.url); meldung(`Kopiert: ${b.dataset.url}`); } catch { meldung(url); }
      return;
    }
    if (was === "medienWeg") {
      const r = await frage({ titel: "Datei löschen?", text: "Fragen, die diese Datei benutzen, zeigen sie dann nicht mehr.", knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Löschen", wert: true, klasse: "knopf--rot" }] });
      if (!r.wert) return;
      await fetch(`/api/admin/medien/${encodeURIComponent(b.dataset.id)}`, { method: "DELETE", headers: { "x-admin": this.pw() } });
      return this.ladeMedien();
    }
  }

  // Viele Fragen auf einmal: eine Frage pro Zeile, Lösung mit Tab (aus Excel) oder „|“ getrennt.
  async fragenEinfuegen(pfad) {
    const k = hol(this.entwurf, pfad);
    if (!k) return;
    const r = await frage({
      titel: "Fragen einfügen",
      text: "Eine Frage pro Zeile. Lösung dahinter, getrennt mit „|“ – oder zwei Spalten direkt aus Excel kopieren. Optional dahinter: weitere richtige Antworten (mit Komma) und Punkte.",
      html: `<label class="dialog__feld"><span class="mono">Fragen</span><textarea class="feld rd-einfuegen" name="liste" rows="9" spellcheck="false" placeholder="Wie heißt die Hauptstadt von Frankreich? | Paris\nWie viele Beine hat eine Spinne? | 8 | acht\nWelcher Planet ist der größte? | Jupiter | | 2"></textarea></label>
        <div class="reihe"><label class="haken"><input type="radio" name="wie" value="dazu" checked> an die Liste anhängen</label>
        <label class="haken"><input type="radio" name="wie" value="ersetzen"> alle ${(k.fragen || []).length} Fragen ersetzen</label></div>`,
      knoepfe: [{ text: "Abbrechen", wert: false, klasse: "knopf--leise" }, { text: "Einfügen", wert: true, klasse: "knopf--tinte" }],
    });
    if (!r.wert) return;
    const { fragen, fehler } = Redaktion.fragenAusText(r.daten.liste || "");
    if (!fragen.length) { meldung(fehler.length ? `Keine Frage erkannt. Zeile ${fehler.join(", ")}: Lösung fehlt (mit „|“ trennen).` : "Keine Frage erkannt."); return; }
    const leer = (f) => !f.text?.trim() && !f.antwort?.trim() && !f.bild && !f.audio;
    k.fragen = r.daten.wie === "ersetzen" ? fragen : [...(k.fragen || []).filter((f) => !leer(f)), ...fragen];
    const zuviel = Math.max(0, k.fragen.length - 30);
    if (zuviel) k.fragen = k.fragen.slice(0, 30);
    this.markiere();
    this.render();
    meldung(`${fragen.length - zuviel} Fragen eingefügt${fehler.length ? ` · übersprungen (ohne Lösung): Zeile ${fehler.join(", ")}` : ""}${zuviel ? ` · ${zuviel} zu viel (höchstens 30 pro Runde – lege eine zweite Runde an)` : ""}. Zum Übernehmen „Speichern“ drücken.`, zuviel || fehler.length ? 8000 : undefined);
  }

  static fragenAusText(text) {
    const fragen = [], fehler = [];
    String(text).replace(/\r/g, "").split("\n").forEach((zeile, i) => {
      const z = zeile.trim();
      if (!z || z.startsWith("#")) return;
      let teile = (z.includes("\t") ? z.split("\t") : z.split("|")).map((t) => t.trim());
      teile[0] = teile[0].replace(/^\d{1,3}\s*[.)]\s+/, "");
      // Kopfzeile aus Excel überspringen
      if (i === 0 && /^frage$/i.test(teile[0]) && /^(antwort|lösung|loesung)$/i.test(teile[1] || "")) return;
      if (!teile[0] || !teile[1]) { fehler.push(i + 1); return; }
      const f = NEU_FRAGE();
      f.text = teile[0].slice(0, 400);
      f.antwort = teile[1].slice(0, 160);
      if (teile[2]) f.alternativen = teile[2].split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10);
      const pk = Number(String(teile[3] || "").replace(",", "."));
      if (pk > 0 && pk <= 10) f.punkte = pk;
      fragen.push(f);
    });
    return { fragen, fehler };
  }

  speichern() {
    const json = JSON.stringify(this.entwurf);
    if (json.length > 190000) { meldung("Zu viel Inhalt für eine Nachricht (über 190 kB). Bitte lange Texte kürzen."); return; }
    const leer = this.entwurf.programm.flatMap((k) => (k.fragen || []).filter((f) => !f.antwort?.trim()).map(() => k.titel));
    if (leer.length) meldung(`Hinweis: ${leer.length} Frage(n) ohne Lösung (${[...new Set(leer)].join(", ")}).`, 5000);
    this.wartet = true;
    this.aktion({ a: "inhalt", inhalt: this.entwurf });
  }

  exportieren() {
    const blob = new Blob([JSON.stringify(this.entwurf, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `weihnachtsfeier-inhalt-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async importieren(el) {
    const datei = el.files?.[0];
    el.value = "";
    if (!datei) return;
    try {
      const d = JSON.parse(await datei.text());
      if (!d || !Array.isArray(d.programm)) throw new Error("Die Datei enthält kein Programm.");
      this.entwurf = d;
      this.dirty = true;
      this.render();
      meldung("Importiert – bitte prüfen und speichern.");
    } catch (err) {
      meldung("Import fehlgeschlagen: " + err.message, 5000);
    }
  }

  // ───────────── Medien ─────────────
  async ladeMedien() {
    try {
      const r = await fetch("/api/admin/medien", { headers: { "x-admin": this.pw() } });
      const j = await r.json();
      this.medien = j.medien || [];
    } catch { this.medien = []; }
    const ort = this.root?.querySelector("[data-medien]");
    if (ort) ort.innerHTML = this.medienHtml();
  }

  async hochladenAus(el) {
    const dateien = [...(el.files || [])];
    const pfad = el.dataset.rdHoch;
    el.value = "";
    for (const d of dateien) {
      try {
        meldung(`Lädt hoch: ${d.name} …`, 2000);
        const j = await this.hochladen(d);
        if (pfad) {
          setze(this.entwurf, pfad, j.url);
          const feld = this.root.querySelector(`[data-pfad="${CSS.escape(pfad)}"]`);
          if (feld) feld.value = j.url;
          this.vorschau(pfad, j.url);
          this.markiere();
        }
        meldung(`Hochgeladen: ${d.name}`);
      } catch (err) {
        meldung(`${d.name}: ${err.message}`, 6000);
      }
    }
    this.ladeMedien();
  }

  async hochladen(datei) {
    let blob = datei;
    let typ = datei.type;
    if (/^image\/(png|jpeg|webp)$/.test(typ)) blob = await verkleinere(datei);
    typ = blob.type || typ;
    const max = /^audio\//.test(typ) ? 10 * 1024 * 1024 : 4 * 1024 * 1024;
    if (blob.size > max) throw new Error(`zu groß (höchstens ${max / 1024 / 1024} MB). Bitte kürzen oder verkleinern.`);
    const r = await fetch(`/api/admin/medien?name=${encodeURIComponent(datei.name)}`, { method: "POST", headers: { "content-type": typ || "application/octet-stream", "x-admin": this.pw() }, body: blob });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.fehler || `Fehler ${r.status}`);
    return j;
  }
}

// Große Fotos auf höchstens 1600 px verkleinern (bleibt scharf genug für den Beamer).
async function verkleinere(datei) {
  try {
    const bild = await createImageBitmap(datei);
    const max = 1600;
    if (bild.width <= max && bild.height <= max && datei.size < 1_500_000) return datei;
    const f = Math.min(1, max / Math.max(bild.width, bild.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bild.width * f);
    c.height = Math.round(bild.height * f);
    c.getContext("2d").drawImage(bild, 0, 0, c.width, c.height);
    const typ = datei.type === "image/png" && datei.size < 3_000_000 ? "image/png" : "image/jpeg";
    const blob = await new Promise((ok) => c.toBlob(ok, typ, 0.86));
    return blob && blob.size < datei.size ? blob : datei;
  } catch {
    return datei;
  }
}
