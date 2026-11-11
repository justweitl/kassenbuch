# Entscheidungen

## Getroffen (11.11.2026)

| Thema | Entscheidung |
|---|---|
| Datenhaltung | Zentrale Datenbank auf dem Server; alle Geräte sehen dieselben Daten |
| Nutzer | Familie, eigene Benutzerkonten je Person |
| Bücher | Jede Person kann mehrere Kassenbücher führen |
| GoBD | Buchungen bleiben änderbar, bis sie **manuell festgeschrieben** werden; danach nur Storno |
| Altdaten | Import der FGS-`.Cdb`-Dateien (je Datei ein Buch), über die Oberfläche |
| Zweck | **Geschäftliche** Bareinnahmen und -ausgaben (nicht Privathaushalt) |
| Betrieb | Zuhause selbst gehostet; bei Freigabe nach außen auf Hetzner |
| Design | Tablet zuerst, siehe [design.md](design.md) |

## Technik (umgesetzt)

| Bereich | Wahl | Begründung |
|---|---|---|
| Server | Node.js 22 + TypeScript, **Hono** | Klein, schnell, läuft ohne Build-Schritt (Node entfernt Typen selbst) |
| Datenbank | **SQLite** (better-sqlite3) | Eine Datei, einfaches Backup, für den Familienbetrieb mehr als ausreichend |
| Datenbankzugriff | **Drizzle ORM** + Migrationen | Unterstützt auch PostgreSQL; Abfragen bleiben beim Wechsel weitgehend gleich |
| Anmeldung | scrypt-Passworthash, Sitzungs-Cookie (httpOnly, SameSite=Lax), Bremse gegen Passwort-Raten | Keine externen Dienste nötig |
| Betrieb | Docker-Image + `compose.yaml` | Zuhause wie auf Hetzner gleich |

### Wechsel auf PostgreSQL (falls es größer wird)

1. Schema in `server/db/schema.ts` von `sqliteTable` auf `pgTable` umstellen (gleiche Tabellen und Spalten).
2. Treiber in `server/db/index.ts` tauschen (`drizzle-orm/node-postgres`), Migrationen neu erzeugen.
3. Daten einmalig mit einem Exportskript übertragen.

Die Abfragen in den Routen nutzen nur Drizzle-Funktionen und bleiben weitgehend unverändert. Die
Transaktionen sind derzeit synchron (better-sqlite3) und müssten auf `await` umgestellt werden.

## GoBD-Regeln im Server

- Fortlaufende Nummer je Kassenbuch, wird nie neu vergeben (auch nicht nach Löschen).
- Löschen ist nur vor der Festschreibung möglich und wird als „gelöscht“ markiert, nicht entfernt.
- **Festschreiben** sperrt alle Buchungen bis zum Stichtag. Neue Buchungen dürfen nicht vor dem Stichtag
  liegen; am Stichtag selbst darf weiter gebucht werden.
- Festgeschriebene Buchungen werden per **Storno** korrigiert: Gegenbuchung mit heutigem Datum.
- Keine Buchungen in der Zukunft; Kassenbestand nie negativ.
- Jede Änderung steht im Protokoll (wer, wann, vorher, nachher).
- Importierte Altdaten werden unverändert übernommen und sofort festgeschrieben.

## Erkenntnisse zur Altdatenbank

- `.Cdb` = SQLite, Seitengröße 1024 Byte, jede Seite mit demselben Schlüsselstrom XOR-verschlüsselt
- Tabellen: `Besitzer` (Inhaber, Anschrift, Einstellungen) und `cb2` (Buchungen:
  `DatumB` JJJJMMTT, `lfdNr`, `Beschreibung`, `Categorie`, `Categorie2`, `Tax`, `GeldIN`, `GeldOut`,
  `cdb1` = Erfassungszeitpunkt)
- Ein Kassenbuch = eine Datei („Buchwechsel“ öffnet eine andere Datei)
- Offen: Ob alle Dateien denselben Schlüssel nutzen, muss eine echte Datei zeigen.
  Der Import erkennt einen falschen Schlüssel und meldet das verständlich.
