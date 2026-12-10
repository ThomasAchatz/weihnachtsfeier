"""Erzeugt die Beispieldateien für Bilder- und Musikrunde (public/beispiel/).

Farben: Farbfelder ohne Beschriftung. Lieder: gemeinfreie Melodien (Jingle Bells 1857,
O Tannenbaum traditionell, Stille Nacht 1818), selbst synthetisiert.
Aufruf: python3 tools/beispiele-erzeugen.py
"""
import os, wave
import numpy as np
from PIL import Image, ImageDraw

ZIEL = os.path.join(os.path.dirname(__file__), "..", "public", "beispiel")
os.makedirs(ZIEL, exist_ok=True)

# ── Farbfelder ──
FARBEN = ["#BB2649", "#FFBE98", "#6667AB", "#FF6F61", "#0F4C81", "#A47864"]
for i, hexf in enumerate(FARBEN, 1):
    b, h = 1200, 800
    papier = Image.new("RGB", (b, h), "#EFE8DB")
    d = ImageDraw.Draw(papier)
    # Karte mit Schatten
    x0, y0, x1, y1 = 330, 70, 870, 730
    d.rectangle([x0 + 16, y0 + 16, x1 + 16, y1 + 16], fill="#1D1A17")
    d.rectangle([x0, y0, x1, y1], fill="#FBF8F2", outline="#1D1A17", width=4)
    d.rectangle([x0 + 4, y0 + 4, x1 - 4, y1 - 150], fill=hexf)
    d.line([x0, y1 - 148, x1, y1 - 148], fill="#1D1A17", width=4)
    # Platzhalter-Zeilen statt Text
    d.rectangle([x0 + 36, y1 - 110, x0 + 250, y1 - 92], fill="#1D1A17")
    d.rectangle([x0 + 36, y1 - 70, x0 + 170, y1 - 58], fill="#9A948A")
    papier.save(os.path.join(ZIEL, f"farbe-{i}.png"), optimize=True)

# ── Melodien ──
RATE = 22050
def frequenz(name):
    stufen = {"C": -9, "C#": -8, "D": -7, "D#": -6, "E": -5, "F": -4, "F#": -3, "G": -2, "G#": -1, "A": 0, "A#": 1, "B": 2}
    ton, okt = name[:-1], int(name[-1])
    return 440.0 * 2 ** ((stufen[ton] + 12 * (okt - 4)) / 12)

def note(f, dauer, laut=0.5):
    n = int(RATE * (dauer + 0.6))
    t = np.arange(n) / RATE
    huelle = np.minimum(1, t / 0.006) * np.exp(-t * 3.2)
    klang = (np.sin(2 * np.pi * f * t) + 0.45 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 4)
             + 0.18 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 7) + 0.08 * np.sin(2 * np.pi * 4.2 * f * t) * np.exp(-t * 12))
    return klang * huelle * laut

def lied(noten, schlag):
    gesamt = sum(d for _, d in noten) * schlag + 1.5
    spur = np.zeros(int(RATE * gesamt))
    pos = 0.0
    for name, d in noten:
        if name != "-":
            s = note(frequenz(name), d * schlag)
            i = int(pos * RATE)
            spur[i:i + len(s)] += s[: len(spur) - i]
        pos += d * schlag
    # einfacher Hall
    hall = spur.copy()
    for verz, stark in ((0.083, 0.28), (0.137, 0.2), (0.211, 0.14)):
        v = int(RATE * verz)
        hall[v:] += spur[:-v] * stark
    hall /= np.max(np.abs(hall)) * 1.15
    return (hall * 32767).astype(np.int16)

def speichern(name, daten):
    with wave.open(os.path.join(ZIEL, name), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(daten.tobytes())

jingle = [("E4",1),("E4",1),("E4",2),("E4",1),("E4",1),("E4",2),("E4",1),("G4",1),("C4",1.5),("D4",0.5),("E4",4),
          ("F4",1),("F4",1),("F4",1.5),("F4",0.5),("F4",1),("E4",1),("E4",1),("E4",0.5),("E4",0.5),("E4",1),("D4",1),("D4",1),("E4",1),("D4",2),("G4",2)]
tanne = [("D4",1),("G4",0.75),("G4",0.25),("G4",1.5),("A4",0.5),("B4",0.75),("B4",0.25),("B4",1.5),("B4",0.5),("A4",0.5),("B4",0.5),("C5",1.5),("F#4",0.5),("A4",1),("G4",2)]
stille = [("G4",1.5),("A4",0.5),("G4",1),("E4",3),("G4",1.5),("A4",0.5),("G4",1),("E4",3),("D5",2),("D5",1),("B4",3),("C5",2),("C5",1),("G4",3)]
speichern("lied-1.wav", lied(jingle, 0.36))
speichern("lied-2.wav", lied(tanne, 0.55))
speichern("lied-3.wav", lied(stille, 0.34))
print("fertig:", sorted(os.listdir(ZIEL)))
