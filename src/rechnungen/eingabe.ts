import { formatiereEuro, parseEuro } from '../domain/geld.ts'
import { preisUmrechnen, type PreisBasis } from '../domain/rechnung.ts'

/** Euro-Eingabe inkl. negativer Beträge (z. B. Rabatt): "-10,50" → -1050 */
export function parseEuroMitVorzeichen(eingabe: string): number | null {
  const t = eingabe.trim()
  const negativ = t.startsWith('-') || t.startsWith('−')
  const wert = parseEuro(negativ ? t.slice(1) : t)
  return wert === null ? null : negativ ? -wert : wert
}

/** Mengen-Eingabe deutsch: "1,5" → 1.5; bis 3 Nachkommastellen */
export function parseMenge(eingabe: string): number | null {
  const t = eingabe.trim().replace(/\./g, '').replace(',', '.')
  if (!/^-?\d+(\.\d{1,3})?$/.test(t)) return null
  const wert = Number(t)
  return wert === 0 ? null : wert
}

export const euroEingabe = (cent: number) => (cent / 100).toFixed(2).replace('.', ',')
export const mengeEingabe = (menge: number) => String(menge).replace('.', ',')
export const datumDe = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '')

/** Hinweis mit dem jeweils anderen Preis, z. B. „= 12,61 € netto“ */
export function gegenpreis(eingabe: string, satz: number, basis: PreisBasis): string {
  const preis = parseEuroMitVorzeichen(eingabe)
  if (preis === null || satz === 0) return ''
  const anders: PreisBasis = basis === 'netto' ? 'brutto' : 'netto'
  return `= ${formatiereEuro(preisUmrechnen(preis, satz, basis, anders))} ${anders}`
}

/** Preis-Eingabe in eine andere Basis umrechnen; ungültige Eingaben bleiben unverändert */
export function eingabeUmrechnen(eingabe: string, satz: number, von: PreisBasis, nach: PreisBasis): string {
  const preis = parseEuroMitVorzeichen(eingabe)
  return preis === null ? eingabe : euroEingabe(preisUmrechnen(preis, satz, von, nach))
}
