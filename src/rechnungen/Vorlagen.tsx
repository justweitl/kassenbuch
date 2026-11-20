import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiFehler, type Vorlage } from '../api.ts'
import { formatiereEuro, MWST_SAETZE } from '../domain/geld.ts'
import type { PreisBasis } from '../domain/rechnung.ts'
import { eingabeUmrechnen, euroEingabe, gegenpreis, parseEuroMitVorzeichen } from './eingabe.ts'

interface Felder {
  bezeichnung: string
  beschreibung: string
  einheit: string
  preis: string
  preisBasis: PreisBasis
  mwstSatz: number
}

const leer: Felder = { bezeichnung: '', beschreibung: '', einheit: 'Stk.', preis: '', preisBasis: 'netto', mwstSatz: 19 }
const EINHEITEN = ['Stk.', 'Std.', 'pauschal', 'Tag', 'km', 'm²', 'Satz']

/** Produkt- und Dienstleistungsvorlagen des angemeldeten Benutzers */
export function Vorlagen() {
  const [liste, setListe] = useState<Vorlage[] | null>(null)
  const [bearbeitet, setBearbeitet] = useState<number | 'neu' | null>(null)
  const [felder, setFelder] = useState<Felder>(leer)
  const [fehler, setFehler] = useState<string | null>(null)

  useEffect(() => {
    api.vorlagen().then(setListe, () => setListe([]))
  }, [])

  function oeffne(v: Vorlage | null) {
    setFehler(null)
    setBearbeitet(v ? v.id : 'neu')
    setFelder(v ? { bezeichnung: v.bezeichnung, beschreibung: v.beschreibung, einheit: v.einheit, preis: euroEingabe(v.einzelpreis), preisBasis: v.preisBasis, mwstSatz: v.mwstSatz } : leer)
  }

  async function speichern(e: FormEvent) {
    e.preventDefault()
    const einzelpreis = parseEuroMitVorzeichen(felder.preis)
    if (einzelpreis === null || einzelpreis < 0) return setFehler('Preis ungültig. Beispiel: 49,90')
    const daten = { bezeichnung: felder.bezeichnung, beschreibung: felder.beschreibung, einheit: felder.einheit, einzelpreis, preisBasis: felder.preisBasis, mwstSatz: felder.mwstSatz }
    try {
      if (bearbeitet === 'neu') {
        const v = await api.vorlageAnlegen(daten)
        setListe((l) => [...(l ?? []), v].sort((a, b) => a.bezeichnung.localeCompare(b.bezeichnung)))
      } else if (bearbeitet !== null) {
        const v = await api.vorlageAendern(bearbeitet, daten)
        setListe((l) => (l ?? []).map((x) => (x.id === v.id ? v : x)))
      }
      setBearbeitet(null)
    } catch (err) {
      setFehler(err instanceof ApiFehler ? err.message : 'Unbekannter Fehler.')
    }
  }

  async function loeschen(v: Vorlage) {
    if (!window.confirm(`Vorlage „${v.bezeichnung}“ löschen? Bestehende Rechnungen bleiben unverändert.`)) return
    await api.vorlageLoeschen(v.id)
    setListe((l) => (l ?? []).filter((x) => x.id !== v.id))
    setBearbeitet(null)
  }

  const formular = (
    <form className="karte karte__formular" onSubmit={speichern}>
      <h3>{bearbeitet === 'neu' ? 'Neue Vorlage' : 'Vorlage bearbeiten'}</h3>
      <div className="raster">
        <label className="feld"><span>Bezeichnung</span><input value={felder.bezeichnung} onChange={(e) => setFelder({ ...felder, bezeichnung: e.target.value })} required placeholder="z. B. Passbilder" /></label>
        <div className="feld">
          <span>Preis ist</span>
          <div className="umschalter umschalter--klein" role="radiogroup" aria-label="Preis ist">
            {(['netto', 'brutto'] as const).map((b) => (
              <label key={b} className={felder.preisBasis === b ? 'ist-aktiv' : ''}>
                <input
                  type="radio"
                  name="vorlage-basis"
                  checked={felder.preisBasis === b}
                  onChange={() => setFelder({ ...felder, preisBasis: b, preis: eingabeUmrechnen(felder.preis, felder.mwstSatz, felder.preisBasis, b) })}
                />
                {b}
              </label>
            ))}
          </div>
        </div>
        <label className="feld">
          <span>Einzelpreis {felder.preisBasis} €</span>
          <input value={felder.preis} onChange={(e) => setFelder({ ...felder, preis: e.target.value })} inputMode="decimal" required placeholder="0,00" />
          <small className="position__gegenpreis">{gegenpreis(felder.preis, felder.mwstSatz, felder.preisBasis)}</small>
        </label>
        <label className="feld">
          <span>Einheit</span>
          <input value={felder.einheit} onChange={(e) => setFelder({ ...felder, einheit: e.target.value })} list="einheiten" />
          <datalist id="einheiten">{EINHEITEN.map((e) => <option key={e} value={e} />)}</datalist>
        </label>
        <label className="feld feld--inline">
          <span>USt.-Satz</span>
          <select value={felder.mwstSatz} onChange={(e) => setFelder({ ...felder, mwstSatz: Number(e.target.value) })}>
            {MWST_SAETZE.map((s) => <option key={s} value={s}>{s} %</option>)}
          </select>
        </label>
      </div>
      <label className="feld"><span>Beschreibung (erscheint unter der Bezeichnung)</span><textarea rows={2} value={felder.beschreibung} onChange={(e) => setFelder({ ...felder, beschreibung: e.target.value })} /></label>
      {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}
      <div className="zeile-knoepfe">
        <button type="submit" className="knopf knopf--haupt-klein">Vorlage speichern</button>
        <button type="button" className="knopf" onClick={() => setBearbeitet(null)}>Abbrechen</button>
      </div>
    </form>
  )

  return (
    <section className="abschnitt">
      <div className="rechnungen__leiste">
        <p className="leise">Vorlagen für Produkte und Dienstleistungen. Sie lassen sich in jeder Rechnung per Auswahl einfügen und gehören nur dir.</p>
        {bearbeitet === null && <button type="button" className="knopf knopf--haupt-klein" onClick={() => oeffne(null)}>Neue Vorlage</button>}
      </div>
      {bearbeitet === 'neu' && formular}
      {liste?.length === 0 && bearbeitet === null && <p className="leer">Noch keine Vorlagen.</p>}
      <ul className="vorlagenliste">
        {liste?.map((v) => (bearbeitet === v.id ? (
          <li key={v.id}>{formular}</li>
        ) : (
          <li key={v.id} className="vorlage">
            <span>
              <strong>{v.bezeichnung}</strong>
              {v.beschreibung && <small className="leise"><br />{v.beschreibung}</small>}
            </span>
            <span className="vorlage__preis">{formatiereEuro(v.einzelpreis)} <small className="leise">{v.preisBasis} je {v.einheit}, {v.mwstSatz} % USt.</small></span>
            <span className="zeile-knoepfe">
              <button type="button" className="knopf" onClick={() => oeffne(v)}>Bearbeiten</button>
              <button type="button" className="knopf knopf--loeschen" onClick={() => loeschen(v)}>Löschen</button>
            </span>
          </li>
        )))}
      </ul>
    </section>
  )
}
