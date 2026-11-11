import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { formatiereEuro, type Cent } from './domain/geld.ts'
import type { Zeile } from './domain/kassenbuch.ts'
import { heuteIso, tageImMonat, tagKurz } from './datum.ts'

interface Props {
  monat: string
  uebertrag: Cent
  zeilen: Zeile[]
}

const HOEHE = 168
const RAND = { oben: 14, rechts: 12, unten: 26, links: 52 }

/** Runder Achsenendwert: 1, 2, 2,5 oder 5 × 10^n Euro */
function runderMax(cent: number) {
  const euro = Math.max(cent / 100, 10)
  const basis = 10 ** Math.floor(Math.log10(euro))
  const schritt = [1, 2, 2.5, 5, 10].find((f) => f * basis >= euro) ?? 10
  return schritt * basis * 100
}

const achsenEuro = (cent: number) => `${(cent / 100).toLocaleString('de-DE')} €`

/**
 * Kassenbestand im Monat als Treppenlinie: Bargeld ändert sich in Sprüngen,
 * nicht stetig. Jeder Tag mit Buchungen ist eine Stufe.
 */
export function Verlauf({ monat, uebertrag, zeilen }: Props) {
  const rahmen = useRef<HTMLDivElement>(null)
  const [breite, setBreite] = useState(640)
  const [aktiv, setAktiv] = useState<number | null>(null)

  useLayoutEffect(() => {
    const el = rahmen.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBreite(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const tage = tageImMonat(monat)
  const heute = heuteIso()
  const letzterTag = heute.startsWith(monat) ? Number(heute.slice(8, 10)) : heute < monat ? 0 : tage

  // Bestand am Ende jedes Tages (1-basiert), nur bis heute
  const bestandAm: Cent[] = []
  const buchungenAm: number[] = []
  let laufend = uebertrag
  for (let t = 1; t <= letzterTag; t++) {
    const tagesZeilen = zeilen.filter((z) => Number(z.datum.slice(8, 10)) === t)
    if (tagesZeilen.length) laufend = tagesZeilen[tagesZeilen.length - 1].bestand
    bestandAm[t] = laufend
    buchungenAm[t] = tagesZeilen.length
  }

  const max = runderMax(Math.max(uebertrag, ...bestandAm.filter((v) => v !== undefined)))
  const innenB = Math.max(breite - RAND.links - RAND.rechts, 10)
  const innenH = HOEHE - RAND.oben - RAND.unten
  const x = (tag: number) => RAND.links + ((tag - 1) / tage) * innenB
  const y = (cent: number) => RAND.oben + innenH - (cent / max) * innenH

  let pfad = ''
  if (letzterTag > 0) {
    pfad = `M${x(1)},${y(uebertrag)}`
    for (let t = 1; t <= letzterTag; t++) {
      const vorher = t === 1 ? uebertrag : bestandAm[t - 1]
      if (bestandAm[t] !== vorher) pfad += `H${x(t)}V${y(bestandAm[t])}`
    }
    pfad += `H${x(letzterTag + 1)}`
  }
  const flaeche = pfad && `${pfad}V${y(0)}H${x(1)}Z`
  const ticks = [0, max / 2, max]
  const tagTicks = [1, 8, 15, 22, 29].filter((t) => t <= tage)

  function bewegen(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const tag = Math.floor(((e.clientX - r.left - RAND.links) / innenB) * tage) + 1
    setAktiv(tag >= 1 && tag <= letzterTag ? tag : null)
  }

  const endwert = letzterTag > 0 ? bestandAm[letzterTag] : null
  const aktivIso = aktiv ? `${monat}-${String(aktiv).padStart(2, '0')}` : null

  return (
    <figure className="verlauf" ref={rahmen}>
      <svg
        width={breite}
        height={HOEHE}
        role="img"
        aria-label={`Kassenbestand im Monat: Beginn ${formatiereEuro(uebertrag)}${endwert !== null ? `, zuletzt ${formatiereEuro(endwert)}` : ''}`}
        onPointerMove={bewegen}
        onPointerDown={bewegen}
        onPointerLeave={() => setAktiv(null)}
      >
        {ticks.map((t) => (
          <g key={t} className="verlauf__raster">
            <line x1={RAND.links} x2={breite - RAND.rechts} y1={y(t)} y2={y(t)} />
            <text x={RAND.links - 8} y={y(t)} dy="0.35em" textAnchor="end">{achsenEuro(t)}</text>
          </g>
        ))}
        {tagTicks.map((t) => (
          <text key={t} className="verlauf__tag" x={x(t)} y={HOEHE - 6}>{t}.</text>
        ))}
        {flaeche && <path className="verlauf__flaeche" d={flaeche} />}
        {pfad && <path className="verlauf__linie" d={pfad} />}
        {endwert !== null && (
          <circle className="verlauf__ende" cx={x(letzterTag + 1)} cy={y(endwert)} r={5} />
        )}
        {aktiv && (
          <g className="verlauf__fokus">
            <line x1={x(aktiv + 0.5)} x2={x(aktiv + 0.5)} y1={RAND.oben} y2={y(0)} />
            <circle cx={x(aktiv + 0.5)} cy={y(bestandAm[aktiv])} r={5} />
          </g>
        )}
      </svg>
      {aktiv && aktivIso && (
        <div
          className="verlauf__tipp"
          style={{ left: Math.min(Math.max(x(aktiv + 0.5), 80), breite - 80), top: y(bestandAm[aktiv]) }}
          role="status"
        >
          <span>{tagKurz(aktivIso)}</span>
          <strong>{formatiereEuro(bestandAm[aktiv])}</strong>
          <span>{buchungenAm[aktiv] === 0 ? 'keine Buchung' : buchungenAm[aktiv] === 1 ? '1 Buchung' : `${buchungenAm[aktiv]} Buchungen`}</span>
        </div>
      )}
    </figure>
  )
}
