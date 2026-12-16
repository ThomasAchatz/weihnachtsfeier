// Geräusche ohne Dateien: kleine Synthesizer über WebAudio. Stumm schalten wird gemerkt.
import { speicher } from "./ui.js";

let ctx = null;
let master = null;
export let stumm = speicher("wf-stumm") === "1";

export function entsperren() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function setzeStumm(an) {
  stumm = !!an;
  speicher("wf-stumm", stumm ? "1" : "0");
}

function bereit() {
  if (stumm) return null;
  const c = entsperren();
  return c && c.state === "running" ? c : null;
}

function ton(c, { f = 440, f2 = null, typ = "square", ab = 0, dauer = 0.12, laut = 0.25, attack = 0.004, ziel = master }) {
  const t = c.currentTime + ab;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = typ;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dauer);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(laut, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
  o.connect(g).connect(ziel);
  o.start(t);
  o.stop(t + dauer + 0.02);
}

let rauschPuffer = null;
function rauschen(c, { ab = 0, dauer = 0.2, laut = 0.3, filter = 1200, q = 0.8, typ = "bandpass", f2 = null, ziel = master }) {
  if (!rauschPuffer) {
    rauschPuffer = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = rauschPuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = c.currentTime + ab;
  const s = c.createBufferSource();
  s.buffer = rauschPuffer;
  const fl = c.createBiquadFilter();
  fl.type = typ; fl.frequency.setValueAtTime(filter, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dauer);
  const g = c.createGain();
  g.gain.setValueAtTime(laut, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
  s.connect(fl).connect(g).connect(ziel);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dauer + 0.02);
}

const KLAENGE = {
  klick: (c) => ton(c, { f: 1800, typ: "square", dauer: 0.03, laut: 0.08 }),
  flap: (c) => { rauschen(c, { dauer: 0.025, laut: 0.18, filter: 3200, q: 2 }); ton(c, { f: 220, typ: "triangle", dauer: 0.02, laut: 0.05 }); },
  stempel: (c) => { ton(c, { f: 140, f2: 50, typ: "sine", dauer: 0.22, laut: 0.7 }); rauschen(c, { dauer: 0.12, laut: 0.5, filter: 900, q: 0.6 }); },
  ja: (c) => { ton(c, { f: 660, typ: "square", dauer: 0.09, laut: 0.12 }); ton(c, { f: 990, typ: "square", ab: 0.09, dauer: 0.14, laut: 0.12 }); },
  nein: (c) => { ton(c, { f: 220, typ: "sawtooth", dauer: 0.12, laut: 0.12 }); ton(c, { f: 165, typ: "sawtooth", ab: 0.11, dauer: 0.2, laut: 0.12 }); },
  egal: (c) => { ton(c, { f: 440, f2: 430, typ: "triangle", dauer: 0.3, laut: 0.16 }); },
  buzz: (c) => { ton(c, { f: 110, typ: "sawtooth", dauer: 0.35, laut: 0.22 }); ton(c, { f: 113, typ: "square", dauer: 0.35, laut: 0.12 }); },
  glocke: (c) => {
    [[1318, 0], [1975, 0.0], [2637, 0]].forEach(([f]) => ton(c, { f, typ: "sine", dauer: 1.4, laut: 0.12, attack: 0.002 }));
    ton(c, { f: 659, typ: "triangle", dauer: 1.2, laut: 0.14 });
  },
  jubel: (c) => { [523, 659, 784, 1046].forEach((f, i) => ton(c, { f, typ: "square", ab: i * 0.07, dauer: 0.16, laut: 0.1 })); ton(c, { f: 1046, typ: "triangle", ab: 0.3, dauer: 0.6, laut: 0.14 }); },
  tusch: (c) => {
    [[392, 0], [392, 0.12], [392, 0.24], [523, 0.36]].forEach(([f, ab]) => ton(c, { f, typ: "sawtooth", ab, dauer: ab > 0.3 ? 0.9 : 0.1, laut: 0.12 }));
    [659, 784].forEach((f) => ton(c, { f, typ: "square", ab: 0.36, dauer: 0.9, laut: 0.06 }));
  },
  schubs: (c) => { ton(c, { f: 320, f2: 90, typ: "square", dauer: 0.12, laut: 0.16 }); rauschen(c, { dauer: 0.08, laut: 0.15, filter: 600 }); },
  dash: (c) => rauschen(c, { dauer: 0.16, laut: 0.12, filter: 2400, f2: 700, q: 1.5 }),
  platsch: (c) => { rauschen(c, { dauer: 0.6, laut: 0.4, filter: 1800, f2: 300, typ: "lowpass", q: 1 }); ton(c, { f: 600, f2: 120, typ: "sine", dauer: 0.25, laut: 0.25 }); },
  geschenk: (c) => { ton(c, { f: 988, typ: "square", dauer: 0.06, laut: 0.1 }); ton(c, { f: 1319, typ: "square", ab: 0.06, dauer: 0.12, laut: 0.1 }); },
  verloren: (c) => { ton(c, { f: 660, f2: 220, typ: "triangle", dauer: 0.3, laut: 0.18 }); },
  piep: (c) => ton(c, { f: 880, typ: "square", dauer: 0.08, laut: 0.1 }),
  los: (c) => ton(c, { f: 1320, typ: "square", dauer: 0.3, laut: 0.12 }),
  pixel: (c) => ton(c, { f: 1500 + Math.random() * 400, typ: "triangle", dauer: 0.04, laut: 0.08 }),
  klopf: (c) => { [0, 0.2].forEach((ab) => { ton(c, { f: 150, f2: 60, typ: "sine", ab, dauer: 0.1, laut: 0.6 }); rauschen(c, { ab, dauer: 0.04, laut: 0.35, filter: 1200, q: 0.8 }); }); },
  tuer: (c) => { ton(c, { f: 190, f2: 120, typ: "sawtooth", dauer: 0.7, laut: 0.04 }); ton(c, { f: 260, f2: 150, typ: "square", ab: 0.1, dauer: 0.5, laut: 0.025 }); rauschen(c, { ab: 0.45, dauer: 0.7, laut: 0.12, filter: 600, f2: 2400, q: 0.7 }); },
  prost: (c) => { ton(c, { f: 2093, typ: "sine", dauer: 0.5, laut: 0.12, attack: 0.001 }); ton(c, { f: 2637, typ: "sine", ab: 0.03, dauer: 0.45, laut: 0.08, attack: 0.001 }); },
  emote: (c) => ton(c, { f: 740, f2: 990, typ: "triangle", dauer: 0.1, laut: 0.08 }),
  stifte: (c) => { ton(c, { f: 880, typ: "square", dauer: 0.12, laut: 0.12 }); ton(c, { f: 440, typ: "square", ab: 0.14, dauer: 0.3, laut: 0.12 }); },
  wusch: (c) => rauschen(c, { dauer: 0.5, laut: 0.18, filter: 400, f2: 3000, q: 1.2 }),
  // langer Trommelwirbel (gut 2 Sekunden, schwillt an) für Platz 1
  wirbel: (c) => {
    for (let i = 0; i < 52; i++) rauschen(c, { ab: i * 0.042, dauer: 0.04, laut: 0.06 + i * 0.0045, filter: 460 + i * 6, q: 0.8 });
    ton(c, { f: 70, typ: "sine", ab: 1.9, dauer: 0.4, laut: 0.35 });
  },
  trommel: (c) => { for (let i = 0; i < 14; i++) rauschen(c, { ab: i * 0.055, dauer: 0.05, laut: 0.12 + i * 0.012, filter: 500, q: 0.7 }); },
};

export function spiele(name) {
  const c = bereit();
  if (!c || !KLAENGE[name]) return;
  try { KLAENGE[name](c); } catch {}
}

// Schlitten-Stopp: eigene kleine Melodie in Schleife (Achtelnoten, 0 = Pause) mit Schlittenglöckchen.
const MELODIE = [
  659, 784, 880, 784, 659, 523, 587, 659,
  698, 659, 587, 523, 587, 0, 392, 0,
  659, 784, 880, 1047, 988, 880, 784, 659,
  698, 880, 784, 698, 659, 587, 523, 0,
];
const BASS = [131, 131, 175, 196, 131, 110, 147, 196];
let musik = null;

export function melodie(an) {
  if (!an) {
    if (!musik) return;
    const m = musik;
    musik = null;
    clearInterval(m.timer);
    try { m.gain.gain.setTargetAtTime(0.0001, m.c.currentTime, 0.02); } catch {}
    setTimeout(() => { try { m.gain.disconnect(); } catch {} }, 250);
    return;
  }
  if (musik) return;
  const c = bereit();
  if (!c) return;
  const gain = c.createGain();
  gain.gain.value = 1;
  gain.connect(master);
  const achtel = 0.19;
  let i = 0;
  let t = c.currentTime + 0.05;
  const plane = () => {
    if (t < c.currentTime) t = c.currentTime + 0.02;
    while (t < c.currentTime + 0.6) {
      const ab = t - c.currentTime;
      const f = MELODIE[i % MELODIE.length];
      if (f) ton(c, { f, typ: "square", ab, dauer: achtel * 0.85, laut: 0.06, ziel: gain });
      if (i % 4 === 0) ton(c, { f: BASS[(i / 4) % BASS.length], typ: "triangle", ab, dauer: achtel * 3.4, laut: 0.13, ziel: gain });
      rauschen(c, { ab, dauer: 0.045, laut: i % 2 ? 0.035 : 0.07, filter: 7500, typ: "highpass", q: 0.7, ziel: gain });
      i++;
      t += achtel;
    }
  };
  plane();
  musik = { c, gain, timer: setInterval(plane, 150) };
}
