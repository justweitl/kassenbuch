import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, ApiFehler, type Empfaenger, type Kassenbuch, type Rechnung, type Vorlage } from '../api.ts'
import { formatiereEuro, MWST_SAETZE } from '../domain/geld.ts'
import { berechneRechnung, formatiereMenge, preisUmrechnen, type Position, type PreisBasis } from '../domain/rechnung.ts'
import { datumDe, eingabeUmrechnen, euroEingabe, gegenpreis, mengeEingabe, parseEuroMitVorzeichen, parseMenge } from './eingabe.ts'

interface PositionEntwurf {
  schluessel: number
  bezeichnung: string
  beschreibung: string
  menge: string
  einheit: string
  preis: string
  mwst: number
  /** Ursprüngliche Eingabe vor dem Umschalten der Preisbasis, damit Hin- und Zurückschalten nichts verändert */
  merker?: { basis: PreisBasis; preis: string; umgerechnet: string }
}

let zaehler = 0
const alsEntwurf = (p: Position): PositionEntwurf => ({
  schluessel: ++zaehler, bezeichnung: p.bezeichnung, beschreibung: p.beschreibung, menge: mengeEingabe(p.menge),
  einheit: p.einheit, preis: euroEingabe(p.einzelpreis), mwst: p.mwst,
})
const leerePosition = (): PositionEntwurf => ({ schluessel: ++zaehler, bezeichnung: '', beschreibung: '', menge: '1', einheit: 'Stk.', preis: '', mwst: 19 })

const heuteIso = () => new Date().toLocaleDateString('sv-SE')
const meldungAus = (e: unknown) => (e instanceof ApiFehler ? e.message : 'Unbekannter Fehler.')

interface Props {
  rechnung: Rechnung
  buecher: Kassenbuch[]
  onGeaendert: (r: Rechnung) => void
  onNeu: (r: Rechnung) => void
  onGeloescht: () => void
}

export function RechnungBearbeiten(props: Props) {
  return props.rechnung.status === 'entwurf' ? <Entwurf {...props} /> : <Gestellt {...props} />
}

function Entwurf({ rechnung, onGeaendert, onGeloescht }: Props) {
  const [kopf, setKopf] = useState({
    empfName: rechnung.empfName, empfZusatz: rechnung.empfZusatz, empfStrasse: rechnung.empfStrasse, empfPlz: rechnung.empfPlz,
    empfOrt: rechnung.empfOrt, empfLand: rechnung.empfLand, empfEmail: rechnung.empfEmail, empfUstId: rechnung.empfUstId,
    datum: rechnung.datum, leistung: rechnung.leistung, faelligAm: rechnung.faelligAm, betreff: rechnung.betreff,
    einleitung: rechnung.einleitung, schlusstext: rechnung.schlusstext, kleinunternehmer: rechnung.kleinunternehmer,
    preisBasis: rechnung.preisBasis,
  })
  const [positionen, setPositionen] = useState<PositionEntwurf[]>(() => (rechnung.positionen.length ? rechnung.positionen.map(alsEntwurf) : [leerePosition()]))
  const [vorlagen, setVorlagen] = useState<Vorlage[]>([])
  const [empfaenger, setEmpfaenger] = useState<Empfaenger[]>([])
  const [fehler, setFehler] = useState<string | null>(null)
  const [hinweis, setHinweis] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    api.vorlagen().then(setVorlagen, () => undefined)
    api.empfaenger().then(setEmpfaenger, () => undefined)
  }, [])

  const setze = (k: keyof typeof kopf) => (e: { target: { value: string } }) => setKopf((alt) => ({ ...alt, [k]: e.target.value }))

  function empfaengerGewaehlt(name: string) {
    const e = empfaenger.find((x) => x.empfName === name)
    setKopf((alt) => (e ? { ...alt, ...e } : { ...alt, empfName: name }))
  }

  const aendere = (schluessel: number, teil: Partial<PositionEntwurf>) =>
    setPositionen((ps) => ps.map((p) => (p.schluessel === schluessel ? { ...p, ...teil } : p)))

  function vorlageEinfuegen(id: string) {
    const v = vorlagen.find((x) => String(x.id) === id)
    if (!v) return
    const preis = preisUmrechnen(v.einzelpreis, v.mwstSatz, v.preisBasis, kopf.preisBasis)
    const neu: PositionEntwurf = { schluessel: ++zaehler, bezeichnung: v.bezeichnung, beschreibung: v.beschreibung, menge: '1', einheit: v.einheit, preis: euroEingabe(preis), mwst: v.mwstSatz }
    // Eine leere Startzeile wird ersetzt statt stehen zu bleiben
    setPositionen((ps) => [...ps.filter((p) => p.bezeichnung || p.preis), neu])
  }

  /** Zwischen Netto- und Bruttopreisen umschalten; vorhandene Preise werden umgerechnet */
  function basisWechseln(nach: PreisBasis) {
    if (nach === kopf.preisBasis) return
    setPositionen((ps) => ps.map((p) => {
      if (p.merker && p.merker.basis === nach && p.merker.umgerechnet === p.preis) return { ...p, preis: p.merker.preis, merker: undefined }
      const umgerechnet = eingabeUmrechnen(p.preis, kopf.kleinunternehmer ? 0 : p.mwst, kopf.preisBasis, nach)
      return { ...p, preis: umgerechnet, merker: { basis: kopf.preisBasis, preis: p.preis, umgerechnet } }
    }))
    setKopf((k) => ({ ...k, preisBasis: nach }))
  }

  /** Positionen umwandeln; null, wenn eine Eingabe ungültig ist */
  const umgewandelt = useMemo(() => positionen.map((p): Position | null => {
    const menge = parseMenge(p.menge)
    const preis = parseEuroMitVorzeichen(p.preis)
    if (menge === null || preis === null) return null
    return { bezeichnung: p.bezeichnung.trim(), beschreibung: p.beschreibung.trim(), menge, einheit: p.einheit.trim(), einzelpreis: preis, mwst: p.mwst }
  }), [positionen])
  const summen = berechneRechnung(umgewandelt.filter((p): p is Position => p !== null), kopf.kleinunternehmer, kopf.preisBasis)

  async function speichern(): Promise<Rechnung | null> {
    const ungueltig = umgewandelt.findIndex((p) => p === null)
    if (ungueltig >= 0) {
      setFehler(`Position ${ungueltig + 1}: Menge oder Preis ist ungültig (Beispiel: Menge 1,5 und Preis 49,90).`)
      return null
    }
    const leer = umgewandelt.findIndex((p) => !p!.bezeichnung)
    if (leer >= 0) {
      setFehler(`Position ${leer + 1}: Bezeichnung fehlt.`)
      return null
    }
    setFehler(null)
    const r = await api.rechnungSpeichern(rechnung.id, { ...kopf, positionen: umgewandelt as Position[] })
    onGeaendert(r)
    return r
  }

  async function aktion(f: () => Promise<void>) {
    setLaeuft(true)
    setHinweis(null)
    try {
      await f()
    } catch (e) {
      setFehler(meldungAus(e))
    } finally {
      setLaeuft(false)
    }
  }

  function absenden(e: FormEvent) {
    e.preventDefault()
    void aktion(async () => {
      if (await speichern()) setHinweis('Entwurf gespeichert.')
    })
  }

  function vorschau() {
    // Fenster sofort öffnen, sonst blockiert der Browser das Popup nach dem Speichern
    const fenster = window.open('', '_blank')
    void aktion(async () => {
      if (await speichern()) {
        if (fenster) fenster.location.href = api.rechnungPdfUrl(rechnung.id)
      } else fenster?.close()
    })
  }

  function stellen() {
    if (!window.confirm('Rechnung jetzt stellen?\n\nSie erhält die nächste Rechnungsnummer und wird als PDF archiviert. Danach ist sie nicht mehr änderbar; Korrekturen nur per Storno.')) return
    void aktion(async () => {
      if (await speichern()) onGeaendert(await api.rechnungStellen(rechnung.id))
    })
  }

  function loeschen() {
    if (!window.confirm('Diesen Entwurf löschen?')) return
    void aktion(async () => {
      await api.rechnungLoeschen(rechnung.id)
      onGeloescht()
    })
  }

  return (
    <form className="editor" onSubmit={absenden}>
      <div className="editor__haupt">
        <section className="karte">
          <h2 className="karte__titel">Empfänger</h2>
          <div className="raster">
            <label className="feld">
              <span>Name / Firma</span>
              <input value={kopf.empfName} onChange={(e) => empfaengerGewaehlt(e.target.value)} list="empfaenger-liste" autoComplete="off" />
              <datalist id="empfaenger-liste">{empfaenger.map((e) => <option key={e.empfName} value={e.empfName} />)}</datalist>
            </label>
            <label className="feld"><span>Zusatz (z. B. Ansprechpartner)</span><input value={kopf.empfZusatz} onChange={setze('empfZusatz')} /></label>
            <label className="feld"><span>Straße und Nr.</span><input value={kopf.empfStrasse} onChange={setze('empfStrasse')} /></label>
            <label className="feld"><span>PLZ</span><input value={kopf.empfPlz} onChange={setze('empfPlz')} /></label>
            <label className="feld"><span>Ort</span><input value={kopf.empfOrt} onChange={setze('empfOrt')} /></label>
            <label className="feld"><span>Land (nur außerhalb Deutschlands)</span><input value={kopf.empfLand} onChange={setze('empfLand')} /></label>
            <label className="feld"><span>USt-IdNr. des Kunden (optional)</span><input value={kopf.empfUstId} onChange={setze('empfUstId')} /></label>
          </div>
        </section>

        <section className="karte">
          <h2 className="karte__titel">Rechnungsdaten</h2>
          <div className="raster">
            <label className="feld"><span>Rechnungsdatum</span><input type="date" value={kopf.datum} onChange={setze('datum')} required /></label>
            <label className="feld"><span>Leistungsdatum oder -zeitraum</span><input value={kopf.leistung} onChange={setze('leistung')} placeholder="z. B. 03.11.2026 oder Oktober 2026" /></label>
            <label className="feld"><span>Zahlbar bis</span><input type="date" value={kopf.faelligAm} onChange={setze('faelligAm')} required /></label>
            <label className="feld"><span>Betreff</span><input value={kopf.betreff} onChange={setze('betreff')} /></label>
          </div>
          <label className="feld"><span>Einleitung</span><textarea rows={3} value={kopf.einleitung} onChange={setze('einleitung')} /></label>
        </section>

        <section className="karte">
          <div className="karte__kopfzeile">
            <h2 className="karte__titel">Positionen</h2>
            {!kopf.kleinunternehmer && (
              <div className="umschalter umschalter--klein" role="radiogroup" aria-label="Preise eingeben als">
                {(['netto', 'brutto'] as const).map((b) => (
                  <label key={b} className={kopf.preisBasis === b ? 'ist-aktiv' : ''}>
                    <input type="radio" name="preisbasis" checked={kopf.preisBasis === b} onChange={() => basisWechseln(b)} />
                    {b === 'netto' ? 'Preise netto' : 'Preise brutto'}
                  </label>
                ))}
              </div>
            )}
            {vorlagen.length > 0 && (
              <label className="feld feld--inline">
                <span className="sr-only">Vorlage einfügen</span>
                <select value="" onChange={(e) => vorlageEinfuegen(e.target.value)}>
                  <option value="">Aus Vorlage einfügen …</option>
                  {vorlagen.map((v) => <option key={v.id} value={v.id}>{v.bezeichnung} ({formatiereEuro(v.einzelpreis)})</option>)}
                </select>
              </label>
            )}
          </div>

          <ol className="positionen">
            {positionen.map((p, i) => {
              const fehlerhaft = umgewandelt[i] === null && (p.menge !== '' || p.preis !== '')
              return (
                <li key={p.schluessel} className={`position${fehlerhaft ? ' ist-fehlerhaft' : ''}`}>
                  <span className="position__nr" aria-hidden="true">{i + 1}</span>
                  <label className="feld position__bez"><span>Bezeichnung</span><input value={p.bezeichnung} onChange={(e) => aendere(p.schluessel, { bezeichnung: e.target.value })} /></label>
                  <label className="feld position__menge"><span>Menge</span><input value={p.menge} onChange={(e) => aendere(p.schluessel, { menge: e.target.value })} inputMode="decimal" /></label>
                  <label className="feld position__einheit"><span>Einheit</span><input value={p.einheit} onChange={(e) => aendere(p.schluessel, { einheit: e.target.value })} /></label>
                  <label className="feld position__preis">
                    <span>{kopf.kleinunternehmer ? 'Einzelpreis €' : `Einzelpreis ${kopf.preisBasis} €`}</span>
                    <input value={p.preis} onChange={(e) => aendere(p.schluessel, { preis: e.target.value })} inputMode="decimal" placeholder="0,00" />
                    {!kopf.kleinunternehmer && <small className="position__gegenpreis">{gegenpreis(p.preis, p.mwst, kopf.preisBasis)}</small>}
                  </label>
                  {!kopf.kleinunternehmer && (
                    <label className="feld position__mwst">
                      <span>USt.</span>
                      <select value={p.mwst} onChange={(e) => aendere(p.schluessel, { mwst: Number(e.target.value) })}>
                        {MWST_SAETZE.map((s) => <option key={s} value={s}>{s} %</option>)}
                      </select>
                    </label>
                  )}
                  <span className="position__summe">{umgewandelt[i] ? formatiereEuro(summen.positionen[umgewandelt.slice(0, i).filter(Boolean).length]) : '–'}</span>
                  <label className="feld position__beschr"><span>Beschreibung (optional)</span><textarea rows={1} value={p.beschreibung} onChange={(e) => aendere(p.schluessel, { beschreibung: e.target.value })} /></label>
                  <button type="button" className="knopf knopf--leise position__weg" onClick={() => setPositionen((ps) => ps.filter((x) => x.schluessel !== p.schluessel))} aria-label={`Position ${i + 1} entfernen`}>Entfernen</button>
                </li>
              )
            })}
          </ol>
          <button type="button" className="knopf" onClick={() => setPositionen((ps) => [...ps, leerePosition()])}>+ Position</button>
        </section>

        <section className="karte">
          <label className="feld"><span>Schlusstext ({'{FAELLIG}'} wird durch das Zahlungsziel ersetzt)</span><textarea rows={3} value={kopf.schlusstext} onChange={setze('schlusstext')} /></label>
          <label className="haken">
            <input type="checkbox" checked={kopf.kleinunternehmer} onChange={(e) => setKopf((k) => ({ ...k, kleinunternehmer: e.target.checked }))} />
            Kleinunternehmer nach § 19 UStG (keine Umsatzsteuer ausweisen)
          </label>
        </section>
      </div>

      <aside className="editor__seite">
        <div className="karte summenkarte">
          <h2 className="karte__titel">Entwurf</h2>
          <dl className="summen">
            {!kopf.kleinunternehmer && (
              <>
                <div><dt>Summe netto</dt><dd>{formatiereEuro(summen.netto)}</dd></div>
                {summen.jeSatz.map((s) => <div key={s.satz}><dt>{kopf.preisBasis === 'brutto' ? `enthaltene ${s.satz} % USt.` : `${s.satz} % USt.`}</dt><dd>{formatiereEuro(s.steuer)}</dd></div>)}
              </>
            )}
            <div className="summen__gesamt"><dt>Rechnungsbetrag</dt><dd>{formatiereEuro(summen.brutto)}</dd></div>
          </dl>
          {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}
          {hinweis && <p className="erfolg" role="status">{hinweis}</p>}
          <div className="erfassen__knoepfe">
            <button type="button" className="knopf knopf--haupt" disabled={laeuft} onClick={stellen}>Rechnung stellen</button>
            <button type="submit" className="knopf" disabled={laeuft}>Entwurf speichern</button>
            <button type="button" className="knopf" disabled={laeuft} onClick={vorschau}>Vorschau (PDF)</button>
            <button type="button" className="knopf knopf--loeschen" disabled={laeuft} onClick={loeschen}>Entwurf löschen</button>
          </div>
        </div>
      </aside>
    </form>
  )
}

function Gestellt({ rechnung, buecher, onGeaendert, onNeu }: Props) {
  const [zahlungsart, setZahlungsart] = useState<'bar' | 'ueberweisung' | 'sonstige'>('ueberweisung')
  const [datum, setDatum] = useState(heuteIso)
  const [kassenbuchId, setKassenbuchId] = useState<number | null>(buecher[0]?.id ?? null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const summen = berechneRechnung(rechnung.positionen, rechnung.kleinunternehmer, rechnung.preisBasis)
  const alsBrutto = rechnung.preisBasis === 'brutto' && !rechnung.kleinunternehmer
  const istStorno = rechnung.typ === 'storno'
  const kasse = buecher.find((b) => b.id === rechnung.kassenbuchId)

  async function aktion(f: () => Promise<void>) {
    setLaeuft(true)
    setFehler(null)
    try {
      await f()
    } catch (e) {
      setFehler(meldungAus(e))
    } finally {
      setLaeuft(false)
    }
  }

  function zahlungErfassen(e: FormEvent) {
    e.preventDefault()
    void aktion(async () => {
      onGeaendert(await api.rechnungBezahlt(rechnung.id, { zahlungsart, datum, kassenbuchId: zahlungsart === 'bar' ? kassenbuchId ?? undefined : undefined }))
    })
  }

  function stornieren() {
    const bar = rechnung.zahlungsart === 'bar'
    const text = `Rechnung ${rechnung.nummer} stornieren?\n\nEs wird eine Stornorechnung mit eigener Nummer erstellt.${bar ? '\nDie Rechnung wurde bar bezahlt: Erfasse die Erstattung danach bei der Stornorechnung als Barzahlung, dann wird sie im Kassenbuch als Ausgabe gebucht.' : ''}`
    if (!window.confirm(text)) return
    void aktion(async () => {
      const storno = await api.rechnungStornieren(rechnung.id)
      onGeaendert({ ...rechnung, status: 'storniert' })
      onNeu(storno)
    })
  }

  return (
    <div className="editor">
      <div className="editor__haupt">
        <section className="karte">
          <div className="karte__kopfzeile">
            <h2 className="karte__titel">{istStorno ? 'Stornorechnung' : 'Rechnung'} {rechnung.nummer}</h2>
            <span className={`status status--${rechnung.status}`}>
              {rechnung.status === 'gestellt' ? (istStorno ? 'Erstattung offen' : 'Offen') : rechnung.status === 'bezahlt' ? (istStorno ? 'Erstattet' : 'Bezahlt') : 'Storniert'}
            </span>
          </div>
          <dl className="angaben">
            <div><dt>Empfänger</dt><dd>{[rechnung.empfName, rechnung.empfZusatz, rechnung.empfStrasse, `${rechnung.empfPlz} ${rechnung.empfOrt}`.trim(), rechnung.empfLand].filter(Boolean).join(', ')}</dd></div>
            <div><dt>Rechnungsdatum</dt><dd>{datumDe(rechnung.datum)}</dd></div>
            <div><dt>Leistung</dt><dd>{rechnung.leistung || datumDe(rechnung.datum)}</dd></div>
            {!istStorno && <div><dt>Zahlbar bis</dt><dd>{datumDe(rechnung.faelligAm)}</dd></div>}
            {rechnung.status === 'bezahlt' && (
              <div>
                <dt>{istStorno ? 'Erstattet' : 'Bezahlt'}</dt>
                <dd>
                  {datumDe(rechnung.bezahltAm)}, {rechnung.zahlungsart === 'bar' ? `bar – gebucht im Kassenbuch „${kasse?.name ?? 'gelöscht'}“` : rechnung.zahlungsart === 'ueberweisung' ? 'per Überweisung' : 'sonstige Zahlungsart'}
                </dd>
              </div>
            )}
          </dl>
        </section>

        <section className="karte">
          <h2 className="karte__titel">Positionen</h2>
          <table className="tabelle-einfach">
            <thead><tr><th>Pos.</th><th>Bezeichnung</th><th className="r">Menge</th><th className="r">{alsBrutto ? 'Einzelpreis brutto' : 'Einzelpreis'}</th>{!rechnung.kleinunternehmer && <th className="r">USt.</th>}<th className="r">{alsBrutto ? 'Gesamt brutto' : 'Gesamt'}</th></tr></thead>
            <tbody>
              {rechnung.positionen.map((p, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td><strong>{p.bezeichnung}</strong>{p.beschreibung && <small className="leise"><br />{p.beschreibung}</small>}</td>
                  <td className="r">{formatiereMenge(p.menge)} {p.einheit}</td>
                  <td className="r">{formatiereEuro(p.einzelpreis)}</td>
                  {!rechnung.kleinunternehmer && <td className="r">{p.mwst} %</td>}
                  <td className="r">{formatiereEuro(summen.positionen[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <aside className="editor__seite">
        <div className="karte summenkarte">
          <dl className="summen">
            {!rechnung.kleinunternehmer && (
              <>
                <div><dt>Summe netto</dt><dd>{formatiereEuro(summen.netto)}</dd></div>
                {summen.jeSatz.map((s) => <div key={s.satz}><dt>{alsBrutto ? `enthaltene ${s.satz} % USt.` : `${s.satz} % USt.`}</dt><dd>{formatiereEuro(s.steuer)}</dd></div>)}
              </>
            )}
            <div className="summen__gesamt"><dt>{istStorno ? 'Gutschrift' : 'Rechnungsbetrag'}</dt><dd>{formatiereEuro(summen.brutto)}</dd></div>
          </dl>
          <div className="erfassen__knoepfe">
            <a className="knopf" href={api.rechnungPdfUrl(rechnung.id)} target="_blank" rel="noopener">PDF ansehen</a>
            <a className="knopf" href={api.rechnungPdfUrl(rechnung.id, true)} download>PDF herunterladen</a>
          </div>
        </div>

        {rechnung.status === 'gestellt' && (
          <form className="karte zahlung" onSubmit={zahlungErfassen}>
            <h2 className="karte__titel">{istStorno ? 'Erstattung erfassen' : 'Zahlung erfassen'}</h2>
            <div className="umschalter" role="radiogroup" aria-label="Zahlungsart">
              {(['ueberweisung', 'bar', 'sonstige'] as const).map((a) => (
                <label key={a} className={zahlungsart === a ? 'ist-aktiv' : ''}>
                  <input type="radio" name="zahlungsart" checked={zahlungsart === a} onChange={() => setZahlungsart(a)} />
                  {a === 'ueberweisung' ? 'Überweisung' : a === 'bar' ? 'Bar' : 'Sonstige'}
                </label>
              ))}
            </div>
            <label className="feld"><span>Datum</span><input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required /></label>
            {zahlungsart === 'bar' && (
              buecher.length ? (
                <label className="feld feld--inline">
                  <span>{istStorno ? 'Als Ausgabe buchen in' : 'Als Einnahme buchen in'}</span>
                  <select value={kassenbuchId ?? ''} onChange={(e) => setKassenbuchId(Number(e.target.value))}>
                    {buecher.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
              ) : <p className="leise">Lege zuerst ein Kassenbuch an, um Barzahlungen zu buchen.</p>
            )}
            {zahlungsart === 'bar' && (
              <p className="leise">
                Gebucht wird {summen.jeSatz.length > 1 ? `je Steuersatz eine Buchung (${summen.jeSatz.map((s) => `${s.satz} %`).join(', ')})` : 'eine Buchung'} mit der Rechnungsnummer als Beleg.
              </p>
            )}
            {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}
            <button type="submit" className="knopf knopf--haupt" disabled={laeuft || (zahlungsart === 'bar' && !kassenbuchId)}>
              {zahlungsart === 'bar' ? 'Bar bezahlt – ins Kassenbuch' : istStorno ? 'Als erstattet markieren' : 'Als bezahlt markieren'}
            </button>
          </form>
        )}

        {!istStorno && rechnung.status !== 'storniert' && (
          <div className="karte">
            {rechnung.status !== 'gestellt' && fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}
            <button type="button" className="knopf knopf--loeschen" disabled={laeuft} onClick={stornieren}>Rechnung stornieren …</button>
          </div>
        )}
      </aside>
    </div>
  )
}
