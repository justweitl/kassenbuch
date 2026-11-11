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

export interface Steuerzeile {
  satz: number
  netto: Cent
  steuer: Cent
}

export interface Rechnungssummen {
  /** Nettobetrag je Position */
  positionen: Cent[]
  /** Aufschlüsselung je Steuersatz (Pflichtangabe nach § 14 UStG) */
  jeSatz: Steuerzeile[]
  netto: Cent
  steuer: Cent
  brutto: Cent
}

const rund = (wert: number) => Math.sign(wert) * Math.round(Math.abs(wert))

/** Positionsbetrag netto: Menge × Einzelpreis, kaufmännisch auf Cent gerundet */
export const positionsNetto = (p: Pick<Position, 'menge' | 'einzelpreis'>): Cent => rund(p.menge * p.einzelpreis)

/**
 * Summen einer Rechnung. Die Umsatzsteuer wird je Steuersatz auf die Nettosumme berechnet
 * (nicht je Position), wie es für Rechnungen üblich ist.
 * Kleinunternehmer (§ 19 UStG) weisen keine Umsatzsteuer aus.
 */
export function berechneRechnung(positionen: readonly Position[], kleinunternehmer = false): Rechnungssummen {
  const netto = positionen.map(positionsNetto)
  const saetze = new Map<number, Cent>()
  positionen.forEach((p, i) => {
    const satz = kleinunternehmer ? 0 : p.mwst
    saetze.set(satz, (saetze.get(satz) ?? 0) + netto[i])
  })
  const jeSatz = [...saetze]
    .sort((a, b) => b[0] - a[0])
    .map(([satz, n]) => ({ satz, netto: n, steuer: rund((n * satz) / 100) }))
  const summeNetto = netto.reduce((s, x) => s + x, 0)
  const steuer = jeSatz.reduce((s, x) => s + x.steuer, 0)
  return { positionen: netto, jeSatz, netto: summeNetto, steuer, brutto: summeNetto + steuer }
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
