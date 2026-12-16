// Team-Bereich: Teamname, Flagge, Teams-Raum, gemeinsamer Antwortbogen.
import { TEAMFARBEN, PALETTE, FARBNAMEN, FLAGGE } from "./gemeinsam.js";
import { esc, zweistellig, dauerText, setzeBloecke, meldung } from "./ui.js";
import { avatarHtml, flaggeHtml } from "./sprites.js";
import { spiele } from "./ton.js";

const teamFarbe = (t) => TEAMFARBEN[(t?.farbe ?? 0) % TEAMFARBEN.length];

export class Team {
  constructor(app) {
    this.app = app;
    this.antworten = {};     // k -> f -> { v, p }
    this.flaggenFarbe = 3;
    this.sendeTimer = new Map();
    this.sperren = new Map();    // "k:f" -> { p, bis } – wer gerade in einem Feld tippt
    this.gemeldet = new Map();   // "k:f" -> Zeitpunkt der letzten eigenen Meldung
  }

  mount(root) {
    this.root = root;
    root.innerHTML = `<div class="tm" data-tm></div>`;
    this.tm = root.querySelector("[data-tm]");
  }

  zeigen(an) { this.sichtbar = an; }

  setzeAntworten(meinTeam) {
    if (!meinTeam) { this.antworten = {}; return; }
    for (const [k, a] of Object.entries(meinTeam.antworten || {})) {
      this.antworten[k] ||= {};
      for (const [f, w] of Object.entries(a)) {
        const feld = this.feld(k, f);
        if (feld && document.activeElement === feld) continue;
        this.antworten[k][f] = w;
      }
    }
  }

  antwortLive(m) {
    (this.antworten[m.k] ||= {})[m.f] = { v: m.v, p: m.p };
    const feld = this.feld(m.k, m.f);
    if (feld && (document.activeElement !== feld || this.gesperrt(`${m.k}:${m.f}`)) && feld.value !== m.v) {
      feld.value = m.v;
      feld.closest(".bogen__frage")?.classList.add("bogen__frage--neu");
      setTimeout(() => feld.closest(".bogen__frage")?.classList.remove("bogen__frage--neu"), 900);
    }
    const bogen = feld?.closest(".bogen");
    if (bogen) this.zaehle(bogen, m.k);
    const wer = this.root?.querySelector(`[data-wer="${m.k}:${m.f}"]`);
    if (wer) wer.textContent = m.v ? `zuletzt: ${m.p === this.app.ich ? "du" : this.app.person(m.p)?.name || "jemand"}` : "";
  }

  feld(k, f) { return this.root?.querySelector(`[data-feld="${k}:${f}"]`); }

  // Feldsperre: Wer tippt, hält das Feld für 6 Sekunden nach dem letzten Tastendruck.
  tipptLive(m) {
    const key = `${m.k}:${m.f}`;
    if (m.p && m.p !== this.app.ich) this.sperren.set(key, { p: m.p, bis: m.bis || this.app.netz.jetzt() + 6000 });
    else this.sperren.delete(key);
    this.sperreZeigen(key);
  }

  gesperrt(key) {
    const sp = this.sperren.get(key);
    return !!sp && sp.p !== this.app.ich && sp.bis > this.app.netz.jetzt();
  }

  sperreZeigen(key) {
    const feld = this.root?.querySelector(`[data-feld="${key}"]`);
    if (!feld || feld.disabled) return;
    const zu = this.gesperrt(key);
    const frage = feld.closest(".bogen__frage");
    frage?.classList.toggle("bogen__frage--gesperrt", zu);
    feld.readOnly = zu;
    const schild = frage?.querySelector("[data-tipptwer]");
    if (zu) {
      const name = this.app.person(this.sperren.get(key).p)?.name || "Jemand";
      if (schild) schild.textContent = `${name} tippt …`;
      feld.placeholder = `${name} tippt …`;
      // Hat jemand anderes das Feld, gilt sein Stand – eigene Eingabe in der Zwischenzeit verwerfen
      const [k, f] = key.split(":");
      const w = this.antworten[k]?.[f];
      if (document.activeElement === feld) { clearTimeout(this.sendeTimer.get(key)); feld.value = w?.v || ""; }
    } else {
      if (schild) schild.textContent = "";
      feld.placeholder = feld.dataset.platz || "Antwort";
    }
  }

  melde(kid, fid, aus) {
    const key = `${kid}:${fid}`;
    const jetzt = Date.now();
    if (!aus && jetzt - (this.gemeldet.get(key) || 0) < 2000) return;
    this.gemeldet.set(key, aus ? 0 : jetzt);
    this.app.netz.sende(aus ? { t: "tippt", k: kid, f: fid, aus: true } : { t: "tippt", k: kid, f: fid });
  }

  update(st) {
    if (!this.tm || !st) return;
    const ich = this.app.ich;
    const team = st.teams?.find((t) => t.mitglieder.includes(ich));
    if (!team) {
      setzeBloecke(this.tm, [{ id: "leer", klasse: "tm-leer", html: `
        <p class="mono">Team-Bereich</p>
        <h1 class="tm-leer__titel">Noch ohne Team.</h1>
        <p class="bn-text">${st.teams ? "Du bist in keinem Team gelandet. Sag kurz der Spielleitung Bescheid – sie setzt dich dazu." : "Die Teams werden später ausgelost. Bis dahin: Dorf, Leinwand, Black Stories."}</p>` }]);
      return;
    }
    const tf = teamFarbe(team);
    const quiz = st.programm.find((k) => k.art === "quiz" && (k.phase === "fragen" || k.phase === "gesperrt") && k.id === st.aktiv)
      || st.programm.find((k) => k.art === "quiz" && (k.phase === "fragen" || k.phase === "gesperrt"));
    const rang = [...st.teams].sort((a, b) => (b.punkte?.gesamt || 0) - (a.punkte?.gesamt || 0)).findIndex((t) => t.id === team.id) + 1;
    this.tm.style.setProperty("--team", tf.hex);
    this.tm.style.setProperty("--team-text", tf.text);
    this.tm.style.setProperty("--team-hell", tf.hell);
    const raum = team.raum;
    setzeBloecke(this.tm, [
      { id: "kopf", klasse: "tm-kopf", html: `
        <div class="tm-kopf__flagge">${flaggeHtml(team.flagge, "flagge--riesig")}<button class="knopf knopf--leise" data-flagge-bearbeiten>Flagge malen</button></div>
        <div class="tm-kopf__text">
          <p class="mono">Gleis ${st.teams.indexOf(team) + 1} · Team ${esc(tf.name)}</p>
          <h1 class="tm-kopf__name" data-teamname>${esc(team.name)}</h1>
          <button class="knopf knopf--leise" data-umbenennen>Namen ändern</button>
        </div>
        <div class="tm-kopf__punkte"><p class="mono">Punkte</p><span class="tm-kopf__zahl" data-tmzahl>${team.punkte?.gesamt || 0}</span><p class="mono tm-kopf__platz" data-tmplatz>Platz ${rang} von ${st.teams.length}</p></div>`,
        danach: (el) => {
          this.punkteAnimieren(el, team.id, team.punkte?.gesamt || 0, rang);
          el.querySelector("[data-umbenennen]").addEventListener("click", () => this.umbenennen(team));
          el.querySelector("[data-flagge-bearbeiten]").addEventListener("click", () => this.flaggeMalen(team));
        } },
      { id: "raum", klasse: "tm-raum" + (st.raumRuf ? " tm-raum--ruf" : ""), html: (raum?.url
        ? `<a class="tm-raum__link" href="${esc(raum.url)}" target="_blank" rel="noopener noreferrer"><span class="mono">Euer Teams-Raum · Gleis ${st.teams.indexOf(team) + 1}</span><span class="tm-raum__name">${esc(raum.name)}</span><span class="tm-raum__pfeil" aria-hidden="true">↗</span></a>`
        : `<div class="tm-raum__link tm-raum__link--leer"><span class="mono">Euer Teams-Raum · Gleis ${st.teams.indexOf(team) + 1}</span><span class="tm-raum__name">${esc(raum?.name || "Raum")}</span><span class="mono">Link folgt von der Spielleitung</span></div>`)
        + (st.hauptraum?.url ? `<a class="tm-raum__haupt ${st.hauptraumRuf ? "tm-raum__haupt--ruf" : ""}" href="${esc(st.hauptraum.url)}" target="_blank" rel="noopener noreferrer"><span class="mono">Alle zusammen</span><b>${esc(st.hauptraum.name || "Hauptraum")}</b><span aria-hidden="true">↗</span></a>` : "") },
      quiz ? this.bogen(st, quiz, team) : { id: "ruhe", klasse: "tm-ruhe", html: `<p class="mono">Antwortbogen</p><p class="bn-text">Gerade läuft keine Quizrunde. Sobald es losgeht, erscheint hier euer gemeinsamer Bogen.</p>` },
      { id: "leute", klasse: "tm-leute", html: `<p class="mono">Im Team · ${team.mitglieder.length}</p><ul>${team.mitglieder.map((pid) => {
        const p = this.app.person(pid);
        return p ? `<li class="${p.online ? "" : "offline"}">${avatarHtml(p)}<span>${esc(p.name)}${pid === ich ? " (du)" : ""}</span>${p.online ? "" : '<small class="mono">offline</small>'}</li>` : "";
      }).join("")}</ul>` },
      { id: "runden", klasse: "tm-runden", html: this.runden(st, team) },
    ]);
  }

  // Punkte zählen hoch, ein „+n“ steigt auf, ein Platzwechsel wird kurz gezeigt
  punkteAnimieren(el, teamId, n, rang) {
    const vorher = this.letzterStand;
    this.letzterStand = { team: teamId, n, rang };
    if (!vorher || vorher.team !== teamId || this.app.vorschau) return;
    const zahl = el.querySelector("[data-tmzahl]");
    const box = el.querySelector(".tm-kopf__punkte");
    if (n !== vorher.n && zahl) {
      const von = vorher.n, t0 = performance.now();
      zahl.textContent = von;
      const schritt = (t) => {
        const a = Math.min(1, (t - t0) / 1200);
        zahl.textContent = Math.round(von + (n - von) * (1 - (1 - a) ** 3));
        if (a < 1) requestAnimationFrame(schritt);
      };
      requestAnimationFrame(schritt);
      const plus = document.createElement("span");
      plus.className = "tm-kopf__plus mono" + (n < von ? " tm-kopf__plus--minus" : "");
      plus.textContent = (n > von ? "+" : "−") + Math.abs(n - von);
      box.appendChild(plus);
      setTimeout(() => plus.remove(), 2600);
      box.classList.remove("tm-kopf__punkte--neu"); void box.offsetWidth; box.classList.add("tm-kopf__punkte--neu");
      if (n > von) spiele("geschenk");
    }
    if (rang !== vorher.rang) {
      const platz = el.querySelector("[data-tmplatz]");
      const hoch = rang < vorher.rang;
      const marke = document.createElement("span");
      marke.className = "tm-kopf__wechsel mono " + (hoch ? "tm-kopf__wechsel--hoch" : "tm-kopf__wechsel--runter");
      marke.textContent = hoch ? `▲ ${vorher.rang - rang} Platz${vorher.rang - rang > 1 ? "e" : ""} hoch` : `▼ ${rang - vorher.rang} runter`;
      platz?.after(marke);
      setTimeout(() => marke.remove(), 5000);
    }
  }

  // Musikrunde: im Bogen jedes Lied nur 3 Sekunden anspielen (nur für einen selbst)
  schnipsel(knopf) {
    const war = this.schnipselKnopf === knopf;
    this.schnipselAus();
    if (war) return;
    if (this.app.musikJetzt) { meldung("Gerade läuft ein Lied bei allen – kurz warten."); return; }
    const a = new Audio(knopf.dataset.schnipsel);
    const ab = Number(knopf.dataset.ab) || 0;
    this.schnipselAudio = a; this.schnipselKnopf = knopf;
    knopf.classList.add("bogen__schnipsel--an"); knopf.textContent = "■ Stopp";
    const los = () => { if (this.schnipselAudio !== a) return; if (ab > 0) a.currentTime = ab; a.play().catch(() => this.schnipselAus()); };
    if (ab > 0) a.addEventListener("loadedmetadata", los, { once: true }); else los();
    a.addEventListener("playing", () => { clearTimeout(this.schnipselTimer); this.schnipselTimer = setTimeout(() => this.schnipselAus(), 3000); }, { once: true });
    a.addEventListener("ended", () => this.schnipselAus(), { once: true });
  }

  schnipselAus() {
    clearTimeout(this.schnipselTimer);
    if (this.schnipselAudio) { this.schnipselAudio.pause(); this.schnipselAudio.src = ""; this.schnipselAudio = null; }
    if (this.schnipselKnopf) { this.schnipselKnopf.classList.remove("bogen__schnipsel--an"); this.schnipselKnopf.textContent = "▶ 3 Sek."; this.schnipselKnopf = null; }
  }

  bogen(st, k, team) {
    const zu = k.phase !== "fragen";
    const musik = k.typ === "musik";
    const key = `bogen-${k.id}-${k.phase}-${(k.fragen || []).length}`;
    return {
      id: key, klasse: `bogen ${zu ? "bogen--zu" : ""}`,
      html: `
        <div class="bogen__kopf">
          <div><p class="mono">Antwortbogen · ${esc(team.name)}</p><h2>${esc(k.titel)}</h2></div>
          ${k.ende && !zu ? `<div class="bogen__uhr" data-ende="${k.ende}"></div>` : ""}
          ${zu ? `<div class="bogen__stempel">Stifte weg</div>` : ""}
        </div>
        <p class="bogen__hinweis">${zu ? "Abgegeben. Gleich kommt die Auflösung." : musik ? "Alle im Team schreiben in denselben Bogen, gespeichert wird automatisch. Zum Erinnern: Mit „▶ 3 Sek.“ hört nur ihr selbst die ersten 3 Sekunden des Lieds." : "Alle im Team schreiben in denselben Bogen. Was ihr tippt, sehen die anderen sofort. Gespeichert wird automatisch."}</p>
        <ol class="bogen__fragen">${(k.fragen || []).map((f, i) => `
          <li class="bogen__frage">
            <label for="f-${k.id}-${f.id}"><span class="bogen__nr mono">${zweistellig(i + 1)}</span><span class="bogen__text">${esc(f.text)}${f.punkte > 1 ? ` <em class="mono">${f.punkte} P</em>` : ""}</span></label>
            ${musik && f.audio && !zu ? `<button type="button" class="knopf knopf--mini knopf--dunkel bogen__schnipsel" data-schnipsel="${esc(f.audio)}" data-ab="${Number(f.ab) || 0}">▶ 3 Sek.</button>` : ""}
            ${f.bild ? `<img class="bogen__bild" src="${esc(f.bild)}" alt="Bild zu Frage ${i + 1}" loading="lazy">` : ""}
            ${f.hinweis ? `<p class="bogen__tipp mono">${esc(f.hinweis)}</p>` : ""}
            <span class="bogen__eingabe"><input class="feld bogen__feld" id="f-${k.id}-${f.id}" data-feld="${k.id}:${f.id}" autocomplete="off" maxlength="160" ${zu ? "disabled" : ""} placeholder="${zu ? "–" : musik ? "Titel oder Interpret" : "Antwort"}" data-platz="${musik ? "Titel oder Interpret" : "Antwort"}"><span class="bogen__schloss mono" data-tipptwer aria-live="polite"></span></span>
            <span class="bogen__wer mono" data-wer="${k.id}:${f.id}"></span>
          </li>`).join("")}</ol>
        <p class="mono bogen__stand" data-bogenstand></p>`,
      danach: (el) => {
        this.schnipselAus();
        el.querySelectorAll("[data-schnipsel]").forEach((b) => b.addEventListener("click", () => this.schnipsel(b)));
        el.querySelectorAll("[data-feld]").forEach((inp) => {
          const [kid, fid] = inp.dataset.feld.split(":");
          const w = this.antworten[kid]?.[fid];
          inp.value = w?.v || "";
          const wer = el.querySelector(`[data-wer="${kid}:${fid}"]`);
          if (wer && w?.v) wer.textContent = `zuletzt: ${w.p === this.app.ich ? "du" : this.app.person(w.p)?.name || "jemand"}`;
          const senden = () => {
            clearTimeout(this.sendeTimer.get(inp.dataset.feld));
            if (this.gesperrt(inp.dataset.feld)) return;
            const v = inp.value.slice(0, 160);
            if ((this.antworten[kid]?.[fid]?.v || "") === v) return;
            (this.antworten[kid] ||= {})[fid] = { v, p: this.app.ich };
            this.app.netz.sende({ t: "an", k: kid, f: fid, v });
            this.zaehle(el, kid);
          };
          inp.addEventListener("focus", () => { if (!this.gesperrt(inp.dataset.feld) && !inp.disabled) this.melde(kid, fid); });
          inp.addEventListener("input", () => {
            if (this.gesperrt(inp.dataset.feld)) return;
            this.melde(kid, fid);
            clearTimeout(this.sendeTimer.get(inp.dataset.feld));
            this.sendeTimer.set(inp.dataset.feld, setTimeout(senden, 450));
          });
          inp.addEventListener("blur", () => { senden(); if (!this.gesperrt(inp.dataset.feld) && !inp.disabled) this.melde(kid, fid, true); });
          this.sperreZeigen(inp.dataset.feld);
          inp.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); senden(); const alle = [...el.querySelectorAll("[data-feld]")]; alle[alle.indexOf(inp) + 1]?.focus(); }
          });
        });
        this.zaehle(el, k.id);
        this.tick();
      },
    };
  }

  zaehle(el, kid) {
    const k = this.app.stand?.programm.find((x) => x.id === kid);
    const a = this.antworten[kid] || {};
    const n = (k?.fragen || []).filter((f) => (a[f.id]?.v || "").trim()).length;
    const s = el.querySelector("[data-bogenstand]");
    if (s) s.textContent = `${n} von ${(k?.fragen || []).length} beantwortet`;
  }

  runden(st, team) {
    const zeilen = st.programm.filter((k) => (k.art === "quiz" || k.art === "spiel") && team.punkte?.runden?.[k.id] !== undefined)
      .map((k) => `<li><span>${esc(k.titel)}</span><b>${team.punkte.runden[k.id]}</b></li>`);
    if (team.punkte?.extra) zeilen.push(`<li><span>Minispiele &amp; Boni</span><b>${team.punkte.extra}</b></li>`);
    return `<p class="mono">Eure Punkte je Runde</p>${zeilen.length ? `<ol>${zeilen.join("")}</ol>` : `<p class="bn-text">Noch nichts aufgedeckt.</p>`}`;
  }

  async umbenennen(team) {
    const { frage } = await import("./ui.js");
    const r = await frage({
      titel: "Teamname ändern",
      html: `<label class="dialog__feld"><span class="mono">Neuer Name</span><input class="feld" name="name" maxlength="24" minlength="2" value="${esc(team.name)}" required></label>`,
      knoepfe: [{ text: "Abbrechen", wert: false }, { text: "Speichern", wert: true, klasse: "knopf--tinte" }],
    });
    if (r.wert && (r.daten.name || "").trim().length >= 2) this.app.netz.sende({ t: "tn", name: r.daten.name.trim() });
  }

  flaggeMalen(team) {
    const d = document.createElement("dialog");
    d.className = "dialog dialog--flagge";
    const zellen = team.flagge.split("");
    d.innerHTML = `<div class="dialog__form">
      <h2 class="dialog__titel">Eure Flagge</h2>
      <p class="dialog__text">Alle im Team malen mit – sie weht auch an eurer Hütte im Dorf.</p>
      <div class="flaggen-editor" data-fe style="--b:${FLAGGE.b}">${zellen.map((c, i) => `<button type="button" data-i="${i}" style="--f:${PALETTE[parseInt(c, 16)]}" aria-label="Feld ${i + 1}"></button>`).join("")}</div>
      <div class="lw__palette lw__palette--klein">${PALETTE.map((f, i) => `<button type="button" class="lw__farbe" data-farbe="${i}" style="--f:${f}" aria-label="${esc(FARBNAMEN[i])}" aria-checked="${i === this.flaggenFarbe}"><span>${i.toString(16).toUpperCase()}</span></button>`).join("")}</div>
      <div class="dialog__knoepfe"><button class="knopf knopf--tinte" data-zu>Fertig</button></div>
    </div>`;
    document.body.appendChild(d);
    let malt = false;
    const setze = (b) => {
      const i = Number(b.dataset.i);
      b.style.setProperty("--f", PALETTE[this.flaggenFarbe]);
      this.app.netz.sende({ t: "fl", i, c: this.flaggenFarbe });
      spiele("pixel");
    };
    const fe = d.querySelector("[data-fe]");
    fe.addEventListener("pointerdown", (e) => { const b = e.target.closest("[data-i]"); if (b) { malt = true; setze(b); } });
    fe.addEventListener("pointerover", (e) => { const b = e.target.closest("[data-i]"); if (b && malt) setze(b); });
    addEventListener("pointerup", () => { malt = false; });
    d.querySelectorAll("[data-farbe]").forEach((b) => b.addEventListener("click", () => {
      this.flaggenFarbe = Number(b.dataset.farbe);
      d.querySelectorAll("[data-farbe]").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
    }));
    d.querySelector("[data-zu]").addEventListener("click", () => d.close());
    d.addEventListener("close", () => { d.remove(); this.flaggenDialog = null; });
    this.flaggenDialog = { d, team: team.id };
    d.showModal();
  }

  flaggePixel(m) {
    if (!this.flaggenDialog || this.flaggenDialog.team !== m.team) return;
    const b = this.flaggenDialog.d.querySelector(`[data-i="${m.i}"]`);
    if (b) b.style.setProperty("--f", PALETTE[m.c]);
  }

  tick() {
    const jetzt = this.app.netz.jetzt();
    for (const [key, sp] of this.sperren) if (sp.bis <= jetzt) { this.sperren.delete(key); this.sperreZeigen(key); }
    this.tm?.querySelectorAll("[data-ende]").forEach((el) => {
      const rest = Number(el.dataset.ende) - this.app.netz.jetzt();
      const t = dauerText(rest);
      if (el.textContent !== t) el.textContent = t;
      el.classList.toggle("knapp", rest < 30000);
    });
  }
}
