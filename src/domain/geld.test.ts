import { describe, expect, it } from 'vitest'
import { formatiereEuro, istMwstSatz, parseEuro, zerlegeBrutto } from './geld.ts'

describe('zerlegeBrutto', () => {
  it('rechnet 19 % aus 5,00 € heraus (Beispiel aus der Altsoftware)', () => {
    expect(zerlegeBrutto(500, 19)).toEqual({ netto: 420, mwst: 80 })
  })

  it('rechnet 19 % aus 213,00 € heraus', () => {
    expect(zerlegeBrutto(21300, 19)).toEqual({ netto: 17899, mwst: 3401 })
  })

  it('Netto + MwSt ergibt immer exakt Brutto', () => {
    for (let brutto = 1; brutto < 5000; brutto += 7) {
      for (const satz of [0, 7, 19] as const) {
        const { netto, mwst } = zerlegeBrutto(brutto, satz)
        expect(netto + mwst).toBe(brutto)
      }
    }
  })
})

describe('istMwstSatz', () => {
  it('lehnt Tippfehler wie 198 % ab', () => {
    expect(istMwstSatz(198)).toBe(false)
    expect(istMwstSatz(19)).toBe(true)
  })
})

describe('parseEuro / formatiereEuro', () => {
  it.each([
    ['5', 500],
    ['5,5', 550],
    ['213,00', 21300],
    ['1.234,56 €', 123456],
  ])('liest %s als %i Cent', (eingabe, cent) => {
    expect(parseEuro(eingabe)).toBe(cent)
  })

  it.each(['', 'abc', '5,555', '-5', '1.23,00'])('lehnt "%s" ab', (eingabe) => {
    expect(parseEuro(eingabe)).toBeNull()
  })

  it('formatiert deutsch', () => {
    expect(formatiereEuro(123456)).toBe('1.234,56 €')
  })
})
