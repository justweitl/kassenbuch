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
- **Rechnungen** mit allen Pflichtangaben nach § 14 UStG: Entwürfe, fortlaufende Nummern, archiviertes PDF
  (DIN 5008, Logo, Akzentfarbe), Stornorechnungen, Kleinunternehmer-Option; Produkt- und
  Dienstleistungsvorlagen je Benutzer; Barzahlung wird je Steuersatz direkt ins Kassenbuch gebucht
- Verwaltung: Kassenbücher umbenennen, Firmendaten pflegen, als CSV (Excel/Steuerberater) oder vollständige
  JSON-Sicherung exportieren, löschen; Benutzer anlegen, Passwörter zurücksetzen, Admin-Rechte vergeben

## Betrieb mit Docker

Das Image wird bei jedem Push von GitHub Actions gebaut (Intel/AMD und ARM) und unter
`ghcr.io/justweitl/kassenbuch` abgelegt. Der Server baut nichts selbst, er lädt nur das fertige Image.

| Tag | Stand |
|---|---|
| `latest` | Branch `main` |
| `<branch>` | letzter Push auf diesen Branch (`/` wird zu `-`) |
| `sha-<commit>` | genau ein Commit |
| `1.2.0` | Git-Tag `v1.2.0` |

Einmalig auf dem Server (das Repo ist privat, deshalb Anmeldung an der Registry):

```bash
gh auth refresh -s read:packages
gh auth token | docker login ghcr.io -u <github-benutzer> --password-stdin
mkdir -p daten && sudo chown 1000:1000 daten
```

Starten und aktualisieren:

```bash
docker compose pull
docker compose up -d
```

Einen anderen Stand als `latest` wählt man in einer Datei `.env` neben `compose.yaml`,
z. B. `KASSENBUCH_TAG=claude-quirky-mayer-kw752b`.

Danach im Browser `http://<rechner>:4000` öffnen. Beim ersten Aufruf wird das erste Benutzerkonto
angelegt; es kann weitere Konten anlegen.

- Die Datenbank liegt in `./daten/kassenbuch.sqlite`. **Diesen Ordner regelmäßig sichern.**
- Wird die Software über das Internet erreichbar gemacht, gehört ein Reverse-Proxy mit HTTPS davor
  (z. B. Caddy) und `KASSENBUCH_HTTPS=1` in `compose.yaml`.
- Selbst bauen (`docker build .`) geht nur auf Rechnern mit AVX-fähiger CPU; die Bau-Werkzeuge brauchen das.
  Das fertige Image läuft auch ohne AVX.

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
| `server/routen/rechnungen.ts` | API: Rechnungen, Vorlagen, Absender/Gestaltung, Zahlung → Kassenbuch |
| `server/rechnung-pdf.ts` | PDF-Erzeugung der Rechnungen (pdfkit) |
| `src/domain/rechnung.ts` | Rechnungssummen je Steuersatz, Nummernformat |
| `server/db/` | Datenbankschema (Drizzle) und Migrationen |
| `server/import/` | Entschlüsselung und Import der FGS-`.Cdb`-Dateien |

## Dokumentation

- [Anforderungen aus der Altsoftware](docs/anforderungen.md)
- [Entscheidungen](docs/entscheidungen.md)
- [Design-Konzept](docs/design.md)
- [Server einrichten (Schritt für Schritt)](docs/server-einrichtung.md)
- [Umzug auf den Produktivserver (HTTPS, Versionen, Sicherung)](docs/produktion.md)
