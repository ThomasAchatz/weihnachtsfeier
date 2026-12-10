# Weihnachtsfeier

Eine Website für die Online-Weihnachtsfeier (Teams-Call) mit Bühne, Pixel-Dorf, Team-Bereichen, gemeinsamer Leinwand
und einem Regiepult für die Spielleitung. Alle sind live verbunden: Was die Spielleitung freischaltet, sehen alle sofort.

| Adresse | Für wen |
|---|---|
| `/` | Gäste (Name wählen, dann Bühne · Dorf · Team · Leinwand · Ich) |
| `/admin` | Regiepult der Spielleitung (Passwort) |
| `/?beamer` | Bildschirm zum Teilen im Teams-Call: zeigt nur Bühne/Dorf, ohne Anmeldung, ohne Steuerung (am Abend meist nicht nötig) |
| `/karte#<Code>` | Handy-Seite: Black-Stories-Karte fotografieren und hochladen. Jede Person hat ihren eigenen QR-Code. |

Gedacht ist: Alle sitzen zu Hause, ein Bildschirm für die Website, einer für Teams. Für den Rechner gebaut, am Handy nutzbar.

## Wichtig: Das Repository ist öffentlich

Echte Fragen, Lösungen, Black Stories, Teams-Links, Lieder und Namen gehören **nicht** in den Code, sondern nur ins
Regiepult (Reiter **Redaktion** bzw. **Gäste**). Dort werden sie im Speicher des Servers abgelegt (Durable Object),
nicht im Repo. Auch die Fotos der Black-Stories-Karten liegen nur dort. `src/vorlage.js` enthält nur Beispielinhalte
für die Probe. Nach dem Eintragen in der Redaktion einmal **Exportieren** – das ist die Sicherung (JSON-Datei, lässt
sich mit **Importieren** zurückholen).

## Ablauf des Abends im Regiepult

Reiter **Abend**: links das Programm (mit „Weiter“ zum nächsten Punkt), in der Mitte die Steuerung des gewählten
Punktes, rechts die Vorschau („So sehen es alle“), der Punktestand (intern) und „Was gerade passiert“. Was gerade live
ist, steht oben in der Kopfzeile. Gäste, die auf einem anderen Reiter sind, sehen ein Blinken bei **Bühne**.

1. **Ankommen** – *Live schalten*: Begrüßung und Umfrage-Karte im Dorf. Gäste laufen herum (Pfeiltasten/WASD,
   E = Aktion, das Steuerungsfenster erklärt es beim ersten Mal), tanzen auf der Bühne und malen auf der Leinwand.
2. **Auslosung** – *Auslosen* (bleibt geheim, nur im Pult), ggf. umsetzen, *Festlegen*, dann
   *Auslosung auf der Bühne zeigen*: Fallblatt-Tafel, danach bekommt jede Person ihr Gleis und fliegt zur Team-Hütte.
3. **Black Stories mit echten Karten** – vorher schickt jede Person bis zu 3 Karten per Handy (QR-Code auf der Bühne
   und unter **Ich**). Im Pult je Runde: *Runde vorbereiten* (Vorschlag: nächstes Team, Karte eines anderen Teams),
   *Karte auf die Bühne*. Die Person, deren Karte es ist, erzählt; das Team rät im Teams-Call.
   Uhr starten (Leertaste), Tipp gegeben (T, +30 s), *Gelöst!* (G) oder *Nicht gelöst*. Die 5 Minuten zählen ohne
   Strafzeit. Danach bewerten alle anderen die Geschichte mit 1–5 Daumen; *Bewertung schließen*.
   Punkte: gelöste Runden nach Zeit inkl. Strafzeit 4 · 3 · 2 · 1, dazu Bonus für die Karte (Schnitt ab 3,5 → +1,
   ab 4,5 → +2). Zeiten lassen sich nachträglich korrigieren. Am Ende *Ergebnis aufdecken* (mit Trommelwirbel).
   Fallen die Karten aus: oben auf *Digitale Geschichten (Ersatz)* umschalten (Geschichten aus der Redaktion).
4. **Pub Quiz 1 und 2, Bilderrunde, Musikrunde** – *Fragen öffnen*: Teams schreiben gemeinsam in ihren Antwortbogen
   (Reiter **Team**). Tippt jemand in ein Feld, ist es für die anderen gesperrt („Name tippt …“), bis er fertig ist.
   *Stifte weg* sperrt die Bögen. *Automatisch vorbewerten*, prüfen, dann mit **Weiter →** Frage für Frage auflösen
   (Frage → Lösung → Antworten der Teams mit Punkten).
   Musik: bei der Frage *▶ Spotify bei allen* (bzw. *▶ MP3*), *Stopp*. Das Lied startet bei allen gleichzeitig ab der
   eingetragenen Sekunde und endet nach der eingetragenen Dauer. Bei der Auflösung erscheint das Lied als Spotify-Player.
5. **Minispiele** (zwischendurch, Reiter **Spiele & Leinwand** oder Schnellstart links): Geschenkejagd und Eisscholle
   im Dorf. Erst „Macht euch bereit“, den Countdown startest du; Team-Bonus 3 · 2 · 1.
6. **Finale: Weltreise** – Link zur Lobby für alle. Neue Lobby? Link im Pult einfügen und *Live ändern*: bei allen
   pulsiert der Knopf auf der Bühne, bis sie ihn anklicken. Nach jeder Runde die Person antippen, die am nächsten
   dran war (+1/+2/+3 wählbar, Standard +2). Die Bühne zeigt „Runde n · Name · Team +2“, die Punkte zählen sofort.
   Falsch getippt: Runde mit ✕ löschen. Darunter weitere Punkte von Hand.
7. **Siegerehrung** – mit **Weiter →**: Platz 3, Platz 2, Sieger (Trommelwirbel, Fanfare, Konfetti),
   Auszeichnungen, Gruppenbild. Danach optional *Zeitraffer* der Leinwand.

**Teams-Räume:** *Ab in die Teams-Räume* zeigt jeder Person ein Fenster mit dem Link ihres Team-Raums,
*Alle zurück in den Hauptraum* das gleiche mit dem Hauptraum-Link.

Weitere Werkzeuge: Bühne zeigt Programmpunkt | Punktestand | Ablauf | Zeitraffer, Laufband für alle, große
Countdown-Uhr, „Alle holen nach“ (Bühne/Dorf/Team/Leinwand), Extrapunkte (Reiter **Punkte**), Leinwand sperren/leeren,
Gäste umbenennen oder abmelden. Quiz-Punkte sehen die Gäste erst mit der Auflösung.

**Tastenkürzel im Pult:** `1`–`6` Reiter · `?` Hilfe · Black Stories (Karten): `Leertaste` Uhr starten/Pause,
`T` Tipp, `G` gelöst · Quiz-Auflösung und Siegerehrung: `→` oder Leertaste weiter, `←` zurück.

## Vor dem Abend

1. **Redaktion:** eigene Fragen, Lösungen, Bilder und Lieder eintragen. Viele Fragen auf einmal: *Fragen einfügen …*
   (eine Frage pro Zeile, Antwort nach Tabulator oder `|`, danach optional weitere richtige Antworten mit Komma und
   Punkte – geht direkt aus Excel kopiert). Lieder: Spotify-Link (`https://open.spotify.com/track/…`) und/oder MP3
   (bis 10 MB), dazu Startsekunde und Dauer. Bilder bis 4 MB (werden verkleinert).
   **Teams-Links:** Hauptraum und je Team einen Raum eintragen (Teams: Besprechung öffnen → „Link zur Besprechung
   kopieren“). Speichern, dann Exportieren.
2. **Gäste:** Namen einfügen (eine Zeile pro Person). Sie stehen dann bei der Anmeldung zur Auswahl.
   Der Haken „Neue Namen dürfen sich selbst eintragen“ erlaubt zusätzlich freie Namen.
3. **Spotify:** Ohne Anmeldung spielt Spotify nur 30 Sekunden Vorschau. Wer im selben Browser bei Spotify angemeldet
   ist, hört in der Regel das ganze Lied (bitte vorher selbst ausprobieren). Für die Musikrunde reicht die Vorschau meist, wenn Startsekunde und Dauer passen.
   Manche Browser blockieren Ton, bis man einmal klickt – dann erscheint „Ton einschalten“. Ersatz: MP3 hochladen.
4. **Probe** wie unten, danach im Reiter **System & Test** *Abend zurücksetzen* (Gäste, Avatare und Leinwand bleiben)
   und die Test-Bots auf 0 stellen.

## Testen (z. B. am Morgen)

1. `/admin` öffnen, anmelden, Reiter **System & Test** → Test-Bots auf 6. Bots laufen herum, malen, stimmen ab,
   bewerten Black-Stories-Karten, beantworten Quizfragen und spielen Minispiele mit.
2. In einem privaten Fenster (und am Handy) `/` öffnen und mit einem Testnamen anmelden.
   Unter **Ich** den QR-Code mit dem Handy scannen und eine Karte hochladen.
3. Im Pult das Programm von oben nach unten durchspielen (siehe Ablauf).
4. Danach *Abend zurücksetzen* (oder *Alles löschen*, das entfernt auch Gäste und Leinwand) und Bots auf 0.

## Grenzen (Cloudflare, kostenloser Tarif)

- 100.000 Anfragen pro Tag. WebSocket-Nachrichten zählen im Verhältnis 20:1. Der Zähler im Reiter **System & Test**
  zeigt den Stand des Abends samt Schätzung. Für ein Team von 20–40 Leuten über 2,5 Stunden reicht das.
- Der Server nimmt höchstens 40 Nachrichten pro Sekunde und Verbindung an.

## Technik

- Cloudflare Worker (`src/worker.js`) mit statischen Dateien (`public/`) und einem Durable Object (`src/feier.js`,
  SQLite, WebSockets mit Ruhezustand). Kein Build-Schritt, keine weiteren Dienste. Von fremden Servern kommt nur
  der Spotify-Player (`open.spotify.com`), und auch nur, wenn ein Spotify-Link eingetragen ist.
- Gäste-Seite: `public/index.html`, `public/js/app.js` (Bühne `buehne.js`, Dorf `welt.js`, Team `team.js`,
  Leinwand `leinwand.js`, Spotify `spotify.js`), Handy-Seite für Karten `public/karte.html`. Regiepult: `public/admin.html`, `public/js/admin.js`, `public/js/admin-redaktion.js`.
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
