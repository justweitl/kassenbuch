/**
 * Geldbeträge werden ausschließlich als ganze Cent (integer) gespeichert und
 * berechnet. Fließkommazahlen kommen nur an der Oberfläche (Ein-/Ausgabe) vor.
 */
export type Cent = number

/** Zulässige Umsatzsteuersätze in Deutschland (Stand 2026). */
export const MWST_SAETZE = [0, 7, 19] as const
export type MwstSatz = (typeof MWST_SAETZE)[number]

export function istMwstSatz(wert: number): wert is MwstSatz {
  return (MWST_SAETZE as readonly number[]).includes(wert)
}

/** Kaufmännisch gerundet, auch für negative Werte symmetrisch. */
function rundeKaufmaennisch(wert: number): number {
  return Math.sign(wert) * Math.round(Math.abs(wert))
}

/**
 * Zerlegt einen Bruttobetrag in Netto und enthaltene Umsatzsteuer.
 * Netto + MwSt ergibt immer exakt den Bruttobetrag.
 */
export function zerlegeBrutto(brutto: Cent, satz: MwstSatz): { netto: Cent; mwst: Cent } {
  if (!Number.isInteger(brutto)) throw new Error('Bruttobetrag muss in ganzen Cent vorliegen')
  const mwst = rundeKaufmaennisch((brutto * satz) / (100 + satz))
  return { netto: brutto - mwst, mwst }
}

const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })

export function formatiereEuro(betrag: Cent): string {
  return euroFormat.format(betrag / 100)
}

/**
 * Liest eine Benutzereingabe wie "1.234,56", "5" oder "5,5" in Cent ein.
 * Gibt null zurück, wenn die Eingabe kein gültiger Betrag ist.
 */
export function parseEuro(eingabe: string): Cent | null {
  const bereinigt = eingabe.trim().replace(/\s|€/g, '')
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(bereinigt)) return null
  const [euro, cent = ''] = bereinigt.replace(/\./g, '').split(',')
  return Number(euro) * 100 + Number(cent.padEnd(2, '0'))
}
