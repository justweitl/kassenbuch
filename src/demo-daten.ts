import type { Buchung } from './domain/kassenbuch.ts'

/** Beispielbuchungen für den Prototyp, bis das Backend steht. */
let nr = 0
const b = (datum: string, beschreibung: string, kategorie: string, mwst: 0 | 7 | 19, richtung: Buchung['richtung'], betrag: number, festgeschrieben = false): Buchung => ({
  id: crypto.randomUUID(), nr: ++nr, datum, beschreibung, kategorie, mwst, richtung, betrag, festgeschrieben,
})

export const DEMO_BUCHUNGEN: Buchung[] = [
  b('2026-10-01', 'Bargeld vom Konto abgehoben', 'Einlage', 0, 'eingang', 30000, true),
  b('2026-10-14', 'Bäckerei Krüger', 'Lebensmittel', 7, 'ausgang', 1260, true),
  b('2026-10-28', 'Tanken', 'Auto', 19, 'ausgang', 13740, true),
  b('2026-11-02', 'Wochenmarkt', 'Lebensmittel', 7, 'ausgang', 2340, true),
  b('2026-11-03', 'Flohmarkt-Verkauf Kinderkleidung', 'Verkauf', 0, 'eingang', 4500, true),
  b('2026-11-05', 'Apotheke', 'Gesundheit', 19, 'ausgang', 1895, true),
  b('2026-11-07', 'Schreibwaren für die Schule', 'Schule', 19, 'ausgang', 860),
  b('2026-11-09', 'Taschengeld Lena', 'Taschengeld', 0, 'ausgang', 1500),
  b('2026-11-10', 'Bargeld vom Konto abgehoben', 'Einlage', 0, 'eingang', 10000),
  b('2026-11-11', 'Eisdiele', 'Freizeit', 7, 'ausgang', 1120),
]
