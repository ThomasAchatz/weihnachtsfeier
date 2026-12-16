// Das Durable Object „Feier“ hält den ganzen Abend: Inhalte, Gäste, Teams, Punkte,
// Leinwand und die WebSocket-Verbindungen aller Browser (Hibernation-API).
import { DurableObject } from "cloudflare:workers";
import { VORLAGE } from "./vorlage.js";
import {
  LEINWAND, PALETTE, FLAGGE, TEAMFARBEN, TEAMNAMEN, AVATARFARBEN, AVATARPALETTE, EXTRAS, EMOTES, SCHOLLE, STEG, WASSER, GW, GW_AUFGABEN,
  ORTE, WELT, aufSee, frei, zufallsplatz, aehnlich, TEMPO, eisSchrumpf, SCHLITTEN, BS, bsAuswertung, DAUER,
} from "../public/js/gemeinsam.js";

const JSONH = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: JSONH });
const zufallsId = (n = 12) => {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(a, (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
};
const zeile = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const absatz = (v, max) => String(v ?? "").replace(/\r/g, "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, max);
const zahl = (v, min, max, std = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : std;
};
const sichereUrl = (u) => {
  u = zeile(u, 600);
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (/^\/(beispiel|medien)\/[\w.\-]+$/.test(u)) return u;
  return "";
};
// Spotify: Link oder URI auf einen Titel → „spotify:track:ID“
const spotifyUri = (u) => {
  const m = String(u ?? "").trim().match(/(?:open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/|spotify:track:)([A-Za-z0-9]{22})/);
  return m ? `spotify:track:${m[1]}` : "";
};
const ALTER_STORYTEXT = "Eine rätselhafte Geschichte, eine Lösung. Ihr fragt, die Spielleitung antwortet nur mit Ja, Nein oder Egal.";
const MEDIEN_MAX = 10 * 1024 * 1024;
const TEIL = 1024 * 1024;
const b64 = (u8) => {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const tagHeute = () => new Date().toISOString().slice(0, 10);

const BOTNAMEN = ["Bot Rudolph", "Bot Comet", "Bot Blitzen", "Bot Vixen", "Bot Dasher", "Bot Cupid", "Bot Dancer", "Bot Prancer", "Bot Donner", "Bot Olive", "Bot Frosty", "Bot Tinsel"];
const FALSCH = ["Keine Ahnung", "Berlin", "42", "Helvetica", "Rot", "1999", "Der Weihnachtsmann", "Kerning", "Tannenbaum"];

function neuerStand() {
  return {
    aktiv: null,
    status: {},
    buehne: null,
    hinweis: "",
    timer: null,
    umfrage: {},
    stories: {},
    buzz: [],
    teams: [],
    teamsSichtbar: false,
    quiz: {},
    antworten: {},
    punkte: {},
    extra: [],
    spiel: {},
    minispiel: null,
    ergebnisse: [],
    leinwand: { gesperrt: false, abklingzeit: LEINWAND.abklingzeit },
    finale: { stufe: 0 },
    statistik: {},
    beitretenOffen: true,
    tuerOffen: false,
    bsModus: "karten",
    karten: { liste: [], runden: [], aktiv: null, aufgedeckt: false },
    weltreise: {},
    raumRuf: null,
    hauptraumRuf: null,
    spielLinkNeu: null,
    eier: {},
  };
}

function standardFlagge(farbIdx) {
  const pal = TEAMFARBEN[farbIdx % TEAMFARBEN.length].pal;
  const f = new Array(FLAGGE.b * FLAGGE.h).fill(pal);
  for (let x = 0; x < FLAGGE.b; x++) { f[3 * FLAGGE.b + x] = 1; f[5 * FLAGGE.b + x] = 1; }
  for (let x = 0; x < FLAGGE.b; x++) f[4 * FLAGGE.b + x] = 3;
  return f.map((c) => c.toString(16)).join("");
}

export class Feier extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.rate = new Map();
    this.cooldown = new Map();
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(() => this.laden());
  }

  // ───────────────────────── Laden und Speichern ─────────────────────────
  async laden() {
    const sql = this.ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS medien (id TEXT PRIMARY KEY, typ TEXT, name TEXT, groesse INTEGER, t INTEGER, daten BLOB)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS pixel (n INTEGER PRIMARY KEY AUTOINCREMENT, i INTEGER, c INTEGER, p INTEGER, t INTEGER)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS medien_teile (id TEXT, n INTEGER, daten BLOB, PRIMARY KEY (id, n))`);
    const [inhalt, stand, leute, lw, lwWer, zaehler, nr] = await Promise.all([
      this.ctx.storage.get("inhalt"), this.ctx.storage.get("stand"), this.ctx.storage.get("leute"),
      this.ctx.storage.get("lw"), this.ctx.storage.get("lwWer"), this.ctx.storage.get("zaehler"), this.ctx.storage.get("nr"),
    ]);
    this.inhalt = inhalt ? this.migriere(inhalt) : structuredClone(VORLAGE);
    this.s = Object.assign(neuerStand(), stand || {});
    this.sperren = new Map();
    this.leute = leute || {};
    const n = LEINWAND.b * LEINWAND.h;
    this.lw = lw instanceof Uint8Array && lw.length === n ? lw : new Uint8Array(n);
    this.lwWer = lwWer instanceof Uint16Array && lwWer.length === n ? lwWer : new Uint16Array(n);
    this.zaehler = zaehler && zaehler.tag === tagHeute() ? zaehler : { tag: tagHeute(), n: 0 };
    this.nr = nr || Object.values(this.leute).reduce((m, p) => Math.max(m, p.nr || 0), 0);
    this.bots = new Map();
    for (const p of Object.values(this.leute)) if (p.bot) this.botStarten(p.id);
    this.farbenEntdoppeln();
  }

  // Jede (echte) Person möglichst mit eigener Farbe
  freieFarbe(ausser = null) {
    const n = new Map(AVATARFARBEN.map((f) => [f, 0]));
    for (const p of Object.values(this.leute)) if (!p.bot && p.id !== ausser && n.has(p.farbe)) n.set(p.farbe, n.get(p.farbe) + 1);
    const min = Math.min(...n.values());
    const frei = AVATARFARBEN.filter((f) => n.get(f) === min);
    return frei[Math.floor(Math.random() * frei.length)];
  }
  farbenEntdoppeln() {
    const gesehen = new Set();
    let geaendert = false;
    const liste = Object.values(this.leute).filter((p) => !p.bot).sort((a, b) => (b.token ? 1 : 0) - (a.token ? 1 : 0) || a.nr - b.nr);
    for (const p of liste) {
      if (gesehen.has(p.farbe) || !AVATARFARBEN.includes(p.farbe)) {
        const frei = AVATARFARBEN.filter((f) => !gesehen.has(f) && !liste.some((q) => q !== p && q.farbe === f));
        if (frei.length) { p.farbe = frei[Math.floor(Math.random() * frei.length)]; geaendert = true; }
      }
      gesehen.add(p.farbe);
    }
    if (geaendert) this.speichereLeute();
  }

  // Gespeicherte Inhalte auf den neuen Ablauf bringen (Auslosung vor Black Stories),
  // ohne eingetragene Fragen, Räume oder Texte anzufassen.
  migriere(i) {
    if ((i.version || 1) >= 2) return i;
    const p = Array.isArray(i.programm) ? i.programm : [];
    const ti = p.findIndex((k) => k.art === "teams"), si = p.findIndex((k) => k.art === "stories");
    if (ti > si && si >= 0) { const [t] = p.splice(ti, 1); p.splice(si, 0, t); }
    for (const k of p) if (k.art === "stories" && k.text === ALTER_STORYTEXT) k.text = VORLAGE.programm.find((x) => x.art === "stories").text;
    i.hauptraum ||= { name: "Hauptraum", url: "" };
    i.version = 2;
    this.ctx.storage.put("inhalt", i);
    return i;
  }

  speichereStand() {
    if (this.speicherTimer) return;
    this.speicherTimer = setTimeout(() => {
      this.speicherTimer = null;
      this.ctx.storage.put("stand", this.s);
    }, 400);
  }

  speichereLeinwand() {
    if (this.lwTimer) return;
    this.lwTimer = setTimeout(() => {
      this.lwTimer = null;
      this.ctx.storage.put({ lw: this.lw, lwWer: this.lwWer });
    }, 1500);
  }

  async speichereLeute() {
    await this.ctx.storage.put({ leute: this.leute, nr: this.nr });
  }

  geaendert() {
    this.speichereStand();
    if (this.sendeTimer) return;
    this.sendeTimer = setTimeout(() => {
      this.sendeTimer = null;
      this.sendeStaende();
    }, 30);
  }

  // ───────────────────────── Verbindungen ─────────────────────────
  sockets() { return this.ctx.getWebSockets(); }
  info(ws) { try { return ws.deserializeAttachment() || {}; } catch { return {}; } }
  sende(ws, obj) { try { ws.send(typeof obj === "string" ? obj : JSON.stringify(obj)); } catch {} }
  anAlle(obj, ausser) {
    const t = JSON.stringify(obj);
    for (const ws of this.sockets()) if (ws !== ausser && this.info(ws).ok) this.sende(ws, t);
  }
  anAdmins(obj) {
    const t = JSON.stringify(obj);
    for (const ws of this.sockets()) if (this.info(ws).admin) this.sende(ws, t);
  }
  online() {
    const set = new Set();
    for (const ws of this.sockets()) { const i = this.info(ws); if (i.pid) set.add(i.pid); }
    for (const id of this.bots.keys()) set.add(id);
    return set;
  }
  position(pid) {
    const b = this.bots.get(pid);
    if (b) return b;
    for (const ws of this.sockets()) { const i = this.info(ws); if (i.pid === pid && i.x != null) return i; }
    return null;
  }

  // ───────────────────────── HTTP ─────────────────────────
  async fetch(request) {
    const url = new URL(request.url);
    const p = url.pathname;
    if (p === "/ws") return this.verbinden(request, url);
    if (p === "/api/gaeste" && request.method === "GET") return this.gaeste();
    if (p === "/api/beitreten" && request.method === "POST") return this.beitreten(request);
    if (p === "/api/leinwand" && request.method === "GET") return json(this.leinwandDaten());
    if (p === "/api/verlauf" && request.method === "GET") return this.verlauf();
    if (p.startsWith("/medien/") && (request.method === "GET" || request.method === "HEAD")) return this.medium(p.slice(8), request);
    if (p === "/api/karte" || p.startsWith("/api/karte/")) return this.karteApi(request, p);
    if (p.startsWith("/api/admin/")) {
      if (!(await this.adminOk(request.headers.get("x-admin")))) return json({ fehler: "Das Passwort stimmt nicht." }, 401);
      if (p === "/api/admin/medien" && request.method === "POST") return this.hochladen(request, url);
      if (p === "/api/admin/medien" && request.method === "GET") return json({ medien: this.medienListe() });
      if (p.startsWith("/api/admin/medien/") && request.method === "DELETE") {
        this.loescheMedium(p.split("/").pop());
        return json({ ok: true });
      }
    }
    return json({ fehler: "Nicht gefunden." }, 404);
  }

  async adminOk(pw) {
    const soll = this.env.ADMIN_PASSWORT;
    if (!soll || typeof pw !== "string" || pw.length !== soll.length) { await new Promise((r) => setTimeout(r, 300)); return false; }
    let x = 0;
    for (let i = 0; i < soll.length; i++) x |= soll.charCodeAt(i) ^ pw.charCodeAt(i);
    if (x) await new Promise((r) => setTimeout(r, 300));
    return x === 0;
  }

  gaeste() {
    const online = this.online();
    const liste = Object.values(this.leute).filter((p) => !p.bot)
      .map((p) => ({ id: p.id, name: p.name, dabei: !!p.token, online: online.has(p.id) }))
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
    return json({ gaeste: liste, offen: this.s.beitretenOffen !== false, feier: this.feierKopf() });
  }

  async beitreten(request) {
    let d;
    try { d = await request.json(); } catch { return json({ fehler: "Ungültige Anfrage." }, 400); }
    let person = d.id ? this.leute[zeile(d.id, 40)] : null;
    if (!person && d.name) {
      const name = zeile(d.name, 32);
      if (name.length < 2) return json({ fehler: "Bitte gib deinen Namen ein (mindestens 2 Zeichen)." }, 400);
      person = Object.values(this.leute).find((p) => !p.bot && p.name.toLowerCase() === name.toLowerCase());
      if (!person) {
        if (this.s.beitretenOffen === false) return json({ fehler: "Neue Namen sind gerade gesperrt. Bitte wähle deinen Namen aus der Liste." }, 403);
        person = this.neuePerson(name);
      }
    }
    if (!person || person.bot) return json({ fehler: "Diesen Namen gibt es nicht." }, 404);
    if (person.token && !d.uebernehmen) return json({ belegt: true, name: person.name });
    const alt = person.token;
    person.token = zufallsId(24);
    await this.speichereLeute();
    if (alt) for (const ws of this.sockets()) { const i = this.info(ws); if (i.pid === person.id || i.wpid === person.id) { try { ws.close(4002, "Anderes Gerät"); } catch {} } }
    this.geaendert();
    return json({ token: person.token, id: person.id, name: person.name, draussen: !this.s.tuerOffen && !person.drin });
  }

  neuePerson(name, bot = false) {
    const id = zufallsId(8);
    this.nr += 1;
    const farbe = bot ? AVATARFARBEN[Math.floor(Math.random() * AVATARFARBEN.length)] : this.freieFarbe();
    const extras = ["muetze", "geweih", "elfe", "schal", "krone", "stern"];
    this.leute[id] = { id, nr: this.nr, name, farbe, extra: extras[Math.floor(Math.random() * extras.length)], token: null, bot, neu: !bot };
    return this.leute[id];
  }

  async verbinden(request, url) {
    if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket erwartet", { status: 426 });
    const token = url.searchParams.get("token");
    const admin = url.searchParams.get("rolle") === "admin";
    const zuschauer = url.searchParams.get("rolle") === "zuschauer";
    let person = null;
    if (!admin && !zuschauer) {
      person = token ? Object.values(this.leute).find((p) => p.token && p.token === token) : null;
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    if (zuschauer) {
      server.serializeAttachment({ ok: true, zuschauer: true });
      this.sende(server, this.standFuer(null));
      this.sende(server, { t: "pos", l: this.positionen() });
      this.sende(server, { t: "lw", ...this.leinwandDaten() });
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!admin && !person) {
      server.serializeAttachment({});
      this.sende(server, { t: "unbekannt" });
      server.close(4001, "Unbekannt");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (admin) {
      server.serializeAttachment({ admin: false, wartet: true });
      this.sende(server, { t: "login?" });
    } else if (!this.s.tuerOffen && !person.drin) {
      // Vor der Tür: keine Daten vom Abend, bis die Spielleitung alle gemeinsam einlässt.
      server.serializeAttachment({ draussen: true, wpid: person.id });
      this.tuerInfo();
      this.geaendert();
    } else {
      const start = this.position(person.id) || this.startplatz(person.id);
      server.serializeAttachment({ ok: true, pid: person.id, x: start.x, y: start.y, vx: 0, vy: 0 });
      this.sende(server, this.standFuer(person.id));
      this.sende(server, { t: "pos", l: this.positionen() });
      this.sende(server, { t: "lw", ...this.leinwandDaten() });
      this.anAlle({ t: "m", p: person.id, x: start.x, y: start.y, vx: 0, vy: 0 }, server);
      this.geaendert();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  // ── Easter Egg: alle Teammitglieder laufen selbst zu ihrer Hütte ──
  // Zählt nur, wer von außen in den Bereich um die Hütte gelaufen ist (nicht hingeflogen, gezogen, gesetzt).
  huettenBereich(team) {
    const i = this.s.teams.indexOf(team);
    if (i < 0) return null;
    const h = ORTE.huetten[i % ORTE.huetten.length];
    return { x0: h.x - 10, x1: h.x + h.b + 10, y0: h.y + 14, y1: h.tuer.y + 20 };
  }

  eiSchritt(info, alt, gezogen) {
    const s = this.s;
    if (!s.teamsSichtbar) { info.ei = false; return; }
    const team = this.teamVon(info.pid);
    const b = team && this.huettenBereich(team);
    if (!b) { info.ei = false; return; }
    const drin = (p) => p && p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
    if (!drin(info) || gezogen) info.ei = false;
    else if (!drin(alt)) info.ei = true; // von außen hineingelaufen
  }

  eiPruefen(pid) {
    const s = this.s;
    if (!s.teamsSichtbar) return;
    const team = this.teamVon(pid);
    if (!team) return;
    s.eier ||= {};
    if (s.eier[team.id]) return;
    // je Person: ist sie mit irgendeinem Gerät selbst hineingelaufen?
    const da = new Map();
    for (const w of this.sockets()) { const i = this.info(w); if (i.pid) da.set(i.pid, da.get(i.pid) || !!i.ei); }
    const menschen = team.mitglieder.filter((p) => this.leute[p] && !this.leute[p].bot && da.has(p));
    if (menschen.length < 2 || !menschen.every((p) => da.get(p))) return;
    s.eier[team.id] = Date.now();
    s.extra.push({ team: team.id, n: 1, grund: "Geheimnis der Hütte", t: Date.now() });
    this.anAlle({ t: "fx", art: "ei", team: team.id, name: team.name });
    this.geaendert();
  }

  startplatz(pid) {
    const team = this.teamVon(pid);
    if (team && this.s.teamsSichtbar) {
      const h = ORTE.huetten[this.s.teams.indexOf(team) % ORTE.huetten.length];
      return { x: h.tuer.x + Math.round(Math.random() * 16 - 8), y: h.tuer.y + 8 };
    }
    for (let i = 0; i < 40; i++) {
      const w = Math.random() * Math.PI * 2, r = 12 + Math.random() * 26;
      const x = Math.round(ORTE.baum.x + Math.cos(w) * r * 1.4), y = Math.round(ORTE.baum.y + 22 + Math.sin(w) * r * 0.6);
      if (frei(x, y)) return { x, y };
    }
    return zufallsplatz();
  }

  positionen() {
    const l = [];
    const seen = new Set();
    for (const ws of this.sockets()) {
      const i = this.info(ws);
      if (i.pid && !seen.has(i.pid) && i.x != null) { seen.add(i.pid); l.push([i.pid, i.x, i.y, i.vx || 0, i.vy || 0]); }
    }
    for (const [id, b] of this.bots) l.push([id, b.x, b.y, b.vx, b.vy]);
    return l;
  }

  // ── Tür: Wer noch nicht eingelassen ist, wartet draußen ──
  draussen() {
    const m = new Map();
    for (const ws of this.sockets()) { const i = this.info(ws); if (i.draussen && this.leute[i.wpid]) m.set(i.wpid, this.leute[i.wpid].name); }
    return m;
  }
  tuerInfo() {
    const warten = [...this.draussen().values()].sort((a, b) => a.localeCompare(b, "de"));
    for (const ws of this.sockets()) {
      const i = this.info(ws);
      if (i.draussen && this.leute[i.wpid]) this.sende(ws, { t: "tuer", zu: true, name: this.leute[i.wpid].name, warten });
    }
  }
  einlassen() {
    let n = 0;
    const neu = [];
    for (const ws of this.sockets()) {
      const i = this.info(ws);
      if (!i.draussen) continue;
      const person = this.leute[i.wpid];
      if (!person) { try { ws.close(4003, "Entfernt"); } catch {} continue; }
      if (!person.drin) n += 1;
      person.drin = true;
      const start = this.position(person.id) || this.startplatz(person.id);
      ws.serializeAttachment({ ok: true, pid: person.id, x: start.x, y: start.y, vx: 0, vy: 0 });
      neu.push(ws);
    }
    const pos = { t: "pos", l: this.positionen() };
    const lw = { t: "lw", ...this.leinwandDaten() };
    for (const ws of neu) {
      const i = this.info(ws);
      this.sende(ws, { t: "tuer", auf: true });
      this.sende(ws, this.standFuer(i.pid));
      this.sende(ws, pos);
      this.sende(ws, lw);
    }
    // Die schon drin sind, sehen die Neuen sofort.
    const t = JSON.stringify(pos);
    for (const ws of this.sockets()) if (!neu.includes(ws) && this.info(ws).ok) this.sende(ws, t);
    return n;
  }
  alleRaus() {
    for (const p of Object.values(this.leute)) delete p.drin;
    for (const ws of this.sockets()) {
      const i = this.info(ws);
      if (i.pid && !i.admin && !i.zuschauer && this.leute[i.pid]) ws.serializeAttachment({ draussen: true, wpid: i.pid });
    }
    this.tuerInfo();
    this.anAlle({ t: "pos", l: this.positionen() });
  }

  async webSocketClose(ws) { this.verbindungWeg(ws); }
  async webSocketError(ws) { this.verbindungWeg(ws); }
  verbindungWeg(ws) {
    const i = this.info(ws);
    try { ws.serializeAttachment({}); } catch {}
    if (i.draussen) { this.tuerInfo(); this.geaendert(); return; }
    if (i.pid) {
      const nochDa = this.sockets().some((w) => w !== ws && this.info(w).pid === i.pid);
      if (!nochDa) { this.anAlle({ t: "weg", p: i.pid }); this.geaendert(); }
    }
  }

  // ───────────────────────── Nachrichten ─────────────────────────
  async webSocketMessage(ws, roh) {
    this.zaehler.n += 1;
    if (this.zaehler.tag !== tagHeute()) this.zaehler = { tag: tagHeute(), n: 1 };
    if (this.zaehler.n % 100 === 0) this.ctx.storage.put("zaehler", this.zaehler);
    if (typeof roh !== "string" || roh.length > 200000) return;
    const jetzt = Date.now();
    const r = this.rate.get(ws) || { n: 0, t: jetzt };
    if (jetzt - r.t > 1000) { r.n = 0; r.t = jetzt; }
    r.n += 1;
    this.rate.set(ws, r);
    if (r.n > 40) return;
    let m;
    try { m = JSON.parse(roh); } catch { return; }
    const info = this.info(ws);
    if (m.t === "zeit") return this.sende(ws, { t: "zeit", c: m.c, s: jetzt });
    if (m.t === "login") {
      if (await this.adminOk(m.pw)) {
        ws.serializeAttachment({ ok: true, admin: true });
        this.sende(ws, { t: "inhalt", inhalt: this.inhalt });
        this.sende(ws, this.adminStand());
        this.sende(ws, { t: "pos", l: this.positionen() });
        this.sende(ws, { t: "lw", ...this.leinwandDaten() });
      } else {
        this.sende(ws, { t: "fehler", text: this.env.ADMIN_PASSWORT ? "Das Passwort stimmt nicht." : "Das Admin-Passwort ist bei Cloudflare noch nicht eingerichtet (Geheimnis ADMIN_PASSWORT)." , login: true });
      }
      return;
    }
    if (info.admin && m.t === "a") {
      try { await this.adminAktion(m, ws); } catch (e) { this.sende(ws, { t: "fehler", text: e.message || "Das hat nicht geklappt." }); }
      return;
    }
    if (info.draussen) return;
    if (!info.pid || !this.leute[info.pid]) return;
    this.spielerNachricht(ws, info, m, jetzt);
  }

  spielerNachricht(ws, info, m, jetzt) {
    const pid = info.pid;
    const person = this.leute[pid];
    switch (m.t) {
      case "m": {
        const x = zahl(m.x, 0, WELT.b, info.x), y = zahl(m.y, 0, WELT.h, info.y);
        const vx = zahl(m.vx, -300, 300), vy = zahl(m.vy, -300, 300);
        const alt = { x: info.x, y: info.y };
        info.x = Math.round(x * 10) / 10; info.y = Math.round(y * 10) / 10; info.vx = Math.round(vx); info.vy = Math.round(vy);
        this.eiSchritt(info, alt, !!m.g);
        ws.serializeAttachment(info);
        this.anAlle({ t: "m", p: pid, x: info.x, y: info.y, vx: info.vx, vy: info.vy, d: m.d ? 1 : undefined }, ws);
        if (info.ei) this.eiPruefen(pid);
        return;
      }
      case "s": {
        if (!this.leute[m.an] || m.an === pid) return;
        if (!this.abgekuehlt(pid + ":s", 450)) return;
        const vx = zahl(m.vx, -320, 320), vy = zahl(m.vy, -320, 320);
        this.anAlle({ t: "s", von: pid, an: m.an, vx, vy });
        this.stat(pid, "schubser");
        this.geschenkVerlieren(m.an);
        this.vomSchlitten(m.an, pid);
        this.botGeschubst(m.an, vx, vy);
        return;
      }
      case "k": {
        // Katapult: Flugbahn an alle anderen, damit sie den Wurf sehen
        if (!this.abgekuehlt(pid + ":k", 1200)) return;
        const x1 = zahl(m.x1, 0, WELT.b, info.x), y1 = zahl(m.y1, 0, WELT.h, info.y);
        const h = zahl(m.h, 0, 160, 60), d = zahl(m.d, 0.3, 4, 1.5);
        info.x = Math.round(x1 * 10) / 10; info.y = Math.round(y1 * 10) / 10; info.vx = 0; info.vy = 0;
        info.ei = false;
        ws.serializeAttachment(info);
        this.anAlle({ t: "k", p: pid, x1: info.x, y1: info.y, h, d }, ws);
        return;
      }
      case "e": {
        if (!EMOTES.some((e) => e.id === m.n) || !this.abgekuehlt(pid + ":e", 700)) return;
        this.anAlle({ t: "e", p: pid, n: m.n });
        return;
      }
      case "px": return this.pixel(ws, pid, m, jetzt);
      case "fl": {
        const team = this.teamVon(pid);
        const i = Math.floor(zahl(m.i, -1, 999, -1)), c = Math.floor(zahl(m.c, -1, 15, -1));
        if (!team || i < 0 || i >= FLAGGE.b * FLAGGE.h || c < 0) return;
        const f = team.flagge.split("");
        f[i] = c.toString(16);
        team.flagge = f.join("");
        this.anAlle({ t: "fl", team: team.id, i, c });
        this.speichereStand();
        return;
      }
      case "tn": {
        const team = this.teamVon(pid);
        const name = zeile(m.name, 24);
        if (!team || name.length < 2) return;
        team.name = name;
        this.geaendert();
        return;
      }
      case "an": return this.antwort(pid, m, jetzt);
      case "bz": {
        const k = this.aktivesKapitel();
        if (!k || k.art !== "stories") return;
        const st = this.storyStand(k.id);
        if (!st.karte || st.loesung || this.s.buzz.some((b) => b.p === pid) || this.s.buzz.length > 30) return;
        this.s.buzz.push({ p: pid, t: jetzt });
        this.stat(pid, "buzz");
        this.anAlle({ t: "fx", art: "buzz", p: pid });
        this.geaendert();
        return;
      }
      case "av": {
        const farbe = Math.floor(zahl(m.farbe, 0, AVATARPALETTE.length - 1, person.farbe));
        const extra = EXTRAS.some((e) => e.id === m.extra) ? m.extra : person.extra;
        if (AVATARFARBEN.includes(farbe) && farbe !== person.farbe) {
          // schon vergeben? Wer schon da ist, behält sie; wer noch nicht da ist, bekommt eine andere
          const andere = Object.values(this.leute).filter((p) => !p.bot && p.id !== pid && p.farbe === farbe);
          if (!andere.some((p) => p.token)) {
            person.farbe = farbe;
            for (const p of andere) p.farbe = this.freieFarbe(p.id);
          }
        }
        person.extra = extra;
        person.neu = false;
        this.speichereLeute();
        this.geaendert();
        return;
      }
      case "um": {
        const k = this.inhalt.programm.find((x) => x.art === "ankommen");
        if (!k || !k.umfrage) return;
        const i = Math.floor(zahl(m.i, -1, k.umfrage.optionen.length - 1, -1));
        if (i < 0) return;
        this.s.umfrage[pid] = i;
        this.geaendert();
        return;
      }
      case "g": return this.geschenkNehmen(pid, m.id, m);
      case "raus": return this.eisRaus(pid);
      case "gw": return this.gluehwein(pid, info, ws);
      case "gwb": {
        const ch = this.s.gw?.ch;
        if (!ch || !ch.offen || ch.id !== m.id || ch.p === pid) return;
        const n = Math.round(zahl(m.n, 0, 5, 0));
        if (n < 1) return;
        ch.bw[pid] = n;
        this.geaendert();
        return;
      }
      case "sl": return this.schlittenNehmen(pid, m.id, m);
      case "kt": return this.sende(ws, { t: "kt", token: this.karteToken(pid) });
      case "bw": {
        const r = this.bsAktiv();
        const n = Math.round(zahl(m.r, 0, 5, 0));
        if (!r || r.phase !== "bewertung" || n < 1) return;
        if (this.teamVon(pid)?.id === r.team) return;
        r.bewertungen[pid] = n;
        this.geaendert();
        return;
      }
      case "tippt": return this.tippt(ws, pid, m);
    }
  }

  abgekuehlt(schluessel, ms) {
    const jetzt = Date.now();
    if (jetzt - (this.cooldown.get(schluessel) || 0) < ms) return false;
    this.cooldown.set(schluessel, jetzt);
    return true;
  }

  stat(pid, feld, n = 1) {
    const s = (this.s.statistik[pid] ||= {});
    s[feld] = (s[feld] || 0) + n;
  }

  // ───────────────────────── Leinwand ─────────────────────────
  leinwandDaten() {
    const wer = new Uint8Array(this.lwWer.buffer.slice(0));
    return { d: b64(this.lw), w: b64(wer), gesperrt: !!this.s.leinwand.gesperrt, abklingzeit: this.s.leinwand.abklingzeit };
  }

  pixel(ws, pid, m, jetzt) {
    const i = Math.floor(zahl(m.i, -1, 99999, -1)), c = Math.floor(zahl(m.c, -1, 15, -1));
    if (i < 0 || i >= this.lw.length || c < 0) return;
    if (this.s.leinwand.gesperrt) return this.sende(ws, { t: "pxNein", text: "Die Leinwand ist gerade gesperrt." });
    const ab = (this.s.leinwand.abklingzeit || 0) * 1000;
    const letzte = this.cooldown.get(pid + ":px") || 0;
    if (jetzt - letzte < ab - 250) return this.sende(ws, { t: "pxNein", wieder: letzte + ab });
    this.cooldown.set(pid + ":px", jetzt);
    this.setzePixel(i, c, this.leute[pid].nr, jetzt);
    this.stat(pid, "pixel");
    this.sende(ws, { t: "pxOk", wieder: jetzt + ab });
  }

  setzePixel(i, c, nr, jetzt = Date.now()) {
    this.lw[i] = c;
    this.lwWer[i] = nr;
    this.ctx.storage.sql.exec("INSERT INTO pixel (i, c, p, t) VALUES (?, ?, ?, ?)", i, c, nr, jetzt);
    this.anAlle({ t: "px", i, c, p: nr });
    this.speichereLeinwand();
    this.speichereStand();
  }

  verlauf() {
    const zeilen = this.ctx.storage.sql.exec("SELECT i, c FROM pixel ORDER BY n").toArray();
    const u = new Uint8Array(zeilen.length * 2);
    zeilen.forEach((z, k) => { const v = (z.i << 4) | z.c; u[k * 2] = v >> 8; u[k * 2 + 1] = v & 255; });
    return json({ b: LEINWAND.b, h: LEINWAND.h, d: b64(u), n: zeilen.length });
  }

  // ───────────────────────── Medien ─────────────────────────
  medienListe() {
    return this.ctx.storage.sql.exec("SELECT id, typ, name, groesse, t FROM medien WHERE name NOT LIKE 'karte:%' ORDER BY t DESC").toArray();
  }

  async hochladen(request, url) {
    const typ = (request.headers.get("content-type") || "").split(";")[0].trim();
    if (!/^(image\/(png|jpeg|webp|gif|svg\+xml)|audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|aac|webm|x-m4a))$/.test(typ)) {
      return json({ fehler: "Nur Bilder (PNG, JPG, WebP, GIF, SVG) oder Audio (MP3, WAV, OGG, M4A)." }, 400);
    }
    const daten = new Uint8Array(await request.arrayBuffer());
    if (daten.length > MEDIEN_MAX) return json({ fehler: "Die Datei ist zu groß (höchstens 10 MB). Bitte kürzen oder verkleinern." }, 413);
    const id = this.speichereMedium(typ, zeile(url.searchParams.get("name") || "", 80), daten);
    return json({ id, url: `/medien/${id}`, typ, name: zeile(url.searchParams.get("name") || "", 80), groesse: daten.length });
  }

  // Große Dateien liegen in Stücken zu 1 MB (eine SQLite-Zeile darf höchstens 2 MB groß sein).
  speichereMedium(typ, name, daten) {
    const id = zufallsId(20);
    const sql = this.ctx.storage.sql;
    sql.exec("INSERT INTO medien (id, typ, name, groesse, t, daten) VALUES (?, ?, ?, ?, ?, ?)", id, typ, name, daten.length, Date.now(), new Uint8Array(0));
    for (let n = 0, o = 0; o < daten.length; n++, o += TEIL) sql.exec("INSERT INTO medien_teile (id, n, daten) VALUES (?, ?, ?)", id, n, daten.subarray(o, o + TEIL));
    return id;
  }

  loescheMedium(id) {
    this.ctx.storage.sql.exec("DELETE FROM medien WHERE id = ?", id);
    this.ctx.storage.sql.exec("DELETE FROM medien_teile WHERE id = ?", id);
  }

  medium(id, request) {
    if (!/^[a-z0-9]{10,40}$/.test(id)) return new Response("Nicht gefunden", { status: 404 });
    const sql = this.ctx.storage.sql;
    const z = sql.exec("SELECT typ, groesse, daten FROM medien WHERE id = ?", id).toArray()[0];
    if (!z) return new Response("Nicht gefunden", { status: 404 });
    let daten = new Uint8Array(z.daten || new ArrayBuffer(0));
    if (!daten.length) {
      const teile = sql.exec("SELECT daten FROM medien_teile WHERE id = ? ORDER BY n", id).toArray();
      daten = new Uint8Array(z.groesse || teile.reduce((s2, t) => s2 + t.daten.byteLength, 0));
      let o = 0;
      for (const t of teile) { const u = new Uint8Array(t.daten); daten.set(u, o); o += u.length; }
    }
    const kopf = { "content-type": z.typ, "cache-control": "private, max-age=86400", "accept-ranges": "bytes" };
    // Bereichsanfragen, damit der Browser in langen Liedern springen kann
    const bereich = request?.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
    if (bereich && daten.length) {
      let von = bereich[1] === "" ? Math.max(0, daten.length - Number(bereich[2])) : Number(bereich[1]);
      let bis = bereich[1] !== "" && bereich[2] !== "" ? Math.min(daten.length - 1, Number(bereich[2])) : daten.length - 1;
      if (von >= daten.length || von > bis) return new Response(null, { status: 416, headers: { "content-range": `bytes */${daten.length}` } });
      return new Response(request.method === "HEAD" ? null : daten.slice(von, bis + 1), { status: 206, headers: { ...kopf, "content-range": `bytes ${von}-${bis}/${daten.length}`, "content-length": String(bis - von + 1) } });
    }
    return new Response(request?.method === "HEAD" ? null : daten, { headers: { ...kopf, "content-length": String(daten.length) } });
  }

  // ───────────────────────── Black Stories: Karten vom Handy ─────────────────────────
  async karteApi(request, p) {
    const token = request.headers.get("x-karte") || "";
    const person = token.length >= 12 ? Object.values(this.leute).find((x) => x.karte && x.karte === token) : null;
    if (!person) return json({ fehler: "Dieser Code gilt nicht mehr. Bitte den QR-Code am Rechner neu scannen." }, 401);
    const k = this.s.karten;
    const meine = () => k.liste.filter((c) => c.p === person.id).map((c) => ({ id: c.id, bild: c.bild, t: c.t, gespielt: k.runden.some((r) => r.karte === c.id) }));
    if (request.method === "GET" && p === "/api/karte") {
      return json({ name: person.name, karten: meine(), max: BS.maxKarten, team: this.s.teamsSichtbar ? this.teamVon(person.id)?.name || null : null });
    }
    if (request.method === "POST" && p === "/api/karte") {
      const typ = (request.headers.get("content-type") || "").split(";")[0].trim();
      if (!/^image\/(png|jpeg|webp)$/.test(typ)) return json({ fehler: "Bitte ein Foto (JPG, PNG oder WebP) schicken." }, 400);
      if (k.liste.filter((c) => c.p === person.id).length >= BS.maxKarten) return json({ fehler: `Höchstens ${BS.maxKarten} Karten pro Person.` }, 400);
      const daten = new Uint8Array(await request.arrayBuffer());
      if (daten.length > 4 * 1024 * 1024) return json({ fehler: "Das Foto ist zu groß." }, 413);
      if (daten.length < 2000) return json({ fehler: "Das Foto ist leer." }, 400);
      const id = this.speichereMedium(typ, `karte:${person.id}`, daten);
      k.liste.push({ id, p: person.id, bild: `/medien/${id}`, t: Date.now() });
      this.anAdmins({ t: "info", text: `${person.name} hat eine Black-Stories-Karte geschickt.` });
      this.geaendert();
      return json({ ok: true, karten: meine() });
    }
    if (request.method === "DELETE" && p.startsWith("/api/karte/")) {
      const id = p.split("/").pop();
      const c = k.liste.find((x) => x.id === id && x.p === person.id);
      if (!c) return json({ fehler: "Karte nicht gefunden." }, 404);
      if (k.runden.some((r) => r.karte === id)) return json({ fehler: "Diese Karte wurde schon gespielt." }, 400);
      k.liste = k.liste.filter((x) => x.id !== id);
      this.loescheMedium(id);
      this.geaendert();
      return json({ ok: true, karten: meine() });
    }
    return json({ fehler: "Nicht gefunden." }, 404);
  }

  karteToken(pid) {
    const p = this.leute[pid];
    if (!p) return null;
    if (!p.karte) { p.karte = zufallsId(18); this.speichereLeute(); }
    return p.karte;
  }

  // Laufende Zeit einer Runde (ohne Strafzeit)
  bsLauf(r, jetzt = Date.now()) { return (r.lauf || 0) + (r.phase === "laeuft" && r.start ? jetzt - r.start : 0); }

  bsAktiv() { const k = this.s.karten; return k.aktiv ? k.runden.find((r) => r.id === k.aktiv) || null : null; }

  bsStopp(r, geloest, grund = "") {
    if (!r || (r.phase !== "laeuft" && r.phase !== "pause" && r.phase !== "bereit")) return;
    r.zeit = Math.min(BS.limit, this.bsLauf(r));
    r.lauf = r.zeit;
    r.start = null;
    r.geloest = !!geloest;
    r.phase = "bewertung";
    r.grund = grund;
    r.bewertungen ||= {};
    this.anAlle({ t: "fx", art: geloest ? "jubel" : "loesung", bs: true });
    this.planeAlarm();
  }

  kartenOeffentlich() {
    const k = this.s.karten;
    const gespielt = new Set(k.runden.map((r) => r.karte));
    const erg = k.aufgedeckt ? bsAuswertung(k.runden) : null;
    return {
      modus: this.s.bsModus || "karten",
      liste: k.liste.map((c, i) => ({ id: c.id, nr: i + 1, p: c.p, gespielt: gespielt.has(c.id), bild: gespielt.has(c.id) ? c.bild : null })),
      runden: k.runden.map((r) => ({
        id: r.id, karte: r.karte, team: r.team, phase: r.phase, start: r.start, lauf: r.lauf || 0, tipps: r.tipps || 0,
        geloest: r.geloest ?? null, zeit: r.zeit ?? null, grund: r.grund || "", stimmen: Object.keys(r.bewertungen || {}).length,
      })),
      aktiv: k.aktiv, aufgedeckt: !!k.aufgedeckt, ergebnis: erg, limit: BS.limit, strafe: BS.strafe,
    };
  }

  // ───────────────────────── Hilfen Inhalt/Stand ─────────────────────────
  feierKopf() {
    const i = this.inhalt;
    return { titel: i.titel, team: i.team, datum: i.datum, beginn: i.beginn, ende: i.ende };
  }
  kapitel(id) { return this.inhalt.programm.find((k) => k.id === id); }
  aktivesKapitel() { return this.s.aktiv ? this.kapitel(this.s.aktiv) : null; }
  teamVon(pid) { return this.s.teams.find((t) => t.mitglieder.includes(pid)) || null; }
  storyStand(id) { return (this.s.stories[id] ||= { i: 0, karte: false, loesung: false, fragen: 0, tipps: 0, geloest: {} }); }
  quizStand(id) { return (this.s.quiz[id] ||= { phase: "zu", frage: 0, stufe: 0, ende: null }); }

  sichtbar(k, i, stufe) {
    const q = this.s.quiz[k.id];
    if (!q) return false;
    if (q.phase === "fertig") return true;
    if (q.phase !== "aufloesung") return false;
    if (i < q.frage) return true;
    return i === q.frage && q.stufe >= stufe;
  }

  punkteTeams(alles = false) {
    const erg = {};
    for (const t of this.s.teams) erg[t.id] = { gesamt: 0, runden: {}, extra: 0 };
    for (const k of this.inhalt.programm) {
      if (k.art === "quiz") {
        const p = this.s.punkte[k.id] || {};
        (k.fragen || []).forEach((f, i) => {
          if (!alles && !this.sichtbar(k, i, 2)) return;
          for (const t of this.s.teams) {
            const n = p[t.id]?.[f.id];
            if (typeof n === "number") { erg[t.id].runden[k.id] = (erg[t.id].runden[k.id] || 0) + n; erg[t.id].gesamt += n; }
          }
        });
      } else if (k.art === "spiel") {
        const p = this.s.spiel[k.id] || {};
        for (const t of this.s.teams) if (typeof p[t.id] === "number") { erg[t.id].runden[k.id] = p[t.id]; erg[t.id].gesamt += p[t.id]; }
        for (const e of this.s.weltreise?.[k.id] || []) if (erg[e.team]) { erg[e.team].runden[k.id] = (erg[e.team].runden[k.id] || 0) + e.n; erg[e.team].gesamt += e.n; }
      } else if (k.art === "stories" && k === this.inhalt.programm.find((x) => x.art === "stories")) {
        if (!alles && !this.s.karten?.aufgedeckt) continue;
        const bs = bsAuswertung(this.s.karten?.runden);
        for (const t of this.s.teams) if (bs[t.id]) { erg[t.id].runden[k.id] = bs[t.id].gesamt; erg[t.id].gesamt += bs[t.id].gesamt; }
      }
    }
    for (const e of this.s.extra) if (erg[e.team]) { erg[e.team].extra += e.n; erg[e.team].gesamt += e.n; }
    return erg;
  }

  kapitelOeffentlich(k, nr) {
    const status = this.s.status[k.id] || "zu";
    const o = { id: k.id, nr, art: k.art, titel: k.titel, untertitel: k.untertitel || "", status, dauer: k.dauer || DAUER[k.art] || 10 };
    if (status === "zu") return o;
    o.text = k.text || "";
    if (k.art === "ankommen" && k.umfrage) {
      const stimmen = k.umfrage.optionen.map(() => 0);
      for (const i of Object.values(this.s.umfrage)) if (stimmen[i] != null) stimmen[i] += 1;
      o.umfrage = { frage: k.umfrage.frage, optionen: k.umfrage.optionen, stimmen };
    }
    if (k.art === "stories") {
      const st = this.storyStand(k.id);
      const story = k.stories[st.i];
      o.anzahl = k.stories.length;
      o.story = story ? {
        i: st.i, id: story.id, titel: story.titel,
        text: st.karte ? story.text : null,
        tipps: (story.tipps || []).slice(0, st.tipps),
        loesung: st.loesung ? story.loesung : null,
        geloest: st.geloest[story.id] || null,
      } : null;
      o.karte = st.karte; o.fragen = st.fragen; o.letzter = st.letzter || null;
      o.erledigt = k.stories.filter((s) => st.geloest[s.id] !== undefined).map((s) => ({ titel: s.titel, von: st.geloest[s.id] }));
      o.modus = this.s.bsModus || "karten";
    }
    if (k.art === "teams") o.anzahl = k.anzahl || 4;
    if (k.art === "quiz") {
      const q = this.quizStand(k.id);
      o.typ = k.typ || "text";
      o.phase = q.phase; o.frage = q.frage; o.stufe = q.stufe; o.ende = q.ende;
      o.anzahl = (k.fragen || []).length;
      o.maxPunkte = (k.fragen || []).reduce((s, f) => s + (f.punkte || 1), 0);
      if (q.phase !== "zu") {
        const ant = this.s.antworten[k.id] || {}, pkt = this.s.punkte[k.id] || {};
        o.fragen = (k.fragen || []).map((f, i) => {
          const x = { id: f.id, text: f.text, bild: f.bild || "", audio: f.audio || "", ab: f.audioStart || 0, punkte: f.punkte || 1, hinweis: f.hinweis || "", spotify: !!f.spotify };
          if (this.sichtbar(k, i, 1)) { x.antwort = f.antwort; if (f.spotify) x.spotifyUri = f.spotify; }
          if (this.sichtbar(k, i, 2)) x.ergebnisse = this.s.teams.map((t) => ({ team: t.id, v: ant[t.id]?.[f.id]?.v || "", n: pkt[t.id]?.[f.id] ?? null }));
          return x;
        });
        if ((q.phase === "fragen" || q.phase === "gesperrt") && this.s.teamsSichtbar) {
          o.fortschritt = this.s.teams.map((t) => ({ team: t.id, n: Object.values(ant[t.id] || {}).filter((a) => a.v).length }));
        }
      }
    }
    if (k.art === "spiel") {
      o.links = (k.links || []).filter((l) => l.url);
      o.punkte = this.s.spiel[k.id] || {};
      o.weltreise = this.s.weltreise?.[k.id] || [];
      o.linkNeu = this.s.spielLinkNeu?.k === k.id ? this.s.spielLinkNeu.t : null;
    }
    return o;
  }

  basis() {
    const online = this.online();
    const pkt = this.punkteTeams();
    const s = this.s;
    const ms = s.minispiel;
    return {
      jetzt: Date.now(),
      feier: this.feierKopf(),
      programm: this.inhalt.programm.map((k, i) => this.kapitelOeffentlich(k, i + 1)),
      aktiv: s.aktiv,
      buehne: s.buehne,
      hinweis: s.hinweis,
      timer: s.timer,
      buzz: s.buzz,
      leute: Object.values(this.leute).filter((p) => p.token || p.bot).map((p) => ({
        id: p.id, nr: p.nr, name: p.name, farbe: p.farbe, extra: p.extra, bot: p.bot || undefined,
        online: online.has(p.id), team: s.teamsSichtbar ? this.teamVon(p.id)?.id || null : null,
      })),
      teams: s.teamsSichtbar ? s.teams.map((t, i) => ({
        id: t.id, name: t.name, farbe: t.farbe, flagge: t.flagge, mitglieder: t.mitglieder,
        raum: this.inhalt.raeume?.[i] || null, punkte: pkt[t.id],
      })) : null,
      minispiel: ms ? { art: ms.art, id: ms.id, phase: ms.phase, start: ms.start, ende: ms.ende, dauer: ms.dauer, punkte: ms.punkte, raus: ms.raus, teilnehmer: ms.teilnehmer, geschenke: ms.geschenke, zaehltTeams: ms.zaehltTeams, ergebnis: ms.ergebnis || null, sl: ms.sl || null } : null,
      karten: this.kartenOeffentlich(),
      hauptraum: this.inhalt.hauptraum?.url ? this.inhalt.hauptraum : null,
      raumRuf: s.raumRuf, hauptraumRuf: s.hauptraumRuf,
      eier: s.teamsSichtbar ? s.eier || {} : {},
      gw: s.gw?.ch ? (() => {
        const ch = s.gw.ch, werte = Object.values(ch.bw || {});
        return { id: ch.id, p: ch.p, name: ch.name, nr: ch.nr, t: ch.t, offen: ch.offen, zu: ch.zu || null, anzahl: werte.length,
          schnitt: ch.offen || !werte.length ? null : Math.round((werte.reduce((a, b) => a + b, 0) / werte.length) * 10) / 10 };
      })() : null,
      leinwand: s.leinwand,
      finale: s.finale.stufe > 0 ? this.finaleDaten() : { stufe: 0 },
      zeitraffer: s.buehne?.modus === "zeitraffer" ? s.buehne : null,
    };
  }

  finaleDaten() {
    const pkt = this.punkteTeams();
    const rang = this.s.teams.map((t) => ({ id: t.id, n: pkt[t.id]?.gesamt || 0 })).sort((a, b) => b.n - a.n);
    const st = this.s.statistik;
    const preis = (feld, titel, text) => {
      let best = null;
      for (const [pid, w] of Object.entries(st)) {
        if (!this.leute[pid]) continue;
        const n = w[feld] || 0;
        if (n > 0 && (!best || n > best.n)) best = { p: pid, n };
      }
      return best ? { titel, text, ...best } : null;
    };
    const auszeichnungen = [
      preis("geloest", "Detektiv*in", "hat die meisten Black Stories gelöst"),
      preis("geschenke", "Geschenke-Elf", "hat die meisten Geschenke eingesammelt"),
      preis("schubser", "Abrissbirne", "hat am häufigsten geschubst"),
      preis("pixel", "Pixel-Picasso", "hat die meisten Pixel gemalt"),
      preis("eis", "Eiskönig*in", "hat auf der Eisscholle am längsten durchgehalten"),
      preis("schlitten", "Schlittenprofi", "hat beim Schlitten-Stopp am häufigsten gewonnen"),
      preis("buzz", "Schnellste Hand", "hatte am häufigsten eine Idee"),
      this.besteGeschichte(),
    ].filter(Boolean);
    return { stufe: this.s.finale.stufe, rang, auszeichnungen };
  }

  // Black Stories mit echten Karten: wer hat die am besten bewertete Karte mitgebracht?
  besteGeschichte() {
    const kt = this.s.karten;
    if (this.s.bsModus === "digital" || !kt?.runden?.length) return null;
    let best = null;
    for (const r of kt.runden) {
      const werte = Object.values(r.bewertungen || {}).filter((n) => n >= 1 && n <= 5);
      if (werte.length < 2) continue;
      const karte = kt.liste.find((c) => c.id === r.karte);
      if (!karte || !this.leute[karte.p]) continue;
      const schnitt = werte.reduce((a, b) => a + b, 0) / werte.length;
      if (!best || schnitt > best.schnitt) best = { p: karte.p, schnitt };
    }
    if (!best) return null;
    return { titel: "Beste Geschichte", text: "hat die am besten bewertete Black Story mitgebracht", p: best.p, n: `⌀ ${best.schnitt.toFixed(1).replace(".", ",")} Daumen` };
  }

  teamTeil(team) {
    if (!team) return "null";
    const ant = {};
    for (const k of this.inhalt.programm) {
      if (k.art !== "quiz") continue;
      const a = this.s.antworten[k.id]?.[team.id];
      if (a) ant[k.id] = a;
    }
    return JSON.stringify({ id: team.id, antworten: ant });
  }

  standFuer(pid) {
    const b = JSON.stringify(this.basis());
    const team = this.s.teamsSichtbar && pid ? this.teamVon(pid) : null;
    return `{"t":"stand","ich":${JSON.stringify(pid ?? null)},"meinTeam":${this.teamTeil(team)},${b.slice(1)}`;
  }

  sendeStaende() {
    const b = JSON.stringify(this.basis()).slice(1);
    const teamCache = new Map();
    let admin = null;
    for (const ws of this.sockets()) {
      const i = this.info(ws);
      if (i.admin) { admin ||= JSON.stringify(this.adminStand()); this.sende(ws, admin); continue; }
      if (!i.pid && !i.zuschauer) continue;
      const team = this.s.teamsSichtbar && i.pid ? this.teamVon(i.pid) : null;
      const key = team ? team.id : "-";
      if (!teamCache.has(key)) teamCache.set(key, this.teamTeil(team));
      this.sende(ws, `{"t":"stand","ich":${JSON.stringify(i.pid ?? null)},"meinTeam":${teamCache.get(key)},${b}`);
    }
  }

  adminStand() {
    const online = this.online();
    return {
      t: "admin", jetzt: Date.now(), s: this.s,
      leute: Object.values(this.leute).map((p) => ({ id: p.id, nr: p.nr, name: p.name, farbe: p.farbe, extra: p.extra, bot: p.bot || false, dabei: !!p.token, online: online.has(p.id) })),
      punkte: this.punkteTeams(true), punkteSichtbar: this.punkteTeams(false),
      zaehler: this.zaehler, finale: this.finaleDaten(),
      draussen: [...this.draussen()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "de")),
      pixel: this.ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM pixel").one().n,
    };
  }

  // ───────────────────────── Quiz-Antworten ─────────────────────────
  antwort(pid, m, jetzt) {
    const k = this.kapitel(m.k);
    const team = this.teamVon(pid);
    if (!k || k.art !== "quiz" || !team) return;
    const q = this.quizStand(k.id);
    if (q.phase !== "fragen") return;
    const f = (k.fragen || []).find((x) => x.id === m.f);
    if (!f) return;
    const sperre = this.sperren.get(`${team.id}:${k.id}:${f.id}`);
    if (sperre && sperre.p !== pid && sperre.bis > jetzt) return;
    const v = zeile(m.v, 160);
    const a = ((this.s.antworten[k.id] ||= {})[team.id] ||= {});
    a[f.id] = { v, p: pid, t: jetzt };
    const nachricht = JSON.stringify({ t: "an", k: k.id, f: f.id, v, p: pid, team: team.id });
    for (const ws of this.sockets()) {
      const i = this.info(ws);
      if (i.admin || (i.pid && team.mitglieder.includes(i.pid))) this.sende(ws, nachricht);
    }
    this.speichereStand();
  }

  // Feldsperre im Antwortbogen: Wer tippt, hält das Feld; die anderen sehen „Name tippt …“.
  tippt(ws, pid, m) {
    const team = this.teamVon(pid);
    const k = this.kapitel(m.k);
    if (!team || !k || k.art !== "quiz" || this.quizStand(k.id).phase !== "fragen") return;
    if (!(k.fragen || []).some((f) => f.id === m.f)) return;
    const schluessel = `${team.id}:${k.id}:${m.f}`;
    const jetzt = Date.now();
    const alt = this.sperren.get(schluessel);
    let nachricht;
    if (m.aus) {
      if (!alt || alt.p !== pid) return;
      this.sperren.delete(schluessel);
      nachricht = { t: "tippt", k: k.id, f: m.f, p: null, team: team.id };
    } else {
      if (alt && alt.p !== pid && alt.bis > jetzt) return this.sende(ws, { t: "tippt", k: k.id, f: m.f, p: alt.p, bis: alt.bis, team: team.id });
      const neu = !alt || alt.p !== pid || alt.bis <= jetzt;
      this.sperren.set(schluessel, { p: pid, bis: jetzt + 6000 });
      if (!neu && jetzt - (alt.gesendet || 0) < 2500) { this.sperren.get(schluessel).gesendet = alt.gesendet; return; }
      this.sperren.get(schluessel).gesendet = jetzt;
      nachricht = { t: "tippt", k: k.id, f: m.f, p: pid, bis: jetzt + 6000, team: team.id };
    }
    const text = JSON.stringify(nachricht);
    for (const w of this.sockets()) { const i = this.info(w); if (i.pid && team.mitglieder.includes(i.pid)) this.sende(w, text); }
  }

  // ───────────────────────── Minispiele ─────────────────────────
  // Minispiel vorbereiten: alle ins Dorf, Ansage „Macht euch bereit“. Den Countdown startet die Regie.
  minispielStarten(art, dauer, zaehltTeams) {
    const teilnehmer = [...this.online()];
    if (!teilnehmer.length) throw new Error("Es ist noch niemand online.");
    const ms = { art, id: zufallsId(6), phase: "bereit", start: null, ende: null, dauer, punkte: {}, raus: [], teilnehmer, geschenke: [], zaehltTeams: !!zaehltTeams && this.s.teams.length > 1 };
    if (art === "schlitten") ms.sl = { runde: 0, takt: "warten", bis: null, schlitten: [] };
    this.s.minispiel = ms;
    this.aufStartplaetze(ms);
    this.anAlle({ t: "fx", art: "folgen", ziel: "dorf" });
    this.anAlle({ t: "fx", art: "bereit", spiel: art });
    this.geaendert();
    this.planeAlarm();
  }

  aufStartplaetze(ms, nur = null) {
    const tp = [];
    if (ms.art === "eis") {
      // Menschen ans Ufer vor den Steg (hinauf müssen sie selbst), Testgäste gleich auf die Scholle
      const see = ORTE.see;
      const plaetze = [];
      for (let y = STEG.y1 + 10; y <= STEG.y1 + 34; y += 6) {
        for (let x = STEG.x - 50; x <= STEG.x + 50; x += 8) if (frei(x, y, 5) && !aufSee(x, y, WASSER + 0.06)) plaetze.push([x, y]);
      }
      plaetze.sort((a, b) => Math.hypot(a[0] - STEG.x, (a[1] - STEG.y1) * 1.5) - Math.hypot(b[0] - STEG.x, (b[1] - STEG.y1) * 1.5));
      let k = 0;
      (nur || ms.teilnehmer).forEach((pid, i) => {
        if (this.bots.has(pid)) {
          const w = (i / ms.teilnehmer.length) * Math.PI * 2 + Math.random() * 0.3;
          const r = (0.3 + Math.random() * 0.3) * SCHOLLE;
          tp.push([pid, Math.round(see.x + Math.cos(w) * see.rx * r), Math.round(see.y + Math.sin(w) * see.ry * r)]);
        } else {
          const p = plaetze[k++ % Math.max(1, plaetze.length)] || [STEG.x, STEG.y1 + 12];
          tp.push([pid, p[0] + (k > plaetze.length ? 3 : 0), p[1]]);
        }
      });
    } else if (ms.art === "schlitten") {
      // im Kreis um den Baum
      ms.teilnehmer.forEach((pid, i) => {
        for (let v = 0; v < 30; v++) {
          const w = (i / ms.teilnehmer.length) * Math.PI * 2 + v * 0.21;
          const r = 46 + (v % 5) * 6;
          const x = Math.round(ORTE.baum.x + Math.cos(w) * r * 1.5), y = Math.round(ORTE.baum.y + 14 + Math.sin(w) * r * 0.55);
          if (frei(x, y) && !aufSee(x, y, 1.05)) { tp.push([pid, x, y]); break; }
        }
      });
    } else {
      ms.teilnehmer.forEach((pid) => { const p = this.startplatz(pid); tp.push([pid, p.x, p.y]); });
    }
    for (const [pid, x, y] of tp) {
      const b = this.bots.get(pid);
      if (b) Object.assign(b, { x, y, vx: 0, vy: 0, ziel: null });
      for (const ws of this.sockets()) { const i = this.info(ws); if (i.pid === pid) { Object.assign(i, { x, y, vx: 0, vy: 0 }); ws.serializeAttachment(i); } }
    }
    this.anAlle({ t: "tp", l: tp });
  }

  minispielLos() {
    const ms = this.s.minispiel;
    if (!ms || ms.phase !== "bereit") throw new Error("Es wartet kein Minispiel auf den Start.");
    const jetzt = Date.now();
    // wer inzwischen dazugekommen ist, spielt mit
    const neu = [];
    for (const pid of this.online()) if (!ms.teilnehmer.includes(pid)) { ms.teilnehmer.push(pid); neu.push(pid); }
    ms.phase = "countdown";
    ms.start = jetzt + 4000;
    ms.ende = ms.art === "schlitten" ? ms.start + 20 * 60 * 1000 : ms.start + (ms.dauer || 60) * 1000;
    // Eisscholle: wer schon über den Steg gelaufen ist, bleibt, wo er ist
    if (ms.art === "eis") this.aufStartplaetze(ms, [...neu, ...ms.teilnehmer.filter((p) => this.bots.has(p) && !neu.includes(p))]);
    else this.aufStartplaetze(ms);
    this.anAlle({ t: "fx", art: "folgen", ziel: "dorf", leise: true });
    this.geaendert();
    this.planeAlarm();
  }

  // ── Schlitten-Stopp ──
  schlittenTakt(jetzt) {
    const ms = this.s.minispiel;
    const sl = ms.sl;
    const drin = () => ms.teilnehmer.filter((p) => !ms.raus.includes(p));
    if (sl.takt === "warten" || sl.takt === "pause") {
      if (drin().length <= 1) return this.minispielAuswerten();
      sl.runde += 1;
      sl.takt = "musik";
      sl.schlitten = [];
      sl.bis = jetzt + SCHLITTEN.musikMin + Math.random() * (SCHLITTEN.musikMax - SCHLITTEN.musikMin);
      this.anAlle({ t: "fx", art: "schlittenMusik", runde: sl.runde });
    } else if (sl.takt === "musik") {
      // Musik aus: Schlitten fallen vom Himmel – einer weniger als Leute im Spiel
      const n = Math.max(1, drin().length - 1);
      sl.schlitten = [];
      for (let i = 0; i < n; i++) {
        let p = null;
        for (let v = 0; v < 200 && !p; v++) {
          const x = Math.round(30 + Math.random() * 324), y = Math.round(78 + Math.random() * 74);
          if (frei(x, y, 7) && !aufSee(x, y, 1.1) && sl.schlitten.every((q) => Math.hypot(q.x - x, q.y - y) > 18)) p = { x, y };
        }
        p ||= zufallsplatz();
        sl.schlitten.push({ id: zufallsId(5), x: p.x, y: p.y, p: null });
      }
      sl.takt = "greifen";
      sl.bis = jetzt + SCHLITTEN.greifen;
      this.anAlle({ t: "fx", art: "schlittenStopp", runde: sl.runde });
    } else if (sl.takt === "greifen") {
      const sitzen = new Set(sl.schlitten.map((q) => q.p).filter(Boolean));
      const raus = drin().filter((p) => !sitzen.has(p));
      for (const p of raus) { ms.raus.push(p); this.anAlle({ t: "fx", art: "schlittenRaus", p }); }
      sl.takt = "pause";
      sl.bis = jetzt + SCHLITTEN.pause;
      if (drin().length <= 1) { sl.bis = jetzt + 1200; }
    }
    this.geaendert();
  }

  schlittenNehmen(pid, id, wo) {
    const ms = this.s.minispiel;
    if (!ms || ms.art !== "schlitten" || ms.phase !== "laeuft" || ms.sl.takt !== "greifen") return;
    if (!ms.teilnehmer.includes(pid) || ms.raus.includes(pid)) return;
    if (ms.sl.schlitten.some((q) => q.p === pid)) return;
    const q = ms.sl.schlitten.find((x) => x.id === id);
    if (!q || q.p) return;
    const pos = wo && Number.isFinite(wo.x) ? wo : this.position(pid);
    if (pos && Math.hypot(pos.x - q.x, pos.y - q.y) > 16) return;
    q.p = pid;
    this.anAlle({ t: "sl+", id, p: pid });
    const b = this.bots.get(pid);
    if (b) Object.assign(b, { x: q.x, y: q.y, vx: 0, vy: 0, ziel: null });
    if (ms.sl.schlitten.every((x) => x.p)) ms.sl.bis = Math.min(ms.sl.bis, Date.now() + SCHLITTEN.nachVoll);
    this.geaendert();
    this.planeAlarm();
  }

  // Wer auf dem Schlitten geschubst wird, fliegt runter – der Schlitten ist wieder frei.
  vomSchlitten(pid, von = null) {
    const ms = this.s.minispiel;
    if (!ms || ms.art !== "schlitten" || ms.phase !== "laeuft" || ms.sl.takt !== "greifen") return;
    // Nur wer noch mitspielt, darf andere vom Schlitten schubsen (Ausgeschiedene schauen zu).
    if (von && (!ms.teilnehmer.includes(von) || ms.raus.includes(von))) return;
    const q = ms.sl.schlitten.find((x) => x.p === pid);
    if (!q) return;
    q.p = null;
    this.anAlle({ t: "sl-", id: q.id, p: pid });
    ms.sl.bis = Math.max(ms.sl.bis, Date.now() + 1800);
    this.geaendert();
    this.planeAlarm();
  }

  geschenkSpawnen(nah) {
    const ms = this.s.minispiel;
    let p;
    if (nah) {
      for (let i = 0; i < 30; i++) {
        const w = Math.random() * Math.PI * 2, r = 12 + Math.random() * 10;
        const x = Math.round(nah.x + Math.cos(w) * r), y = Math.round(nah.y + Math.sin(w) * r * 0.7);
        if (frei(x, y, 5) && !aufSee(x, y, 1.05)) { p = { x, y }; break; }
      }
    }
    if (!p && Math.random() < 0.22) {
      // ab und zu auf dem zugefrorenen See – dort rutscht man
      const w = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.8, see = ORTE.see;
      p = { x: Math.round(see.x + Math.cos(w) * see.rx * r), y: Math.round(see.y + Math.sin(w) * see.ry * r) };
    }
    p ||= zufallsplatz();
    const g = { id: zufallsId(5), x: p.x, y: p.y, f: Math.floor(Math.random() * 4) };
    ms.geschenke.push(g);
    this.anAlle({ t: "g+", g });
    return g;
  }

  geschenkNehmen(pid, id, wo) {
    const ms = this.s.minispiel;
    if (!ms || ms.art !== "geschenke" || ms.phase !== "laeuft") return;
    const idx = ms.geschenke.findIndex((g) => g.id === id);
    if (idx < 0) return;
    const g = ms.geschenke[idx];
    const pos = wo && Number.isFinite(wo.x) ? wo : this.position(pid);
    if (pos && Math.hypot(pos.x - g.x, pos.y - g.y) > 18) return;
    ms.geschenke.splice(idx, 1);
    ms.punkte[pid] = (ms.punkte[pid] || 0) + 1;
    this.stat(pid, "geschenke");
    this.anAlle({ t: "g-", id, p: pid, n: ms.punkte[pid] });
    this.geschenkSpawnen();
    this.speichereStand();
  }

  geschenkVerlieren(pid) {
    const ms = this.s.minispiel;
    if (!ms || ms.art !== "geschenke" || ms.phase !== "laeuft" || !(ms.punkte[pid] > 0)) return;
    ms.punkte[pid] -= 1;
    this.stat(pid, "geschenke", -1);
    this.anAlle({ t: "g-", id: null, p: pid, n: ms.punkte[pid] });
    const pos = this.position(pid) || { x: ORTE.baum.x, y: ORTE.baum.y + 30 };
    this.geschenkSpawnen(pos);
    this.speichereStand();
  }

  // Glühwein am Stand: zählt je Person (höchstens alle paar Sekunden); ab 3–4 gibt es eine Challenge
  gluehwein(pid, info, ws) {
    const person = this.leute[pid];
    if (!person || person.bot) return;
    const z = ORTE.stand.zone;
    if (info.x == null || info.x < z.x - 14 || info.x > z.x + z.b + 14 || info.y < z.y - 16 || info.y > z.y + z.h + 14) return;
    const jetzt = Date.now();
    const g = (this.s.gw ||= { n: {}, zuletzt: {}, ch: null, nr: 0, frei: 0 });
    if (jetzt - (g.zuletzt[pid] || 0) < GW.abstand) return;
    g.zuletzt[pid] = jetzt;
    const n = (g.n[pid] = (g.n[pid] || 0) + 1);
    const grenze = 3 + ((person.nr || 0) % 2);
    if (n >= grenze && !g.ch?.offen && jetzt >= (g.frei || 0)) {
      g.ch = { id: zufallsId(8), p: pid, name: person.name, nr: g.nr || 0, t: jetzt, offen: true, bw: {} };
      g.nr = (g.nr || 0) + 1;
      g.frei = jetzt + GW.pause;
      g.n[pid] = 0;
      this.anAlle({ t: "fx", art: "gw", p: pid, name: person.name, nr: g.ch.nr, id: g.ch.id });
      this.geaendert();
      return;
    }
    this.sende(ws, { t: "fx", art: "gwProst", n });
  }

  eisRaus(pid) {
    const ms = this.s.minispiel;
    if (!ms || ms.art !== "eis" || ms.phase !== "laeuft" || !ms.teilnehmer.includes(pid) || ms.raus.includes(pid)) return;
    ms.raus.push(pid);
    this.anAlle({ t: "fx", art: "platsch", p: pid });
    const uebrig = ms.teilnehmer.filter((p) => !ms.raus.includes(p));
    if (uebrig.length <= 1 && ms.teilnehmer.length > 1) this.minispielAuswerten();
    else if (uebrig.length === 0) this.minispielAuswerten();
    else this.geaendert();
  }

  minispielAuswerten() {
    const ms = this.s.minispiel;
    if (!ms || ms.phase === "ende") return;
    const warBereit = ms.phase === "bereit" || ms.phase === "countdown";
    ms.phase = "ende";
    if (warBereit) { this.s.minispiel = null; this.geaendert(); this.planeAlarm(); return; }
    ms.geschenke = [];
    let rang = [];
    if (ms.art === "geschenke") {
      rang = ms.teilnehmer.map((p) => ({ p, n: ms.punkte[p] || 0 })).sort((a, b) => b.n - a.n);
    } else {
      const uebrig = ms.teilnehmer.filter((p) => !ms.raus.includes(p));
      const n = ms.teilnehmer.length;
      rang = [...uebrig.map((p) => ({ p, n })), ...[...ms.raus].reverse().map((p, i) => ({ p, n: n - uebrig.length - i }))];
      if (rang[0]) this.stat(rang[0].p, ms.art === "schlitten" ? "schlitten" : "eis");
    }
    if (ms.sl) { ms.sl.takt = "ende"; ms.sl.schlitten = []; }
    const teams = [];
    if (ms.zaehltTeams) {
      for (const t of this.s.teams) {
        const werte = rang.filter((r) => t.mitglieder.includes(r.p)).map((r) => r.n);
        if (!werte.length) continue;
        teams.push({ team: t.id, n: ms.art === "geschenke" ? werte.reduce((a, b) => a + b, 0) : Math.max(...werte) });
      }
      teams.sort((a, b) => b.n - a.n);
      const bonus = [3, 2, 1];
      let platz = 0;
      teams.forEach((t, i) => {
        if (i > 0 && t.n < teams[i - 1].n) platz = i;
        t.bonus = t.n > 0 ? bonus[platz] || 0 : 0;
        if (t.bonus) this.s.extra.push({ team: t.team, n: t.bonus, grund: { geschenke: "Geschenkejagd", eis: "Eisscholle", schlitten: "Schlitten-Stopp" }[ms.art], t: Date.now() });
      });
    }
    ms.ergebnis = { rang: rang.slice(0, 20), teams };
    this.s.ergebnisse.unshift({ art: ms.art, t: Date.now(), ...ms.ergebnis });
    this.s.ergebnisse = this.s.ergebnisse.slice(0, 10);
    this.anAlle({ t: "fx", art: "spielEnde" });
    this.geaendert();
    this.planeAlarm();
  }

  // ───────────────────────── Alarme (Timer) ─────────────────────────
  planeAlarm() {
    const termine = [];
    for (const q of Object.values(this.s.quiz)) if (q.phase === "fragen" && q.ende) termine.push(q.ende);
    const ms = this.s.minispiel;
    if (ms && ms.phase === "countdown") termine.push(ms.start);
    if (ms && ms.phase === "laeuft") termine.push(ms.ende);
    if (ms && ms.phase === "laeuft" && ms.sl?.bis) termine.push(ms.sl.bis);
    const r = this.bsAktiv?.();
    if (r && r.phase === "laeuft" && r.start) termine.push(r.start + BS.limit - (r.lauf || 0));
    if (termine.length) this.ctx.storage.setAlarm(Math.min(...termine));
    else this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const jetzt = Date.now() + 50;
    let geaendert = false;
    for (const [id, q] of Object.entries(this.s.quiz)) {
      if (q.phase === "fragen" && q.ende && q.ende <= jetzt) {
        q.phase = "gesperrt"; q.ende = null; geaendert = true;
        this.anAlle({ t: "fx", art: "stifte", k: id });
      }
    }
    const ms = this.s.minispiel;
    if (ms && ms.phase === "countdown" && ms.start <= jetzt) {
      ms.phase = "laeuft"; geaendert = true;
      if (ms.art === "geschenke") {
        const n = Math.min(30, Math.max(8, ms.teilnehmer.length + 6));
        for (let i = 0; i < n; i++) this.geschenkSpawnen();
      }
      if (ms.art === "schlitten") { ms.sl.takt = "warten"; this.schlittenTakt(jetzt); }
    }
    if (ms && ms.phase === "laeuft" && ms.sl?.bis && ms.sl.bis <= jetzt) { this.schlittenTakt(jetzt); geaendert = true; }
    if (ms && ms.phase === "laeuft" && ms.ende <= jetzt) { this.minispielAuswerten(); geaendert = true; }
    const r = this.bsAktiv();
    if (r && r.phase === "laeuft" && this.bsLauf(r, jetzt) >= BS.limit) { this.bsStopp(r, false, "Zeit um"); geaendert = true; }
    if (geaendert) this.geaendert();
    this.planeAlarm();
  }

  // ───────────────────────── Bots zum Testen ─────────────────────────
  botStarten(id) {
    const p = this.startplatz(id);
    this.bots.set(id, { x: p.x, y: p.y, vx: 0, vy: 0, ziel: null, warte: Math.random() * 3, gesendet: 0, malen: null, schubs: 6 + Math.random() * 10 });
    if (!this.botTimer) this.botTimer = setInterval(() => this.botTakt(), 200);
  }

  botTakt() {
    if (!this.bots.size) { clearInterval(this.botTimer); this.botTimer = null; return; }
    const dt = 0.2, jetzt = Date.now();
    const ms = this.s.minispiel;
    const bsR = this.s.karten?.aktiv ? this.bsAktiv() : null;
    for (const [id, b] of this.bots) {
      const person = this.leute[id];
      if (!person) { this.bots.delete(id); continue; }
      // Testgäste bewerten Black-Stories-Runden mit Daumen (nur fürs Ausprobieren mit Bots)
      if (bsR && bsR.phase === "bewertung" && !bsR.bewertungen[id] && Math.random() < 0.08 && this.teamVon(id)?.id !== bsR.team) {
        bsR.bewertungen[id] = 2 + Math.floor(Math.random() * 4);
        this.geaendert();
      }
      let ziel = b.ziel;
      if (ms && ms.art === "eis" && (ms.phase === "bereit" || ms.phase === "countdown") && ms.teilnehmer.includes(id)) { b.ziel = null; b.vx = b.vy = 0; continue; }
      if (ms && ms.phase === "laeuft" && ms.art === "geschenke" && ms.geschenke.length) {
        let best = null, bd = 1e9;
        for (const g of ms.geschenke) { const d = Math.hypot(g.x - b.x, g.y - b.y); if (d < bd) { bd = d; best = g; } }
        ziel = b.umweg && b.umweg.bis > jetzt ? b.umweg : { x: best.x, y: best.y };
        if (bd < 7) { this.geschenkNehmen(id, best.id); ziel = null; b.umweg = null; }
      } else if (ms && ms.phase === "laeuft" && ms.art === "eis" && ms.teilnehmer.includes(id) && !ms.raus.includes(id)) {
        const schrumpf = eisSchrumpf(ms.start, ms.ende, jetzt);
        if (!aufSee(b.x, b.y, schrumpf)) { this.eisRaus(id); b.ziel = zufallsplatz(); continue; }
        if (!ziel || Math.random() < 0.05) ziel = { x: ORTE.see.x + (Math.random() - 0.5) * ORTE.see.rx * schrumpf, y: ORTE.see.y + (Math.random() - 0.5) * ORTE.see.ry * schrumpf };
      } else if (ms && ms.phase === "laeuft" && ms.art === "schlitten" && ms.teilnehmer.includes(id) && !ms.raus.includes(id)) {
        const sl = ms.sl;
        const meiner = sl.schlitten.find((q) => q.p === id);
        if (meiner) { ziel = null; b.x = meiner.x; b.y = meiner.y; }
        else if (sl.takt === "greifen") {
          b.reaktion ??= jetzt + 400 + Math.random() * 1600;
          if (jetzt < b.reaktion) ziel = null;
          else {
            let best = null, bd = 1e9;
            for (const q of sl.schlitten) { if (q.p) continue; const d = Math.hypot(q.x - b.x, q.y - b.y); if (d < bd) { bd = d; best = q; } }
            ziel = best ? { x: best.x, y: best.y } : null;
            if (best && bd < 8) this.schlittenNehmen(id, best.id);
          }
        } else {
          b.reaktion = null;
          b.warte -= dt;
          if (!ziel && b.warte <= 0) ziel = { x: ORTE.baum.x + (Math.random() - 0.5) * 200, y: 90 + Math.random() * 60 };
          if (ziel && !frei(ziel.x, ziel.y)) ziel = zufallsplatz();
        }
      } else if (ms && (ms.phase === "countdown" || ms.phase === "bereit") && ms.teilnehmer.includes(id)) {
        ziel = null; // auf dem Startplatz warten
      } else {
        b.warte -= dt;
        if (!ziel && b.warte <= 0) { ziel = zufallsplatz(); }
      }
      b.ziel = ziel;
      let vx = 0, vy = 0;
      if (ziel) {
        const dx = ziel.x - b.x, dy = ziel.y - b.y, d = Math.hypot(dx, dy);
        if (d < 3) { b.ziel = null; b.warte = 1 + Math.random() * 5; }
        else { vx = (dx / d) * TEMPO.laufen * 0.85; vy = (dy / d) * TEMPO.laufen * 0.85; }
      }
      const nx = b.x + vx * dt, ny = b.y + vy * dt;
      if (vx || vy) {
        // An Hindernissen entlanggleiten; steckt der Bot fest, macht er kurz einen Umweg.
        if (frei(nx, ny)) { b.x = nx; b.y = ny; }
        else if (vx && frei(nx, b.y)) { b.x = nx; vy = 0; }
        else if (vy && frei(b.x, ny)) { b.y = ny; vx = 0; }
        else { b.ziel = null; b.warte = 0.3; vx = vy = 0; b.umweg = { ...zufallsplatz(), bis: jetzt + 1800 }; }
      }
      const richtungNeu = Math.round(vx) !== Math.round(b.vx) || Math.round(vy) !== Math.round(b.vy);
      b.vx = vx; b.vy = vy;
      if (richtungNeu || jetzt - b.gesendet > 2500) {
        b.gesendet = jetzt;
        this.anAlle({ t: "m", p: id, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, vx: Math.round(vx), vy: Math.round(vy) });
      }
      // ab und zu schubsen
      b.schubs -= dt;
      if (b.schubs <= 0) {
        b.schubs = 8 + Math.random() * 14;
        let nah = null;
        for (const [pid2, p2] of this.allePositionen()) { if (pid2 !== id && Math.hypot(p2.x - b.x, p2.y - b.y) < 14) { nah = [pid2, p2]; break; } }
        if (nah) {
          const dx = nah[1].x - b.x, dy = nah[1].y - b.y, d = Math.hypot(dx, dy) || 1;
          this.anAlle({ t: "s", von: id, an: nah[0], vx: (dx / d) * 200, vy: (dy / d) * 200 });
          this.stat(id, "schubser");
          this.geschenkVerlieren(nah[0]);
          this.vomSchlitten(nah[0], id);
          const ziel2 = this.bots.get(nah[0]);
          if (ziel2) { ziel2.x = Math.min(WELT.b - 8, Math.max(8, ziel2.x + (dx / d) * 10)); ziel2.y = Math.min(WELT.h - 6, Math.max(16, ziel2.y + (dy / d) * 8)); }
        }
      }
      // malen
      if (!this.s.leinwand.gesperrt && Math.random() < 0.04) this.botMalt(person);
      // Umfrage
      const ank = this.inhalt.programm.find((k) => k.art === "ankommen");
      if (ank?.umfrage && this.s.umfrage[id] === undefined && Math.random() < 0.05) { this.s.umfrage[id] = Math.floor(Math.random() * ank.umfrage.optionen.length); this.geaendert(); }
      // Quiz
      this.botAntwortet(id);
      // Buzzer
      const k = this.aktivesKapitel();
      if (k?.art === "stories" && Math.random() < 0.004) {
        const st = this.storyStand(k.id);
        if (st.karte && !st.loesung && !this.s.buzz.some((x) => x.p === id)) { this.s.buzz.push({ p: id, t: jetzt }); this.stat(id, "buzz"); this.anAlle({ t: "fx", art: "buzz", p: id }); this.geaendert(); }
      }
    }
  }

  botGeschubst(pid, vx, vy) {
    const b = this.bots.get(pid);
    if (!b) return;
    const ms = this.s.minispiel;
    const eis = ms && ms.art === "eis" && ms.phase === "laeuft" && aufSee(b.x, b.y, 1);
    const f = eis ? 0.32 : 0.12;
    for (let k = 10; k >= 0; k--) {
      const x = b.x + vx * f * (k / 10), y = b.y + vy * f * (k / 10);
      if ((eis && x > 4 && x < WELT.b - 4 && y > 12 && y < WELT.h - 3) || frei(x, y)) { b.x = x; b.y = y; break; }
    }
    b.ziel = null; b.warte = 0.8; b.vx = 0; b.vy = 0;
    this.anAlle({ t: "m", p: pid, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, vx: 0, vy: 0 });
  }

  *allePositionen() {
    for (const [id, b] of this.bots) yield [id, b];
    for (const ws of this.sockets()) { const i = this.info(ws); if (i.pid && i.x != null) yield [i.pid, i]; }
  }

  botMalt(person) {
    const b = this.bots.get(person.id);
    b.malen ||= { x: 4 + Math.floor(Math.random() * (LEINWAND.b - 12)), y: 4 + Math.floor(Math.random() * (LEINWAND.h - 10)), c: [4, 9, 12, 8, 6, 13][person.nr % 6], k: 0 };
    // kleine Tanne malen
    const form = [[3, 0], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [2, 3], [3, 3], [4, 3], [1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [3, 5]];
    const [fx, fy] = form[b.malen.k % form.length];
    const farbe = fy === 5 ? 14 : (b.malen.k === 0 ? 8 : 9);
    const i = (b.malen.y + fy) * LEINWAND.b + b.malen.x + fx;
    if (i >= 0 && i < this.lw.length) { this.setzePixel(i, farbe, person.nr); this.stat(person.id, "pixel"); }
    b.malen.k += 1;
    if (b.malen.k >= form.length) b.malen = null;
  }

  botAntwortet(id) {
    const team = this.teamVon(id);
    if (!team) return;
    for (const k of this.inhalt.programm) {
      if (k.art !== "quiz" || this.s.quiz[k.id]?.phase !== "fragen") continue;
      const a = this.s.antworten[k.id]?.[team.id] || {};
      for (const f of k.fragen || []) {
        if (a[f.id]?.v || Math.random() > 0.01) continue;
        const v = Math.random() < 0.55 ? f.antwort : FALSCH[Math.floor(Math.random() * FALSCH.length)];
        this.antwort(id, { k: k.id, f: f.id, v }, Date.now());
        return;
      }
    }
  }

  // ───────────────────────── Regiepult ─────────────────────────
  async adminAktion(m, ws) {
    const s = this.s;
    const k = m.id ? this.kapitel(m.id) : null;
    switch (m.a) {
      case "kapitel": {
        if (!k) throw new Error("Kapitel fehlt.");
        if (s.aktiv && s.aktiv !== k.id && s.status[s.aktiv] === "offen") s.status[s.aktiv] = "fertig";
        s.aktiv = k.id;
        s.status[k.id] = "offen";
        s.buehne = null;
        s.buzz = [];
        if (k.art === "teams" && s.teamsSichtbar) s.buehne = null;
        this.anAlle({ t: "fx", art: "kapitel", id: k.id, ziel: k.art === "quiz" && this.quizStand(k.id).phase === "fragen" ? "team" : "buehne" });
        break;
      }
      case "kapitelStatus": {
        if (!k) throw new Error("Kapitel fehlt.");
        if (m.status === "zu") { delete s.status[k.id]; if (s.aktiv === k.id) s.aktiv = null; }
        else s.status[k.id] = m.status === "fertig" ? "fertig" : "offen";
        break;
      }
      case "buehne": {
        s.buehne = m.modus ? { modus: zeile(m.modus, 20), t: Date.now(), k: m.k || null } : null;
        if (m.modus) this.anAlle({ t: "fx", art: "folgen", ziel: "buehne" });
        break;
      }
      case "folgen": this.anAlle({ t: "fx", art: "folgen", ziel: ["buehne", "dorf", "team", "leinwand"].includes(m.ziel) ? m.ziel : "buehne" }); return;
      case "hinweis": s.hinweis = zeile(m.text, 200); break;
      case "timer": s.timer = m.sekunden ? { ende: Date.now() + zahl(m.sekunden, 5, 7200) * 1000, titel: zeile(m.titel, 60) } : null; break;
      case "beitretenOffen": s.beitretenOffen = !!m.offen; break;
      // Black Stories
      case "story": { const st = this.storyStand(k.id); st.i = zahl(m.i, 0, k.stories.length - 1); st.karte = false; st.loesung = false; st.fragen = 0; st.tipps = 0; st.letzter = null; s.buzz = []; break; }
      case "storyKarte": { const st = this.storyStand(k.id); st.karte = !!m.an; if (st.karte) this.anAlle({ t: "fx", art: "karte" }); break; }
      case "storyLoesung": { const st = this.storyStand(k.id); st.loesung = !!m.an; if (st.loesung) this.anAlle({ t: "fx", art: "loesung" }); break; }
      case "storyTipp": { const st = this.storyStand(k.id); const story = k.stories[st.i]; st.tipps = zahl(st.tipps + (m.n || 1), 0, (story?.tipps || []).length); break; }
      case "storyFragen": { const st = this.storyStand(k.id); st.fragen = zahl(m.n, 0, 999); break; }
      case "stempel": {
        const st = this.storyStand(k.id);
        const wert = ["ja", "nein", "egal"].includes(m.wert) ? m.wert : null;
        if (!wert) return;
        st.fragen += 1;
        st.letzter = { wert, t: Date.now() };
        this.anAlle({ t: "fx", art: "stempel", wert });
        break;
      }
      case "storyGeloest": {
        const st = this.storyStand(k.id);
        const story = k.stories[st.i];
        if (!story) return;
        const alt = st.geloest[story.id];
        if (alt) this.stat(alt, "geloest", -1);
        if (m.p && this.leute[m.p]) { st.geloest[story.id] = m.p; this.stat(m.p, "geloest"); this.anAlle({ t: "fx", art: "jubel", p: m.p }); }
        else if (m.p === "") st.geloest[story.id] = "";
        else delete st.geloest[story.id];
        break;
      }
      case "buzzWeg": s.buzz = m.p ? s.buzz.filter((b) => b.p !== m.p) : []; break;
      // Black Stories mit echten Karten
      case "bsModus": s.bsModus = m.modus === "digital" ? "digital" : "karten"; break;
      case "karteRunde": {
        const kt = s.karten;
        const karte = kt.liste.find((c) => c.id === m.karte);
        const team = s.teams.find((t) => t.id === m.team);
        if (!karte || !team) throw new Error("Bitte Karte und ratendes Team wählen.");
        const alt = this.bsAktiv();
        if (alt && (alt.phase === "laeuft" || alt.phase === "pause")) throw new Error("Es läuft noch eine Runde. Bitte erst beenden.");
        if (alt && alt.phase === "bewertung") alt.phase = "fertig";
        // Hat das Team schon geraten? Dann ersetzt die neue Runde die alte (z. B. nach einem Fehlstart).
        kt.runden = kt.runden.filter((r) => !(r.team === team.id && r.phase === "bereit"));
        const r = { id: zufallsId(6), karte: karte.id, team: team.id, phase: "bereit", start: null, lauf: 0, tipps: 0, geloest: null, zeit: null, bewertungen: {} };
        kt.runden.push(r);
        kt.aktiv = r.id;
        s.buehne = null;
        this.anAlle({ t: "fx", art: "karte", bs: true });
        this.anAlle({ t: "fx", art: "folgen", ziel: "buehne" });
        break;
      }
      case "karteStart": {
        const r = this.bsAktiv();
        if (!r || (r.phase !== "bereit" && r.phase !== "pause")) return;
        r.phase = "laeuft"; r.start = Date.now();
        if (!r.gestartet) { r.gestartet = Date.now(); this.anAlle({ t: "fx", art: "bsLos" }); }
        this.planeAlarm();
        break;
      }
      case "kartePause": {
        const r = this.bsAktiv();
        if (!r || r.phase !== "laeuft") return;
        r.lauf = this.bsLauf(r); r.start = null; r.phase = "pause";
        this.planeAlarm();
        break;
      }
      case "karteTipp": {
        const r = this.bsAktiv();
        if (!r || r.phase === "fertig") return;
        r.tipps = zahl((r.tipps || 0) + (m.n || 1), 0, 20);
        if ((m.n || 1) > 0) this.anAlle({ t: "fx", art: "bsTipp", n: r.tipps });
        break;
      }
      case "karteEnde": { this.bsStopp(this.bsAktiv(), !!m.geloest); break; }
      case "karteZeit": {
        // Korrektur von Hand (z. B. Uhr zu spät gestartet): Sekunden
        const r = s.karten.runden.find((x) => x.id === m.runde);
        if (!r) return;
        const ms2 = zahl(m.sekunden, 0, BS.limit / 1000) * 1000;
        if (r.phase === "laeuft") { r.lauf = ms2; r.start = Date.now(); } else { r.lauf = ms2; if (r.zeit != null) r.zeit = ms2; }
        if (m.geloest !== undefined && r.zeit != null) r.geloest = !!m.geloest;
        this.planeAlarm();
        break;
      }
      case "karteBewertungZu": { const r = this.bsAktiv(); if (r && r.phase === "bewertung") r.phase = "fertig"; break; }
      case "karteRundeWeg": {
        const kt = s.karten;
        kt.runden = kt.runden.filter((r) => r.id !== m.runde);
        if (kt.aktiv === m.runde) kt.aktiv = null;
        this.planeAlarm();
        break;
      }
      case "karteAktiv": s.karten.aktiv = s.karten.runden.some((r) => r.id === m.runde) ? m.runde : null; if (s.karten.aktiv) s.buehne = null; break;
      case "karteLoeschen": {
        const kt = s.karten;
        if (kt.runden.some((r) => r.karte === m.karte)) throw new Error("Diese Karte wurde schon gespielt.");
        kt.liste = kt.liste.filter((c) => c.id !== m.karte);
        this.loescheMedium(m.karte);
        break;
      }
      case "kartenAufdecken": {
        const kt = s.karten;
        const r = this.bsAktiv();
        if (r && r.phase === "bewertung") r.phase = "fertig";
        kt.aufgedeckt = !!m.an;
        if (kt.aufgedeckt) { kt.aktiv = null; s.buehne = { modus: "bsErgebnis", t: Date.now(), k: k?.id || null }; this.anAlle({ t: "fx", art: "folgen", ziel: "buehne" }); }
        else if (s.buehne?.modus === "bsErgebnis") s.buehne = null;
        break;
      }
      // Teams-Räume und Hauptraum
      case "raumRuf": s.raumRuf = Date.now(); s.hauptraumRuf = null; this.anAlle({ t: "fx", art: "raum" }); break;
      case "hauptraumRuf": s.hauptraumRuf = Date.now(); s.raumRuf = null; this.anAlle({ t: "fx", art: "hauptraum" }); break;
      case "rufWeg": s.raumRuf = null; s.hauptraumRuf = null; break;
      // Teams
      case "teamsSetzen": {
        const liste = Array.isArray(m.teams) ? m.teams.slice(0, 6) : [];
        if (!liste.length) throw new Error("Keine Teams übergeben.");
        const gesehen = new Set();
        s.teams = liste.map((t, i) => {
          const alt = s.teams[i];
          return {
            id: `t${i + 1}`,
            name: alt && m.namenBehalten ? alt.name : TEAMNAMEN[i],
            farbe: i,
            flagge: alt && m.namenBehalten ? alt.flagge : standardFlagge(i),
            mitglieder: (t.mitglieder || []).filter((p) => this.leute[p] && !gesehen.has(p) && gesehen.add(p)),
          };
        });
        s.teamsSichtbar = false;
        break;
      }
      case "auslosungZeigen": {
        if (!s.teams.length) throw new Error("Bitte zuerst Teams auslosen.");
        s.teamsSichtbar = true;
        s.buehne = { modus: "auslosung", t: Date.now() };
        this.anAlle({ t: "fx", art: "folgen", ziel: "buehne" });
        break;
      }
      case "teamsVerstecken": s.teamsSichtbar = false; if (s.buehne?.modus === "auslosung") s.buehne = null; break;
      case "teamName": { const t = s.teams.find((x) => x.id === m.team); if (t) t.name = zeile(m.name, 24) || t.name; break; }
      case "teamMitglied": {
        for (const t of s.teams) t.mitglieder = t.mitglieder.filter((p) => p !== m.p);
        const t = s.teams.find((x) => x.id === m.team);
        if (t && this.leute[m.p]) t.mitglieder.push(m.p);
        break;
      }
      // Quiz
      case "quizPhase": {
        if (!k || k.art !== "quiz") throw new Error("Quizrunde fehlt.");
        const q = this.quizStand(k.id);
        const phase = ["zu", "fragen", "gesperrt", "aufloesung", "fertig"].includes(m.phase) ? m.phase : q.phase;
        q.phase = phase;
        if (phase !== "fragen") q.ende = null;
        if (phase === "aufloesung") { q.frage = zahl(m.frage ?? q.frage, 0, (k.fragen || []).length - 1); q.stufe = m.stufe ?? 0; s.buehne = null; this.anAlle({ t: "fx", art: "folgen", ziel: "buehne" }); }
        if (phase === "fragen") { s.aktiv = k.id; s.status[k.id] = "offen"; s.buehne = null; this.anAlle({ t: "fx", art: "folgen", ziel: "team" }); }
        if (phase === "gesperrt") this.anAlle({ t: "fx", art: "stifte", k: k.id });
        if (phase === "fertig") s.status[k.id] = "fertig";
        this.planeAlarm();
        break;
      }
      case "quizTimer": {
        const q = this.quizStand(k.id);
        q.ende = m.sekunden ? Date.now() + zahl(m.sekunden, 10, 3600) * 1000 : null;
        this.planeAlarm();
        break;
      }
      case "quizSchritt": {
        const q = this.quizStand(k.id);
        const n = (k.fragen || []).length;
        if (q.phase !== "aufloesung") { q.phase = "aufloesung"; q.frage = m.frage != null ? zahl(m.frage, 0, n - 1) : 0; q.stufe = 0; s.buehne = null; }
        else if (m.richtung === -1) {
          if (q.stufe > 0) q.stufe -= 1; else if (q.frage > 0) { q.frage -= 1; q.stufe = 2; }
        } else if (m.frage != null) { q.frage = zahl(m.frage, 0, n - 1); q.stufe = zahl(m.stufe, 0, 2); }
        else {
          if (q.stufe < 2) q.stufe += 1;
          else if (q.frage < n - 1) { q.frage += 1; q.stufe = 0; }
          else { q.phase = "fertig"; s.status[k.id] = "fertig"; s.buehne = { modus: "stand", t: Date.now(), k: k.id }; }
        }
        if (q.phase === "aufloesung") this.anAlle({ t: "fx", art: "aufdecken", stufe: q.stufe, frage: q.frage, k: k.id });
        this.anAlle({ t: "fx", art: "folgen", ziel: "buehne", leise: true });
        break;
      }
      case "bewerten": {
        const f = (k.fragen || []).find((x) => x.id === m.frage);
        if (!f || !s.teams.some((t) => t.id === m.team)) return;
        const p = ((s.punkte[k.id] ||= {})[m.team] ||= {});
        if (m.n === null || m.n === undefined || m.n === "") delete p[f.id];
        else p[f.id] = zahl(m.n, -10, 20);
        break;
      }
      case "autoBewerten": {
        const ant = s.antworten[k.id] || {};
        for (const t of s.teams) {
          const p = ((s.punkte[k.id] ||= {})[t.id] ||= {});
          for (const f of k.fragen || []) {
            if (typeof p[f.id] === "number") continue;
            const v = ant[t.id]?.[f.id]?.v || "";
            if (!v.trim()) p[f.id] = 0;
            else if ([f.antwort, ...(f.alternativen || [])].some((x) => aehnlich(v, x))) p[f.id] = f.punkte || 1;
          }
        }
        break;
      }
      case "musik": {
        const f = (k?.fragen || []).find((x) => x.id === m.frage);
        if (m.aktion === "stop") { this.anAlle({ t: "musik", aktion: "stop" }); return; }
        if (!f?.audio && !f?.spotify) throw new Error("Für diese Frage ist kein Lied hinterlegt (MP3 oder Spotify).");
        const spotify = f.spotify && (m.quelle === "spotify" || !f.audio);
        this.anAlle({
          t: "musik", aktion: "play", frage: f.id, k: k.id,
          nr: (k.fragen || []).indexOf(f) + 1, von: (k.fragen || []).length,
          url: spotify ? null : f.audio, spotify: spotify ? f.spotify : null,
          ab: f.audioStart || 0, dauer: f.audioDauer || 0,
          start: Date.now() + (spotify ? 3500 : 1800),
        });
        return;
      }
      case "spielLink": {
        if (!k || k.art !== "spiel") throw new Error("Spiel fehlt.");
        const url = sichereUrl(m.url);
        if (!url) throw new Error("Bitte einen vollständigen Link mit https:// eintragen.");
        const i = zahl(m.i, 0, 5, 0);
        k.links ||= [];
        k.links[i] = { text: zeile(m.text, 40) || k.links[i]?.text || "Zum Spiel", url };
        await this.ctx.storage.put("inhalt", this.inhalt);
        this.anAdmins({ t: "inhalt", inhalt: this.inhalt });
        s.spielLinkNeu = { k: k.id, t: Date.now() };
        this.anAlle({ t: "fx", art: "spielLink", k: k.id });
        break;
      }
      case "weltreisePunkt": {
        if (!k || k.art !== "spiel") return;
        const p = this.leute[m.p];
        const team = p && this.teamVon(p.id);
        if (!team) throw new Error("Diese Person hat kein Team.");
        const liste = (s.weltreise[k.id] ||= []);
        const runde = liste.length + 1;
        const n = zahl(m.n, 1, 10, 2);
        liste.push({ runde, p: p.id, team: team.id, n, t: Date.now() });
        this.anAlle({ t: "fx", art: "weltreise", runde, p: p.id, team: team.id, n });
        break;
      }
      case "weltreiseWeg": {
        const liste = s.weltreise[k?.id] || [];
        liste.splice(zahl(m.i, 0, liste.length - 1), 1);
        liste.forEach((e, i) => { e.runde = i + 1; });
        break;
      }
      case "spielPunkte": {
        if (!k || !s.teams.some((t) => t.id === m.team)) return;
        const p = (s.spiel[k.id] ||= {});
        if (m.n === null || m.n === "") delete p[m.team]; else p[m.team] = zahl(m.n, -50, 100);
        break;
      }
      case "extra": {
        if (!s.teams.some((t) => t.id === m.team)) return;
        s.extra.push({ team: m.team, n: zahl(m.n, -50, 50), grund: zeile(m.grund, 40) || "Bonus", t: Date.now() });
        break;
      }
      case "extraWeg": s.extra.splice(zahl(m.i, 0, s.extra.length - 1), 1); break;
      // Minispiele
      case "minispiel": {
        if (!["geschenke", "eis", "schlitten"].includes(m.art)) throw new Error("Unbekanntes Spiel.");
        if (s.minispiel && !["ende"].includes(s.minispiel.phase)) throw new Error("Es läuft schon ein Minispiel.");
        this.minispielStarten(m.art, zahl(m.dauer, 20, 300, 60), m.teams !== false);
        return;
      }
      case "minispielLos": this.minispielLos(); return;
      case "minispielStopp": {
        if (s.minispiel && s.minispiel.phase !== "ende") this.minispielAuswerten();
        else s.minispiel = null;
        this.planeAlarm();
        break;
      }
      case "minispielWeg": s.minispiel = null; this.planeAlarm(); break;
      // Leinwand
      case "leinwand": {
        if (m.gesperrt !== undefined) s.leinwand.gesperrt = !!m.gesperrt;
        if (m.abklingzeit !== undefined) s.leinwand.abklingzeit = zahl(m.abklingzeit, 0, 120, 4);
        this.anAlle({ t: "lwCfg", gesperrt: s.leinwand.gesperrt, abklingzeit: s.leinwand.abklingzeit });
        break;
      }
      case "leinwandLeeren": {
        this.lw.fill(0); this.lwWer.fill(0);
        this.ctx.storage.sql.exec("DELETE FROM pixel");
        await this.ctx.storage.put({ lw: this.lw, lwWer: this.lwWer });
        this.anAlle({ t: "lw", ...this.leinwandDaten() });
        break;
      }
      case "zeitraffer": s.buehne = { modus: "zeitraffer", t: Date.now() }; this.anAlle({ t: "fx", art: "folgen", ziel: "buehne" }); break;
      case "finale": {
        s.finale.stufe = zahl(m.stufe, 0, 9);
        if (s.finale.stufe > 0) { s.buehne = { modus: "podium", t: Date.now() }; this.anAlle({ t: "fx", art: "folgen", ziel: "buehne" }); }
        break;
      }
      // Gäste
      case "gaeste": {
        const namen = (Array.isArray(m.namen) ? m.namen : []).map((n) => zeile(n, 32)).filter((n) => n.length >= 2);
        const vorhanden = new Set(Object.values(this.leute).map((p) => p.name.toLowerCase()));
        let neu = 0;
        for (const n of namen) if (!vorhanden.has(n.toLowerCase())) { this.neuePerson(n); vorhanden.add(n.toLowerCase()); neu++; }
        await this.speichereLeute();
        this.sende(ws, { t: "info", text: `${neu} ${neu === 1 ? "Name" : "Namen"} hinzugefügt.` });
        break;
      }
      case "gastLoeschen": {
        const p = this.leute[m.p];
        if (!p) return;
        for (const w of this.sockets()) { const i = this.info(w); if (i.pid === p.id || i.wpid === p.id) { try { w.close(4003, "Entfernt"); } catch {} } }
        for (const t of s.teams) t.mitglieder = t.mitglieder.filter((x) => x !== p.id);
        delete this.leute[p.id];
        this.bots.delete(p.id);
        await this.speichereLeute();
        break;
      }
      case "gastName": { const p = this.leute[m.p]; if (p) { p.name = zeile(m.name, 32) || p.name; await this.speichereLeute(); } break; }
      case "gastFreigeben": {
        const p = this.leute[m.p];
        if (!p) return;
        p.token = null;
        for (const w of this.sockets()) { const i = this.info(w); if (i.pid === p.id || i.wpid === p.id) { try { w.close(4002, "Abgemeldet"); } catch {} } }
        await this.speichereLeute();
        break;
      }
      case "bots": {
        const anzahl = zahl(m.n, 0, 12);
        const vorhanden = Object.values(this.leute).filter((p) => p.bot);
        if (anzahl < vorhanden.length) {
          for (const p of vorhanden.slice(anzahl)) {
            for (const t of s.teams) t.mitglieder = t.mitglieder.filter((x) => x !== p.id);
            delete this.leute[p.id]; this.bots.delete(p.id); delete s.umfrage[p.id]; delete s.statistik[p.id];
            this.anAlle({ t: "weg", p: p.id });
          }
        } else {
          for (let i = vorhanden.length; i < anzahl; i++) {
            const p = this.neuePerson(BOTNAMEN[i % BOTNAMEN.length], true);
            this.botStarten(p.id);
            const b = this.bots.get(p.id);
            this.anAlle({ t: "m", p: p.id, x: b.x, y: b.y, vx: 0, vy: 0 });
          }
        }
        await this.speichereLeute();
        break;
      }
      // Redaktion
      case "inhalt": {
        this.inhalt = this.pruefeInhalt(m.inhalt);
        await this.ctx.storage.put("inhalt", this.inhalt);
        this.anAdmins({ t: "inhalt", inhalt: this.inhalt });
        this.sende(ws, { t: "info", text: "Gespeichert." });
        break;
      }
      case "vorlage": {
        this.inhalt = this.pruefeInhalt(structuredClone(VORLAGE));
        await this.ctx.storage.put("inhalt", this.inhalt);
        this.anAdmins({ t: "inhalt", inhalt: this.inhalt });
        break;
      }
      case "gwZu": {
        const ch = s.gw?.ch;
        if (!ch || !ch.offen) return;
        ch.offen = false; ch.zu = Date.now();
        break;
      }
      case "gwWeg": { if (s.gw) s.gw.ch = null; break; }
      case "einlassen": {
        const n = this.einlassen();
        await this.speichereLeute();
        this.sende(ws, { t: "info", text: n ? `Tür auf – ${n} ${n === 1 ? "Gast kommt" : "Gäste kommen"} rein.` : "Gerade wartet niemand vor der Tür." });
        break;
      }
      case "tuer": {
        s.tuerOffen = !!m.offen;
        if (s.tuerOffen) { this.einlassen(); await this.speichereLeute(); }
        break;
      }
      case "zuruecksetzen": {
        if (m.was === "abend" || m.was === "alles") {
          for (const c of s.karten?.liste || []) this.loescheMedium(c.id);
          this.sperren.clear();
          const behalten = { leinwand: s.leinwand, beitretenOffen: s.beitretenOffen };
          this.s = Object.assign(neuerStand(), m.was === "abend" ? behalten : {});
          this.ctx.storage.deleteAlarm();
          if (m.was === "abend") { this.alleRaus(); await this.speichereLeute(); }
        }
        if (m.was === "alles") {
          for (const w of this.sockets()) { const i = this.info(w); if (!i.admin && !i.zuschauer) { try { w.close(4003, "Zurückgesetzt"); } catch {} } }
          this.leute = {}; this.nr = 0; this.bots.clear();
          await this.speichereLeute();
          this.lw.fill(0); this.lwWer.fill(0);
          this.ctx.storage.sql.exec("DELETE FROM pixel");
          await this.ctx.storage.put({ lw: this.lw, lwWer: this.lwWer });
        }
        await this.ctx.storage.put("stand", this.s);
        this.anAlle({ t: "lw", ...this.leinwandDaten() });
        break;
      }
      default:
        throw new Error("Unbekannte Aktion: " + m.a);
    }
    this.geaendert();
  }

  pruefeInhalt(e) {
    if (!e || typeof e !== "object" || !Array.isArray(e.programm)) throw new Error("Ungültiger Inhalt.");
    const ids = new Set();
    const eindeutig = (id, fallback) => {
      let x = zeile(id, 30).replace(/[^\w\-]/g, "") || fallback;
      while (ids.has(x)) x += "x";
      ids.add(x);
      return x;
    };
    const arten = ["ankommen", "stories", "teams", "quiz", "spiel", "finale"];
    const programm = e.programm.slice(0, 20).map((k, i) => {
      const art = arten.includes(k.art) ? k.art : "spiel";
      const o = { id: eindeutig(k.id, `k${i + 1}`), art, titel: zeile(k.titel, 60) || `Kapitel ${i + 1}`, untertitel: zeile(k.untertitel, 80), text: absatz(k.text, 600), dauer: zahl(k.dauer, 0, 120, DAUER[art] || 10) };
      if (art === "ankommen" && k.umfrage) {
        const optionen = (k.umfrage.optionen || []).map((x) => zeile(x, 40)).filter(Boolean).slice(0, 6);
        if (optionen.length >= 2) o.umfrage = { frage: zeile(k.umfrage.frage, 100) || "Wie kommst du heute an?", optionen };
      }
      if (art === "stories") {
        const sid = new Set();
        o.stories = (k.stories || []).slice(0, 20).map((s, j) => {
          let id = zeile(s.id, 20).replace(/[^\w\-]/g, "") || `s${j + 1}`;
          while (sid.has(id)) id += "x";
          sid.add(id);
          return { id, titel: zeile(s.titel, 60) || `Geschichte ${j + 1}`, text: absatz(s.text, 900), loesung: absatz(s.loesung, 1200), tipps: (s.tipps || []).map((t) => zeile(t, 200)).filter(Boolean).slice(0, 6) };
        });
      }
      if (art === "teams") o.anzahl = zahl(k.anzahl, 2, 6, 4);
      if (art === "quiz") {
        o.typ = ["text", "bild", "musik"].includes(k.typ) ? k.typ : "text";
        const fid = new Set();
        o.fragen = (k.fragen || []).slice(0, 30).map((f, j) => {
          let id = zeile(f.id, 20).replace(/[^\w\-]/g, "") || `f${j + 1}`;
          while (fid.has(id)) id += "x";
          fid.add(id);
          return {
            id, text: absatz(f.text, 400), bild: sichereUrl(f.bild), audio: sichereUrl(f.audio),
            spotify: spotifyUri(f.spotify), audioStart: zahl(f.audioStart, 0, 900, 0), audioDauer: zahl(f.audioDauer, 0, 300, 0),
            antwort: zeile(f.antwort, 160), alternativen: (f.alternativen || []).map((x) => zeile(x, 80)).filter(Boolean).slice(0, 8),
            punkte: zahl(f.punkte, 0, 10, 1), hinweis: zeile(f.hinweis, 160),
          };
        });
      }
      if (art === "spiel") o.links = (k.links || []).slice(0, 6).map((l) => ({ text: zeile(l.text, 40), url: sichereUrl(l.url) }));
      return o;
    });
    return {
      titel: zeile(e.titel, 60) || "Weihnachtsfeier",
      team: zeile(e.team, 60),
      datum: zeile(e.datum, 10),
      beginn: zeile(e.beginn, 5),
      ende: zeile(e.ende, 5),
      version: 2,
      hauptraum: { name: zeile(e.hauptraum?.name, 40) || "Hauptraum", url: sichereUrl(e.hauptraum?.url) },
      raeume: Array.from({ length: 6 }, (_, i) => ({ name: zeile(e.raeume?.[i]?.name, 40) || `Raum ${i + 1}`, url: sichereUrl(e.raeume?.[i]?.url) })),
      programm,
    };
  }
}
