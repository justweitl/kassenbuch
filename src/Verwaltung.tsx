import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api, ApiFehler, type Benutzer, type Kassenbuch } from './api.ts'

/** Die letzten 11 Jahre (Aufbewahrungsfrist 10 Jahre), beim Laden der Seite ermittelt */
const JAHRE = Array.from({ length: 11 }, (_, i) => String(new Date().getFullYear() - i))

const meldungAus = (err: unknown) => (err instanceof ApiFehler ? err.message : 'Unbekannter Fehler.')

/** Formular-Hülle: zeigt Fehler und Erfolg, sperrt während der Anfrage */
function useAktion() {
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const [erfolg, setErfolg] = useState<string | null>(null)
  async function ausfuehren(f: () => Promise<string | void>) {
    setLaeuft(true)
    setFehler(null)
    setErfolg(null)
    try {
      setErfolg((await f()) ?? null)
    } catch (e) {
      setFehler(meldungAus(e))
    } finally {
      setLaeuft(false)
    }
  }
  const meldungen = (
    <>
      {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}
      {erfolg && <p className="erfolg" role="status">{erfolg}</p>}
    </>
  )
  return { laeuft, ausfuehren, meldungen }
}

interface Props {
  benutzer: Benutzer
  buecher: Kassenbuch[]
  onBuecherGeaendert: (buecher: Kassenbuch[]) => void
  onZurueck: () => void
}

export function Verwaltung({ benutzer, buecher, onBuecherGeaendert, onZurueck }: Props) {
  return (
    <main className="verwaltung">
      <header className="verwaltung__kopf">
        <button type="button" className="knopf" onClick={onZurueck}>‹ Zurück zum Kassenbuch</button>
        <h1>Verwaltung</h1>
      </header>

      <Abschnitt titel="Kassenbücher">
        {buecher.length === 0 && <p className="leise">Noch keine Kassenbücher.</p>}
        {buecher.map((b) => (
          <BuchKarte
            key={b.id}
            buch={b}
            onGeaendert={(neu) => onBuecherGeaendert(buecher.map((x) => (x.id === neu.id ? neu : x)))}
            onGeloescht={() => onBuecherGeaendert(buecher.filter((x) => x.id !== b.id))}
          />
        ))}
      </Abschnitt>

      {benutzer.istAdmin && (
        <Abschnitt titel="Benutzer">
          <BenutzerVerwaltung ich={benutzer} />
        </Abschnitt>
      )}

      <Abschnitt titel="Mein Passwort">
        <PasswortAendern />
      </Abschnitt>
    </main>
  )
}

function Abschnitt({ titel, children }: { titel: string; children: ReactNode }) {
  return (
    <section className="abschnitt">
      <h2>{titel}</h2>
      {children}
    </section>
  )
}

function BuchKarte({ buch, onGeaendert, onGeloescht }: { buch: Kassenbuch; onGeaendert: (b: Kassenbuch) => void; onGeloescht: () => void }) {
  const [felder, setFelder] = useState({ name: buch.name, firma: buch.firma, inhaber: buch.inhaber, strasse: buch.strasse, plz: buch.plz, ort: buch.ort })
  const [jahr, setJahr] = useState('alle')
  const [loeschName, setLoeschName] = useState('')
  const [loeschenOffen, setLoeschenOffen] = useState(false)
  const speichern = useAktion()
  const loeschen = useAktion()

  const setze = (k: keyof typeof felder) => (e: { target: { value: string } }) => setFelder((f) => ({ ...f, [k]: e.target.value }))

  function absenden(e: FormEvent) {
    e.preventDefault()
    void speichern.ausfuehren(async () => {
      onGeaendert(await api.buchAendern(buch.id, felder))
      return 'Gespeichert.'
    })
  }

  function loeschenBestaetigt(e: FormEvent) {
    e.preventDefault()
    void loeschen.ausfuehren(async () => {
      await api.buchLoeschen(buch.id, loeschName)
      onGeloescht()
    })
  }

  return (
    <article className="karte">
      <form className="karte__formular" onSubmit={absenden}>
        <h3>{buch.name}</h3>
        <p className="leise">
          {buch.festgeschriebenBis ? `Festgeschrieben bis ${buch.festgeschriebenBis.split('-').reverse().join('.')}` : 'Noch nichts festgeschrieben'}
        </p>
        <div className="raster">
          <label className="feld"><span>Name der Kasse</span><input value={felder.name} onChange={setze('name')} required /></label>
          <label className="feld"><span>Firma</span><input value={felder.firma} onChange={setze('firma')} /></label>
          <label className="feld"><span>Inhaber</span><input value={felder.inhaber} onChange={setze('inhaber')} /></label>
          <label className="feld"><span>Straße</span><input value={felder.strasse} onChange={setze('strasse')} /></label>
          <label className="feld"><span>PLZ</span><input value={felder.plz} onChange={setze('plz')} /></label>
          <label className="feld"><span>Ort</span><input value={felder.ort} onChange={setze('ort')} /></label>
        </div>
        {speichern.meldungen}
        <div className="zeile-knoepfe">
          <button type="submit" className="knopf knopf--haupt-klein" disabled={speichern.laeuft}>Änderungen speichern</button>
        </div>
      </form>

      <div className="karte__export">
        <h4>Exportieren</h4>
        <div className="zeile-knoepfe">
          <label className="feld feld--inline">
            <span>Zeitraum</span>
            <select value={jahr} onChange={(e) => setJahr(e.target.value)}>
              <option value="alle">Alle Buchungen</option>
              {JAHRE.map((j) => <option key={j} value={j}>Jahr {j}</option>)}
            </select>
          </label>
          <a className="knopf" href={jahr === 'alle' ? api.exportCsvUrl(buch.id) : api.exportCsvUrl(buch.id, `${jahr}-01-01`, `${jahr}-12-31`)} download>
            CSV für Excel / Steuerberater
          </a>
          <a className="knopf" href={api.exportJsonUrl(buch.id)} download>Vollständige Sicherung (JSON)</a>
        </div>
      </div>

      <div className="karte__gefahr">
        {!loeschenOffen ? (
          <button type="button" className="knopf knopf--loeschen" onClick={() => setLoeschenOffen(true)}>Kassenbuch löschen …</button>
        ) : (
          <form onSubmit={loeschenBestaetigt} className="loeschen">
            <p>
              Das Kassenbuch wird mit allen Buchungen und dem Protokoll <strong>endgültig gelöscht</strong>.
              Geschäftliche Kassenbücher müssen 10 Jahre aufbewahrt werden: Lade vorher die vollständige Sicherung herunter.
            </p>
            <label className="feld">
              <span>Zur Bestätigung „{buch.name}“ eingeben</span>
              <input value={loeschName} onChange={(e) => setLoeschName(e.target.value)} autoComplete="off" />
            </label>
            {loeschen.meldungen}
            <div className="zeile-knoepfe">
              <button type="submit" className="knopf knopf--gefahr" disabled={loeschen.laeuft || loeschName.trim() !== buch.name}>Endgültig löschen</button>
              <button type="button" className="knopf" onClick={() => { setLoeschenOffen(false); setLoeschName('') }}>Abbrechen</button>
            </div>
          </form>
        )}
      </div>
    </article>
  )
}

function BenutzerVerwaltung({ ich }: { ich: Benutzer }) {
  const [liste, setListe] = useState<Benutzer[] | null>(null)
  const [neu, setNeu] = useState({ name: '', anmeldename: '', passwort: '' })
  const anlegen = useAktion()

  useEffect(() => {
    api.benutzerListe().then(setListe, () => setListe([]))
  }, [])

  function absenden(e: FormEvent) {
    e.preventDefault()
    void anlegen.ausfuehren(async () => {
      const b = await api.benutzerAnlegen(neu)
      setListe((l) => [...(l ?? []), b])
      setNeu({ name: '', anmeldename: '', passwort: '' })
      return `${b.name} wurde angelegt.`
    })
  }

  return (
    <>
      <ul className="benutzerliste">
        {liste?.map((b) => (
          <BenutzerZeile key={b.id} benutzer={b} istIch={b.id === ich.id} onGeaendert={(n) => setListe((l) => l?.map((x) => (x.id === n.id ? n : x)) ?? null)} />
        ))}
      </ul>

      <form className="karte karte__formular" onSubmit={absenden}>
        <h3>Neues Benutzerkonto</h3>
        <div className="raster">
          <label className="feld"><span>Name</span><input value={neu.name} onChange={(e) => setNeu({ ...neu, name: e.target.value })} required /></label>
          <label className="feld"><span>Anmeldename (mindestens 2 Zeichen)</span><input value={neu.anmeldename} onChange={(e) => setNeu({ ...neu, anmeldename: e.target.value })} autoCapitalize="none" autoComplete="off" required /></label>
          <label className="feld"><span>Start-Passwort (mindestens 10 Zeichen)</span><input type="password" value={neu.passwort} onChange={(e) => setNeu({ ...neu, passwort: e.target.value })} autoComplete="new-password" required /></label>
        </div>
        {anlegen.meldungen}
        <div className="zeile-knoepfe">
          <button type="submit" className="knopf knopf--haupt-klein" disabled={anlegen.laeuft}>Konto anlegen</button>
        </div>
      </form>
    </>
  )
}

function BenutzerZeile({ benutzer, istIch, onGeaendert }: { benutzer: Benutzer; istIch: boolean; onGeaendert: (b: Benutzer) => void }) {
  const [offen, setOffen] = useState(false)
  const [passwort, setPasswort] = useState('')
  const aktion = useAktion()

  function zuruecksetzen(e: FormEvent) {
    e.preventDefault()
    void aktion.ausfuehren(async () => {
      await api.passwortZuruecksetzen(benutzer.id, passwort)
      setPasswort('')
      setOffen(false)
      return `Passwort für ${benutzer.name} wurde geändert. Bestehende Anmeldungen wurden beendet.`
    })
  }

  return (
    <li className="benutzer">
      <div className="benutzer__kopf">
        <span>
          <strong>{benutzer.name}</strong> <span className="leise">{benutzer.anmeldename}</span>
          {benutzer.istAdmin && <span className="marke">Admin</span>}
          {istIch && <span className="marke">Du</span>}
        </span>
        <span className="zeile-knoepfe">
          {!istIch && (
            <button
              type="button"
              className="knopf"
              disabled={aktion.laeuft}
              onClick={() => aktion.ausfuehren(async () => onGeaendert(await api.benutzerAendern(benutzer.id, { istAdmin: !benutzer.istAdmin })))}
            >
              {benutzer.istAdmin ? 'Admin-Recht entziehen' : 'Zum Admin machen'}
            </button>
          )}
          <button type="button" className="knopf" onClick={() => setOffen(!offen)}>Passwort zurücksetzen</button>
        </span>
      </div>
      {offen && (
        <form className="benutzer__passwort" onSubmit={zuruecksetzen}>
          <label className="feld">
            <span>Neues Passwort für {benutzer.name} (mindestens 10 Zeichen)</span>
            <input type="password" value={passwort} onChange={(e) => setPasswort(e.target.value)} autoComplete="new-password" required />
          </label>
          <button type="submit" className="knopf knopf--haupt-klein" disabled={aktion.laeuft}>Passwort setzen</button>
        </form>
      )}
      {aktion.meldungen}
    </li>
  )
}

function PasswortAendern() {
  const [alt, setAlt] = useState('')
  const [neu, setNeu] = useState('')
  const [wiederholung, setWiederholung] = useState('')
  const aktion = useAktion()

  function absenden(e: FormEvent) {
    e.preventDefault()
    void aktion.ausfuehren(async () => {
      if (neu !== wiederholung) throw new ApiFehler(400, 'Die beiden neuen Passwörter stimmen nicht überein.')
      await api.passwortAendern(alt, neu)
      setAlt('')
      setNeu('')
      setWiederholung('')
      return 'Passwort geändert. Andere Anmeldungen wurden beendet.'
    })
  }

  return (
    <form className="karte karte__formular" onSubmit={absenden}>
      <div className="raster">
        <label className="feld"><span>Bisheriges Passwort</span><input type="password" value={alt} onChange={(e) => setAlt(e.target.value)} autoComplete="current-password" required /></label>
        <label className="feld"><span>Neues Passwort (mindestens 10 Zeichen)</span><input type="password" value={neu} onChange={(e) => setNeu(e.target.value)} autoComplete="new-password" required /></label>
        <label className="feld"><span>Neues Passwort wiederholen</span><input type="password" value={wiederholung} onChange={(e) => setWiederholung(e.target.value)} autoComplete="new-password" required /></label>
      </div>
      {aktion.meldungen}
      <div className="zeile-knoepfe">
        <button type="submit" className="knopf knopf--haupt-klein" disabled={aktion.laeuft}>Passwort ändern</button>
      </div>
    </form>
  )
}
