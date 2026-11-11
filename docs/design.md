# Design-Konzept

## Gegenstand

- **Was:** Kassenbuch für die Familie. Jede Person führt ein oder mehrere Bücher (z. B. Haushaltskasse, Verein, Nebengewerbe).
- **Für wen:** Familienmitglieder, keine Buchhalter. Erfassen meist am Tablet, Auswertung und Druck am PC.
- **Hauptaufgabe:** Eine Barbewegung in Sekunden eintragen und sofort sehen, was in der Kasse sein muss.

## Idee: Vordruck und Kugelschreiber

Ein klassisches Kassenbuch ist ein **gedruckter Vordruck**: blassgrünes Papier, grün gedruckte
Linien und Spaltenköpfe. Eingetragen wird von Hand, **in blauer Tinte**; Ausgaben werden rot markiert.

Diese Trennung tragen wir in die Oberfläche: Alles, was die Software vorgibt (Spaltenköpfe, Linien,
Bedienelemente), ist **Druckgrün**. Alles, was jemand eingetragen hat, ist **Tintenblau**. Ausgaben
erscheinen **rot**. Man sieht damit auf einen Blick, was Daten und was Formular ist.

Das Erfassen geschieht in der **nächsten freien Zeile** des Buchs, wie auf Papier und wie in der
Altsoftware. Kein Dialog, kein Seitenwechsel.

Jede Monatsseite beginnt mit dem **Übertrag** aus dem Vormonat und endet mit dem **Endbestand**, doppelt
unterstrichen wie ein Abschluss im Rechnungswesen. Festgeschriebene Zeilen schließt eine doppelte Linie
mit Datum ab: Darüber ist nichts mehr änderbar.

## Farben

| Name | Hex | Rolle |
|---|---|---|
| Vordruckpapier | `#EDF2EC` | Seitenhintergrund |
| Zeilenpapier | `#F8FAF6` | Ledger-Fläche |
| Druckgrün | `#2D5A4A` | Spaltenköpfe, Linien, Bedienelemente |
| Linie | `#C5D5C9` | Zeilenlinien |
| Tintenblau | `#1D3F8F` | Eingetragene Daten, Fokus |
| Korrekturrot | `#B3261E` | Ausgaben, Fehler |

## Schrift

**Barlow** (eine Familie, zwei Breiten), selbst gehostet, keine externen Requests.

- *Barlow Semi Condensed* für das Ledger: schmal genug für neun Spalten auf einem Tablet im Hochformat, mit
  Tabellenziffern, damit Beträge sauber untereinander stehen.
- *Barlow* für Bedienelemente und Fließtext.

Barlow ist an der Beschriftung von Straßenschildern und technischen Vordrucken orientiert und passt
zum Formular-Charakter.

Größen (Tablet): 15 / 17 / 20 / 28 px. Ziffern immer `tabular-nums`, Beträge rechtsbündig.

## Layout (Tablet quer, 1180 × 820)

```
┌────────────────────────────────────────────────────────────────────┐
│ Kassenbuch  [Haushaltskasse ▾]      ‹ November 2026 ›     Bestand 208,00 € │
├────────────────────────────────────────────────────────────────────┤
│ Datum  Nr  Beschreibung        Kategorie  MwSt  Eingang  Ausgang  Bestand │
│        Übertrag aus Oktober                                     150,00 │
│ 03.11   1  Wochenmarkt         Lebensm.   7 %             23,40   126,60 │
│ …                                                                     │
│ ═══════════════ festgeschrieben bis 05.11.2026 ════════════════════ │
│ …                                                                     │
│ [12.11] 9  [Beschreibung…]    [Kat. ▾]  [19▾] [Ausgabe|Einnahme] [0,00] [Eintragen] │
├────────────────────────────────────────────────────────────────────┤
│ Summe November              Eingang 300,00   Ausgang 92,00   Endbestand 208,00 │
│ [Suchen] [Auswertung] [Drucken]                     [Bis heute festschreiben] │
└────────────────────────────────────────────────────────────────────┘
```

- Text linksbündig, Beträge rechtsbündig.
- Mindestens 44 px hohe Bedienflächen.
- Hochformat und Handy: Die Zeile bricht in zwei Ebenen um (Beschreibung oben, Beträge unten); die Spalten MwSt und Bestand rücken in die zweite Zeile.

## Grundsätze

1. Die Farbe trägt Bedeutung: Grün ist Formular, Blau sind Daten, Rot sind Ausgaben.
2. Der Bestand ist eine Spalte des Buchs, keine Kennzahl-Kachel.
3. Keine Animation außer der neu eingetragenen Zeile, die kurz die Tintenfarbe hervorhebt.
4. Fehlermeldungen sagen, was zu tun ist („Die Kasse würde am 04.11. ins Minus gehen. Betrag prüfen.“).

## Geprüft und geändert

- Erster Entwurf zeigte den Bestand groß im Kopf mit kleinem Label. Das ist das übliche Dashboard-Muster;
  stattdessen steht der Bestand dort, wo er in einem Kassenbuch steht: als Spalte und als doppelt
  unterstrichener Endbestand. Im Kopf nur klein zur Orientierung.
- Linien und Tabellenraster wären ohne Begründung ein Zeitungs-Klischee; hier sind sie das Formular selbst.
