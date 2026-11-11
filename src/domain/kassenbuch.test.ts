import { describe, expect, it } from 'vitest'
import { ersterNegativerTag, monatsseite, naechsteNr, type Buchung } from './kassenbuch.ts'

let n = 0
const b = (datum: string, richtung: Buchung['richtung'], betrag: number): Buchung => ({
  id: String(++n), nr: n, datum, richtung, betrag, beschreibung: '', kategorie: '', mwst: 19, festgeschrieben: false,
})

const buchungen = [b('2026-10-30', 'eingang', 10000), b('2026-11-02', 'ausgang', 2500), b('2026-11-05', 'eingang', 1000)]

describe('monatsseite', () => {
  it('trägt den Vormonat als Übertrag vor und rechnet den Bestand fort', () => {
    const s = monatsseite(buchungen, '2026-11')
    expect(s.uebertrag).toBe(10000)
    expect(s.zeilen.map((z) => z.bestand)).toEqual([7500, 8500])
    expect(s).toMatchObject({ eingaenge: 1000, ausgaenge: 2500, endbestand: 8500 })
    expect(s.zeilen[0].mwstBetrag).toBe(399)
  })
})

describe('ersterNegativerTag', () => {
  it('findet den Tag, an dem die Kasse ins Minus ginge', () => {
    expect(ersterNegativerTag(buchungen)).toBeNull()
    expect(ersterNegativerTag([...buchungen, b('2026-10-15', 'ausgang', 1)])).toBe('2026-10-15')
  })
})

it('vergibt die nächste laufende Nummer', () => {
  expect(naechsteNr([])).toBe(1)
  expect(naechsteNr(buchungen)).toBe(Math.max(...buchungen.map((x) => x.nr)) + 1)
})
