// Das Durable Object „Feier“ hält den ganzen Abend: Inhalte, Gäste, Teams, Punkte,
// Leinwand und die WebSocket-Verbindungen aller Browser (Hibernation-API).
import { DurableObject } from "cloudflare:workers";
import { VORLAGE } from "./vorlage.js";
import {
  LEINWAND, PALETTE, FLAGGE, TEAMFARBEN, TEAMNAMEN, AVATARFARBEN, EXTRAS, EMOTES,
  ORTE, WELT, aufSee, frei, zufallsplatz, aehnlich, TEMPO, eisSchrumpf,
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
    const [inhalt, stand, leute, lw, lwWer, zaehler, nr] = await Promise.all([
      this.ctx.storage.get("inhalt"), this.ctx.storage.get("stand"), this.ctx.storage.get("leute"),
      this.ctx.storage.get("lw"), this.ctx.storage.get("lwWer"), this.ctx.storage.get("zaehler"), this.ctx.storage.get("nr"),
    ]);
    this.inhalt = inhalt || structuredClone(VORLAGE);
    this.s = Object.assign(neuerStand(), stand || {});
    this.leute = leute || {};
    const n = LEINWAND.b * LEINWAND.h;
    this.lw = lw instanceof Uint8Array && lw.length === n ? lw : new Uint8Array(n);
    this.lwWer = lwWer instanceof Uint16Array && lwWer.length === n ? lwWer : new Uint16Array(n);
    this.zaehler = zaehler && zaehler.tag === tagHeute() ? zaehler : { tag: tagHeute(), n: 0 };
    this.nr = nr || Object.values(this.leute).reduce((m, p) => Math.max(m, p.nr || 0), 0);
    this.bots = new Map();
    for (const p of Object.values(this.leute)) if (p.bot) this.botStarten(p.id);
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
    if (p.startsWith("/medien/") && request.method === "GET") return this.medium(p.slice(8));
    if (p.startsWith("/api/admin/")) {
      if (!(await this.adminOk(request.headers.get("x-admin")))) return json({ fehler: "Das Passwort stimmt nicht." }, 401);
      if (p === "/api/admin/medien" && request.method === "POST") return this.hochladen(request, url);
      if (p === "/api/admin/medien" && request.method === "GET") return json({ medien: this.medienListe() });
      if (p.startsWith("/api/admin/medien/") && request.method === "DELETE") {
        this.ctx.storage.sql.exec("DELETE FROM medien WHERE id = ?", p.split("/").pop());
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
    if (alt) for (const ws of this.sockets()) if (this.info(ws).pid === person.id) { try { ws.close(4002, "Anderes Gerät"); } catch {} }
    this.geaendert();
    return json({ token: person.token, id: person.id, name: person.name });
  }

  neuePerson(name, bot = false) {
    const id = zufallsId(8);
    this.nr += 1;
    const farbe = AVATARFARBEN[Math.floor(Math.random() * AVATARFARBEN.length)];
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

  async webSocketClose(ws) { this.verbindungWeg(ws); }
  async webSocketError(ws) { this.verbindungWeg(ws); }
  verbindungWeg(ws) {
    const i = this.info(ws);
    try { ws.serializeAttachment({}); } catch {}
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
        info.x = Math.round(x * 10) / 10; info.y = Math.round(y * 10) / 10; info.vx = Math.round(vx); info.vy = Math.round(vy);
        ws.serializeAttachment(info);
        this.anAlle({ t: "m", p: pid, x: info.x, y: info.y, vx: info.vx, vy: info.vy, d: m.d ? 1 : undefined }, ws);
        return;
      }
      case "s": {
        if (!this.leute[m.an] || m.an === pid) return;
        if (!this.abgekuehlt(pid + ":s", 450)) return;
        const vx = zahl(m.vx, -320, 320), vy = zahl(m.vy, -320, 320);
        this.anAlle({ t: "s", von: pid, an: m.an, vx, vy });
        this.stat(pid, "schubser");
        this.geschenkVerlieren(m.an);
        this.botGeschubst(m.an, vx, vy);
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
        const farbe = Math.floor(zahl(m.farbe, 0, 15, person.farbe));
        const extra = EXTRAS.some((e) => e.id === m.extra) ? m.extra : person.extra;
        person.farbe = AVATARFARBEN.includes(farbe) ? farbe : person.farbe;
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
    return this.ctx.storage.sql.exec("SELECT id, typ, name, groesse, t FROM medien ORDER BY t DESC").toArray();
  }

  async hochladen(request, url) {
    const typ = (request.headers.get("content-type") || "").split(";")[0].trim();
    if (!/^(image\/(png|jpeg|webp|gif|svg\+xml)|audio\/(mpeg|mp3|wav|x-wav|ogg|mp4|aac|webm|x-m4a))$/.test(typ)) {
      return json({ fehler: "Nur Bilder (PNG, JPG, WebP, GIF, SVG) oder Audio (MP3, WAV, OGG, M4A)." }, 400);
    }
    const daten = new Uint8Array(await request.arrayBuffer());
    if (daten.length > 1_900_000) return json({ fehler: "Die Datei ist zu groß (höchstens 1,9 MB). Bitte kürzen oder verkleinern." }, 413);
    const id = zufallsId(20);
    const name = zeile(url.searchParams.get("name") || "", 80);
    this.ctx.storage.sql.exec("INSERT INTO medien (id, typ, name, groesse, t, daten) VALUES (?, ?, ?, ?, ?, ?)", id, typ, name, daten.length, Date.now(), daten);
    return json({ id, url: `/medien/${id}`, typ, name, groesse: daten.length });
  }

  medium(id) {
    if (!/^[a-z0-9]{10,40}$/.test(id)) return new Response("Nicht gefunden", { status: 404 });
    const z = this.ctx.storage.sql.exec("SELECT typ, daten FROM medien WHERE id = ?", id).toArray()[0];
    if (!z) return new Response("Nicht gefunden", { status: 404 });
    return new Response(z.daten, { headers: { "content-type": z.typ, "cache-control": "private, max-age=86400" } });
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
      }
    }
    for (const e of this.s.extra) if (erg[e.team]) { erg[e.team].extra += e.n; erg[e.team].gesamt += e.n; }
    return erg;
  }

  kapitelOeffentlich(k, nr) {
    const status = this.s.status[k.id] || "zu";
    const o = { id: k.id, nr, art: k.art, titel: k.titel, untertitel: k.untertitel || "", status };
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
          const x = { id: f.id, text: f.text, bild: f.bild || "", audio: f.audio || "", punkte: f.punkte || 1, hinweis: f.hinweis || "" };
          if (this.sichtbar(k, i, 1)) x.antwort = f.antwort;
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
      minispiel: ms ? { art: ms.art, id: ms.id, phase: ms.phase, start: ms.start, ende: ms.ende, punkte: ms.punkte, raus: ms.raus, teilnehmer: ms.teilnehmer, geschenke: ms.geschenke, zaehltTeams: ms.zaehltTeams, ergebnis: ms.ergebnis || null } : null,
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
      preis("buzz", "Schnellste Hand", "hatte am häufigsten eine Idee"),
    ].filter(Boolean);
    return { stufe: this.s.finale.stufe, rang, auszeichnungen };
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

  // ───────────────────────── Minispiele ─────────────────────────
  minispielStarten(art, dauer, zaehltTeams) {
    const jetzt = Date.now();
    const teilnehmer = [...this.online()];
    if (!teilnehmer.length) throw new Error("Es ist noch niemand online.");
    const start = jetzt + 4000;
    const ms = { art, id: zufallsId(6), phase: "countdown", start, ende: start + dauer * 1000, punkte: {}, raus: [], teilnehmer, geschenke: [], zaehltTeams: !!zaehltTeams && this.s.teams.length > 1 };
    this.s.minispiel = ms;
    const tp = [];
    if (art === "eis") {
      const see = ORTE.see;
      teilnehmer.forEach((pid, i) => {
        const w = (i / teilnehmer.length) * Math.PI * 2 + Math.random() * 0.3;
        const r = 0.35 + Math.random() * 0.35;
        tp.push([pid, Math.round(see.x + Math.cos(w) * see.rx * r), Math.round(see.y + Math.sin(w) * see.ry * r)]);
      });
    } else if (art === "geschenke") {
      teilnehmer.forEach((pid) => { const p = this.startplatz(pid); tp.push([pid, p.x, p.y]); });
    }
    for (const [pid, x, y] of tp) {
      const b = this.bots.get(pid);
      if (b) Object.assign(b, { x, y, vx: 0, vy: 0, ziel: null });
      for (const ws of this.sockets()) { const i = this.info(ws); if (i.pid === pid) { Object.assign(i, { x, y, vx: 0, vy: 0 }); ws.serializeAttachment(i); } }
    }
    this.anAlle({ t: "tp", l: tp });
    this.anAlle({ t: "fx", art: "folgen", ziel: "dorf" });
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
    ms.phase = "ende";
    ms.geschenke = [];
    let rang = [];
    if (ms.art === "geschenke") {
      rang = ms.teilnehmer.map((p) => ({ p, n: ms.punkte[p] || 0 })).sort((a, b) => b.n - a.n);
    } else {
      const uebrig = ms.teilnehmer.filter((p) => !ms.raus.includes(p));
      const n = ms.teilnehmer.length;
      rang = [...uebrig.map((p) => ({ p, n })), ...[...ms.raus].reverse().map((p, i) => ({ p, n: n - uebrig.length - i }))];
      for (const r of rang.slice(0, 1)) this.stat(r.p, "eis");
    }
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
        if (t.bonus) this.s.extra.push({ team: t.team, n: t.bonus, grund: ms.art === "geschenke" ? "Geschenkejagd" : "Eisscholle", t: Date.now() });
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
    }
    if (ms && ms.phase === "laeuft" && ms.ende <= jetzt) { this.minispielAuswerten(); geaendert = true; }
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
    for (const [id, b] of this.bots) {
      const person = this.leute[id];
      if (!person) { this.bots.delete(id); continue; }
      let ziel = b.ziel;
      if (ms && ms.phase === "laeuft" && ms.art === "geschenke" && ms.geschenke.length) {
        let best = null, bd = 1e9;
        for (const g of ms.geschenke) { const d = Math.hypot(g.x - b.x, g.y - b.y); if (d < bd) { bd = d; best = g; } }
        ziel = b.umweg && b.umweg.bis > jetzt ? b.umweg : { x: best.x, y: best.y };
        if (bd < 7) { this.geschenkNehmen(id, best.id); ziel = null; b.umweg = null; }
      } else if (ms && ms.phase === "laeuft" && ms.art === "eis" && ms.teilnehmer.includes(id) && !ms.raus.includes(id)) {
        const schrumpf = eisSchrumpf(ms.start, ms.ende, jetzt);
        if (!aufSee(b.x, b.y, schrumpf)) { this.eisRaus(id); b.ziel = zufallsplatz(); continue; }
        if (!ziel || Math.random() < 0.05) ziel = { x: ORTE.see.x + (Math.random() - 0.5) * ORTE.see.rx * schrumpf, y: ORTE.see.y + (Math.random() - 0.5) * ORTE.see.ry * schrumpf };
      } else if (ms && ms.phase === "countdown" && ms.teilnehmer.includes(id)) {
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
        if (!f?.audio) throw new Error("Für diese Frage ist kein Audio hinterlegt.");
        this.anAlle({ t: "musik", aktion: "play", url: f.audio, frage: f.id, k: k.id, start: Date.now() + 1600 });
        return;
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
        if (!["geschenke", "eis"].includes(m.art)) throw new Error("Unbekanntes Spiel.");
        this.minispielStarten(m.art, zahl(m.dauer, 20, 300, 60), m.teams !== false);
        return;
      }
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
        for (const w of this.sockets()) if (this.info(w).pid === p.id) { try { w.close(4003, "Entfernt"); } catch {} }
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
        for (const w of this.sockets()) if (this.info(w).pid === p.id) { try { w.close(4002, "Abgemeldet"); } catch {} }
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
        this.inhalt = structuredClone(VORLAGE);
        await this.ctx.storage.put("inhalt", this.inhalt);
        this.anAdmins({ t: "inhalt", inhalt: this.inhalt });
        break;
      }
      case "zuruecksetzen": {
        if (m.was === "abend" || m.was === "alles") {
          const behalten = { leinwand: s.leinwand, beitretenOffen: s.beitretenOffen };
          this.s = Object.assign(neuerStand(), m.was === "abend" ? behalten : {});
          this.ctx.storage.deleteAlarm();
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
      const o = { id: eindeutig(k.id, `k${i + 1}`), art, titel: zeile(k.titel, 60) || `Kapitel ${i + 1}`, untertitel: zeile(k.untertitel, 80), text: absatz(k.text, 600) };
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
      raeume: Array.from({ length: 6 }, (_, i) => ({ name: zeile(e.raeume?.[i]?.name, 40) || `Raum ${i + 1}`, url: sichereUrl(e.raeume?.[i]?.url) })),
      programm,
    };
  }
}
