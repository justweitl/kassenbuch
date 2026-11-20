import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiFehler, type Rechnungsprofil } from '../api.ts'
import { formatiereNummer } from '../domain/rechnung.ts'

const HEUTE = new Date().toLocaleDateString('sv-SE')
const FARBEN = ['#0a7c72', '#1d4ed8', '#7c3aed', '#b45309', '#be123c', '#1d2422']

/** Absender, Steuer- und Bankdaten, Logo, Farbe und Texte für die eigenen Rechnungen */
export function RechnungsEinstellungen() {
  const [profil, setProfil] = useState<Rechnungsprofil | null>(null)
  const [logoStand, setLogoStand] = useState(() => api.logoUrl())
  const [fehler, setFehler] = useState<string | null>(null)
  const [erfolg, setErfolg] = useState<string | null>(null)

  useEffect(() => {
    api.rechnungsprofil().then(setProfil, (e) => setFehler(e instanceof ApiFehler ? e.message : 'Unbekannter Fehler.'))
  }, [])

  if (!profil) return <p className="leise">{fehler ?? 'Lade Einstellungen …'}</p>

  const setze = <K extends keyof Rechnungsprofil>(k: K, wert: Rechnungsprofil[K]) => setProfil({ ...profil, [k]: wert })
  const text = (k: keyof Rechnungsprofil) => ({
    value: String(profil[k]),
    onChange: (e: { target: { value: string } }) => setze(k, e.target.value as never),
  })

  async function mitMeldung(f: () => Promise<string>) {
    setFehler(null)
    setErfolg(null)
    try {
      setErfolg(await f())
    } catch (e) {
      setFehler(e instanceof ApiFehler ? e.message : 'Unbekannter Fehler.')
    }
  }

  function speichern(e: FormEvent) {
    e.preventDefault()
    void mitMeldung(async () => {
      const { hatLogo, ...daten } = profil!
      void hatLogo
      setProfil(await api.rechnungsprofilSpeichern(daten))
      return 'Einstellungen gespeichert. Sie gelten für neue Rechnungen; bereits gestellte bleiben unverändert.'
    })
  }

  function logoGewaehlt(datei: File | undefined) {
    if (!datei) return
    void mitMeldung(async () => {
      await api.logoHochladen(datei)
      setProfil({ ...profil!, hatLogo: true })
      setLogoStand(api.logoUrl())
      return 'Logo gespeichert.'
    })
  }

  return (
    <form className="abschnitt" onSubmit={speichern}>
      <section className="karte karte__formular">
        <h3>Absender</h3>
        <div className="raster">
          <label className="feld"><span>Firma</span><input {...text('firma')} /></label>
          <label className="feld"><span>Inhaber</span><input {...text('inhaber')} /></label>
          <label className="feld"><span>Straße und Nr.</span><input {...text('strasse')} /></label>
          <label className="feld"><span>PLZ</span><input {...text('plz')} /></label>
          <label className="feld"><span>Ort</span><input {...text('ort')} /></label>
          <label className="feld"><span>Telefon</span><input {...text('telefon')} /></label>
          <label className="feld"><span>E-Mail</span><input {...text('email')} type="email" /></label>
          <label className="feld"><span>Website</span><input {...text('web')} /></label>
        </div>
      </section>

      <section className="karte karte__formular">
        <h3>Steuer und Bank</h3>
        <div className="raster">
          <label className="feld"><span>Steuernummer</span><input {...text('steuernummer')} placeholder="z. B. 12/345/67890" /></label>
          <label className="feld"><span>USt-IdNr. (falls vorhanden)</span><input {...text('ustId')} placeholder="DE…" /></label>
          <label className="feld"><span>Bank</span><input {...text('bank')} /></label>
          <label className="feld"><span>IBAN</span><input {...text('iban')} /></label>
          <label className="feld"><span>BIC</span><input {...text('bic')} /></label>
        </div>
        <label className="haken">
          <input type="checkbox" checked={profil.kleinunternehmer} onChange={(e) => setze('kleinunternehmer', e.target.checked)} />
          Ich bin Kleinunternehmer nach § 19 UStG (Vorgabe für neue Rechnungen: keine Umsatzsteuer)
        </label>
      </section>

      <section className="karte karte__formular">
        <h3>Gestaltung</h3>
        <div className="gestaltung">
          <div className="logo-feld">
            <span className="feld__titel">Logo (PNG oder JPG, höchstens 2 MB)</span>
            <div className="logo-vorschau">
              {profil.hatLogo ? <img src={logoStand} alt="Aktuelles Logo" /> : <span className="leise">Kein Logo</span>}
            </div>
            <div className="zeile-knoepfe">
              <label className="knopf">
                Logo wählen …
                <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => logoGewaehlt(e.target.files?.[0])} />
              </label>
              {profil.hatLogo && (
                <button type="button" className="knopf knopf--loeschen" onClick={() => mitMeldung(async () => {
                  await api.logoEntfernen()
                  setProfil({ ...profil, hatLogo: false })
                  return 'Logo entfernt.'
                })}>Entfernen</button>
              )}
            </div>
          </div>
          <div>
            <span className="feld__titel">Akzentfarbe (Titel, Linien)</span>
            <div className="farben">
              {FARBEN.map((f) => (
                <button key={f} type="button" className={`farbe${profil.akzentfarbe.toLowerCase() === f ? ' ist-aktiv' : ''}`} style={{ background: f }} onClick={() => setze('akzentfarbe', f)} aria-label={`Farbe ${f}`} aria-pressed={profil.akzentfarbe.toLowerCase() === f} />
              ))}
              <label className="farbe farbe--eigene" aria-label="Eigene Farbe">
                <input type="color" value={profil.akzentfarbe} onChange={(e) => setze('akzentfarbe', e.target.value)} />
              </label>
            </div>
          </div>
        </div>
      </section>

      <section className="karte karte__formular">
        <h3>Nummern, Zahlungsziel und Texte</h3>
        <div className="raster">
          <label className="feld">
            <span>Nummernformat ({'{JJJJ}'} Jahr, {'{MM}'} Monat, {'{NR}'} Nummer)</span>
            <input {...text('nummernFormat')} />
          </label>
          <label className="feld">
            <span>Nächste Nummer</span>
            <input type="number" min={1} value={profil.naechsteNummer} onChange={(e) => setze('naechsteNummer', Number(e.target.value))} />
          </label>
          <label className="feld feld--inline">
            <span>Preise in neuen Rechnungen</span>
            <select value={profil.preisBasis} onChange={(e) => setze('preisBasis', e.target.value as 'netto' | 'brutto')}>
              <option value="netto">netto eingeben (üblich bei Geschäftskunden)</option>
              <option value="brutto">brutto eingeben (üblich bei Privatkunden)</option>
            </select>
          </label>
          <label className="feld">
            <span>Zahlungsziel in Tagen</span>
            <input type="number" min={0} max={365} value={profil.zahlungszielTage} onChange={(e) => setze('zahlungszielTage', Number(e.target.value))} />
          </label>
        </div>
        <p className="leise">Die nächste Rechnung erhält die Nummer <strong>{formatiereNummer(profil.nummernFormat, profil.naechsteNummer, HEUTE)}</strong>.</p>
        <label className="feld"><span>Einleitung (Vorgabe)</span><textarea rows={3} {...text('einleitung')} /></label>
        <label className="feld"><span>Schlusstext (Vorgabe; {'{FAELLIG}'} wird durch das Zahlungsziel ersetzt)</span><textarea rows={3} {...text('schlusstext')} /></label>
      </section>

      {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}
      {erfolg && <p className="erfolg" role="status">{erfolg}</p>}
      <div className="zeile-knoepfe">
        <button type="submit" className="knopf knopf--haupt-klein">Einstellungen speichern</button>
      </div>
    </form>
  )
}
