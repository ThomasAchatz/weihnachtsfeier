// Die Bühne: zeigt allen dasselbe – je nach Programmpunkt und Regie-Modus.
import { TEAMFARBEN, LEINWAND } from "./gemeinsam.js";
import { esc, zweistellig, dauerText, setzeBloecke, konfetti, datumText, speicher } from "./ui.js";
import { avatarHtml, flaggeHtml } from "./sprites.js";
import { Tafel } from "./fallblatt.js";
import { zeitraffer } from "./leinwand.js";
import { spiele } from "./ton.js";

const nr2 = (n) => zweistellig(n);
const teamFarbe = (t) => TEAMFARBEN[(t?.farbe ?? 0) % TEAMFARBEN.length];

function kurzName(name, max = 14) {
  const teile = String(name || "").trim().split(/\s+/);
  let n = teile[0] || "";
  if (teile.length > 1) n += " " + teile[teile.length - 1][0] + ".";
  return n.length > max ? n.slice(0, max) : n;
}

export class Buehne {
  constructor(app) {
    this.app = app;
    this.modusKey = "";
    this.letztePunkte = {};
    this.timers = [];
  }

  mount(root) {
    this.root = root;
    root.innerHTML = `<div class="bn" data-bn></div>`;
    this.bn = root.querySelector("[data-bn]");
  }

  zeigen(an) { this.sichtbar = an; }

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
    else if (modus === "podium" || (k?.art === "finale" && st.finale?.stufe > 0)) { key = `podium`; rendern = () => this.podium(st); }
    else if (!k) { key = "warten"; rendern = () => this.warten(st); }
    else if (k.art === "quiz") { key = `quiz:${k.id}:${k.phase === "aufloesung" ? "a" : k.phase}`; rendern = () => this.quiz(st, k); }
    else if (k.art === "teams" && st.teams) { key = `teams-fertig:${k.id}`; rendern = () => this.auslosung(st, false); }
    else { key = `${k.art}:${k.id}`; rendern = () => (typeof this[k.art] === "function" ? this[k.art](st, k) : this.warten(st)); }
    if (key !== this.modusKey) {
      this.aufraeumen();
      this.modusKey = key;
      this.bn.className = "bn";
      this.bn.innerHTML = "";
      this.neu = true;
      const sc = this.bn.closest(".ansichten");
      if (sc && this.sichtbar) sc.scrollTop = 0; // neues Bild beginnt oben
    }
    rendern();
    this.neu = false;
  }

  kopf(nr, titel, unter = "", gesamt = 0) {
    return `<div class="bn-kopf">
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
          <p class="mono">Ihr antwortet gemeinsam im Team-Bereich. Ein Bogen pro Team, alle können tippen.</p>` },
      ]);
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
    const f = m && m.k === k.id ? (k.fragen || []).find((x) => x.id === m.frage) : null;
    return `<div class="platte ${f ? "platte--dreht" : ""}"><span></span></div>
      <p class="mono">${f ? `Jetzt läuft: ${esc(f.text)}` : "Die Spielleitung startet die Ausschnitte bei allen gleichzeitig."}</p>`;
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
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, "Auflösung", st.programm.length) },
      { id: "schiene", klasse: "qz-schiene", tag: "nav", html: `<ol>${fragen.map((x, j) => `<li class="${j < i ? "fertig" : j === i ? "jetzt" : ""}"><span class="mono">${nr2(j + 1)}</span>${j < i && x.antwort ? `<span>${esc(x.antwort)}</span>` : ""}</li>`).join("")}</ol>` },
      { id: `frage-${f.id}`, klasse: "qz-frage", html: `
        <p class="mono">Frage ${i + 1} von ${fragen.length} · ${f.punkte} ${f.punkte === 1 ? "Punkt" : "Punkte"}</p>
        <h2 class="qz-frage__text">${esc(f.text)}</h2>
        ${f.bild ? `<img class="qz-frage__bild" src="${esc(f.bild)}" alt="">` : ""}
        ${f.audio ? `<p class="mono qz-frage__audio">Hörprobe · <button class="knopf knopf--leise" data-hoer="${esc(f.audio)}">noch mal anhören</button></p>` : ""}`,
        danach: (el) => el.querySelector("[data-hoer]")?.addEventListener("click", (e) => this.app.hoerprobe(e.currentTarget.dataset.hoer)) },
      stufe >= 1 ? { id: `antwort-${f.id}`, klasse: "qz-antwort", html: `<p class="mono">Richtig ist</p><p class="qz-antwort__text"><mark>${esc(f.antwort || "")}</mark></p>` } : { id: "antwort-wartet", klasse: "qz-antwort qz-antwort--wartet", html: `<p class="mono">Richtig ist</p><p class="qz-antwort__text">…</p>` },
      stufe >= 2 ? { id: `teams-${f.id}`, klasse: "qz-teams", html: `<ol>${(f.ergebnisse || []).map((e, j) => {
        const t = teamName(e.team);
        if (!t) return "";
        const tf = teamFarbe(t);
        const u = urteil(e.n);
        return `<li class="qz-team qz-team--${u}" style="--team:${tf.hex};--team-text:${tf.text};--i:${j}">
          ${flaggeHtml(t.flagge)}<span class="qz-team__name">${esc(t.name)}</span>
          <span class="qz-team__antwort">${e.v ? esc(e.v) : "<i>keine Antwort</i>"}</span>
          <span class="qz-team__urteil">${u === "richtig" ? `+${e.n}` : u === "falsch" ? "0" : "?"}</span>
        </li>`;
      }).join("")}</ol>` } : null,
      { id: "mini", klasse: "qz-mini", html: this.miniStand(teams) },
    ].filter(Boolean));
  }

  miniStand(teams) {
    const sortiert = [...teams].sort((a, b) => (b.punkte?.gesamt || 0) - (a.punkte?.gesamt || 0));
    return `<p class="mono">Stand</p><ol>${sortiert.map((t) => `<li style="--team:${teamFarbe(t).hex}"><span class="qz-mini__punkt"></span><span>${esc(t.name)}</span><b>${t.punkte?.gesamt || 0}</b></li>`).join("")}</ol>`;
  }

  // ── Punktestand ──────────────────────────────────────
  punktestand(st, kid) {
    const teams = st.teams || [];
    const sortiert = [...teams].sort((a, b) => (b.punkte?.gesamt || 0) - (a.punkte?.gesamt || 0));
    const max = Math.max(1, ...teams.map((t) => t.punkte?.gesamt || 0));
    const k = st.programm.find((x) => x.id === kid);
    const html = `<div class="ps-kopf"><p class="mono">${k ? esc(k.titel) + " ist vorbei" : "Zwischenstand"}</p><h1 class="ps-titel">Stand der Dinge.</h1></div>
      <ol class="ps-liste">${sortiert.map((t, i) => {
        const tf = teamFarbe(t);
        const n = t.punkte?.gesamt || 0;
        const vorher = this.letztePunkte[t.id] ?? 0;
        return `<li class="ps-team" style="--team:${tf.hex};--team-text:${tf.text};--i:${i};--anteil:${n / max};--vorher:${Math.min(1, vorher / max)}">
          <span class="ps-team__rang">${i + 1}</span>
          ${flaggeHtml(t.flagge, "flagge--gross")}
          <span class="ps-team__name">${esc(t.name)}</span>
          <span class="ps-team__balken"><i></i></span>
          <span class="ps-team__zahl" data-zahl="${n}" data-von="${vorher}">${vorher}</span>
          ${n > vorher ? `<span class="ps-team__plus mono">+${n - vorher}</span>` : ""}
        </li>`;
      }).join("")}</ol>`;
    setzeBloecke(this.bn, [{ id: "stand-" + sortiert.map((t) => t.id + ":" + (t.punkte?.gesamt || 0)).join(","), klasse: "ps", html, danach: (el) => this.zaehleHoch(el, teams) }]);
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

  // ── Spiel (externe Spiele) ───────────────────────────
  spiel(st, k) {
    const teams = st.teams || [];
    setzeBloecke(this.bn, [
      { id: "kopf", html: this.kopf(k.nr, k.titel, k.untertitel, st.programm.length) + `<p class="bn-text">${esc(k.text)}</p>` },
      { id: "links", klasse: "sp-links", html: (k.links || []).map((l, i) => `<a class="sp-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span class="mono">${nr2(i + 1)}</span><span class="sp-link__name">${esc(l.text || l.url)}</span><span class="sp-link__pfeil" aria-hidden="true">↗</span></a>`).join("") || `<p class="mono">Die Links folgen.</p>` },
      teams.length && Object.keys(k.punkte || {}).length ? { id: "punkte", klasse: "sp-punkte", html: `<p class="mono">Punkte dieser Runde</p><ol>${[...teams].sort((a, b) => (k.punkte[b.id] || 0) - (k.punkte[a.id] || 0)).map((t) => `<li style="--team:${teamFarbe(t).hex}"><span class="qz-mini__punkt"></span><span>${esc(t.name)}</span><b>${k.punkte[t.id] ?? "–"}</b></li>`).join("")}</ol>` } : null,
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
        <div class="pd-platz__team">${sichtbar ? `${flaggeHtml(r.t.flagge, "flagge--gross")}<h2>${esc(r.t.name)}</h2><p class="pd-platz__punkte">${r.n} Punkte</p>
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
    // Uhren auf der Bühne
    this.bn?.querySelectorAll("[data-ende]").forEach((el) => {
      const rest = Number(el.dataset.ende) - this.app.netz.jetzt();
      const t = dauerText(rest);
      if (el.textContent !== t) el.textContent = t;
      el.classList.toggle("knapp", rest < 30000);
    });
  }
}
