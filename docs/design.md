# Design-Konzept (Version 2, modern)

Version 1 („Vordruck und Kugelschreiber“) war zu altbacken. Version 2 orientiert sich an aktuellen
Finanz-Apps und übernimmt deren Stärken für ein Kassenbuch.

## Was wir von Vergleichsprodukten übernehmen

| Vorbild | Beobachtung | Umsetzung bei uns |
|---|---|---|
| Finny, Pocket Clear | Erfassen muss schneller gehen als der Einkauf selbst | Erfassung immer sichtbar (Tablet) bzw. ein Tipp entfernt (Handy), eigener Ziffernblock, Kategorie-Chips |
| Copilot | Aufgeräumte Übersicht, Kategorien als ruhige Marken | Liste nach Tagen gruppiert, Kategorie als kleine Marke |
| Spendee | Klare, ruhige Gestaltung, geteilte Kassen | Ein Buch pro Kasse, Umschalten oben links |
| sevDesk, Lexware Kassenbuch | GoBD: fortlaufende Nummer, Festschreibung | Nr. bei jeder Buchung, Schloss-Symbol und Trennlinie für Festgeschriebenes |

## Gegenstand

- **Was:** Kassenbuch für die Familie, mehrere Bücher pro Person.
- **Für wen:** Familienmitglieder, keine Buchhalter. Erfassen am Tablet und Handy, Auswertung am PC.
- **Hauptaufgabe:** Eine Barbewegung in Sekunden eintragen und sehen, was in der Kasse sein muss.

## Das prägende Element: die Treppenkurve

Bargeld ändert sich nicht stetig, sondern in Sprüngen. Der Kassenbestand des Monats wird deshalb als
**Treppenlinie** gezeigt: Jeder Tag mit Buchungen ist eine Stufe. Darüber steht in einem Satz, was
jetzt in der Kasse sein sollte, also genau die Zahl, mit der man beim Kassensturz vergleicht.
Alles andere bleibt ruhig.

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
Tablet quer / PC                                     Tablet hoch / Handy
┌──────────────────────────────┬──────────────┐      ┌───────────────────┐
│ Haushaltskasse ▾  ‹ Nov 2026 ›│ Neue Buchung │      │ Haushaltskasse ▾  │
│                               │ [Ausg.|Einn.]│      │ ‹ November 2026 › │
│ 217,85 €                      │       12,50 €│      │ 217,85 €          │
│ sollten jetzt in der Kasse …  │ [1][2][3]    │      │ ▁▃▃▂▅ Kurve       │
│ ▁▁▃▃▃▂▂▂▅▅ Treppenkurve       │ [4][5][6] …  │      │ Heute             │
│ Übertrag  Einn.  Ausg.  Ende  │ Wofür? ____  │      │  Eisdiele  −11,20 │
│ Heute               Bestand … │ (Chips)      │      │ …                 │
│  Eisdiele          −11,20 €   │ Heute|Gestern│      │                   │
│ Gestern                       │ 0 | 7 | 19 % │      │ [+ Buchung erfassen]│
│  Bargeld          +100,00 €   │ [Ausgabe ein-│      └───────────────────┘
│ ── 🔒 Festgeschrieben bis … ──│   tragen]    │      Erfassung als Blatt
└──────────────────────────────┴──────────────┘      von unten
```

- Neueste Buchungen oben, nach Tagen gruppiert, je Tag der Bestand am Tagesende.
- Mindestens 44 px hohe Bedienflächen.
- Ziffernblock nur auf Touch-Geräten; am PC tippt man direkt.
- Tippen auf eine nicht festgeschriebene Buchung öffnet sie zum Ändern.

## Grundsätze

1. Eine laute Stelle: der Bestand mit der Treppenkurve. Der Rest ist ruhig.
2. Keine Kachel-Dashboards; Monatszahlen stehen als schlichte Zeile unter der Kurve.
3. Bewegung nur als Antwort auf Handlungen (Blatt öffnet sich, neue Buchung leuchtet kurz).
4. Fehlermeldungen sagen, was zu tun ist.
