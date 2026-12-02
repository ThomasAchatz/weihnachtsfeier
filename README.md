# Weihnachtsfeier

Adventskalender für die Online-Weihnachtsfeier: Die Spielleitung gibt Türchen frei, alle Gäste sehen es
nach spätestens 3 Sekunden. Was verschlossen ist, wird nicht an die Browser geschickt.

- **Gäste:** `/` · **Spielleitung:** `/admin` (Passwort)
- **Inhalt pflegen:** `src/inhalt.js` (Titel, Teams-Räume, Türchen, Fragen, Lösungen) – die Erklärung steht oben in der Datei.
  Die Datei liegt nur auf dem Server. Das Repo muss deshalb privat bleiben.
- **Technik:** Cloudflare Worker (`src/worker.js`) mit statischen Dateien (`public/`) und einem Durable Object als Speicher.
  Kein Build-Schritt, keine weiteren Dienste.

## Einrichten bei Cloudflare (einmalig)

1. Workers & Pages › Erstellen › Repository importieren › `weihnachtsfeier`, Zweig `main`.
   Build-Befehl leer lassen, Bereitstellungsbefehl `npx wrangler deploy`.
2. Im neuen Projekt: Einstellungen › Variablen und Geheimnisse › Hinzufügen, Typ **Geheimnis**,
   Name `ADMIN_PASSWORT`, Wert = langes Passwort der Spielleitung. Ohne dieses Geheimnis ist `/admin` gesperrt.
3. Optional eine eigene Adresse unter Einstellungen › Domains und Routen.

## Lokal ausprobieren

```bash
echo 'ADMIN_PASSWORT=irgendwas' > .dev.vars
```

```bash
npx wrangler dev
```

## Am Abend

- Teams: auf `/admin` Namen eintragen, auslosen, veröffentlichen. Neu auslosen (Halbzeit) ersetzt die Teams;
  die Punkte bleiben bei den Personen, der Punktestand zeigt dann zusätzlich eine Einzelwertung.
- Punkte je Runde und Team eintragen; sichtbar werden sie erst mit einer Fläche, die `{ punkte: true }` enthält.
- „Hinweis für alle“ zeigt eine Zeile ganz oben (z. B. „Pause bis 20:15 Uhr“).
- Vor dem Abend nach dem Proben „Alles zurücksetzen“.
