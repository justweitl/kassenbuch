# Offene Entscheidungen

| # | Frage | Optionen | Empfehlung |
|---|---|---|---|
| 1 | Wo liegen die Daten? | a) nur im Browser (IndexedDB, offline, keine Server-Kosten) · b) eigener Server mit Datenbank (geräteübergreifend, Backup zentral) · c) beides: offline-fähig mit Synchronisation | b) – Tablet und PC sollen dieselben Daten sehen; c) als spätere Ausbaustufe |
| 2 | Wer nutzt die Software? | nur ich · mehrere Kunden mit eigenem Login · Berater sieht Bücher mehrerer Kunden | klären |
| 3 | Was heißt „Verschiedene für einen Kunden“? | mehrere Kassenbücher je Kunde · mehrere Kategorien-Sets · mehrere Benutzer je Kunde | klären |
| 4 | GoBD-Strenge | wie Altsoftware (frei bearbeiten/löschen) · Festschreibung + Storno | Festschreibung + Storno |
| 5 | Datenübernahme aus der Altsoftware (`datenbank.Cdb`) | ja / nein / nur Anfangsbestand | klären – Dateiformat müsste untersucht werden |
| 6 | Hosting | eigener Server/VPS · Cloud-Anbieter (EU) · lokal im Netzwerk | klären |
| 7 | Ausdruck | Browser-Druck (CSS) · PDF-Erzeugung | PDF, damit das Layout auf allen Geräten gleich ist |

## Bereits entschieden

- Frontend: Vite + React + TypeScript (funktioniert für alle Optionen bei Frage 1)
- Beträge intern in ganzen Cent
- MwSt-Sätze als Auswahl, keine Freitexteingabe
