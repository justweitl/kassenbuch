import { describe, expect, it } from 'vitest'
import { berechneRechnung, bruttoAusNetto, formatiereMenge, formatiereNummer, nettoAusBrutto, preisUmrechnen, type Position } from './rechnung.ts'

const p = (menge: number, einzelpreis: number, mwst: number): Position => ({ bezeichnung: 'x', beschreibung: '', menge, einheit: 'Stk', einzelpreis, mwst })

describe('berechneRechnung', () => {
  it('schlüsselt Netto und Steuer je Satz auf', () => {
    const r = berechneRechnung([p(2, 5000, 19), p(1.5, 6000, 19), p(1, 3990, 7)])
    expect(r.positionen).toEqual([10000, 9000, 3990])
    expect(r.jeSatz).toEqual([
      { satz: 19, netto: 19000, steuer: 3610 },
      { satz: 7, netto: 3990, steuer: 279 },
    ])
    expect(r).toMatchObject({ netto: 22990, steuer: 3889, brutto: 26879 })
  })

  it('weist als Kleinunternehmer keine Umsatzsteuer aus', () => {
    const r = berechneRechnung([p(1, 10000, 19), p(1, 5000, 7)], true)
    expect(r.jeSatz).toEqual([{ satz: 0, netto: 15000, steuer: 0 }])
    expect(r.brutto).toBe(15000)
  })

  it('rechnet Stornorechnungen mit negativen Mengen', () => {
    expect(berechneRechnung([p(-1, 1050, 19)])).toMatchObject({ netto: -1050, steuer: -200, brutto: -1250 })
  })
})

it('formatiert Rechnungsnummern und Mengen', () => {
  expect(formatiereNummer('RE-{JJJJ}-{NR}', 7, '2026-11-11')).toBe('RE-2026-0007')
  expect(formatiereNummer('{JJJJ}{MM}/{NR}', 123, '2026-03-01')).toBe('202603/0123')
  expect(formatiereMenge(1.5)).toBe('1,5')
  expect(formatiereMenge(2)).toBe('2')
})

describe('Brutto- und Nettopreise', () => {
  it('rechnet Brutto in Netto zurück, so dass Brutto exakt wieder herauskommt', () => {
    expect(nettoAusBrutto(11900, 19)).toBe(10000)
    expect(nettoAusBrutto(1000, 19)).toBe(840)
    expect(nettoAusBrutto(4269, 7)).toBe(3990)
    expect(nettoAusBrutto(5000, 0)).toBe(5000)
    expect(nettoAusBrutto(-1190, 19)).toBe(-1000)
    for (let b = 1; b < 20000; b += 13) {
      for (const s of [7, 19]) {
        const n = nettoAusBrutto(b, s)
        expect(Math.abs(bruttoAusNetto(n, s) - b)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('rechnet Netto in Brutto', () => {
    expect(bruttoAusNetto(24900, 19)).toBe(29631)
    expect(bruttoAusNetto(3990, 7)).toBe(4269)
  })
})

describe('Rechnungen mit Bruttopreisen', () => {
  it('ergibt genau die Summe der Bruttopreise und rechnet die Steuer heraus', () => {
    const r = berechneRechnung([p(1, 1500, 19), p(1, 11900, 7)], false, 'brutto')
    expect(r.brutto).toBe(13400)
    expect(r.jeSatz).toEqual([
      { satz: 19, netto: 1261, steuer: 239 },
      { satz: 7, netto: 11121, steuer: 779 },
    ])
  })

  it('rechnet Preise beim Umschalten um', () => {
    expect(preisUmrechnen(10000, 19, 'netto', 'brutto')).toBe(11900)
    expect(preisUmrechnen(11900, 19, 'brutto', 'netto')).toBe(10000)
    expect(preisUmrechnen(500, 7, 'netto', 'netto')).toBe(500)
  })
})
