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
