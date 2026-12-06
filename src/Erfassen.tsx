import { useId, useState, type FormEvent } from 'react'
import { formatiereEuro, istMwstSatz, MWST_SAETZE, parseEuro, zerlegeBrutto, type MwstSatz } from './domain/geld.ts'
import type { Buchung, Richtung, Vorschlag } from './domain/kassenbuch.ts'
import { heuteIso, verschiebeTag } from './datum.ts'

export type Entwurf = Pick<Buchung, 'datum' | 'beleg' | 'beschreibung' | 'kategorie' | 'mwst' | 'richtung' | 'betrag'>

interface Props {
  bearbeitet: Buchung | null
  naechsteNr: number
  kategorien: string[]
  /** Häufig genutzte Buchungstexte zum schnellen Übernehmen */
  vorschlaege: Vorschlag[]
  /** Gibt eine Fehlermeldung zurück, wenn nicht gespeichert werden konnte. */
  onSpeichern: (entwurf: Entwurf) => Promise<string | null>
  onLoeschen: (buchung: Buchung) => Promise<string | null>
  onStornieren: (buchung: Buchung) => Promise<string | null>
  onAbbrechen: () => void
}

const TASTEN = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫']
const istTouch = () => window.matchMedia('(pointer: coarse)').matches

function tippe(betrag: string, taste: string) {
  if (taste === '⌫') return betrag.slice(0, -1)
  if (taste === ',') return betrag.includes(',') ? betrag : `${betrag || '0'},`
  if (/,\d\d$/.test(betrag)) return betrag
  if (betrag === '0') return taste
  return betrag.length >= 9 ? betrag : betrag + taste
}

export function Erfassen({ bearbeitet, naechsteNr, kategorien, vorschlaege, onSpeichern, onLoeschen, onStornieren, onAbbrechen }: Props) {
  const id = useId()
  const [richtung, setRichtung] = useState<Richtung>(bearbeitet?.richtung ?? 'ausgang')
  const [betrag, setBetrag] = useState(bearbeitet ? (bearbeitet.betrag / 100).toFixed(2).replace('.', ',') : '')
  const [beschreibung, setBeschreibung] = useState(bearbeitet?.beschreibung ?? '')
  const [beleg, setBeleg] = useState(bearbeitet?.beleg ?? '')
  const [kategorie, setKategorie] = useState(bearbeitet?.kategorie ?? '')
  const [datum, setDatum] = useState(bearbeitet?.datum ?? heuteIso())
  const [mwst, setMwst] = useState<MwstSatz>(bearbeitet && istMwstSatz(bearbeitet.mwst) ? bearbeitet.mwst : 19)
  const [fehler, setFehler] = useState<string | null>(null)
  const [touch] = useState(istTouch)

  const heute = heuteIso()
  const gestern = verschiebeTag(heute, -1)
  const schnellKategorien = kategorien.slice(0, 6)
  const artName = richtung === 'ausgang' ? 'Ausgabe' : 'Einnahme'
  const cent = parseEuro(betrag)
  const teile = cent ? zerlegeBrutto(cent, mwst) : null
  const nettoHinweis = teile
    ? `Netto ${formatiereEuro(teile.netto)} + ${mwst} % ${richtung === 'ausgang' ? 'Vorsteuer' : 'USt'} ${formatiereEuro(teile.mwst)}`
    : 'Bruttobetrag laut Beleg'

  /** Vorschlag übernehmen: Text, Kategorie, Art und MwSt-Satz; der Betrag bleibt frei */
  function vorschlagUebernehmen(v: Vorschlag) {
    setBeschreibung(v.beschreibung)
    setKategorie(v.kategorie)
    setRichtung(v.richtung)
    if (istMwstSatz(v.mwst)) setMwst(v.mwst)
    setFehler(null)
  }

  const [laeuft, setLaeuft] = useState(false)
  const gesperrt = bearbeitet?.festgeschrieben ?? false
  const istStorniert = Boolean(bearbeitet?.storniertDurch)
  const istStorno = Boolean(bearbeitet?.stornoVon)

  async function aktion(f: () => Promise<string | null>) {
    setLaeuft(true)
    try {
      setFehler(await f())
    } finally {
      setLaeuft(false)
    }
  }

  async function absenden(e: FormEvent) {
    e.preventDefault()
    if (gesperrt) return
    const cent = parseEuro(betrag)
    if (cent === null || cent === 0) return setFehler('Betrag fehlt. Tippe ein, wie viel Geld bewegt wurde, z. B. 12,50.')
    if (!beschreibung.trim()) return setFehler('Buchungstext fehlt. Beschreibe kurz den Geschäftsvorfall.')
    setLaeuft(true)
    const meldung = await onSpeichern({ datum, beleg: beleg.trim(), beschreibung: beschreibung.trim(), kategorie: kategorie.trim(), mwst, richtung, betrag: cent })
    setLaeuft(false)
    setFehler(meldung)
    if (!meldung && !bearbeitet) {
      setBetrag('')
      setBeschreibung('')
      setBeleg('')
    }
  }

  return (
    <form className="erfassen" onSubmit={absenden} aria-labelledby={`${id}-titel`}>
      <header className="erfassen__kopf">
        <h2 id={`${id}-titel`}>{bearbeitet ? (gesperrt ? `Buchung ${bearbeitet.nr}` : `Buchung ${bearbeitet.nr} ändern`) : 'Neue Buchung'}</h2>
        <span className="erfassen__nr">Nr. {bearbeitet?.nr ?? naechsteNr}</span>
      </header>

      {gesperrt && (
        <p className="erfassen__hinweis">
          {istStorniert
            ? 'Diese Buchung ist festgeschrieben und wurde bereits storniert.'
            : istStorno
              ? 'Dies ist eine Stornobuchung. Sie ist festgeschrieben.'
              : 'Diese Buchung ist festgeschrieben. Ändern oder Löschen ist nicht mehr möglich; ein Fehler wird per Storno (Gegenbuchung mit heutigem Datum) korrigiert.'}
        </p>
      )}

      <fieldset className="erfassen__felder" disabled={gesperrt}>
      <div className="umschalter umschalter--art" role="radiogroup" aria-label="Art">
        {(['ausgang', 'eingang'] as const).map((r) => (
          <label key={r} className={richtung === r ? 'ist-aktiv' : ''} data-art={r}>
            <input type="radio" name={`${id}-art`} checked={richtung === r} onChange={() => setRichtung(r)} />
            {r === 'ausgang' ? 'Ausgabe' : 'Einnahme'}
          </label>
        ))}
      </div>

      <label className="betrag" data-art={richtung}>
        <span className="sr-only">Betrag in Euro</span>
        <input
          value={betrag}
          onChange={(e) => setBetrag(e.target.value)}
          inputMode={touch ? 'none' : 'decimal'}
          placeholder="0,00"
          autoComplete="off"
          name="betrag"
        />
        <span className="betrag__euro" aria-hidden="true">€</span>
      </label>
      <p className="betrag__netto" aria-live="polite">{nettoHinweis}</p>

      {touch && (
        <div className="tastatur" aria-label="Ziffernblock">
          {TASTEN.map((t) => (
            <button key={t} type="button" onClick={() => setBetrag((b) => tippe(b, t))} aria-label={t === '⌫' ? 'Letzte Ziffer löschen' : t}>
              {t}
            </button>
          ))}
        </div>
      )}

      <div className="erfassen__paar">
        <label className="feld">
          <span>Buchungstext</span>
          <input value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} placeholder="z. B. Druckerpapier" autoComplete="off" />
        </label>
        <label className="feld">
          <span>Beleg-Nr.</span>
          <input value={beleg} onChange={(e) => setBeleg(e.target.value)} placeholder="z. B. Q-104" autoComplete="off" />
        </label>
      </div>

      {!bearbeitet && vorschlaege.length > 0 && (
        <div className="vorschlaege" role="group" aria-label="Häufig genutzte Buchungstexte">
          {vorschlaege.map((v) => {
            const aktiv = v.beschreibung === beschreibung.trim()
            return (
              <button
                key={v.beschreibung}
                type="button"
                className={`vorschlag${aktiv ? ' ist-aktiv' : ''}${v.richtung === 'eingang' ? ' vorschlag--eingang' : ''}`}
                aria-pressed={aktiv}
                title={`${v.beschreibung} (${v.richtung === 'eingang' ? 'Einnahme' : 'Ausgabe'}${v.kategorie ? `, ${v.kategorie}` : ''}, ${v.mwst} %)`}
                onClick={() => vorschlagUebernehmen(v)}
              >
                <span className="vorschlag__text">{v.beschreibung}</span>
              </button>
            )
          })}
        </div>
      )}

      <fieldset className="feld">
        <legend>Kategorie</legend>
        <div className="chips">
          {schnellKategorien.map((k) => (
            <button key={k} type="button" className={`chip${k === kategorie ? ' ist-aktiv' : ''}`} aria-pressed={k === kategorie} onClick={() => setKategorie(k === kategorie ? '' : k)}>
              {k}
            </button>
          ))}
        </div>
        <input value={kategorie} onChange={(e) => setKategorie(e.target.value)} placeholder="Andere Kategorie" list={`${id}-kat`} autoComplete="off" aria-label="Kategorie" />
        <datalist id={`${id}-kat`}>
          {kategorien.map((k) => <option key={k} value={k} />)}
        </datalist>
      </fieldset>

      <div className="erfassen__zeile">
        <fieldset className="feld">
          <legend>Datum</legend>
          <div className="chips">
            <button type="button" className={`chip${datum === heute ? ' ist-aktiv' : ''}`} aria-pressed={datum === heute} onClick={() => setDatum(heute)}>Heute</button>
            <button type="button" className={`chip${datum === gestern ? ' ist-aktiv' : ''}`} aria-pressed={datum === gestern} onClick={() => setDatum(gestern)}>Gestern</button>
            <input type="date" className={`chip chip--datum${datum !== heute && datum !== gestern ? ' ist-aktiv' : ''}`} value={datum} onChange={(e) => e.target.value && setDatum(e.target.value)} aria-label="Anderes Datum" />
          </div>
        </fieldset>
        <fieldset className="feld">
          <legend>MwSt</legend>
          <div className="umschalter" role="radiogroup" aria-label="MwSt-Satz">
            {MWST_SAETZE.map((s) => (
              <label key={s} className={mwst === s ? 'ist-aktiv' : ''}>
                <input type="radio" name={`${id}-mwst`} checked={mwst === s} onChange={() => setMwst(s)} />
                {s} %
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      </fieldset>

      {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}

      <div className="erfassen__knoepfe">
        {gesperrt && bearbeitet ? (
          <>
            {!istStorniert && !istStorno && (
              <button type="button" className="knopf knopf--haupt" disabled={laeuft} onClick={() => aktion(() => onStornieren(bearbeitet))}>
                Buchung stornieren
              </button>
            )}
            <button type="button" className="knopf" onClick={onAbbrechen}>Schließen</button>
          </>
        ) : bearbeitet ? (
          <>
            <button type="submit" className="knopf knopf--haupt" disabled={laeuft}>Änderung speichern</button>
            <button type="button" className="knopf" onClick={onAbbrechen}>Abbrechen</button>
            <button type="button" className="knopf knopf--loeschen" disabled={laeuft} onClick={() => aktion(() => onLoeschen(bearbeitet))}>Löschen</button>
          </>
        ) : (
          <>
            <button type="submit" className="knopf knopf--haupt" disabled={laeuft}>{`${artName} eintragen`}</button>
            <button type="button" className="knopf erfassen__schliessen" onClick={onAbbrechen}>Schließen</button>
          </>
        )}
      </div>
    </form>
  )
}
