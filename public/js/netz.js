// Verbindung zum Server: WebSocket mit Wiederverbinden, Uhrzeit-Abgleich und Ereignissen.

export class Netz {
  constructor({ token = null, rolle = null } = {}) {
    this.token = token;
    this.rolle = rolle;
    this.hoerer = new Map();
    this.versatz = 0;          // Serverzeit - lokale Zeit
    this.rtt = 9999;
    this.verbunden = false;
    this.versuche = 0;
    this.gesendet = 0;
    this.ende = false;
    this.warteschlange = [];
  }

  on(typ, fn) {
    if (!this.hoerer.has(typ)) this.hoerer.set(typ, new Set());
    this.hoerer.get(typ).add(fn);
    return () => this.hoerer.get(typ).delete(fn);
  }

  emit(typ, daten) {
    for (const fn of this.hoerer.get(typ) || []) { try { fn(daten); } catch (e) { console.error(e); } }
    for (const fn of this.hoerer.get("*") || []) { try { fn(daten); } catch (e) { console.error(e); } }
  }

  jetzt() { return Date.now() + this.versatz; }

  verbinde() {
    if (this.ende) return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const q = this.rolle ? `rolle=${this.rolle}` : `token=${encodeURIComponent(this.token)}`;
    const ws = new WebSocket(`${proto}//${location.host}/ws?${q}`);
    this.ws = ws;
    ws.onopen = () => {
      this.verbunden = true;
      this.versuche = 0;
      this.emit("verbunden");
      this.zeitAbgleich();
      for (const m of this.warteschlange.splice(0)) this.sende(m);
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => { if (ws.readyState === 1) ws.send("ping"); }, 30000);
    };
    ws.onmessage = (e) => {
      if (e.data === "pong") return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === "zeit") return this.zeitAntwort(m);
      if (m.t === "stand" && m.jetzt) this.grobAbgleich(m.jetzt);
      this.emit(m.t, m);
    };
    ws.onclose = (e) => {
      clearInterval(this.pingTimer);
      const war = this.verbunden;
      this.verbunden = false;
      if (this.ws !== ws) return;
      this.emit("getrennt", { code: e.code, war });
      if (e.code === 4001 || e.code === 4002 || e.code === 4003) { this.ende = true; this.emit("abgemeldet", { code: e.code }); return; }
      const warte = Math.min(8000, 400 * 2 ** this.versuche) + Math.random() * 400;
      this.versuche += 1;
      setTimeout(() => this.verbinde(), warte);
    };
    ws.onerror = () => {};
  }

  // Verbindung sofort neu aufbauen (z. B. wenn der Tab wieder sichtbar wird)
  pruefen() {
    if (this.ende) return;
    if (!this.ws || this.ws.readyState > 1) { this.versuche = 0; this.verbinde(); }
  }

  sende(m) {
    if (!this.ws || this.ws.readyState !== 1) {
      if (m.t === "an" || m.t === "a") this.warteschlange.push(m);
      return false;
    }
    this.ws.send(JSON.stringify(m));
    this.gesendet += 1;
    return true;
  }

  zeitAbgleich() {
    let n = 0;
    const einmal = () => { if (this.ws?.readyState === 1 && n++ < 4) { this.ws.send(JSON.stringify({ t: "zeit", c: Date.now() })); setTimeout(einmal, 700); } };
    einmal();
  }

  zeitAntwort(m) {
    const jetzt = Date.now();
    const rtt = jetzt - m.c;
    if (rtt <= this.rtt + 15) {
      this.rtt = rtt;
      this.versatz = m.s - (m.c + rtt / 2);
      this.genau = true;
    }
  }

  grobAbgleich(serverJetzt) {
    if (this.genau) return;
    this.versatz = serverJetzt - Date.now();
  }

  schliessen() {
    this.ende = true;
    try { this.ws?.close(); } catch {}
  }
}

export async function api(pfad, daten, kopf = {}) {
  const r = await fetch(pfad, daten === undefined ? { headers: kopf } : {
    method: "POST", headers: { "content-type": "application/json", ...kopf }, body: JSON.stringify(daten),
  });
  let j = {};
  try { j = await r.json(); } catch {}
  if (!r.ok && !j.belegt) throw new Error(j.fehler || `Fehler ${r.status}`);
  return j;
}
