import { zerlegeBrutto, type Cent } from './geld.ts'

export type Richtung = 'eingang' | 'ausgang'

export interface Buchung {
  id: string
  /** ISO-Datum JJJJ-MM-TT */
  datum: string
  nr: number
  /** Belegnummer (Quittung, Rechnung, Eigenbeleg) */
  beleg: string
  beschreibung: string
  kategorie: string
  /** Steuersatz in Prozent; neue Buchungen nur 0, 7 oder 19, Altdaten ggf. abweichend */
  mwst: number
  richtung: Richtung
  /** Bruttobetrag, immer positiv */
  betrag: Cent
  festgeschrieben: boolean
  /** ID der stornierten Buchung, falls dies eine Stornobuchung ist */
  stornoVon?: string | null
  /** ID der Stornobuchung, falls diese Buchung storniert wurde */
  storniertDurch?: string | null
}

export interface Zeile extends Buchung {
  netto: Cent
  mwstBetrag: Cent
  /** Kassenbestand nach dieser Buchung */
  bestand: Cent
}

const vorzeichen = (b: Pick<Buchung, 'richtung' | 'betrag'>): Cent =>
  b.richtung === 'eingang' ? b.betrag : -b.betrag

export function sortiere<T extends Pick<Buchung, 'datum' | 'nr'>>(buchungen: readonly T[]): T[] {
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
    const { netto, mwst } = zerlegeBrutto(b.betrag, b.mwst)
    return { ...b, netto, mwstBetrag: mwst, bestand }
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

/** Laufender Bestand nach jeder Buchung, nach ID */
function bestandJeBuchung(buchungen: readonly Buchung[], anfangsbestand: Cent): Map<string, { datum: string; bestand: Cent }> {
  const ergebnis = new Map<string, { datum: string; bestand: Cent }>()
  let bestand = anfangsbestand
  for (const b of sortiere(buchungen)) {
    bestand += vorzeichen(b)
    ergebnis.set(b.id, { datum: b.datum, bestand })
  }
  return ergebnis
}

/**
 * Prüft, ob eine Änderung (neue, geänderte oder gelöschte Buchung) den Kassenbestand ins Minus
 * bringt oder ein bestehendes Minus vergrößert. Gibt das erste betroffene Datum zurück, sonst null.
 *
 * Bereits vorhandene negative Bestände (z. B. aus importierten Altdaten) blockieren damit keine
 * Buchungen, die das Minus nicht verschlimmern, etwa Einnahmen.
 */
export function verursachtMinus(vorher: readonly Buchung[], nachher: readonly Buchung[], anfangsbestand: Cent = 0): string | null {
  const alt = bestandJeBuchung(vorher, anfangsbestand)
  const neuJe = bestandJeBuchung(nachher, anfangsbestand)
  for (const b of sortiere(nachher)) {
    const neu = neuJe.get(b.id)!
    if (neu.bestand >= 0) continue
    // Ohne Vergleichswert (neue Buchung) gilt der Bestand unmittelbar vor ihr als Maßstab
    const vergleich = alt.get(b.id)?.bestand ?? neu.bestand - vorzeichen(b)
    if (neu.bestand < vergleich) return b.datum
  }
  return null
}

export function naechsteNr(buchungen: readonly Buchung[]): number {
  return buchungen.reduce((max, b) => Math.max(max, b.nr), 0) + 1
}

export interface SteuerPosten {
  satz: number
  netto: Cent
  mwst: Cent
  brutto: Cent
}

export interface SteuerUebersicht {
  einnahmen: SteuerPosten[]
  ausgaben: SteuerPosten[]
  /** Umsatzsteuer aus Einnahmen */
  umsatzsteuer: Cent
  /** Vorsteuer aus Ausgaben */
  vorsteuer: Cent
  /** Umsatzsteuer abzüglich Vorsteuer; negativ = Erstattung */
  zahllast: Cent
}

/**
 * Netto, MwSt und Brutto je Steuersatz, getrennt nach Einnahmen und Ausgaben.
 * Stornobuchungen mindern die Seite der stornierten Buchung (Storno einer Ausgabe mindert die
 * Vorsteuer, statt als Einnahme Umsatzsteuer zu erzeugen).
 */
export function steuerUebersicht(zeilen: readonly Zeile[]): SteuerUebersicht {
  const gruppiere = (richtung: Richtung) => {
    const posten = new Map<number, SteuerPosten>()
    for (const z of zeilen) {
      const istStorno = Boolean(z.stornoVon)
      const seite: Richtung = istStorno ? (z.richtung === 'eingang' ? 'ausgang' : 'eingang') : z.richtung
      if (seite !== richtung) continue
      const f = istStorno ? -1 : 1
      const p = posten.get(z.mwst) ?? { satz: z.mwst, netto: 0, mwst: 0, brutto: 0 }
      p.netto += f * z.netto
      p.mwst += f * z.mwstBetrag
      p.brutto += f * z.betrag
      posten.set(z.mwst, p)
    }
    return [...posten.values()].sort((a, b) => b.satz - a.satz)
  }
  const einnahmen = gruppiere('eingang')
  const ausgaben = gruppiere('ausgang')
  const summe = (p: SteuerPosten[]) => p.reduce((s, x) => s + x.mwst, 0)
  const umsatzsteuer = summe(einnahmen)
  const vorsteuer = summe(ausgaben)
  return { einnahmen, ausgaben, umsatzsteuer, vorsteuer, zahllast: umsatzsteuer - vorsteuer }
}

export type Vorschlag = Pick<Buchung, 'beschreibung' | 'kategorie' | 'mwst' | 'richtung'>

/**
 * Die häufigsten Buchungstexte als Vorschläge für die Erfassung, mit Kategorie, MwSt-Satz und Art
 * der zuletzt so gebuchten Buchung. Bei gleicher Häufigkeit gewinnt der zuletzt genutzte Text.
 * Stornobuchungen zählen nicht mit.
 */
export function haeufigeBuchungstexte(buchungen: readonly Buchung[], anzahl = 6): Vorschlag[] {
  const gruppen = new Map<string, { anzahl: number; letzte: Buchung }>()
  for (const b of sortiere(buchungen)) {
    const text = b.beschreibung.trim()
    if (!text || b.stornoVon) continue
    const schluessel = text.toLocaleLowerCase('de-DE')
    const g = gruppen.get(schluessel)
    gruppen.set(schluessel, { anzahl: (g?.anzahl ?? 0) + 1, letzte: b })
  }
  return [...gruppen.values()]
    .sort((a, b) => b.anzahl - a.anzahl || b.letzte.datum.localeCompare(a.letzte.datum) || b.letzte.nr - a.letzte.nr)
    .slice(0, anzahl)
    .map(({ letzte: { beschreibung, kategorie, mwst, richtung } }) => ({ beschreibung: beschreibung.trim(), kategorie, mwst, richtung }))
}
