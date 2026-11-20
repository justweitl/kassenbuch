import type { Cent } from './geld.ts'

export interface Position {
  bezeichnung: string
  beschreibung: string
  /** Menge, bis zu 3 Nachkommastellen (z. B. 1,5 Stunden) */
  menge: number
  einheit: string
  /** Einzelpreis netto in Cent */
  einzelpreis: Cent
  /** Steuersatz in Prozent */
  mwst: number
}

/** Ob die Einzelpreise einer Rechnung oder Vorlage netto oder brutto gemeint sind */
export type PreisBasis = 'netto' | 'brutto'

export interface Steuerzeile {
  satz: number
  netto: Cent
  steuer: Cent
}

export interface Rechnungssummen {
  /** Betrag je Position in der Preisbasis der Rechnung (netto oder brutto) */
  positionen: Cent[]
  /** Aufschlüsselung je Steuersatz (Pflichtangabe nach § 14 UStG) */
  jeSatz: Steuerzeile[]
  netto: Cent
  steuer: Cent
  brutto: Cent
}

const rund = (wert: number) => Math.sign(wert) * Math.round(Math.abs(wert))

/** Positionsbetrag: Menge × Einzelpreis, kaufmännisch auf Cent gerundet */
export const positionsNetto = (p: Pick<Position, 'menge' | 'einzelpreis'>): Cent => rund(p.menge * p.einzelpreis)

/**
 * Summen einer Rechnung, je Steuersatz aufgeschlüsselt.
 *
 * - Nettopreise: Die Umsatzsteuer wird je Steuersatz auf die Nettosumme aufgeschlagen.
 * - Bruttopreise: Die Umsatzsteuer wird je Steuersatz aus der Bruttosumme herausgerechnet.
 *   Der Rechnungsbetrag entspricht damit auf den Cent der Summe der eingegebenen Bruttopreise.
 *
 * Kleinunternehmer (§ 19 UStG) weisen keine Umsatzsteuer aus.
 */
export function berechneRechnung(positionen: readonly Position[], kleinunternehmer = false, basis: PreisBasis = 'netto'): Rechnungssummen {
  const betraege = positionen.map(positionsNetto)
  const saetze = new Map<number, Cent>()
  positionen.forEach((p, i) => {
    const satz = kleinunternehmer ? 0 : p.mwst
    saetze.set(satz, (saetze.get(satz) ?? 0) + betraege[i])
  })
  const jeSatz = [...saetze]
    .sort((a, b) => b[0] - a[0])
    .map(([satz, summe]) => {
      if (basis === 'brutto') {
        const steuer = rund((summe * satz) / (100 + satz))
        return { satz, netto: summe - steuer, steuer }
      }
      return { satz, netto: summe, steuer: rund((summe * satz) / 100) }
    })
  const netto = jeSatz.reduce((s, x) => s + x.netto, 0)
  const steuer = jeSatz.reduce((s, x) => s + x.steuer, 0)
  return { positionen: betraege, jeSatz, netto, steuer, brutto: netto + steuer }
}

/** Einzelpreis von einer Preisbasis in die andere umrechnen (z. B. beim Umschalten einer Rechnung) */
export function preisUmrechnen(preis: Cent, satz: number, von: PreisBasis, nach: PreisBasis): Cent {
  if (von === nach) return preis
  return nach === 'brutto' ? bruttoAusNetto(preis, satz) : nettoAusBrutto(preis, satz)
}

/**
 * Rechnungsnummer aus einem Format. Platzhalter: {JJJJ} Jahr, {MM} Monat, {NR} laufende Nummer
 * (vierstellig mit führenden Nullen).
 */
export function formatiereNummer(format: string, nr: number, datum: string): string {
  return format
    .replaceAll('{JJJJ}', datum.slice(0, 4))
    .replaceAll('{MM}', datum.slice(5, 7))
    .replaceAll('{NR}', String(nr).padStart(4, '0'))
}

/** Menge deutsch formatiert, ohne überflüssige Nullen: 1 / 1,5 / 0,125 */
export const formatiereMenge = (menge: number) =>
  menge.toLocaleString('de-DE', { maximumFractionDigits: 3 })

/** Bruttopreis zu einem Nettopreis (Steuer kaufmännisch auf Cent gerundet) */
export const bruttoAusNetto = (netto: Cent, satz: number): Cent => netto + rund((netto * satz) / 100)

/**
 * Nettopreis zu einem gewünschten Bruttopreis. Weil auf Cent gerundet wird, gibt es nicht zu jedem
 * Brutto einen exakt passenden Nettobetrag; gewählt wird der Netto-Cent, der rückgerechnet genau den
 * Bruttobetrag ergibt, sonst der nächstliegende.
 */
export function nettoAusBrutto(brutto: Cent, satz: number): Cent {
  const naeherung = rund((brutto * 100) / (100 + satz))
  const kandidaten = [naeherung, naeherung - 1, naeherung + 1]
  return kandidaten.find((n) => bruttoAusNetto(n, satz) === brutto) ?? naeherung
}
