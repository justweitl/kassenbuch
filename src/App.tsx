import { useMemo, useState } from 'react'
import { formatiereEuro } from './domain/geld.ts'
import { ersterNegativerTag, monatsseite, naechsteNr, type Buchung } from './domain/kassenbuch.ts'
import { DEMO_BUCHUNGEN } from './demo-daten.ts'
import { datumLang, heuteIso, monatsTitel, tagMonat, verschiebeMonat, vormonatName } from './datum.ts'
import { Eingabezeile, type Entwurf } from './Eingabezeile.tsx'

const BUECHER = ['Haushaltskasse', 'Vereinskasse']

export default function App() {
  const [buchungen, setBuchungen] = useState<Buchung[]>(DEMO_BUCHUNGEN)
  const [monat, setMonat] = useState(() => heuteIso().slice(0, 7))
  const [bearbeitet, setBearbeitet] = useState<Buchung | null>(null)
  const [neuId, setNeuId] = useState<string | null>(null)

  const seite = useMemo(() => monatsseite(buchungen, monat), [buchungen, monat])
  const gesamtBestand = useMemo(() => monatsseite(buchungen, '9999-12').uebertrag, [buchungen])
  const letzteFeste = seite.zeilen.findLastIndex((z) => z.festgeschrieben)
  const kategorien = useMemo(() => [...new Set(buchungen.map((b) => b.kategorie))].sort(), [buchungen])
  const offene = buchungen.filter((b) => !b.festgeschrieben && b.datum <= heuteIso())

  function speichere(entwurf: Entwurf): string | null {
    const neu: Buchung = bearbeitet
      ? { ...bearbeitet, ...entwurf }
      : { ...entwurf, id: crypto.randomUUID(), nr: naechsteNr(buchungen), festgeschrieben: false }
    const danach = bearbeitet ? buchungen.map((b) => (b.id === neu.id ? neu : b)) : [...buchungen, neu]
    const minusTag = ersterNegativerTag(danach)
    if (minusTag) return `Die Kasse würde am ${datumLang(minusTag)} ins Minus gehen. Bitte Betrag oder Datum prüfen.`
    setBuchungen(danach)
    setBearbeitet(null)
    setNeuId(neu.id)
    setMonat(neu.datum.slice(0, 7))
    return null
  }

  function loesche(b: Buchung) {
    const danach = buchungen.filter((x) => x.id !== b.id)
    const minusTag = ersterNegativerTag(danach)
    if (minusTag) return `Ohne diese Buchung wäre die Kasse am ${datumLang(minusTag)} im Minus.`
    setBuchungen(danach)
    setBearbeitet(null)
    return null
  }

  function festschreiben() {
    const heute = heuteIso()
    const text = `${offene.length} Buchung${offene.length === 1 ? '' : 'en'} bis ${datumLang(heute)} festschreiben? Festgeschriebene Buchungen lassen sich danach nicht mehr ändern oder löschen.`
    if (!window.confirm(text)) return
    setBuchungen((alle) => alle.map((b) => (b.datum <= heute ? { ...b, festgeschrieben: true } : b)))
    setBearbeitet(null)
  }

  return (
    <div className="seite">
      <header className="kopf">
        <h1 className="kopf__titel">Kassenbuch</h1>
        <label className="buchwahl">
          <span className="sr-only">Kassenbuch wählen</span>
          <select defaultValue={BUECHER[0]}>
            {BUECHER.map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        <nav className="monatswahl" aria-label="Monat">
          <button type="button" onClick={() => setMonat(verschiebeMonat(monat, -1))} aria-label="Vormonat">‹</button>
          <span className="monatswahl__name">{monatsTitel(monat)}</span>
          <button type="button" onClick={() => setMonat(verschiebeMonat(monat, 1))} aria-label="Folgemonat">›</button>
        </nav>
        <p className="kopf__bestand">
          In der Kasse <strong>{formatiereEuro(gesamtBestand)}</strong>
        </p>
      </header>

      <main className="buch">
        <div className="tabelle" role="table" aria-label={`Buchungen ${monatsTitel(monat)}`}>
          <div className="zeile zeile--kopf" role="row">
            <span role="columnheader">Datum</span>
            <span role="columnheader" className="z-nr">Nr.</span>
            <span role="columnheader">Beschreibung</span>
            <span role="columnheader" className="z-kat">Kategorie</span>
            <span role="columnheader" className="z-mwst">MwSt</span>
            <span role="columnheader" className="z-betrag">Eingang</span>
            <span role="columnheader" className="z-betrag">Ausgang</span>
            <span role="columnheader" className="z-betrag">Bestand</span>
          </div>

          <div className="zeile zeile--uebertrag" role="row">
            <span role="cell" className="z-text">Übertrag aus {vormonatName(monat)}</span>
            <span role="cell" className="z-bestand">{formatiereEuro(seite.uebertrag)}</span>
          </div>

          {seite.zeilen.map((z, i) => {
            const klassen = ['zeile', 'zeile--buchung']
            if (z.festgeschrieben) klassen.push('ist-fest')
            if (i === letzteFeste) klassen.push('ist-abschluss')
            if (z.id === neuId) klassen.push('ist-neu')
            if (z.id === bearbeitet?.id) klassen.push('ist-bearbeitet')
            const inhalt = (
              <>
                <span role="cell" className="z-datum">{tagMonat(z.datum)}</span>
                <span role="cell" className="z-nr">{z.nr}</span>
                <span role="cell" className="z-besch">{z.beschreibung}</span>
                <span role="cell" className="z-kat">{z.kategorie}</span>
                <span role="cell" className="z-mwst">
                  {z.mwst} %{z.mwstBetrag > 0 && <small>{formatiereEuro(z.mwstBetrag)}</small>}
                </span>
                <span role="cell" className="z-betrag z-ein">{z.richtung === 'eingang' ? formatiereEuro(z.betrag) : ''}</span>
                <span role="cell" className="z-betrag z-aus">{z.richtung === 'ausgang' ? formatiereEuro(z.betrag) : ''}</span>
                <span role="cell" className="z-betrag z-bestand">{formatiereEuro(z.bestand)}</span>
              </>
            )
            return (
              <div key={z.id} role="row" className={klassen.join(' ')} data-fest-bis={i === letzteFeste ? datumLang(z.datum) : undefined}>
                {z.festgeschrieben ? (
                  inhalt
                ) : (
                  <button type="button" className="zeile__knopf" onClick={() => setBearbeitet(z)} aria-label={`Buchung ${z.nr} bearbeiten`}>
                    {inhalt}
                  </button>
                )}
              </div>
            )
          })}

          {seite.zeilen.length === 0 && (
            <p className="leer">Im {monatsTitel(monat)} gibt es noch keine Buchungen. Trag die erste unten ein.</p>
          )}
        </div>

        <Eingabezeile
          key={bearbeitet?.id ?? 'neu'}
          bearbeitet={bearbeitet}
          naechsteNr={naechsteNr(buchungen)}
          kategorien={kategorien}
          onSpeichern={speichere}
          onLoeschen={loesche}
          onAbbrechen={() => setBearbeitet(null)}
        />

        <div className="abschluss" role="group" aria-label={`Summen ${monatsTitel(monat)}`}>
          <span className="abschluss__titel">Summe {monatsTitel(monat)}</span>
          <span className="abschluss__wert">Eingang <strong>{formatiereEuro(seite.eingaenge)}</strong></span>
          <span className="abschluss__wert">Ausgang <strong className="rot">{formatiereEuro(seite.ausgaenge)}</strong></span>
          <span className="abschluss__wert abschluss__end">Endbestand <strong>{formatiereEuro(seite.endbestand)}</strong></span>
        </div>
      </main>

      <footer className="aktionen">
        <button type="button" className="knopf knopf--rahmen" onClick={() => window.print()}>Drucken</button>
        <button type="button" className="knopf knopf--rahmen" disabled={offene.length === 0} onClick={festschreiben}>
          Bis heute festschreiben
        </button>
      </footer>
    </div>
  )
}
