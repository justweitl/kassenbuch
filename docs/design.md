# Design-Konzept (Version 3, geschäftlich)

Version 1 („Vordruck und Kugelschreiber“) war zu altbacken. Version 2 orientierte sich an aktuellen
Finanz-Apps, war aber zu sehr auf den Privathaushalt zugeschnitten. Version 3 behält die moderne Optik
und die schnelle Erfassung, richtet Inhalt und Aufbau aber auf **geschäftliche Bargeldbuchungen** aus.

## Was sich für den geschäftlichen Einsatz geändert hat

| Version 2 (privat) | Version 3 (geschäftlich) | Grund |
|---|---|---|
| Neueste Buchung oben, nach Tagen gruppiert | **Kassenjournal chronologisch aufsteigend**, Datum in jeder Zeile | So erwarten es Steuerberater und Betriebsprüfung; entspricht dem Ausdruck |
| Treppenkurve als Blickfang | **Kassenbericht als Rechnung:** Anfangsbestand + Einnahmen − Ausgaben = Kassenbestand | Das ist der Kassenbericht im kaufmännischen Sinn; die Kurve wandert in die Auswertung |
| „Sollten jetzt in der Kasse sein“ | „Kassenbestand 11.11.“ | Fachbegriff, Grundlage für den Kassensturz |
| Keine Steuerangaben | **Umsatzsteuer − Vorsteuer = Zahllast** des Monats | Wie in der Auswertung der Altsoftware |
| Kein Beleg | **Beleg-Nr.** bei jeder Buchung | GoBD: Keine Buchung ohne Beleg |
| Nur Brutto | Netto- und Steueranteil werden beim Erfassen angezeigt | Kontrolle gegen den Beleg |
| „Wofür?“ | „Buchungstext“ | Fachbegriff |
| Private Kategorien | Geschäftliche Kategorien (Erlöse 19 %, Bürobedarf, Porto, Bewirtung, Geldtransit, Privateinlage …) | Später zuordenbar zu DATEV-Konten (SKR03/SKR04) |
| Eine Betragsspalte | Am großen Bildschirm **getrennte Spalten Einnahme / Ausgabe**, am Tablet eine Spalte mit Vorzeichen | Klassische Kassenbuch-Darstellung, wo der Platz reicht |

## Was wir von Vergleichsprodukten übernehmen

| Vorbild | Beobachtung | Umsetzung bei uns |
|---|---|---|
| Finny, Pocket Clear | Erfassen muss schneller gehen als der Einkauf selbst | Erfassung immer sichtbar (Tablet) bzw. ein Tipp entfernt (Handy), eigener Ziffernblock, Kategorie-Chips |
| Copilot | Aufgeräumte Übersicht, ruhige Typografie | Viel Weißraum, Kategorie als Unterzeile |
| Spendee | Mehrere Konten, schnell umschaltbar | Mehrere Kassen pro Person, Umschalten oben links |
| sevDesk, Lexware Kassenbuch | GoBD: fortlaufende Nummer, Festschreibung | Nr. bei jeder Buchung, Schloss-Symbol und Trennlinie für Festgeschriebenes |

## Gegenstand

- **Was:** Kassenbuch für geschäftliche Bareinnahmen und -ausgaben; mehrere Kassen pro Person
  (z. B. Hauptkasse, Ladenkasse). Genutzt von Familienmitgliedern mit eigenem Gewerbe.
- **Für wen:** Selbstständige ohne Buchhaltungsausbildung; Ergebnis geht an Steuerberater/Finanzamt.
- **Hauptaufgabe:** Einen Beleg in Sekunden erfassen und jederzeit den Kassenbestand für den Kassensturz kennen.

## Das prägende Element: der Kassenbericht als Rechnung

Oben steht der Monat als Gleichung: **Anfangsbestand + Einnahmen − Ausgaben = Kassenbestand**. Der
Kassenbestand ist die eine große Zahl; die Rechenzeichen machen nachvollziehbar, wie sie entsteht.
Darunter dieselbe Logik für die Steuer: **Umsatzsteuer − Vorsteuer = Zahllast**. Alles andere bleibt ruhig.

## Farben

| Name | Hex | Rolle |
|---|---|---|
| Grund | `#F2F4F3` | Seitenhintergrund, kühles Neutral |
| Fläche | `#FFFFFF` | Listen, Erfassung |
| Text | `#17201E` | Schrift |
| Leise | `#5F6B68` | Nebeninformationen (5,0:1 auf Grund) |
| Petrol | `#0A7C72` | Hauptaktion, Bestandslinie, Auswahl |
| Plus | `#1A7F4E` | Einnahmen, immer mit „+“ |
| Rot | `#C2413A` | Fehler, Löschen |

Ausgaben stehen in normaler Schriftfarbe mit „−“, Einnahmen grün mit „+“. Das Vorzeichen trägt die
Bedeutung, die Farbe unterstützt nur (auch bei Rot-Grün-Schwäche lesbar).

## Schrift

- **Bricolage Grotesque** für Beträge und Überschriften: eigenständig, mit Charakter in großen Größen.
- **Manrope** für Bedienelemente und Fließtext, mit Tabellenziffern.

Beide selbst gehostet, keine externen Requests.

## Layout

```
Tablet quer / PC                                           Handy
┌────────────────────────────────────────┬────────────┐    ┌──────────────────┐
│ Studio Nordlicht                        │Neue Buchung│    │ Hauptkasse ▾     │
│ Hauptkasse ▾   ‹ Nov 2026 ›  [Drucken]  │[Ausg.|Einn]│    │ ‹ November 2026 ›│
│                [Festschreiben]          │    12,50 € │    │ Kassenbestand    │
│ Anfangsb. + Einn. − Ausg. = 346,61 €    │ Netto … USt│    │ 346,61 €         │
│ Umsatzsteuer − Vorsteuer = Zahllast     │ [Ziffern]  │    │ Anf. Einn. Ausg. │
│ ┌──────────────────────────────────────┐│ Text  Beleg│    │ ┌──────────────┐ │
│ │Datum Nr/Beleg Text MwSt Betrag Bestand││ Kategorie  │    │ │03.11 Text −17│ │
│ │Übertrag aus Vormonat          714,20 ││ Datum MwSt │    │ │Nr.4 Q-102 697│ │
│ │03.11. 4 Q-102 Briefmarken  0% −17,00 ││[Ausgabe    │    │ └──────────────┘ │
│ │──── 🔒 Festgeschrieben bis 05.11. ───││ eintragen] │    │ [+ Buchung …]    │
└────────────────────────────────────────┴────────────┘    └──────────────────┘
```

- Text linksbündig, Beträge rechtsbündig mit Tabellenziffern.
- Mindestens 44 px hohe Bedienflächen.
- Ziffernblock nur auf Touch-Geräten; am PC tippt man direkt.
- Tippen auf eine nicht festgeschriebene Buchung öffnet sie zum Ändern.

## Grundsätze

1. Eine laute Stelle: der Kassenbestand am Ende der Rechnung. Der Rest ist ruhig.
2. Keine Kachel-Dashboards; Zahlen stehen als Rechnung, nicht als Kacheln.
3. Bewegung nur als Antwort auf Handlungen (Blatt öffnet sich, neue Buchung leuchtet kurz).
4. Fehlermeldungen sagen, was zu tun ist.
