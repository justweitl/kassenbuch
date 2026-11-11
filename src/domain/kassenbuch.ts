import { zerlegeBrutto, type Cent, type MwstSatz } from './geld.ts'

export type Richtung = 'eingang' | 'ausgang'

export interface Buchung {
  id: string
  /** ISO-Datum JJJJ-MM-TT */
  datum: string
  nr: number
  beschreibung: string
  kategorie: string
  mwst: MwstSatz
  richtung: Richtung
  /** Bruttobetrag, immer positiv */
  betrag: Cent
  festgeschrieben: boolean
}

export interface Zeile extends Buchung {
  mwstBetrag: Cent
  /** Kassenbestand nach dieser Buchung */
  bestand: Cent
}

const vorzeichen = (b: Pick<Buchung, 'richtung' | 'betrag'>): Cent =>
  b.richtung === 'eingang' ? b.betrag : -b.betrag

export function sortiere(buchungen: readonly Buchung[]): Buchung[] {
  return [...buchungen].sort((a, b) => a.datum.localeCompare(b.datum) || a.nr - b.nr)
}

/** Bestand vor dem ersten Tag des Monats (JJJJ-MM). */
export function uebertrag(buchungen: readonly Buchung[], monat: string, anfangsbestand: Cent = 0): Cent {
  return buchungen
    .filter((b) => b.datum < `${monat}-01`)
    .reduce((summe, b) => summe + vorzeichen(b), anfangsbestand)
}

/** Buchungen eines Monats mit laufendem Bestand. */
export function monatsseite(buchungen: readonly Buchung[], monat: string, anfangsbestand: Cent = 0) {
  const start = uebertrag(buchungen, monat, anfangsbestand)
  let bestand = start
  const zeilen: Zeile[] = sortiere(buchungen.filter((b) => b.datum.startsWith(monat))).map((b) => {
    bestand += vorzeichen(b)
    return { ...b, mwstBetrag: zerlegeBrutto(b.betrag, b.mwst).mwst, bestand }
  })
  const summe = (r: Richtung) => zeilen.filter((z) => z.richtung === r).reduce((s, z) => s + z.betrag, 0)
  return { uebertrag: start, zeilen, eingaenge: summe('eingang'), ausgaenge: summe('ausgang'), endbestand: bestand }
}

/**
 * Prüft, ob der Kassenbestand durch eine neue oder geänderte Buchung an irgendeinem
 * Tag negativ würde. Gibt das erste betroffene Datum zurück, sonst null.
 */
export function ersterNegativerTag(buchungen: readonly Buchung[], anfangsbestand: Cent = 0): string | null {
  let bestand = anfangsbestand
  for (const b of sortiere(buchungen)) {
    bestand += vorzeichen(b)
    if (bestand < 0) return b.datum
  }
  return null
}

export function naechsteNr(buchungen: readonly Buchung[]): number {
  return buchungen.reduce((max, b) => Math.max(max, b.nr), 0) + 1
}
