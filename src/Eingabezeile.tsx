import { useState, type FormEvent } from 'react'
import { MWST_SAETZE, parseEuro, type MwstSatz } from './domain/geld.ts'
import type { Buchung, Richtung } from './domain/kassenbuch.ts'
import { heuteIso } from './datum.ts'

export type Entwurf = Pick<Buchung, 'datum' | 'beschreibung' | 'kategorie' | 'mwst' | 'richtung' | 'betrag'>

interface Props {
  bearbeitet: Buchung | null
  naechsteNr: number
  kategorien: string[]
  /** Gibt eine Fehlermeldung zurück, wenn nicht gespeichert werden konnte. */
  onSpeichern: (entwurf: Entwurf) => string | null
  onLoeschen: (buchung: Buchung) => string | null
  onAbbrechen: () => void
}

const betragAlsText = (cent: number) => (cent / 100).toFixed(2).replace('.', ',')

export function Eingabezeile({ bearbeitet, naechsteNr, kategorien, onSpeichern, onLoeschen, onAbbrechen }: Props) {
  const [datum, setDatum] = useState(bearbeitet?.datum ?? heuteIso())
  const [beschreibung, setBeschreibung] = useState(bearbeitet?.beschreibung ?? '')
  const [kategorie, setKategorie] = useState(bearbeitet?.kategorie ?? '')
  const [mwst, setMwst] = useState<MwstSatz>(bearbeitet?.mwst ?? 19)
  const [richtung, setRichtung] = useState<Richtung>(bearbeitet?.richtung ?? 'ausgang')
  const [betrag, setBetrag] = useState(bearbeitet ? betragAlsText(bearbeitet.betrag) : '')
  const [fehler, setFehler] = useState<string | null>(null)

  function absenden(e: FormEvent) {
    e.preventDefault()
    const cent = parseEuro(betrag)
    if (!beschreibung.trim()) return setFehler('Beschreibung fehlt. Wofür war das Geld?')
    if (cent === null || cent === 0) return setFehler('Betrag fehlt oder ist ungültig. Beispiel: 12,50')
    const meldung = onSpeichern({ datum, beschreibung: beschreibung.trim(), kategorie: kategorie.trim(), mwst, richtung, betrag: cent })
    setFehler(meldung)
    if (!meldung && !bearbeitet) {
      setBeschreibung('')
      setBetrag('')
    }
  }

  return (
    <form className={`eingabe${bearbeitet ? ' eingabe--aendern' : ''}`} onSubmit={absenden} aria-label={bearbeitet ? `Buchung ${bearbeitet.nr} ändern` : 'Neue Buchung'}>
      <label className="feld z-datum">
        <span>Datum</span>
        <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required />
      </label>
      <span className="feld z-nr">
        <span>Nr.</span>
        <output>{bearbeitet?.nr ?? naechsteNr}</output>
      </span>
      <label className="feld z-besch">
        <span>Beschreibung</span>
        <input value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} placeholder="Wofür?" autoComplete="off" />
      </label>
      <label className="feld z-kat">
        <span>Kategorie</span>
        <input value={kategorie} onChange={(e) => setKategorie(e.target.value)} list="kategorien" autoComplete="off" />
        <datalist id="kategorien">
          {kategorien.map((k) => <option key={k} value={k} />)}
        </datalist>
      </label>
      <label className="feld z-mwst">
        <span>MwSt</span>
        <select value={mwst} onChange={(e) => setMwst(Number(e.target.value) as MwstSatz)}>
          {MWST_SAETZE.map((s) => <option key={s} value={s}>{s} %</option>)}
        </select>
      </label>
      <fieldset className="feld richtung">
        <legend>Art</legend>
        <label className={richtung === 'ausgang' ? 'ist-aktiv rot' : ''}>
          <input type="radio" name="richtung" checked={richtung === 'ausgang'} onChange={() => setRichtung('ausgang')} />
          Ausgabe
        </label>
        <label className={richtung === 'eingang' ? 'ist-aktiv' : ''}>
          <input type="radio" name="richtung" checked={richtung === 'eingang'} onChange={() => setRichtung('eingang')} />
          Einnahme
        </label>
      </fieldset>
      <label className="feld feld--betrag">
        <span>Betrag in €</span>
        <input value={betrag} onChange={(e) => setBetrag(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off" />
      </label>
      <div className="eingabe__knoepfe">
        <button type="submit" className="knopf">{bearbeitet ? 'Änderung speichern' : 'Eintragen'}</button>
        {bearbeitet && (
          <>
            <button type="button" className="knopf knopf--leise" onClick={onAbbrechen}>Abbrechen</button>
            <button type="button" className="knopf knopf--leise rot" onClick={() => setFehler(onLoeschen(bearbeitet))}>Löschen</button>
          </>
        )}
      </div>
      {fehler && <p className="eingabe__fehler" role="alert">{fehler}</p>}
    </form>
  )
}
