import { useEffect, useState } from 'react'
import { Anmeldung } from './Anmeldung.tsx'
import { api, ApiFehler, type Benutzer } from './api.ts'
import { Arbeitsbereich } from './Kassenbuch.tsx'

type Phase = { art: 'laden' } | { art: 'fehler'; meldung: string } | { art: 'einrichtung' } | { art: 'anmeldung' } | { art: 'bereit'; benutzer: Benutzer }

export default function App() {
  const [phase, setPhase] = useState<Phase>({ art: 'laden' })

  useEffect(() => {
    ;(async () => {
      try {
        const { eingerichtet } = await api.status()
        if (!eingerichtet) return setPhase({ art: 'einrichtung' })
        setPhase({ art: 'bereit', benutzer: await api.ich() })
      } catch (e) {
        if (e instanceof ApiFehler && e.status === 401) setPhase({ art: 'anmeldung' })
        else setPhase({ art: 'fehler', meldung: e instanceof ApiFehler ? e.message : 'Unbekannter Fehler.' })
      }
    })()
  }, [])

  async function abmelden() {
    await api.abmelden().catch(() => undefined)
    setPhase({ art: 'anmeldung' })
  }

  switch (phase.art) {
    case 'laden':
      return <p className="lade-hinweis">Lade …</p>
    case 'fehler':
      return <p className="lade-hinweis" role="alert">{phase.meldung}</p>
    case 'einrichtung':
    case 'anmeldung':
      return <Anmeldung einrichtung={phase.art === 'einrichtung'} onAngemeldet={(benutzer) => setPhase({ art: 'bereit', benutzer })} />
    case 'bereit':
      return <Arbeitsbereich benutzer={phase.benutzer} onAbmelden={abmelden} />
  }
}
