import type { Buchung } from './domain/kassenbuch.ts'

/** Beispielbuchungen eines kleinen Fotostudios für den Prototyp, bis das Backend steht. */
let nr = 0
const b = (datum: string, beleg: string, beschreibung: string, kategorie: string, mwst: 0 | 7 | 19, richtung: Buchung['richtung'], betrag: number, festgeschrieben = false): Buchung => ({
  id: crypto.randomUUID(), nr: ++nr, datum, beleg, beschreibung, kategorie, mwst, richtung, betrag, festgeschrieben,
})

export const DEMO_BUCHUNGEN: Buchung[] = [
  b('2026-10-01', 'EB-01', 'Bareinlage Wechselgeld', 'Privateinlage', 0, 'eingang', 50000, true),
  b('2026-10-14', 'Q-2026-101', 'Druckerpatronen', 'Bürobedarf', 19, 'ausgang', 2380, true),
  b('2026-10-28', 'R-2026-044', 'Fotoshooting Familie Berger', 'Erlöse 19 %', 19, 'eingang', 23800, true),
  b('2026-11-03', 'Q-2026-102', 'Briefmarken', 'Porto', 0, 'ausgang', 1700, true),
  b('2026-11-04', 'R-2026-045', 'Passbilder, 5 Kunden', 'Erlöse 19 %', 19, 'eingang', 5950, true),
  b('2026-11-05', 'Q-2026-103', 'Bewirtung Kundengespräch', 'Bewirtung', 19, 'ausgang', 4620, true),
  b('2026-11-07', 'Q-2026-104', 'Fotopapier A4', 'Bürobedarf', 19, 'ausgang', 1299),
  b('2026-11-09', 'Q-2026-105', 'Fachbuch Lichtsetzung', 'Fachliteratur', 7, 'ausgang', 3990),
  b('2026-11-10', 'EB-02', 'Bareinzahlung auf Geschäftskonto', 'Geldtransit', 0, 'ausgang', 40000),
  b('2026-11-11', 'R-2026-046', 'Bewerbungsfotos', 'Erlöse 19 %', 19, 'eingang', 8900),
]
