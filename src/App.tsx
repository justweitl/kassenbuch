import { useMemo, useState } from 'react'
import { formatiereEuro } from './domain/geld.ts'
import { ersterNegativerTag, monatsseite, naechsteNr, steuerUebersicht, type Buchung } from './domain/kassenbuch.ts'
import { DEMO_BUCHUNGEN } from './demo-daten.ts'
import { datumLang, heuteIso, monatsTitel, tagMonat, verschiebeMonat } from './datum.ts'
import { Erfassen, type Entwurf } from './Erfassen.tsx'

const FIRMA = 'Studio Nordlicht'
const BUECHER = ['Hauptkasse', 'Ladenkasse']

/** Kategorien nach Häufigkeit, die meistgenutzten zuerst */
function kategorienNachHaeufigkeit(buchungen: Buchung[]) {
  const zaehler = new Map<string, number>()
  for (const b of buchungen) if (b.kategorie) zaehler.set(b.kategorie, (zaehler.get(b.kategorie) ?? 0) + 1)
  return [...zaehler].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k)
}

const letzterTagImMonat = (monat: string) => {
  const heute = heuteIso()
  if (heute.startsWith(monat)) return heute
  const d = new Date(Number(monat.slice(0, 4)), Number(monat.slice(5, 7)), 0)
  return d.toLocaleDateString('sv-SE')
}

export default function App() {
  const [buchungen, setBuchungen] = useState<Buchung[]>(DEMO_BUCHUNGEN)
  const [monat, setMonat] = useState(() => heuteIso().slice(0, 7))
  const [bearbeitet, setBearbeitet] = useState<Buchung | null>(null)
  const [blattOffen, setBlattOffen] = useState(false)
  const [neuId, setNeuId] = useState<string | null>(null)

  const seite = useMemo(() => monatsseite(buchungen, monat), [buchungen, monat])
  const steuer = useMemo(() => steuerUebersicht(seite.zeilen), [seite.zeilen])
  const kategorien = useMemo(() => kategorienNachHaeufigkeit(buchungen), [buchungen])
  const offene = buchungen.filter((b) => !b.festgeschrieben && b.datum <= heuteIso())

  function schliesseErfassung() {
    setBearbeitet(null)
    setBlattOffen(false)
  }

  function speichere(entwurf: Entwurf): string | null {
    const neu: Buchung = bearbeitet
      ? { ...bearbeitet, ...entwurf }
      : { ...entwurf, id: crypto.randomUUID(), nr: naechsteNr(buchungen), festgeschrieben: false }
    const danach = bearbeitet ? buchungen.map((b) => (b.id === neu.id ? neu : b)) : [...buchungen, neu]
    const minusTag = ersterNegativerTag(danach)
    if (minusTag) return `Damit wäre der Kassenbestand am ${datumLang(minusTag)} negativ. Prüfe Betrag und Datum.`
    setBuchungen(danach)
    setNeuId(neu.id)
    setMonat(neu.datum.slice(0, 7))
    if (bearbeitet) schliesseErfassung()
    return null
  }

  function loesche(b: Buchung) {
    const danach = buchungen.filter((x) => x.id !== b.id)
    const minusTag = ersterNegativerTag(danach)
    if (minusTag) return `Ohne diese Buchung wäre der Kassenbestand am ${datumLang(minusTag)} negativ.`
    setBuchungen(danach)
    schliesseErfassung()
    return null
  }

  function festschreiben() {
    const heute = heuteIso()
    const text = `${offene.length} Buchung${offene.length === 1 ? '' : 'en'} bis ${datumLang(heute)} festschreiben?\n\nFestgeschriebene Buchungen lassen sich danach nicht mehr ändern oder löschen, nur noch stornieren.`
    if (!window.confirm(text)) return
    setBuchungen((alle) => alle.map((b) => (b.datum <= heute ? { ...b, festgeschrieben: true } : b)))
    schliesseErfassung()
  }

  const stichtag = letzterTagImMonat(monat)

  return (
    <div className={`app${blattOffen || bearbeitet ? ' blatt-offen' : ''}`}>
      <main className="haupt">
        <header className="kopf">
          <div className="kopf__buch">
            <span className="kopf__firma">{FIRMA}</span>
            <label className="buchwahl">
              <span className="sr-only">Kassenbuch wählen</span>
              <select defaultValue={BUECHER[0]}>
                {BUECHER.map((b) => <option key={b}>{b}</option>)}
              </select>
            </label>
          </div>
          <nav className="monatswahl" aria-label="Monat wählen">
            <button type="button" onClick={() => setMonat(verschiebeMonat(monat, -1))} aria-label="Vormonat">‹</button>
            <span>{monatsTitel(monat)}</span>
            <button type="button" onClick={() => setMonat(verschiebeMonat(monat, 1))} aria-label="Folgemonat">›</button>
          </nav>
          <div className="kopf__aktionen">
            <button type="button" className="knopf" onClick={() => window.print()}>Drucken</button>
            <button type="button" className="knopf" disabled={offene.length === 0} onClick={festschreiben}>
              Festschreiben
            </button>
          </div>
        </header>

        <section className="bericht" aria-label={`Kassenbericht ${monatsTitel(monat)}`}>
          <div className="bericht__posten">
            <span>Anfangsbestand {tagMonat(`${monat}-01`)}</span>
            <strong>{formatiereEuro(seite.uebertrag)}</strong>
          </div>
          <span className="bericht__op" aria-hidden="true">+</span>
          <div className="bericht__posten">
            <span>Einnahmen</span>
            <strong>{formatiereEuro(seite.eingaenge)}</strong>
          </div>
          <span className="bericht__op" aria-hidden="true">−</span>
          <div className="bericht__posten">
            <span>Ausgaben</span>
            <strong>{formatiereEuro(seite.ausgaenge)}</strong>
          </div>
          <span className="bericht__op" aria-hidden="true">=</span>
          <div className="bericht__posten bericht__posten--ende">
            <span>Kassenbestand {tagMonat(stichtag)}</span>
            <strong>{formatiereEuro(seite.endbestand)}</strong>
          </div>
        </section>

        <p className="steuer">
          <span>Umsatzsteuer <strong>{formatiereEuro(steuer.umsatzsteuer)}</strong></span>
          <span aria-hidden="true">−</span>
          <span>Vorsteuer <strong>{formatiereEuro(steuer.vorsteuer)}</strong></span>
          <span aria-hidden="true">=</span>
          <span>{steuer.zahllast >= 0 ? 'Zahllast' : 'Erstattung'} <strong>{formatiereEuro(Math.abs(steuer.zahllast))}</strong></span>
        </p>

        <section className="journal" aria-label={`Buchungen ${monatsTitel(monat)}`}>
          <div className="journal__zeile journal__kopf" aria-hidden="true">
            <span className="j-datum">Datum</span>
            <span className="j-nr">Nr. / Beleg</span>
            <span className="j-text">Buchungstext</span>
            <span className="r j-mwst">MwSt</span>
            <span className="r k-betrag">Betrag</span>
            <span className="r k-ein">Einnahme</span>
            <span className="r k-aus">Ausgabe</span>
            <span className="r j-bestand">Bestand</span>
          </div>

          <div className="journal__zeile journal__uebertrag">
            <span className="j-text">Übertrag aus Vormonat</span>
            <span className="j-bestand r">{formatiereEuro(seite.uebertrag)}</span>
          </div>

          {seite.zeilen.length === 0 && <p className="leer">Im {monatsTitel(monat)} gibt es noch keine Buchungen.</p>}

          <ul>
            {seite.zeilen.map((z, i) => {
              const naechste = seite.zeilen[i + 1]
              const grenze = z.festgeschrieben && (!naechste || !naechste.festgeschrieben)
              return (
                <li key={z.id} className={`${z.id === neuId ? 'ist-neu' : ''} ${z.id === bearbeitet?.id ? 'ist-bearbeitet' : ''} ${grenze ? 'ist-grenze' : ''}`}>
                  <button
                    type="button"
                    className="journal__zeile journal__buchung"
                    disabled={z.festgeschrieben}
                    onClick={() => setBearbeitet(z)}
                    aria-label={z.festgeschrieben ? undefined : `Buchung ${z.nr} bearbeiten: ${z.beschreibung}`}
                  >
                    <span className="j-datum">{tagMonat(z.datum)}</span>
                    <span className="j-nr">
                      <span>{z.nr}</span>
                      <small>{z.beleg || 'ohne Beleg'}</small>
                    </span>
                    <span className="j-text">
                      <span className="j-titel">{z.beschreibung}</span>
                      <small>{z.kategorie}</small>
                    </span>
                    <span className="j-mwst r">
                      <span>{z.mwst} %</span>
                      {z.mwstBetrag > 0 && <small>{formatiereEuro(z.mwstBetrag)}</small>}
                    </span>
                    <span className="j-ein r">{z.richtung === 'eingang' ? formatiereEuro(z.betrag) : ''}</span>
                    <span className="j-aus r">{z.richtung === 'ausgang' ? formatiereEuro(z.betrag) : ''}</span>
                    <span className="j-bestand r">
                      {formatiereEuro(z.bestand)}
                      {z.festgeschrieben && <SchlossIcon />}
                    </span>
                  </button>
                  {grenze && <p className="fest-grenze"><SchlossIcon /> Festgeschrieben bis {datumLang(z.datum)}</p>}
                </li>
              )
            })}
          </ul>
        </section>
      </main>

      <aside className="seitenleiste" aria-label="Erfassung">
        <Erfassen
          key={bearbeitet?.id ?? 'neu'}
          bearbeitet={bearbeitet}
          naechsteNr={naechsteNr(buchungen)}
          kategorien={kategorien}
          onSpeichern={speichere}
          onLoeschen={loesche}
          onAbbrechen={schliesseErfassung}
        />
      </aside>

      <button type="button" className="neu-knopf" onClick={() => setBlattOffen(true)}>
        <span aria-hidden="true">+</span> Buchung erfassen
      </button>
    </div>
  )
}

function SchlossIcon() {
  return (
    <svg className="schloss" width="12" height="12" viewBox="0 0 16 16" aria-label="festgeschrieben" role="img">
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}
