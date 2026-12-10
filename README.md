# Weihnachtsfeier

Eine Website für die Online-Weihnachtsfeier (Teams-Call) mit Bühne, Pixel-Dorf, Team-Bereichen, gemeinsamer Leinwand
und einem Regiepult für die Spielleitung. Alle sind live verbunden: Was die Spielleitung freischaltet, sehen alle sofort.

| Adresse | Für wen |
|---|---|
| `/` | Gäste (Name wählen, dann Bühne · Dorf · Team · Leinwand · Ich) |
| `/admin` | Regiepult der Spielleitung (Passwort) |
| `/?beamer` | Bildschirm zum Teilen im Teams-Call: zeigt nur Bühne/Dorf, ohne Anmeldung, ohne Steuerung |

## Wichtig: Das Repository ist öffentlich

Echte Fragen, Lösungen, Black Stories, Teams-Links und Namen gehören **nicht** in den Code, sondern nur ins Regiepult
(Reiter **Redaktion** bzw. **Gäste**). Dort werden sie im Speicher des Servers abgelegt (Durable Object), nicht im Repo.
`src/vorlage.js` enthält nur Beispielinhalte für die Probe. Nach dem Eintragen in der Redaktion einmal **Exportieren** –
das ist die Sicherung (JSON-Datei, lässt sich mit **Importieren** zurückholen).

## Ablauf des Abends im Regiepult

Reiter **Abend**: links das Programm, in der Mitte die Steuerung des gewählten Punktes, rechts die Beamer-Vorschau,
der Punktestand (intern) und „Was gerade passiert“.

1. **Ankommen** – *Live schalten*: alle sehen Begrüßung und Umfrage. Gäste laufen im Dorf herum und malen auf der Leinwand.
2. **Black Stories** – Karte aufdecken (K), Fragen mit Stempel beantworten (J = Ja, N = Nein, E = Egal), Tipp (T),
   Meldungen „Ich hab’s!“ erscheinen in Reihenfolge → *Hat’s gelöst* → Lösung (L) → nächste Geschichte.
3. **Auslosung** – *Auslosen* (bleibt geheim, nur im Pult), ggf. umsetzen, *Festlegen*, dann
   *Auslosung auf der Bühne zeigen*: Fallblatt-Tafel, danach bekommt jede Person ihr Gleis und fliegt zur Team-Hütte.
4. **Pub Quiz 1 und 2, Bilderrunde, Musikrunde** – *Fragen öffnen*: Teams schreiben gemeinsam in ihren Antwortbogen
   (Reiter **Team**, dort auch der Teams-Raum-Link). *Stifte weg* sperrt die Bögen. *Automatisch vorbewerten*, prüfen,
   dann mit **Weiter →** Frage für Frage auflösen (Frage → Lösung → Antworten der Teams mit Punkten).
   Musik: bei der Frage ▶ *Bei allen abspielen*. Am Ende *Punktestand auf die Bühne*.
5. **Minispiele** (zwischendurch, Reiter **Spiele & Leinwand** oder Schnellstart links): Geschenkejagd und Eisscholle
   im Dorf, mit Team-Bonus 3 · 2 · 1.
6. **Finale: Weltreise** – Links zu CityGuesser / skribbl.io; Punkte je Team von Hand eintragen.
7. **Siegerehrung** – mit **Weiter →**: Platz 3, Platz 2, Sieger (Fanfare, Konfetti), Auszeichnungen, Gruppenbild.
   Danach optional *Zeitraffer* der Leinwand.

Weitere Werkzeuge: Laufband für alle, Countdown, „Alle holen nach“ (Bühne/Dorf/Team/Leinwand), Extrapunkte (Reiter
**Punkte**), Leinwand sperren/leeren, Gäste umbenennen oder abmelden.

**Tastenkürzel im Pult:** `1`–`6` Reiter · `?` Hilfe · Black Stories: `K` `J` `N` `E` `T` `L` `B`, `+`/`−` ·
Quiz-Auflösung und Siegerehrung: `→` oder Leertaste weiter, `←` zurück.

## Vor dem Abend

1. **Redaktion:** eigene Fragen, Lösungen, Black Stories, Bilder und Lieder eintragen (Medien bis 1,9 MB je Datei,
   große Bilder werden automatisch verkleinert). Pro Team den **Teams-Raum-Link** eintragen
   (Teams: Besprechung öffnen → „Link zur Besprechung kopieren“). Speichern, dann Exportieren.
2. **Gäste:** Namen einfügen (eine Zeile pro Person). Sie stehen dann bei der Anmeldung zur Auswahl.
   Der Haken „Neue Namen dürfen sich selbst eintragen“ erlaubt zusätzlich freie Namen.
3. **Probe** wie unten, danach im Reiter **System & Test** *Abend zurücksetzen* (Gäste, Avatare und Leinwand bleiben)
   und die Test-Bots auf 0 stellen.

## Testen (z. B. am Morgen)

1. `/admin` öffnen, anmelden, Reiter **System & Test** → Test-Bots auf 6. Bots laufen herum, malen, stimmen ab,
   melden sich bei Black Stories, beantworten Quizfragen und spielen Minispiele mit.
2. In einem privaten Fenster (und am Handy) `/` öffnen und mit einem Testnamen anmelden.
3. In einem dritten Fenster `/?beamer` öffnen – so sieht es aus, wenn du den Bildschirm in Teams teilst.
4. Im Pult das Programm von oben nach unten durchspielen (siehe Ablauf).
5. Danach *Abend zurücksetzen* (oder *Alles löschen*, das entfernt auch Gäste und Leinwand) und Bots auf 0.

## Grenzen (Cloudflare, kostenloser Tarif)

- 100.000 Anfragen pro Tag. WebSocket-Nachrichten zählen im Verhältnis 20:1. Der Zähler im Reiter **System & Test**
  zeigt den Stand des Abends samt Schätzung. Für ein Team von 20–40 Leuten über 2,5 Stunden reicht das.
- Der Server nimmt höchstens 40 Nachrichten pro Sekunde und Verbindung an.

## Technik

- Cloudflare Worker (`src/worker.js`) mit statischen Dateien (`public/`) und einem Durable Object (`src/feier.js`,
  SQLite, WebSockets mit Ruhezustand). Kein Build-Schritt, keine weiteren Dienste, nichts von fremden Servern.
- Gäste-Seite: `public/index.html`, `public/js/app.js` (Bühne `buehne.js`, Dorf `welt.js`, Team `team.js`,
  Leinwand `leinwand.js`). Regiepult: `public/admin.html`, `public/js/admin.js`, `public/js/admin-redaktion.js`.
- Schriften: Bricolage Grotesque und Departure Mono (SIL Open Font License, Lizenzen in `public/schriften/`).
- Beispielbilder und -lieder (selbst erzeugt, gemeinfreie Melodien): `python3 tools/beispiele-erzeugen.py`.

## Einrichten bei Cloudflare (einmalig)

1. Workers & Pages › Erstellen › Repository importieren › `weihnachtsfeier`, Zweig `main`.
   Build-Befehl leer lassen, Bereitstellungsbefehl `npx wrangler deploy`.
2. Im Projekt: Einstellungen › Variablen und Geheimnisse › Hinzufügen, Typ **Geheimnis**,
   Name `ADMIN_PASSWORT`, Wert = langes Passwort der Spielleitung. Ohne dieses Geheimnis ist `/admin` gesperrt.
3. Optional eine eigene Adresse unter Einstellungen › Domains und Routen.

**Wenn ein Push auf `main` nicht ausgeliefert wird** (unter Bereitstellungen erscheint keine neue Version):
Einstellungen › Builds prüfen. Steht dort „Dieses Projekt wurde von Ihrem Git-Konto getrennt“, hat die
GitHub-App „Cloudflare Workers and Pages“ keinen Zugriff mehr auf dieses Repo. Über „Verwalten“ bei GitHub
`weihnachtsfeier` wieder zu den freigegebenen Repositories hinzufügen. Verpasste Pushes holt Cloudflare
nicht nach – erst der nächste Push auf `main` startet einen Build.

## Lokal ausprobieren

```bash
echo 'ADMIN_PASSWORT=irgendwas' > .dev.vars
```

```bash
npx wrangler dev
```
