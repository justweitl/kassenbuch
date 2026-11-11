# Entscheidungen

## Getroffen (11.11.2026)

| Thema | Entscheidung |
|---|---|
| Datenhaltung | Zentrale Datenbank auf dem Server; alle Geräte sehen dieselben Daten |
| Nutzer | Familie, eigene Benutzerkonten je Person |
| Bücher | Jede Person kann mehrere Kassenbücher führen |
| GoBD | Buchungen bleiben änderbar, bis sie **manuell festgeschrieben** werden; danach nur Storno |
| Altdaten | Import der FGS-`.Cdb`-Dateien (je Datei ein Buch) – umgesetzt in `server/import/` |
| Betrieb | Zuhause selbst gehostet; bei Freigabe nach außen auf Hetzner |
| Design | Tablet zuerst, siehe [design.md](design.md) |

## Technischer Vorschlag (noch abzustimmen)

- **Backend:** Node.js 22 mit TypeScript, kleine HTTP-API (Fastify oder Hono)
- **Datenbank:** SQLite über das eingebaute `node:sqlite` – eine Datei, einfaches Backup,
  keine native Kompilierung. Für den Familienbetrieb mehr als ausreichend; ein späterer
  Wechsel auf PostgreSQL bleibt möglich.
- **Anmeldung:** Benutzername + Passwort (Argon2/scrypt), Sitzungs-Cookie
- **Auslieferung:** ein Docker-Container (API + gebaute Oberfläche), zuhause hinter dem Router,
  auf Hetzner hinter Caddy mit automatischem HTTPS
- **Protokoll:** Jede Änderung an einer Buchung wird mit altem und neuem Wert protokolliert

## Erkenntnisse zur Altdatenbank

- `.Cdb` = SQLite, Seitengröße 1024 Byte, jede Seite mit demselben Schlüsselstrom XOR-verschlüsselt
- Tabellen: `Besitzer` (Inhaber, Anschrift, Einstellungen) und `cb2` (Buchungen:
  `DatumB` JJJJMMTT, `lfdNr`, `Beschreibung`, `Categorie`, `Categorie2`, `Tax`, `GeldIN`, `GeldOut`,
  `cdb1` = Erfassungszeitpunkt)
- Ein Kassenbuch = eine Datei („Buchwechsel“ öffnet eine andere Datei)
- Offen: Ob alle Dateien denselben Schlüssel nutzen, muss eine echte Datei zeigen.
  Der Import erkennt einen falschen Schlüssel und meldet das verständlich.
