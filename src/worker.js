// Server der Weihnachtsfeier: liefert nur freigegebene Inhalte aus und merkt sich den Stand.
import { DurableObject } from "cloudflare:workers";
import { FEIER, RAEUME, TUERCHEN } from "./inhalt.js";

const json = (daten, status = 200) =>
  new Response(JSON.stringify(daten), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

const text = (wert, max) => String(wert ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max);

function gleich(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

const TEILE = new Set(TUERCHEN.flatMap((t) => t.teile.map((p) => p.id)));
const RUNDEN = TUERCHEN.filter((t) => t.punkte).map((t) => t.id);
const hat = (teil, art) => (teil.bloecke || []).some((b) => b[art]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return new Response("Nicht gefunden", { status: 404 });
    if (url.pathname.startsWith("/api/admin")) {
      if (!env.ADMIN_PASSWORT) return json({ fehler: "Das Admin-Passwort ist noch nicht eingerichtet." }, 503);
      if (!gleich(request.headers.get("x-admin") || "", env.ADMIN_PASSWORT)) {
        await new Promise((r) => setTimeout(r, 400));
        return json({ fehler: "Das Passwort stimmt nicht." }, 401);
      }
    }
    return env.FEIER.get(env.FEIER.idFromName("feier")).fetch(request);
  },
};

export class Feier extends DurableObject {
  async lade() {
    if (!this.s) {
      this.s = (await this.ctx.storage.get("stand")) || {
        v: 1, offen: {}, teams: [], auslosung: 0, punkte: {}, hinweis: "",
      };
    }
    return this.s;
  }

  async speichere() {
    this.s.v++;
    await this.ctx.storage.put("stand", this.s);
  }

  punkteTeam(s, team) {
    let summe = 0;
    for (const r of RUNDEN) {
      const p = s.punkte[r];
      if (!p || p.auslosung !== s.auslosung) continue;
      const werte = team.mitglieder.map((m) => p.werte[m]).filter((w) => typeof w === "number");
      if (werte.length) summe += Math.max(...werte);
    }
    return summe;
  }

  oeffentlich(s) {
    let mitTeams = false;
    let mitPunkten = false;
    const tuerchen = TUERCHEN.map((t, i) => {
      const offen = t.teile.some((p) => s.offen[p.id]);
      if (!offen) return { nr: i + 1, id: t.id, offen: false };
      return {
        nr: i + 1, id: t.id, offen: true, symbol: t.symbol, titel: t.titel,
        teile: t.teile.map((p) => {
          if (!s.offen[p.id]) return { id: p.id, titel: p.titel, offen: false };
          if (hat(p, "teams")) mitTeams = true;
          if (hat(p, "punkte")) mitPunkten = true;
          return { id: p.id, titel: p.titel, offen: true, bloecke: p.bloecke || [] };
        }),
      };
    });
    const aus = { v: s.v, feier: FEIER, hinweis: s.hinweis, tuerchen };
    if (mitTeams || mitPunkten) {
      aus.teams = s.teams.map((t, i) => ({
        name: t.name,
        mitglieder: mitTeams ? t.mitglieder : undefined,
        raum: mitTeams ? RAEUME[i] || null : undefined,
        punkte: mitPunkten ? this.punkteTeam(s, t) : undefined,
      }));
    }
    if (mitPunkten && s.auslosung > 1) {
      const einzel = {};
      for (const r of RUNDEN) {
        for (const [name, w] of Object.entries(s.punkte[r]?.werte || {})) einzel[name] = (einzel[name] || 0) + w;
      }
      aus.einzel = Object.entries(einzel).map(([name, punkte]) => ({ name, punkte }));
    }
    return aus;
  }

  admin(s) {
    return {
      v: s.v, feier: FEIER, hinweis: s.hinweis, offen: s.offen, teams: s.teams, auslosung: s.auslosung,
      raeume: RAEUME,
      tuerchen: TUERCHEN.map((t, i) => ({
        nr: i + 1, id: t.id, symbol: t.symbol, titel: t.titel, punkte: !!t.punkte,
        teile: t.teile.map((p) => ({ id: p.id, titel: p.titel })),
      })),
      punkte: Object.fromEntries(RUNDEN.map((r) => [r, s.teams.map((t) => {
        const p = s.punkte[r];
        if (!p || p.auslosung !== s.auslosung) return null;
        const w = t.mitglieder.map((m) => p.werte[m]).find((x) => typeof x === "number");
        return w ?? null;
      })])),
    };
  }

  async aktion(s, a) {
    switch (a.aktion) {
      case "pruefen":
        return;
      case "oeffnen": {
        const ids = Array.isArray(a.teile) ? a.teile : [a.teil];
        for (const id of ids) {
          if (!TEILE.has(id)) throw new Error("Diese Fläche gibt es nicht.");
          if (a.offen) s.offen[id] = true; else delete s.offen[id];
        }
        break;
      }
      case "hinweis":
        s.hinweis = text(a.text, 300);
        break;
      case "teams": {
        if (!Array.isArray(a.teams) || a.teams.length > 12) throw new Error("Höchstens 12 Teams.");
        const gesehen = new Set();
        s.teams = a.teams.map((t, i) => ({
          name: text(t.name, 40) || `Team ${i + 1}`,
          mitglieder: (Array.isArray(t.mitglieder) ? t.mitglieder : []).slice(0, 30)
            .map((m) => text(m, 40)).filter((m) => m && !gesehen.has(m) && gesehen.add(m)),
        }));
        if (a.neu || !s.auslosung) s.auslosung++;
        break;
      }
      case "punkte": {
        const team = s.teams[a.team];
        if (!RUNDEN.includes(a.runde) || !team) throw new Error("Runde oder Team fehlt.");
        const p = s.punkte[a.runde] || { werte: {} };
        p.auslosung = s.auslosung;
        const wert = a.wert === null || a.wert === "" ? null : Number(a.wert);
        if (wert !== null && (!Number.isFinite(wert) || Math.abs(wert) > 9999)) throw new Error("Bitte eine Zahl eintragen.");
        for (const m of team.mitglieder) {
          if (wert === null) delete p.werte[m]; else p.werte[m] = wert;
        }
        s.punkte[a.runde] = p;
        break;
      }
      case "zuruecksetzen":
        if (a.was === "freigaben" || a.was === "alles") s.offen = {};
        if (a.was === "punkte" || a.was === "alles") s.punkte = {};
        if (a.was === "alles") { s.teams = []; s.auslosung = 0; s.hinweis = ""; }
        break;
      default:
        throw new Error("Unbekannte Aktion.");
    }
    await this.speichere();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const s = await this.lade();
    if (url.pathname === "/api/stand" && request.method === "GET") {
      if (Number(url.searchParams.get("v")) === s.v) return json({ v: s.v });
      return json(this.oeffentlich(s));
    }
    if (url.pathname === "/api/admin" && request.method === "POST") {
      try {
        await this.aktion(s, await request.json());
      } catch (e) {
        return json({ fehler: e.message || "Das hat nicht geklappt." }, 400);
      }
      return json(this.admin(s));
    }
    return json({ fehler: "Nicht gefunden." }, 404);
  }
}
