# Anforderungen – abgeleitet aus der Altsoftware

Grundlage: Screenshots von „FGS Finanzsoftware – Kassenbuch 7.5.3“ (Startseite, Erfassung, Ausdruck).

## Startseite (Buchungsliste)

- Kopf: Name und Anschrift des Inhabers, Name der Datenbank/des Buchs, aktuelles Datum
- Tabelle mit Spalten: **Datum, Nr., Beschreibung, Kategorie, MwSt-%, MwSt-Betrag, Eingang, Ausgang, Restbetrag** (laufender Saldo)
- Fußzeile: aktueller **Bestand**
- Aktionen: Auswertung, Suchen, Neu, Bearbeiten, Löschen, Drucken, Beenden
- Menü: Datei, Zubehör, Bücher, Extras; Schaltfläche „Buchwechsel“ → **mehrere Kassenbücher**

## Erfassung einer Buchung

Eingabezeile mit: Datum (Datumsauswahl, Vorgabe heute), Nr. (fortlaufend vorbelegt),
Beschreibung, Kategorie, MwSt-%, Eingang **oder** Ausgang.

## Ausdruck / Auswertung (A4)

- Kopf: Inhaber + Anschrift, Titel „Kassenbuch“, Zeitraum von–bis, Druckdatum
- Buchungsliste: Datum, Nr., Beschreibung, Kategorie, %, MwSt, Gesamt (Brutto); Ausgaben negativ (rot)
- Endbestand zum Stichtag
- Auswertungstabelle getrennt nach Einnahmen und Ausgaben, je Steuersatz: MwSt, Netto, Brutto
- Zeile „verbleibende Umsatzsteuer = MwSt (Einnahmen) ./. Vorsteuer (Ausgaben)“
- Differenz Einnahmen – Ausgaben im Zeitraum
- Seitenzahl „1 / 1“

## Mehrere Kunden

Laut Projektnotiz: „Verschiedene für einen Kunden“ – ein Kunde/Inhaber führt mehrere Kassenbücher
(z. B. je Filiale oder Kasse). Genaue Bedeutung noch zu klären (siehe Entscheidungen).

## Schwächen der Altsoftware, die wir nicht übernehmen

| Beobachtung | Neue Lösung |
|---|---|
| MwSt-Satz frei eingebbar, „198 %“ wurde akzeptiert | Auswahl aus gültigen Sätzen (0 / 7 / 19 %) |
| Bei 198 % wurde 141,52 € MwSt aus 213,00 € gerechnet und so in Auswertung und USt-Zahllast übernommen | Plausibilitätsprüfung, Cent-genaue Berechnung |
| Rechenfehler in der USt-Zeile: 141,52 € ./. 0,80 € = 140,73 € (richtig: 140,72 €) | Ganzzahlige Cent-Arithmetik, Tests |
| Buchungen können bearbeitet und gelöscht werden | Siehe GoBD unten |

## Rechtlicher Rahmen (GoBD) – wichtig für die Architektur

Ein Kassenbuch muss nach GoBD u. a. **unveränderbar** und **nachvollziehbar** sein:

- Buchungen dürfen nicht spurlos geändert oder gelöscht werden → Korrektur per **Storno-/Gegenbuchung**,
  jede Änderung wird protokolliert.
- Fortlaufende, lückenlose Nummerierung.
- Der Kassenbestand darf **nie negativ** werden.
- Zeitnahe (tägliche) Erfassung; Aufbewahrung 10 Jahre; Export für Betriebsprüfung (z. B. DATEV-/CSV-Export).

„Bearbeiten“ und „Löschen“ wie in der Altsoftware sollten daher nur für noch nicht
festgeschriebene Buchungen möglich sein (z. B. bis Tagesabschluss) – danach nur noch Storno.
