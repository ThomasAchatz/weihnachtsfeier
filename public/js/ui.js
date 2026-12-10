// Kleine Hilfen für die Oberfläche (ohne Abhängigkeiten).

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

export const zweistellig = (n) => String(n).padStart(2, "0");

export function dauerText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${zweistellig(m % 60)}:${zweistellig(s % 60)}` : `${m}:${zweistellig(s % 60)}`;
}

export function datumText(iso) {
  const [j, m, t] = String(iso || "").split("-");
  if (!t) return "";
  return `${Number(t)}.${Number(m)}.${j}`;
}

// Blöcke ersetzen, ohne unveränderte Teile neu zu zeichnen (Animationen bleiben ruhig).
// bloecke: [{ id, html, klasse? }]
export function setzeBloecke(root, bloecke) {
  const alt = new Map();
  for (const el of [...root.children]) if (el.dataset.block) alt.set(el.dataset.block, el);
  let vorher = null;
  const behalten = new Set();
  for (const b of bloecke) {
    let el = alt.get(b.id);
    const klasse = b.klasse || "";
    if (!el || el.__html !== b.html || el.__klasse !== klasse) {
      const neu = document.createElement(b.tag || "section");
      neu.dataset.block = b.id;
      if (klasse) neu.className = klasse;
      neu.innerHTML = b.html;
      neu.__html = b.html;
      neu.__klasse = klasse;
      if (el) el.replaceWith(neu); else root.insertBefore(neu, vorher ? vorher.nextSibling : root.firstChild);
      el = neu;
      if (b.danach) b.danach(el);
    } else if (vorher ? el.previousElementSibling !== vorher : el !== root.firstElementChild) {
      root.insertBefore(el, vorher ? vorher.nextSibling : root.firstChild);
    }
    behalten.add(b.id);
    vorher = el;
  }
  for (const [id, el] of alt) if (!behalten.has(id)) el.remove();
}

let toastBox = null;
export function meldung(text, ms = 3200) {
  if (!toastBox) {
    toastBox = document.createElement("div");
    toastBox.className = "toasts";
    toastBox.setAttribute("role", "status");
    toastBox.setAttribute("aria-live", "polite");
    document.body.appendChild(toastBox);
  }
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = text;
  toastBox.appendChild(t);
  while (toastBox.children.length > 3) toastBox.firstChild.remove();
  setTimeout(() => { t.classList.add("toast--weg"); setTimeout(() => t.remove(), 300); }, ms);
}

export function speicher(schluessel, wert) {
  try {
    if (wert === undefined) return localStorage.getItem(schluessel);
    if (wert === null) localStorage.removeItem(schluessel); else localStorage.setItem(schluessel, wert);
  } catch { return null; }
  return wert;
}

// Einfacher Dialog mit Knöpfen, gibt den Wert des gewählten Knopfes zurück.
export function frage({ titel, text = "", knoepfe = [{ text: "OK", wert: true, klasse: "knopf--tinte" }], html = "" }) {
  return new Promise((ok) => {
    const d = document.createElement("dialog");
    d.className = "dialog";
    d.innerHTML = `<form method="dialog" class="dialog__form">
      <h2 class="dialog__titel">${esc(titel)}</h2>
      ${text ? `<p class="dialog__text">${esc(text)}</p>` : ""}${html}
      <div class="dialog__knoepfe">${knoepfe.map((k, i) => `<button class="knopf ${k.klasse || ""}" value="${i}">${esc(k.text)}</button>`).join("")}</div>
    </form>`;
    document.body.appendChild(d);
    d.addEventListener("close", () => {
      const i = Number(d.returnValue);
      const form = d.querySelector("form");
      const daten = Object.fromEntries(new FormData(form));
      d.remove();
      ok(Number.isInteger(i) && knoepfe[i] ? { wert: knoepfe[i].wert, daten } : { wert: null, daten });
    });
    d.showModal();
  });
}

export function konfetti(farben = ["#E8432E", "#00965E", "#2B5CB8", "#F7C51E", "#F25C9A"], anzahl = 140) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas");
  c.className = "konfetti";
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  const teile = Array.from({ length: anzahl }, () => ({
    x: innerWidth * (0.2 + Math.random() * 0.6), y: innerHeight * 0.35 + Math.random() * 40,
    vx: (Math.random() - 0.5) * 900, vy: -300 - Math.random() * 700,
    w: 6 + Math.random() * 8, h: 4 + Math.random() * 10, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
    f: farben[Math.floor(Math.random() * farben.length)],
  }));
  let t0 = performance.now();
  const schritt = (t) => {
    const dt = Math.min(0.05, (t - t0) / 1000); t0 = t;
    g.clearRect(0, 0, innerWidth, innerHeight);
    let lebt = 0;
    for (const p of teile) {
      p.vy += 1300 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      if (p.y < innerHeight + 30) lebt++;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.f;
      g.globalCompositeOperation = "multiply";
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 1.3)) + 1);
      g.restore();
    }
    if (lebt) requestAnimationFrame(schritt); else c.remove();
  };
  requestAnimationFrame(schritt);
}

export function initialen(name) {
  return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((t) => t[0]).join("").toUpperCase();
}
