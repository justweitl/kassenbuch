import { useEffect, useMemo, useState } from 'react'
import { api, ApiFehler, type Kassenbuch, type Rechnung } from '../api.ts'
import { Bereichswahl } from '../Bereichswahl.tsx'
import { formatiereEuro } from '../domain/geld.ts'
import { datumDe } from './eingabe.ts'
import { RechnungBearbeiten } from './RechnungBearbeiten.tsx'
import { RechnungsEinstellungen } from './RechnungsEinstellungen.tsx'
import { Vorlagen } from './Vorlagen.tsx'

type Reiter = 'rechnungen' | 'vorlagen' | 'einstellungen'
type Filter = 'alle' | 'entwurf' | 'offen' | 'bezahlt'

const STATUS: Record<Rechnung['status'], string> = {
  entwurf: 'Entwurf',
  gestellt: 'Offen',
  bezahlt: 'Bezahlt',
  storniert: 'Storniert',
}

interface Props {
  buecher: Kassenbuch[]
  onZurueck: () => void
}

export function Rechnungen({ buecher, onZurueck }: Props) {
  const [reiter, setReiter] = useState<Reiter>('rechnungen')
  const [liste, setListe] = useState<Rechnung[] | null>(null)
  const [offen, setOffen] = useState<number | null>(null)
  const [filter, setFilter] = useState<Filter>('alle')
  const [fehler, setFehler] = useState<string | null>(null)

  useEffect(() => {
    api.rechnungen().then(setListe, (e) => setFehler(e instanceof ApiFehler ? e.message : 'Unbekannter Fehler.'))
  }, [])

  const gefiltert = useMemo(() => (liste ?? []).filter((r) =>
    filter === 'alle' ? true : filter === 'entwurf' ? r.status === 'entwurf' : filter === 'offen' ? r.status === 'gestellt' : r.status === 'bezahlt'), [liste, filter])
  const offeneSumme = (liste ?? []).filter((r) => r.status === 'gestellt' && r.typ === 'rechnung').reduce((s, r) => s + r.summeBrutto, 0)

  async function neu() {
    try {
      const r = await api.rechnungAnlegen()
      setListe((l) => [r, ...(l ?? [])])
      setOffen(r.id)
    } catch (e) {
      setFehler(e instanceof ApiFehler ? e.message : 'Unbekannter Fehler.')
    }
  }

  function aktualisiert(r: Rechnung) {
    setListe((l) => {
      const ohne = (l ?? []).filter((x) => x.id !== r.id)
      return [r, ...ohne].sort((a, b) => b.datum.localeCompare(a.datum) || b.id - a.id)
    })
  }

  const offeneRechnung = liste?.find((r) => r.id === offen)

  return (
    <main className="verwaltung rechnungen">
      <Bereichswahl aktiv="rechnungen" onWechsel={(b) => b === 'buchhaltung' && onZurueck()} />
      {offeneRechnung && (
        <header className="verwaltung__kopf">
          <button type="button" className="knopf" onClick={() => setOffen(null)}>‹ Alle Rechnungen</button>
        </header>
      )}

      {!offeneRechnung && (
        <nav className="reiter" aria-label="Bereich">
          {(['rechnungen', 'vorlagen', 'einstellungen'] as const).map((r) => (
            <button key={r} type="button" className={reiter === r ? 'ist-aktiv' : ''} aria-current={reiter === r} onClick={() => setReiter(r)}>
              {r === 'rechnungen' ? 'Rechnungen' : r === 'vorlagen' ? 'Vorlagen' : 'Absender & Gestaltung'}
            </button>
          ))}
        </nav>
      )}

      {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}

      {offeneRechnung ? (
        <RechnungBearbeiten
          key={offeneRechnung.id}
          rechnung={offeneRechnung}
          buecher={buecher}
          onGeaendert={aktualisiert}
          onNeu={(r) => {
            aktualisiert(r)
            setOffen(r.id)
          }}
          onGeloescht={() => {
            setListe((l) => (l ?? []).filter((x) => x.id !== offeneRechnung.id))
            setOffen(null)
          }}
        />
      ) : reiter === 'vorlagen' ? (
        <Vorlagen />
      ) : reiter === 'einstellungen' ? (
        <RechnungsEinstellungen />
      ) : (
        <section className="abschnitt">
          <div className="rechnungen__leiste">
            <div className="chips" role="group" aria-label="Filter">
              {(['alle', 'entwurf', 'offen', 'bezahlt'] as const).map((f) => (
                <button key={f} type="button" className={`chip${filter === f ? ' ist-aktiv' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {f === 'alle' ? 'Alle' : f === 'entwurf' ? 'Entwürfe' : f === 'offen' ? 'Offen' : 'Bezahlt'}
                </button>
              ))}
            </div>
            {offeneSumme > 0 && <span className="leise">Offen: <strong>{formatiereEuro(offeneSumme)}</strong></span>}
            <button type="button" className="knopf knopf--haupt-klein" onClick={neu}>Neue Rechnung</button>
          </div>

          {liste === null ? (
            <p className="leise">Lade Rechnungen …</p>
          ) : gefiltert.length === 0 ? (
            <p className="leer">{liste.length === 0 ? 'Noch keine Rechnungen. Lege oben rechts die erste an.' : 'Keine Rechnungen mit diesem Status.'}</p>
          ) : (
            <ul className="rechnungsliste">
              {gefiltert.map((r) => (
                <li key={r.id}>
                  <button type="button" className="rechnungsliste__zeile" onClick={() => setOffen(r.id)}>
                    <span className="rechnungsliste__nr">
                      <strong>{r.nummer ?? 'Entwurf'}</strong>
                      <small>{datumDe(r.datum)}</small>
                    </span>
                    <span className="rechnungsliste__empf">
                      {r.empfName || <em className="leise">ohne Empfänger</em>}
                      {r.typ === 'storno' && <span className="marke marke--storno">Storno</span>}
                    </span>
                    <span className={`status status--${r.status}`}>{STATUS[r.status]}</span>
                    <span className="rechnungsliste__betrag">{formatiereEuro(r.summeBrutto)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  )
}
