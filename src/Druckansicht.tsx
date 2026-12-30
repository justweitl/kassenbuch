import { useEffect, useState } from 'react'
import type { Kassenbuch } from './api.ts'
import { formatiereEuro, type Cent } from './domain/geld.ts'
import type { SteuerPosten, SteuerUebersicht, Zeile } from './domain/kassenbuch.ts'
import { datumLang, monatsTitel } from './datum.ts'

interface Props {
  buch: Kassenbuch | null
  /** Fallback für den Kopf, wenn im Kassenbuch keine Firma hinterlegt ist */
  benutzerName: string
  monat: string
  uebertrag: Cent
  zeilen: Zeile[]
  eingaenge: Cent
  ausgaenge: Cent
  endbestand: Cent
  steuer: SteuerUebersicht
}

const letzterTag = (monat: string) => new Date(Number(monat.slice(0, 4)), Number(monat.slice(5, 7)), 0).toLocaleDateString('sv-SE')
const euroOderLeer = (cent: Cent) => (cent ? formatiereEuro(cent) : '')

/**
 * Druckfassung der Monatsseite: kompakte A4-Tabelle (rund 45 Zeilen je Seite), Tabellenkopf auf
 * jeder Seite, danach Summen und Auswertung nach Steuersätzen. Nur im Druck sichtbar.
 */
export function Druckansicht({ buch, benutzerName, monat, uebertrag, zeilen, eingaenge, ausgaenge, endbestand, steuer }: Props) {
  const von = `${monat}-01`
  const bis = letzterTag(monat)
  const anschrift = [buch?.inhaber, buch?.strasse, [buch?.plz, buch?.ort].filter(Boolean).join(' ')].filter(Boolean)
  const offen = zeilen.some((z) => !z.festgeschrieben)
  const gedruckt = useDruckzeitpunkt()

  return (
    <section className="druck" aria-hidden="true">
      <header className="druck__kopf">
        <div>
          <strong>{buch?.firma || benutzerName}</strong>
          {anschrift.map((zeile) => <div key={zeile}>{zeile}</div>)}
        </div>
        <div className="druck__titel">
          <h1>Kassenbuch {buch?.name}</h1>
          <div>{monatsTitel(monat)}: {datumLang(von)} bis {datumLang(bis)}</div>
        </div>
        <div className="druck__rechts">Gedruckt am {gedruckt}</div>
      </header>

      <table className="druck__tabelle">
        <colgroup>
          <col style={{ width: '9.5%' }} />
          <col style={{ width: '5%' }} />
          <col style={{ width: '7%' }} />
          <col />
          <col style={{ width: '12.5%' }} />
          <col style={{ width: '5%' }} />
          <col style={{ width: '7.5%' }} />
          <col style={{ width: '9.5%' }} />
          <col style={{ width: '9.5%' }} />
          <col style={{ width: '10.5%' }} />
        </colgroup>
        <thead>
          <tr>
            <th>Datum</th>
            <th className="r">Nr.</th>
            <th>Beleg</th>
            <th>Buchungstext</th>
            <th>Kategorie</th>
            <th className="r">MwSt</th>
            <th className="r">MwSt €</th>
            <th className="r">Einnahme</th>
            <th className="r">Ausgabe</th>
            <th className="r">Bestand</th>
          </tr>
        </thead>
        <tbody>
          <tr className="druck__uebertrag">
            <td>{datumLang(von)}</td>
            <td colSpan={8}>Übertrag aus dem Vormonat (Anfangsbestand)</td>
            <td className="r">{formatiereEuro(uebertrag)}</td>
          </tr>
          {zeilen.map((z) => (
            <tr key={z.id} className={z.storniertDurch || z.stornoVon ? 'ist-storno' : undefined}>
              <td>{datumLang(z.datum)}</td>
              <td className="r">{z.nr}{z.festgeschrieben ? '' : '*'}</td>
              <td>{z.beleg}</td>
              <td>{z.beschreibung}{z.storniertDurch ? ' (storniert)' : ''}</td>
              <td>{z.kategorie}</td>
              <td className="r">{z.mwst} %</td>
              <td className="r">{euroOderLeer(z.mwstBetrag)}</td>
              <td className="r">{z.richtung === 'eingang' ? formatiereEuro(z.betrag) : ''}</td>
              <td className="r">{z.richtung === 'ausgang' ? formatiereEuro(z.betrag) : ''}</td>
              <td className={`r${z.bestand < 0 ? ' ist-negativ' : ''}`}>{formatiereEuro(z.bestand)}</td>
            </tr>
          ))}
          {zeilen.length === 0 && (
            <tr><td colSpan={10} className="druck__leer">Keine Buchungen in diesem Zeitraum.</td></tr>
          )}
          <tr className="druck__summe">
            <td colSpan={7}>Summe {monatsTitel(monat)}</td>
            <td className="r">{formatiereEuro(eingaenge)}</td>
            <td className="r">{formatiereEuro(ausgaenge)}</td>
            <td />
          </tr>
          <tr className="druck__ende">
            <td colSpan={9}>Endbestand {datumLang(bis)}</td>
            <td className="r">{formatiereEuro(endbestand)}</td>
          </tr>
        </tbody>
      </table>

      <div className="druck__unten">
        <table className="druck__auswertung">
          <thead>
            <tr><th>Auswertung</th><th className="r">Satz</th><th className="r">Netto</th><th className="r">MwSt</th><th className="r">Brutto</th></tr>
          </thead>
          <tbody>
            <Steuerzeilen titel="Einnahmen" posten={steuer.einnahmen} />
            <Steuerzeilen titel="Ausgaben" posten={steuer.ausgaben} />
            <tr className="druck__summe">
              <td colSpan={5}>
                Umsatzsteuer {formatiereEuro(steuer.umsatzsteuer)} − Vorsteuer {formatiereEuro(steuer.vorsteuer)} ={' '}
                {steuer.zahllast >= 0 ? 'Zahllast' : 'Erstattung'} {formatiereEuro(Math.abs(steuer.zahllast))}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="druck__pruefung">
          <div>Kassenbestand gezählt am: ______________</div>
          <div>Gezählter Betrag: ______________ €</div>
          <div className="druck__unterschrift">Unterschrift</div>
        </div>
      </div>

      {offen && <p className="druck__hinweis">* Buchung noch nicht festgeschrieben.</p>}
    </section>
  )
}

const jetzt = () => new Date().toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })

/** Zeitpunkt des Drucks; wird direkt vor dem Drucken aktualisiert */
function useDruckzeitpunkt() {
  const [zeit, setZeit] = useState(jetzt)
  useEffect(() => {
    const aktualisieren = () => setZeit(jetzt())
    window.addEventListener('beforeprint', aktualisieren)
    return () => window.removeEventListener('beforeprint', aktualisieren)
  }, [])
  return zeit
}

function Steuerzeilen({ titel, posten }: { titel: string; posten: SteuerPosten[] }) {
  if (posten.length === 0) {
    return <tr><td>{titel}</td><td colSpan={4} className="r">keine</td></tr>
  }
  const summe = posten.reduce((s, p) => ({ netto: s.netto + p.netto, mwst: s.mwst + p.mwst, brutto: s.brutto + p.brutto }), { netto: 0, mwst: 0, brutto: 0 })
  return (
    <>
      {posten.map((p, i) => (
        <tr key={p.satz}>
          <td>{i === 0 ? titel : ''}</td>
          <td className="r">{p.satz} %</td>
          <td className="r">{formatiereEuro(p.netto)}</td>
          <td className="r">{formatiereEuro(p.mwst)}</td>
          <td className="r">{formatiereEuro(p.brutto)}</td>
        </tr>
      ))}
      <tr className="druck__zwischensumme">
        <td>{titel} gesamt</td>
        <td />
        <td className="r">{formatiereEuro(summe.netto)}</td>
        <td className="r">{formatiereEuro(summe.mwst)}</td>
        <td className="r">{formatiereEuro(summe.brutto)}</td>
      </tr>
    </>
  )
}
