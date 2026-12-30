import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiFehler, type Benutzer, type Kassenbuch as Buch } from './api.ts'
import { Bereichswahl } from './Bereichswahl.tsx'
import { BuchAnlegen } from './BuchAnlegen.tsx'
import { formatiereEuro } from './domain/geld.ts'
import { haeufigeBuchungstexte, monatsseite, naechsteNr, steuerUebersicht, type Buchung } from './domain/kassenbuch.ts'
import { datumLang, heuteIso, monatsTitel, tagMonat, verschiebeMonat } from './datum.ts'
import { Druckansicht } from './Druckansicht.tsx'
import { Erfassen, type Entwurf } from './Erfassen.tsx'
import { Rechnungen } from './rechnungen/Rechnungen.tsx'
import { Verwaltung } from './Verwaltung.tsx'

const NEUES_BUCH = '__neu'
const MERKER = 'kassenbuch.aktiv'

const meldungAus = (err: unknown) => (err instanceof ApiFehler ? err.message : 'Unbekannter Fehler.')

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

interface Props {
  benutzer: Benutzer
  onAbmelden: () => void
}

export function Arbeitsbereich({ benutzer, onAbmelden }: Props) {
  const [buecher, setBuecher] = useState<Buch[] | null>(null)
  const [aktivId, setAktivId] = useState<number | null>(() => Number(localStorage.getItem(MERKER)) || null)
  const [ladeFehler, setLadeFehler] = useState<string | null>(null)
  const [verwaltungOffen, setVerwaltungOffen] = useState(false)
  const [rechnungenOffen, setRechnungenOffen] = useState(false)

  useEffect(() => {
    api.buecher().then(setBuecher, (e) => setLadeFehler(meldungAus(e)))
  }, [])

  if (ladeFehler) return <p className="lade-hinweis" role="alert">{ladeFehler}</p>
  if (!buecher) return <p className="lade-hinweis">Lade Kassenbücher …</p>

  function angelegt(buch: Buch) {
    setBuecher((alt) => [...(alt ?? []), buch].sort((a, b) => a.name.localeCompare(b.name)))
    waehle(buch.id)
  }
  function waehle(id: number) {
    localStorage.setItem(MERKER, String(id))
    setAktivId(id)
  }

  if (rechnungenOffen) {
    return <Rechnungen buecher={buecher} onZurueck={() => setRechnungenOffen(false)} />
  }

  if (verwaltungOffen) {
    return (
      <Verwaltung
        benutzer={benutzer}
        buecher={buecher}
        onBuecherGeaendert={setBuecher}
        onZurueck={() => setVerwaltungOffen(false)}
      />
    )
  }

  if (buecher.length === 0) {
    return (
      <main className="anmeldung">
        <div className="anmeldung__karte">
          <BuchAnlegen onAngelegt={angelegt} />
          <button type="button" className="knopf" onClick={() => setRechnungenOffen(true)}>Rechnungen</button>
          <button type="button" className="knopf" onClick={() => setVerwaltungOffen(true)}>Verwaltung</button>
          <button type="button" className="knopf" onClick={onAbmelden}>Abmelden</button>
        </div>
      </main>
    )
  }

  const aktiv = buecher.find((b) => b.id === aktivId) ?? buecher[0]
  return (
    <KassenbuchAnsicht
      key={aktiv.id}
      buchId={aktiv.id}
      buecher={buecher}
      benutzer={benutzer}
      onWaehle={waehle}
      onAngelegt={angelegt}
      onAbmelden={onAbmelden}
      onVerwaltung={() => setVerwaltungOffen(true)}
      onRechnungen={() => setRechnungenOffen(true)}
    />
  )
}

interface AnsichtProps {
  buchId: number
  buecher: Buch[]
  benutzer: Benutzer
  onWaehle: (id: number) => void
  onAngelegt: (buch: Buch) => void
  onAbmelden: () => void
  onVerwaltung: () => void
  onRechnungen: () => void
}

function KassenbuchAnsicht({ buchId, buecher, benutzer, onWaehle, onAngelegt, onAbmelden, onVerwaltung, onRechnungen }: AnsichtProps) {
  const [buch, setBuch] = useState<Buch | null>(null)
  const [buchungen, setBuchungen] = useState<Buchung[]>([])
  const [monat, setMonat] = useState(() => heuteIso().slice(0, 7))
  const [bearbeitet, setBearbeitet] = useState<Buchung | null>(null)
  const [blattOffen, setBlattOffen] = useState(false)
  const [neuId, setNeuId] = useState<string | null>(null)
  const [dialog, setDialog] = useState(false)
  const [meldung, setMeldung] = useState<string | null>(null)

  const laden = useCallback(async () => {
    try {
      const d = await api.buch(buchId)
      setBuch(d.buch)
      setBuchungen(d.buchungen)
    } catch (e) {
      setMeldung(meldungAus(e))
    }
  }, [buchId])

  useEffect(() => {
    let gueltig = true
    api.buch(buchId).then(
      (d) => {
        if (!gueltig) return
        setBuch(d.buch)
        setBuchungen(d.buchungen)
      },
      (e) => gueltig && setMeldung(meldungAus(e)),
    )
    return () => {
      gueltig = false
    }
  }, [buchId])

  const seite = useMemo(() => monatsseite(buchungen, monat), [buchungen, monat])
  const steuer = useMemo(() => steuerUebersicht(seite.zeilen), [seite.zeilen])
  const kategorien = useMemo(() => kategorienNachHaeufigkeit(buchungen), [buchungen])
  const vorschlaege = useMemo(() => haeufigeBuchungstexte(buchungen), [buchungen])
  const offene = buchungen.filter((b) => !b.festgeschrieben && b.datum <= heuteIso())

  function schliesseErfassung() {
    setBearbeitet(null)
    setBlattOffen(false)
  }

  async function nachAenderung(id: string | null, datum?: string) {
    await laden()
    setNeuId(id)
    if (datum) setMonat(datum.slice(0, 7))
  }

  async function speichere(entwurf: Entwurf): Promise<string | null> {
    try {
      const b = bearbeitet ? await api.aendern(buchId, bearbeitet.id, entwurf) : await api.buchen(buchId, entwurf)
      await nachAenderung(b.id, b.datum)
      if (bearbeitet) schliesseErfassung()
      return null
    } catch (e) {
      return meldungAus(e)
    }
  }

  async function loesche(b: Buchung): Promise<string | null> {
    if (!window.confirm(`Buchung Nr. ${b.nr} löschen? Die Nummer bleibt belegt; die Löschung wird protokolliert.`)) return null
    try {
      await api.loeschen(buchId, b.id)
      await nachAenderung(null)
      schliesseErfassung()
      return null
    } catch (e) {
      return meldungAus(e)
    }
  }

  async function storniere(b: Buchung): Promise<string | null> {
    if (!window.confirm(`Buchung Nr. ${b.nr} stornieren? Es wird eine Gegenbuchung mit heutigem Datum angelegt.`)) return null
    try {
      const s = await api.stornieren(buchId, b.id)
      await nachAenderung(s.id, s.datum)
      schliesseErfassung()
      return null
    } catch (e) {
      return meldungAus(e)
    }
  }

  async function festschreiben() {
    const heute = heuteIso()
    const text = `${offene.length} Buchung${offene.length === 1 ? '' : 'en'} bis ${datumLang(heute)} festschreiben?\n\nFestgeschriebene Buchungen lassen sich danach nicht mehr ändern oder löschen, nur noch stornieren.`
    if (!window.confirm(text)) return
    try {
      await api.festschreiben(buchId, heute)
      await laden()
      schliesseErfassung()
    } catch (e) {
      setMeldung(meldungAus(e))
    }
  }

  const stichtag = letzterTagImMonat(monat)

  return (
    <div className={`app${blattOffen || bearbeitet ? ' blatt-offen' : ''}`}>
      <main className="haupt">
        <Bereichswahl aktiv="buchhaltung" onWechsel={(b) => b === 'rechnungen' && onRechnungen()} />
        <header className="kopf">
          <div className="kopf__buch">
            <span className="kopf__firma">
              {buch?.firma || benutzer.name}
              <button type="button" className="text-knopf" onClick={onVerwaltung}>Verwaltung</button>
              <button type="button" className="text-knopf" onClick={onAbmelden}>Abmelden</button>
            </span>
            <label className="buchwahl">
              <span className="sr-only">Kassenbuch wählen</span>
              <select
                value={buchId}
                onChange={(e) => (e.target.value === NEUES_BUCH ? setDialog(true) : onWaehle(Number(e.target.value)))}
              >
                {buecher.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                <option value={NEUES_BUCH}>Weiteres Kassenbuch …</option>
              </select>
            </label>
          </div>
          <nav className="monatswahl" aria-label="Monat wählen">
            <button type="button" onClick={() => setMonat(verschiebeMonat(monat, -1))} aria-label="Vormonat">‹</button>
            <span>{monatsTitel(monat)}</span>
            <button type="button" onClick={() => setMonat(verschiebeMonat(monat, 1))} aria-label="Folgemonat">›</button>
          </nav>
          <div className="kopf__aktionen">
            <a className="knopf" href={api.druckUrl(buchId, monat)} target="_blank" rel="noopener">Drucken</a>
            <button type="button" className="knopf" disabled={offene.length === 0} onClick={festschreiben}>
              Festschreiben
            </button>
          </div>
        </header>

        {meldung && (
          <p className="meldung" role="status">
            {meldung}
            <button type="button" className="knopf" onClick={() => setMeldung(null)}>Ausblenden</button>
          </p>
        )}

        {seite.zeilen.some((z) => z.bestand < 0) && (
          <p className="meldung meldung--warnung" role="status">
            Der Kassenbestand ist in diesem Monat zeitweise negativ ({tagMonat(seite.zeilen.find((z) => z.bestand < 0)!.datum)}).
            Das stammt aus festgeschriebenen oder importierten Buchungen. Neue Ausgaben, die das Minus vergrößern, sind gesperrt.
          </p>
        )}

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
                    onClick={() => setBearbeitet(z)}
                    aria-label={`Buchung ${z.nr} ${z.festgeschrieben ? 'ansehen' : 'bearbeiten'}: ${z.beschreibung}`}
                  >
                    <span className="j-datum">{tagMonat(z.datum)}</span>
                    <span className="j-nr">
                      <span>{z.nr}</span>
                      <small>{z.beleg || 'ohne Beleg'}</small>
                    </span>
                    <span className="j-text">
                      <span className="j-titel">
                        {z.beschreibung}
                        {z.storniertDurch && <span className="marke marke--storno">storniert</span>}
                      </span>
                      <small>{z.kategorie}</small>
                    </span>
                    <span className="j-mwst r">
                      <span>{z.mwst} %</span>
                      {z.mwstBetrag > 0 && <small>{formatiereEuro(z.mwstBetrag)}</small>}
                    </span>
                    <span className="j-ein r">{z.richtung === 'eingang' ? formatiereEuro(z.betrag) : ''}</span>
                    <span className="j-aus r">{z.richtung === 'ausgang' ? formatiereEuro(z.betrag) : ''}</span>
                    <span className={`j-bestand r${z.bestand < 0 ? ' ist-negativ' : ''}`}>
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
          vorschlaege={vorschlaege}
          onSpeichern={speichere}
          onLoeschen={loesche}
          onStornieren={storniere}
          onAbbrechen={schliesseErfassung}
        />
      </aside>

      <Druckansicht
        buch={buch}
        benutzerName={benutzer.name}
        monat={monat}
        uebertrag={seite.uebertrag}
        zeilen={seite.zeilen}
        eingaenge={seite.eingaenge}
        ausgaenge={seite.ausgaenge}
        endbestand={seite.endbestand}
        steuer={steuer}
      />

      {dialog && (
        <div className="dialog" role="dialog" aria-modal="true" aria-label="Kassenbuch anlegen">
          <div className="dialog__inhalt">
            <BuchAnlegen
              onAngelegt={(b, text) => {
                setDialog(false)
                onAngelegt(b)
                if (text) setMeldung(text)
              }}
              onAbbrechen={() => setDialog(false)}
            />
          </div>
        </div>
      )}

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
