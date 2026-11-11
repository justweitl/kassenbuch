export const heuteIso = () => new Date().toLocaleDateString('sv-SE')

const monatsFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })
const monatsName = new Intl.DateTimeFormat('de-DE', { month: 'long' })

export const monatsTitel = (monat: string) => monatsFormat.format(new Date(`${monat}-01T12:00`))

export function vormonatName(monat: string) {
  const d = new Date(`${monat}-01T12:00`)
  d.setMonth(d.getMonth() - 1)
  return monatsName.format(d)
}

export function verschiebeMonat(monat: string, delta: number) {
  const d = new Date(`${monat}-01T12:00`)
  d.setMonth(d.getMonth() + delta)
  return d.toLocaleDateString('sv-SE').slice(0, 7)
}

/** 2026-11-03 → 03.11. */
export const tagMonat = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`
/** 2026-11-03 → 03.11.2026 */
export const datumLang = (iso: string) => `${tagMonat(iso)}${iso.slice(0, 4)}`

const tagFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })
const kurzFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })
const tagOhneWochentag = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' })

const alsDatum = (iso: string) => new Date(`${iso}T12:00`)

export function verschiebeTag(iso: string, delta: number) {
  const d = alsDatum(iso)
  d.setDate(d.getDate() + delta)
  return d.toLocaleDateString('sv-SE')
}

/** "Heute", "Gestern" oder "Dienstag, 10. November" */
export function tagUeberschrift(iso: string) {
  if (iso === heuteIso()) return 'Heute'
  if (iso === verschiebeTag(heuteIso(), -1)) return 'Gestern'
  return tagFormat.format(alsDatum(iso))
}

export const tagKurz = (iso: string) => kurzFormat.format(alsDatum(iso))
export const tagMonatLang = (iso: string) => tagOhneWochentag.format(alsDatum(iso))
export const tageImMonat = (monat: string) => new Date(Number(monat.slice(0, 4)), Number(monat.slice(5, 7)), 0).getDate()
