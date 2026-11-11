import { useMemo, useState } from 'react'
import { formatiereEuro } from './domain/geld.ts'
import { ersterNegativerTag, monatsseite, naechsteNr, type Buchung, type Zeile } from './domain/kassenbuch.ts'
import { DEMO_BUCHUNGEN } from './demo-daten.ts'
import { datumLang, heuteIso, monatsTitel, tagMonatLang, tagUeberschrift, verschiebeMonat, vormonatName } from './datum.ts'
import { Erfassen, type Entwurf } from './Erfassen.tsx'
import { Verlauf } from './Verlauf.tsx'

const BUECHER = ['Haushaltskasse', 'Vereinskasse']

/** Kategorien nach Häufigkeit, die meistgenutzten zuerst */
function kategorienNachHaeufigkeit(buchungen: Buchung[]) {
  const zaehler = new Map<string, number>()
  for (const b of buchungen) if (b.kategorie) zaehler.set(b.kategorie, (zaehler.get(b.kategorie) ?? 0) + 1)
  return [...zaehler].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k)
}

export default function App() {
  const [buchungen, setBuchungen] = useState<Buchung[]>(DEMO_BUCHUNGEN)
  const [monat, setMonat] = useState(() => heuteIso().slice(0, 7))
  const [bearbeitet, setBearbeitet] = useState<Buchung | null>(null)
  const [blattOffen, setBlattOffen] = useState(false)
  const [neuId, setNeuId] = useState<string | null>(null)

  const seite = useMemo(() => monatsseite(buchungen, monat), [buchungen, monat])
  const bestand = useMemo(() => monatsseite(buchungen, '9999-12').uebertrag, [buchungen])
  const kategorien = useMemo(() => kategorienNachHaeufigkeit(buchungen), [buchungen])
  const offene = buchungen.filter((b) => !b.festgeschrieben && b.datum <= heuteIso())

  // Neueste zuerst, nach Tagen gruppiert
  const tage = useMemo(() => {
    const gruppen = new Map<string, Zeile[]>()
    for (const z of [...seite.zeilen].reverse()) gruppen.set(z.datum, [...(gruppen.get(z.datum) ?? []), z])
    return [...gruppen]
  }, [seite.zeilen])
  const neuesteFeste = [...seite.zeilen].reverse().find((z) => z.festgeschrieben)

  function schliesseErfassung() {
    setBearbeitet(null)
    setBlattOffen(false)
  }

  function speichere(entwurf: Entwurf): string | null {
    const neu: Buchung = bearbeitet
      ? { ...bearbeitet, ...entwurf }
      : { ...entwurf, id: crypto.randomUUID(), nr: naechsteNr(buchungen), festgeschrieben: false }
    const danach = bearbeitet ? buchungen.map((b) => (b.id === neu.id ? neu : b)) : [...buchungen, neu]
    const minusTag = ersterNegativerTag(danach)
    if (minusTag) return `Damit wäre die Kasse am ${datumLang(minusTag)} im Minus. Prüfe Betrag und Datum.`
    setBuchungen(danach)
    setNeuId(neu.id)
    setMonat(neu.datum.slice(0, 7))
    if (bearbeitet) schliesseErfassung()
    return null
  }

  function loesche(b: Buchung) {
    const danach = buchungen.filter((x) => x.id !== b.id)
    const minusTag = ersterNegativerTag(danach)
    if (minusTag) return `Ohne diese Buchung wäre die Kasse am ${datumLang(minusTag)} im Minus.`
    setBuchungen(danach)
    schliesseErfassung()
    return null
  }

  function festschreiben() {
    const heute = heuteIso()
    const text = `${offene.length} Buchung${offene.length === 1 ? '' : 'en'} bis ${datumLang(heute)} festschreiben?\n\nFestgeschriebene Buchungen lassen sich danach nicht mehr ändern oder löschen.`
    if (!window.confirm(text)) return
    setBuchungen((alle) => alle.map((b) => (b.datum <= heute ? { ...b, festgeschrieben: true } : b)))
    schliesseErfassung()
  }

  return (
    <div className={`app${blattOffen || bearbeitet ? ' blatt-offen' : ''}`}>
      <main className="haupt">
        <header className="kopf">
          <label className="buchwahl">
            <span className="sr-only">Kassenbuch wählen</span>
            <select defaultValue={BUECHER[0]}>
              {BUECHER.map((b) => <option key={b}>{b}</option>)}
            </select>
          </label>
          <nav className="monatswahl" aria-label="Monat wählen">
            <button type="button" onClick={() => setMonat(verschiebeMonat(monat, -1))} aria-label="Vormonat">‹</button>
            <span>{monatsTitel(monat)}</span>
            <button type="button" onClick={() => setMonat(verschiebeMonat(monat, 1))} aria-label="Folgemonat">›</button>
          </nav>
        </header>

        <section className="stand" aria-label="Kassenstand">
          <p className="stand__satz">
            <strong>{formatiereEuro(bestand)}</strong> sollten jetzt in der Kasse sein.
          </p>
          <Verlauf monat={monat} uebertrag={seite.uebertrag} zeilen={seite.zeilen} />
          <dl className="stand__monat">
            <div><dt>Übertrag aus {vormonatName(monat)}</dt><dd>{formatiereEuro(seite.uebertrag)}</dd></div>
            <div><dt>Einnahmen</dt><dd className="plus">+{formatiereEuro(seite.eingaenge)}</dd></div>
            <div><dt>Ausgaben</dt><dd>−{formatiereEuro(seite.ausgaenge)}</dd></div>
            <div><dt>Ende {monatsTitel(monat)}</dt><dd>{formatiereEuro(seite.endbestand)}</dd></div>
          </dl>
        </section>

        <section className="liste" aria-label={`Buchungen ${monatsTitel(monat)}`}>
          {tage.length === 0 && (
            <p className="leer">Für {monatsTitel(monat)} gibt es noch keine Buchungen.</p>
          )}
          {tage.map(([tag, zeilen]) => (
            <div key={tag} className="tag">
              {neuesteFeste && zeilen.includes(neuesteFeste) && (
                <p className="fest-grenze">
                  <SchlossIcon /> Festgeschrieben bis {tagMonatLang(neuesteFeste.datum)}
                </p>
              )}
              <h3 className="tag__kopf">
                <span>{tagUeberschrift(tag)}</span>
                <span className="tag__bestand">Bestand {formatiereEuro(zeilen[0].bestand)}</span>
              </h3>
              <ul>
                {zeilen.map((z) => (
                  <li key={z.id} className={`buchung${z.id === neuId ? ' ist-neu' : ''}${z.id === bearbeitet?.id ? ' ist-bearbeitet' : ''}`}>
                    <button type="button" className="buchung__knopf" disabled={z.festgeschrieben} onClick={() => setBearbeitet(z)} aria-label={z.festgeschrieben ? undefined : `Buchung ${z.nr} bearbeiten: ${z.beschreibung}`}>
                      <span className="buchung__text">
                        <span className="buchung__titel">{z.beschreibung}</span>
                        <span className="buchung__meta">
                          {z.kategorie && <span className="marke">{z.kategorie}</span>}
                          <span>Nr. {z.nr}</span>
                          <span>{z.mwst} % MwSt{z.mwstBetrag > 0 ? ` (${formatiereEuro(z.mwstBetrag)})` : ''}</span>
                        </span>
                      </span>
                      <span className={`buchung__betrag${z.richtung === 'eingang' ? ' plus' : ''}`}>
                        {z.richtung === 'eingang' ? '+' : '−'}{formatiereEuro(z.betrag)}
                      </span>
                      {z.festgeschrieben && <SchlossIcon />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <footer className="fuss">
          <button type="button" className="knopf" onClick={() => window.print()}>Drucken</button>
          <button type="button" className="knopf" disabled={offene.length === 0} onClick={festschreiben}>
            Bis heute festschreiben
          </button>
        </footer>
      </main>

      <aside className="seitenleiste" aria-label="Erfassung">
        <Erfassen
          key={bearbeitet?.id ?? 'neu'}
          bearbeitet={bearbeitet}
          naechsteNr={naechsteNr(buchungen)}
          kategorien={kategorien}
          onSpeichern={speichere}
          onLoeschen={loesche}
          onAbbrechen={schliesseErfassung}
        />
      </aside>

      <button type="button" className="neu-knopf" onClick={() => setBlattOffen(true)}>
        <span aria-hidden="true">+</span> Buchung erfassen
      </button>
    </div>
  )
}

function SchlossIcon() {
  return (
    <svg className="schloss" width="14" height="14" viewBox="0 0 16 16" aria-label="festgeschrieben" role="img">
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  )
}
