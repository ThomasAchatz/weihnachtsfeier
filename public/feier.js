// Seite der Gäste: fragt alle paar Sekunden den Stand ab und zeichnet den Kalender.
const TAKT = 3000;
let version = 0;
let bekannt = null; // Flächen, die beim letzten Zeichnen offen waren
const $ = (id) => document.getElementById(id);

export function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text !== undefined) e.textContent = text;
  return e;
}

const sichereAdresse = (url) => /^https?:\/\//i.test(url || "") || /^\/[^/]/.test(url || "");

function block(b, stand) {
  if (b.text) return el("p", "text", b.text);
  if (b.liste) {
    const l = el(b.nummeriert ? "ol" : "ul", "liste");
    for (const punkt of b.liste) l.append(el("li", "", punkt));
    return l;
  }
  if (b.links) {
    const box = el("p", "links");
    for (const l of b.links) {
      if (!sichereAdresse(l.url)) continue;
      const a = el("a", "knopf knopf--haupt", l.text || l.url);
      a.href = l.url; a.target = "_blank"; a.rel = "noopener";
      box.append(a);
    }
    return box;
  }
  if (b.bild && sichereAdresse(b.bild)) {
    const img = el("img", "bild");
    img.src = b.bild; img.alt = b.alt || "";
    return img;
  }
  if (b.teams) return teams(stand);
  if (b.punkte) return punkte(stand);
  return el("span");
}

function teams(stand) {
  if (!stand.teams?.length) return el("p", "text leise", "Die Teams werden gleich ausgelost …");
  const box = el("div", "teams");
  for (const t of stand.teams) {
    const k = el("div", "team");
    k.append(el("h4", "", t.name));
    const l = el("ul");
    for (const m of t.mitglieder || []) l.append(el("li", "", m));
    k.append(l);
    if (t.raum && sichereAdresse(t.raum.url)) {
      const a = el("a", "knopf knopf--haupt", `Zum ${t.raum.name || "Raum"}`);
      a.href = t.raum.url; a.target = "_blank"; a.rel = "noopener";
      k.append(a);
    } else if (t.raum?.name) k.append(el("p", "leise", t.raum.name));
    box.append(k);
  }
  return box;
}

function rangliste(eintraege, titel) {
  const box = el("div", "rang");
  if (titel) box.append(el("h4", "", titel));
  const sortiert = [...eintraege].sort((a, b) => b.punkte - a.punkte || a.name.localeCompare(b.name, "de"));
  const max = Math.max(1, ...sortiert.map((e) => e.punkte));
  let platz = 0, davor = null;
  sortiert.forEach((e, i) => {
    if (e.punkte !== davor) platz = i + 1;
    davor = e.punkte;
    const z = el("div", "rang__zeile" + (platz === 1 ? " rang__zeile--erster" : ""));
    z.append(el("span", "rang__platz", `${platz}.`), el("span", "rang__name", e.name));
    const balken = el("span", "rang__balken");
    balken.style.setProperty("--anteil", `${Math.max(0, e.punkte) / max * 100}%`);
    z.append(balken, el("span", "rang__punkte", String(e.punkte).replace(".", ",")));
    box.append(z);
  });
  return box;
}

function punkte(stand) {
  if (!stand.teams?.length) return el("p", "text leise", "Noch keine Punkte.");
  const box = el("div");
  box.append(rangliste(stand.teams, stand.einzel ? "Teams (seit dem Mischen)" : ""));
  if (stand.einzel?.length) box.append(rangliste(stand.einzel, "Einzelwertung über den ganzen Abend"));
  return box;
}

function zeichne(stand) {
  document.title = stand.feier.titel;
  $("titel").textContent = stand.feier.titel;
  $("untertitel").textContent = stand.feier.untertitel || "";
  $("hinweis").hidden = !stand.hinweis;
  $("hinweis").textContent = stand.hinweis || "";

  const jetztOffen = new Set();
  let neu = null;
  const kalender = $("kalender");
  kalender.replaceChildren();
  for (const t of stand.tuerchen) {
    if (!t.offen) {
      const zu = el("div", "tuer tuer--zu");
      zu.append(el("span", "tuer__nr", String(t.nr)));
      zu.setAttribute("aria-label", `Türchen ${t.nr}, noch verschlossen`);
      kalender.append(zu);
      continue;
    }
    const tuer = el("article", "tuer tuer--offen");
    const kopf = el("h2", "tuer__kopf");
    kopf.append(el("span", "tuer__marke", String(t.nr)), el("span", "tuer__symbol", t.symbol || ""), el("span", "", t.titel));
    tuer.append(kopf);
    for (const p of t.teile) {
      const teil = el("section", "teil" + (p.offen ? "" : " teil--zu"));
      const mehrere = t.teile.length > 1;
      if (!p.offen) {
        teil.append(el("p", "teil__zu", `🔒 ${p.titel} – noch verschlossen`));
      } else {
        jetztOffen.add(p.id);
        if (mehrere) teil.append(el("h3", "teil__titel", p.titel));
        for (const b of p.bloecke) teil.append(block(b, stand));
        if (bekannt && !bekannt.has(p.id)) { teil.classList.add("teil--neu"); neu = neu || teil; }
      }
      tuer.append(teil);
    }
    kalender.append(tuer);
  }
  bekannt = jetztOffen;
  if (neu) {
    const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    neu.scrollIntoView({ behavior: ruhig ? "auto" : "smooth", block: "center" });
  }
}

async function hole() {
  if (document.hidden) return;
  try {
    const antwort = await fetch(`/api/stand?v=${version}`, { cache: "no-store" });
    if (!antwort.ok) throw new Error();
    const stand = await antwort.json();
    if (stand.tuerchen) { version = stand.v; zeichne(stand); }
    $("status").textContent = "";
  } catch {
    $("status").textContent = "Keine Verbindung – neuer Versuch läuft …";
  }
}

if ($("kalender")) {
  hole();
  setInterval(hole, TAKT);
  document.addEventListener("visibilitychange", hole);
}
