import { useState, type FormEvent } from 'react'
import { api, ApiFehler, type Kassenbuch } from './api.ts'

interface Props {
  onAngelegt: (buch: Kassenbuch, meldung?: string) => void
  onAbbrechen?: () => void
}

type Vorschau = Awaited<ReturnType<typeof api.importVorschau>>

/** Neues Kassenbuch anlegen oder aus einer FGS-Datei (.Cdb) importieren. */
export function BuchAnlegen({ onAngelegt, onAbbrechen }: Props) {
  const [art, setArt] = useState<'neu' | 'import'>('neu')
  const [name, setName] = useState('Hauptkasse')
  const [firma, setFirma] = useState('')
  const [datei, setDatei] = useState<File | null>(null)
  const [vorschau, setVorschau] = useState<Vorschau | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  async function mitFehlern(aktion: () => Promise<void>) {
    setLaeuft(true)
    setFehler(null)
    try {
      await aktion()
    } catch (err) {
      setFehler(err instanceof ApiFehler ? err.message : 'Unbekannter Fehler.')
    } finally {
      setLaeuft(false)
    }
  }

  function dateiGewaehlt(f: File | null) {
    setDatei(f)
    setVorschau(null)
    if (f) void mitFehlern(async () => setVorschau(await api.importVorschau(f)))
  }

  function absenden(e: FormEvent) {
    e.preventDefault()
    void mitFehlern(async () => {
      if (art === 'neu') {
        onAngelegt(await api.buchAnlegen({ name, firma }))
      } else if (datei) {
        const r = await api.importieren(datei, name)
        onAngelegt(r.buch, `${r.anzahl} Buchungen importiert und bis zur letzten Buchung festgeschrieben.`)
      }
    })
  }

  return (
    <form className="buch-anlegen" onSubmit={absenden}>
      <h2>Kassenbuch anlegen</h2>
      <div className="umschalter" role="radiogroup" aria-label="Art">
        <label className={art === 'neu' ? 'ist-aktiv' : ''}>
          <input type="radio" name="art" checked={art === 'neu'} onChange={() => setArt('neu')} />
          Neu beginnen
        </label>
        <label className={art === 'import' ? 'ist-aktiv' : ''}>
          <input type="radio" name="art" checked={art === 'import'} onChange={() => setArt('import')} />
          Aus FGS übernehmen
        </label>
      </div>

      <label className="feld">
        <span>Name der Kasse</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="z. B. Hauptkasse" />
      </label>

      {art === 'neu' ? (
        <label className="feld">
          <span>Firma</span>
          <input value={firma} onChange={(e) => setFirma(e.target.value)} placeholder="erscheint auf dem Ausdruck" />
        </label>
      ) : (
        <>
          <label className="feld">
            <span>Datei aus FGS Kassenbuch (.Cdb)</span>
            <input type="file" accept=".cdb,.Cdb" onChange={(e) => dateiGewaehlt(e.target.files?.[0] ?? null)} required />
          </label>
          {vorschau && (
            <div className="vorschau" aria-live="polite">
              <p>
                <strong>{vorschau.anzahl} Buchungen</strong> gefunden
                {vorschau.besitzer ? ` für ${[vorschau.besitzer.name1, vorschau.besitzer.name2].filter(Boolean).join(' ')}` : ''}.
                Sie werden unverändert übernommen und festgeschrieben.
              </p>
              {vorschau.hinweise.length > 0 && (
                <>
                  <p>Bitte prüfen:</p>
                  <ul>{vorschau.hinweise.map((h) => <li key={h}>{h}</li>)}</ul>
                </>
              )}
            </div>
          )}
        </>
      )}

      {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}

      <div className="erfassen__knoepfe">
        <button type="submit" className="knopf knopf--haupt" disabled={laeuft || (art === 'import' && !vorschau)}>
          {art === 'neu' ? 'Kassenbuch anlegen' : 'Importieren'}
        </button>
        {onAbbrechen && <button type="button" className="knopf" onClick={onAbbrechen}>Abbrechen</button>}
      </div>
    </form>
  )
}
