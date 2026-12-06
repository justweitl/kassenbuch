import { describe, expect, it } from 'vitest'
import { ersterNegativerTag, haeufigeBuchungstexte, monatsseite, naechsteNr, steuerUebersicht, verursachtMinus, type Buchung } from './kassenbuch.ts'

let n = 0
const b = (datum: string, richtung: Buchung['richtung'], betrag: number): Buchung => ({
  id: String(++n), nr: n, beleg: '', datum, richtung, betrag, beschreibung: '', kategorie: '', mwst: 19, festgeschrieben: false,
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

describe('steuerUebersicht', () => {
  it('rechnet Umsatzsteuer, Vorsteuer und Zahllast wie der Ausdruck der Altsoftware', () => {
    const s = monatsseite([b('2026-11-11', 'eingang', 21300), b('2026-11-11', 'ausgang', 500)], '2026-11')
    const u = steuerUebersicht(s.zeilen)
    expect(u.einnahmen).toEqual([{ satz: 19, netto: 17899, mwst: 3401, brutto: 21300 }])
    expect(u.ausgaben).toEqual([{ satz: 19, netto: 420, mwst: 80, brutto: 500 }])
    expect(u.zahllast).toBe(3321)
  })
})

it('Storno einer Ausgabe mindert die Vorsteuer statt Umsatzsteuer zu erzeugen', () => {
  const ausgabe = b('2026-11-02', 'ausgang', 2380)
  const storno = { ...b('2026-11-03', 'eingang', 2380), stornoVon: ausgabe.id }
  const s = monatsseite([b('2026-11-01', 'eingang', 10000), ausgabe, storno], '2026-11')
  const u = steuerUebersicht(s.zeilen)
  expect(u.vorsteuer).toBe(0)
  expect(u.umsatzsteuer).toBe(1597)
})

describe('verursachtMinus', () => {
  const basis = [b('2026-11-01', 'eingang', 1000)]

  it('lehnt Ausgaben ab, die ins Minus führen', () => {
    expect(verursachtMinus(basis, [...basis, b('2026-11-02', 'ausgang', 1500)])).toBe('2026-11-02')
    expect(verursachtMinus(basis, [...basis, b('2026-11-02', 'ausgang', 500)])).toBeNull()
  })

  it('erkennt rückdatierte Ausgaben, die spätere Bestände ins Minus drücken', () => {
    const mit = [...basis, b('2026-11-05', 'ausgang', 800)]
    expect(verursachtMinus(mit, [...mit, b('2026-11-03', 'ausgang', 300)])).toBe('2026-11-05')
  })

  it('erlaubt bei bestehendem Minus (Altdaten) Buchungen, die es nicht vergrößern', () => {
    const altdaten = [...basis, b('2026-11-02', 'ausgang', 1500)]
    expect(verursachtMinus(altdaten, [...altdaten, b('2026-11-03', 'eingang', 100)])).toBeNull()
    expect(verursachtMinus(altdaten, [...altdaten, b('2026-11-03', 'ausgang', 100)])).toBe('2026-11-03')
  })

  it('erkennt das Löschen einer Einnahme, von der spätere Ausgaben abhängen', () => {
    const e = b('2026-11-01', 'eingang', 1000)
    const a = b('2026-11-02', 'ausgang', 500)
    expect(verursachtMinus([e, a], [a])).toBe('2026-11-02')
  })
})

describe('haeufigeBuchungstexte', () => {
  const mit = (datum: string, beschreibung: string, kategorie: string, ueber: Partial<Buchung> = {}): Buchung => ({ ...b(datum, 'ausgang', 100), beschreibung, kategorie, ...ueber })

  it('liefert die häufigsten Texte mit den Angaben der letzten Buchung', () => {
    const v = haeufigeBuchungstexte([
      mit('2026-11-01', 'Porto', 'Porto', { mwst: 0 }),
      mit('2026-11-02', 'Bürobedarf', 'Büro'),
      mit('2026-11-03', 'porto ', 'Versand', { mwst: 0 }),
      mit('2026-11-04', 'Tageseinnahme', 'Erlöse 19 %', { richtung: 'eingang' }),
      mit('2026-11-05', 'Tageseinnahme', 'Erlöse 19 %', { richtung: 'eingang' }),
      mit('2026-11-06', 'Tageseinnahme', 'Erlöse 19 %', { richtung: 'eingang' }),
    ])
    expect(v).toEqual([
      { beschreibung: 'Tageseinnahme', kategorie: 'Erlöse 19 %', mwst: 19, richtung: 'eingang' },
      { beschreibung: 'porto', kategorie: 'Versand', mwst: 0, richtung: 'ausgang' },
      { beschreibung: 'Bürobedarf', kategorie: 'Büro', mwst: 19, richtung: 'ausgang' },
    ])
  })

  it('zählt Stornos nicht und begrenzt auf sechs', () => {
    const viele = Array.from({ length: 8 }, (_, i) => mit(`2026-11-0${i + 1}`, `Text ${i}`, ''))
    expect(haeufigeBuchungstexte([...viele, mit('2026-11-09', 'Storno Nr. 1: Text 0', '', { stornoVon: '1' })])).toHaveLength(6)
    expect(haeufigeBuchungstexte([mit('2026-11-09', 'Storno Nr. 1: X', '', { stornoVon: '1' })])).toEqual([])
  })
})
