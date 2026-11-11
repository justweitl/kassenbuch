# Kassenbuch

Browserbasiertes Kassenbuch für geschäftliche Bareinnahmen und -ausgaben. Läuft auf PC, Tablet und Handy.
Ersetzt die bisher genutzte Desktop-Software „FGS Kassenbuch 7.5.3“ und kann deren `.Cdb`-Dateien übernehmen.

## Funktionen

- Mehrere Benutzerkonten (Familie), jede Person mit eigenen Kassenbüchern
- Kassenjournal mit fortlaufender Nummer, Beleg-Nr., MwSt (0/7/19 %) und laufendem Bestand
- Kassenbericht (Anfangsbestand + Einnahmen − Ausgaben = Kassenbestand) und Umsatzsteuer/Vorsteuer/Zahllast je Monat
- Kassenbestand kann nie negativ werden
- Buchungen bleiben änderbar, bis sie **festgeschrieben** werden; danach nur noch **Storno** (Gegenbuchung)
- Gelöschte Buchungen behalten ihre Nummer; jede Änderung steht mit altem und neuem Wert im **Protokoll**
- Import von FGS-Kassenbuch-Dateien (`.Cdb`) mit Vorschau und Hinweisen auf auffällige Altdaten

## Betrieb mit Docker

```bash
docker compose up -d
```

Danach im Browser `http://<rechner>:3000` öffnen. Beim ersten Aufruf wird das erste Benutzerkonto
angelegt; es kann weitere Konten anlegen.

- Die Datenbank liegt in `./daten/kassenbuch.sqlite`. **Diesen Ordner regelmäßig sichern.**
- Der Container läuft als Benutzer `node` (UID 1000); der Ordner `./daten` muss für ihn beschreibbar sein
  (`sudo chown 1000:1000 daten`).
- Wird die Software über das Internet erreichbar gemacht (z. B. Hetzner), gehört ein Reverse-Proxy mit HTTPS
  davor (z. B. Caddy) und `KASSENBUCH_HTTPS=1` in `compose.yaml`.

## Entwicklung

```bash
npm install
npm run server:dev   # API auf Port 3000 (startet neu bei Änderungen)
npm run dev          # Oberfläche mit Hot Reload, leitet /api an Port 3000 weiter
npm test             # Tests (Domäne, Import, API)
npm run lint
npm run build        # Typprüfung + Produktions-Build
```

Ohne Docker in Produktion: `npm run build && npm run server` (liefert die gebaute Oberfläche mit aus).

Umgebungsvariablen: `PORT` (3000), `KASSENBUCH_DB` (`./daten/kassenbuch.sqlite`), `KASSENBUCH_HTTPS` (`0`/`1`).

### Datenbankschema ändern

Schema in `server/db/schema.ts` anpassen, dann `npm run db:generate`. Die Migration wird beim nächsten
Serverstart automatisch angewendet.

## Aufbau

| Pfad | Inhalt |
|---|---|
| `src/domain/` | Geldrechnung in Cent, MwSt, Kassenbestand, Steuerübersicht (von Oberfläche und Server genutzt) |
| `src/` | Oberfläche (React) |
| `server/app.ts` | API: Einrichtung, Anmeldung, Benutzer |
| `server/routen/buecher.ts` | API: Kassenbücher, Buchungen, Festschreiben, Storno, Protokoll, Import |
| `server/db/` | Datenbankschema (Drizzle) und Migrationen |
| `server/import/` | Entschlüsselung und Import der FGS-`.Cdb`-Dateien |

## Dokumentation

- [Anforderungen aus der Altsoftware](docs/anforderungen.md)
- [Entscheidungen](docs/entscheidungen.md)
- [Design-Konzept](docs/design.md)
