// Seite der Spielleitung: Türchen freigeben, Teams auslosen, Punkte eintragen.
import { el } from "/feier.js";

const $ = (id) => document.getElementById(id);
let passwort = sessionStorage.getItem("spielleitung") || "";
let stand = null;
let vorschlag = null; // ausgeloste, noch nicht veröffentlichte Teams

function melde(text) {
  $("meldung").hidden = !text;
  $("meldung").textContent = text || "";
}

async function sende(aktion) {
  melde("");
  let antwort, daten;
  try {
    antwort = await fetch("/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json", "x-admin": passwort },
      body: JSON.stringify(aktion),
    });
    daten = await antwort.json();
  } catch {
    melde("Keine Verbindung zum Server. Bitte noch einmal versuchen.");
    return false;
  }
  if (antwort.status === 401 || antwort.status === 503) {
    sessionStorage.removeItem("spielleitung");
    $("pult").hidden = true;
    $("anmeldung").hidden = false;
    melde(daten.fehler);
    return false;
  }
  if (!antwort.ok) { melde(daten.fehler || "Das hat nicht geklappt."); return false; }
  stand = daten;
  sessionStorage.setItem("spielleitung", passwort);
  $("anmeldung").hidden = true;
  $("pult").hidden = false;
  zeichne();
  return true;
}

function knopf(text, klasse, klick) {
  const k = el("button", "knopf " + (klasse || ""), text);
  k.type = "button";
  k.addEventListener("click", klick);
  return k;
}

function zeichneFreigaben() {
  const box = $("freigaben");
  box.replaceChildren();
  for (const t of stand.tuerchen) {
    const zeile = el("div", "frei");
    zeile.append(el("div", "frei__titel", `${t.nr} · ${t.symbol || ""} ${t.titel}`));
    const teile = el("div", "reihe");
    for (const p of t.teile) {
      const offen = !!stand.offen[p.id];
      const k = knopf(`${offen ? "✓" : "🔒"} ${p.titel}`, offen ? "knopf--an" : "", () =>
        sende({ aktion: "oeffnen", teil: p.id, offen: !offen }));
      k.setAttribute("aria-pressed", String(offen));
      teile.append(k);
    }
    zeile.append(teile);
    box.append(zeile);
  }
}

function teamKarten(teams, aendern) {
  const box = el("div", "teams");
  teams.forEach((t, i) => {
    const k = el("div", "team");
    const name = el("input");
    name.value = t.name; name.maxLength = 40; name.setAttribute("aria-label", `Name von Team ${i + 1}`);
    name.addEventListener("change", () => aendern(i, name.value));
    k.append(name);
    const l = el("ul");
    for (const m of t.mitglieder) l.append(el("li", "", m));
    k.append(l, el("p", "leise", stand.raeume[i]?.name || "kein Raum hinterlegt"));
    box.append(k);
  });
  return box;
}

function zeichneTeams() {
  const box = $("teamstand");
  box.replaceChildren();
  if (!stand.teams.length) box.append(el("p", "leise", "Noch keine Teams. Unten auslosen und veröffentlichen."));
  else {
    box.append(el("p", "klein", "Veröffentlichte Teams – der Name lässt sich hier ändern (z. B. der selbst gewählte Teamname)."));
    box.append(teamKarten(stand.teams, (i, name) => {
      const teams = stand.teams.map((t, j) => (j === i ? { ...t, name } : t));
      sende({ aktion: "teams", teams });
    }));
  }
  if (!$("namen").value && stand.teams.length) $("namen").value = stand.teams.flatMap((t) => t.mitglieder).join("\n");

  const vor = $("losvorschau");
  vor.replaceChildren();
  if (!vorschlag) return;
  vor.append(el("p", "klein", "Vorschlag – noch nicht sichtbar für die Gäste:"));
  vor.append(teamKarten(vorschlag, (i, name) => { vorschlag[i].name = name; }));
  const reihe = el("div", "reihe");
  reihe.append(knopf("Veröffentlichen", "knopf--haupt", async () => {
    if (stand.teams.length && !confirm("Die bisherigen Teams werden ersetzt. Punkte bleiben bei den Personen (Einzelwertung). Fortfahren?")) return;
    if (await sende({ aktion: "teams", teams: vorschlag, neu: true })) { vorschlag = null; $("losen").open = false; zeichne(); }
  }));
  reihe.append(knopf("Noch einmal losen", "", lose));
  vor.append(reihe);
}

function lose() {
  const namen = [...new Set($("namen").value.split("\n").map((n) => n.trim()).filter(Boolean))];
  const anzahl = Math.min(12, Math.max(1, Number($("anzahl").value) || 1));
  if (namen.length < anzahl) return melde("Es gibt weniger Namen als Teams.");
  melde("");
  for (let i = namen.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [namen[i], namen[j]] = [namen[j], namen[i]];
  }
  vorschlag = Array.from({ length: anzahl }, (_, i) => ({ name: `Team ${i + 1}`, mitglieder: [] }));
  namen.forEach((n, i) => vorschlag[i % anzahl].mitglieder.push(n));
  zeichneTeams();
}

function zeichnePunkte() {
  const box = $("punkte");
  box.replaceChildren();
  const runden = stand.tuerchen.filter((t) => t.punkte);
  if (!stand.teams.length) return box.append(el("p", "leise", "Erst Teams veröffentlichen."));
  box.append(el("p", "klein", "Punkte je Runde und Team. Gespeichert wird beim Verlassen des Feldes; sichtbar erst, wenn eine Fläche mit Punktestand offen ist."));
  for (const r of runden) {
    const zeile = el("div", "frei");
    zeile.append(el("div", "frei__titel", `${r.symbol || ""} ${r.titel}`));
    const reihe = el("div", "reihe");
    stand.teams.forEach((t, i) => {
      const feld = el("label", "punktfeld");
      const ein = el("input");
      ein.type = "number"; ein.step = "0.5"; ein.inputMode = "decimal";
      const wert = stand.punkte[r.id]?.[i];
      ein.value = wert ?? "";
      ein.addEventListener("change", () => sende({ aktion: "punkte", runde: r.id, team: i, wert: ein.value === "" ? null : Number(ein.value) }));
      feld.append(el("span", "", t.name), ein);
      reihe.append(feld);
    });
    zeile.append(reihe);
    box.append(zeile);
  }
  const summe = el("p", "klein");
  summe.id = "summe";
  box.append(summe);
  zeichneSumme();
}

function zeichneSumme() {
  const runden = stand.tuerchen.filter((t) => t.punkte);
  if ($("summe")) $("summe").textContent = "Summe: " + stand.teams.map((t, i) =>
    `${t.name}: ${runden.reduce((s, r) => s + (stand.punkte[r.id]?.[i] || 0), 0)}`).join(" · ");
}

function zeichne() {
  // Eingabefeld mit Fokus nicht unter den Fingern wegziehen
  const fokus = document.activeElement;
  zeichneFreigaben();
  const tippt = fokus?.tagName === "INPUT" && ($("teamstand").contains(fokus) || $("losvorschau").contains(fokus));
  if (!tippt) zeichneTeams();
  if ($("punkte").contains(fokus) && $("summe")) zeichneSumme(); else zeichnePunkte();
  if (document.activeElement !== $("hinweistext")) $("hinweistext").value = stand.hinweis || "";
}

$("anmeldung").addEventListener("submit", (e) => {
  e.preventDefault();
  passwort = $("pw").value;
  sende({ aktion: "pruefen" });
});
$("hinweisform").addEventListener("submit", (e) => {
  e.preventDefault();
  sende({ aktion: "hinweis", text: $("hinweistext").value });
});
$("hinweisweg").addEventListener("click", () => { $("hinweistext").value = ""; sende({ aktion: "hinweis", text: "" }); });
$("auslosen").addEventListener("click", lose);
for (const k of document.querySelectorAll("[data-reset]")) {
  k.addEventListener("click", () => {
    if (confirm(`„${k.textContent}“ – wirklich? Das gilt sofort für alle.`)) sende({ aktion: "zuruecksetzen", was: k.dataset.reset });
  });
}
if (passwort) sende({ aktion: "pruefen" });
