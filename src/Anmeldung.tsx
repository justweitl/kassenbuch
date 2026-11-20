import { useState, type FormEvent } from 'react'
import { api, ApiFehler, type Benutzer } from './api.ts'

interface Props {
  /** true: Es gibt noch keinen Benutzer, der erste wird angelegt */
  einrichtung: boolean
  onAngemeldet: (b: Benutzer) => void
}

export function Anmeldung({ einrichtung, onAngemeldet }: Props) {
  const [name, setName] = useState('')
  const [anmeldename, setAnmeldename] = useState('')
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  async function absenden(e: FormEvent) {
    e.preventDefault()
    setLaeuft(true)
    setFehler(null)
    try {
      onAngemeldet(einrichtung ? await api.einrichten({ name, anmeldename, passwort }) : await api.anmelden({ anmeldename, passwort }))
    } catch (err) {
      setFehler(err instanceof ApiFehler ? err.message : 'Unbekannter Fehler.')
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <main className="anmeldung">
      <form className="anmeldung__karte" onSubmit={absenden}>
        <h1>Kassenbuch</h1>
        <p className="anmeldung__text">
          {einrichtung
            ? 'Willkommen. Lege das erste Benutzerkonto an. Es darf später weitere Konten für die Familie anlegen.'
            : 'Melde dich an, um deine Kassenbücher zu öffnen.'}
        </p>
        {einrichtung && (
          <label className="feld">
            <span>Dein Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
          </label>
        )}
        <label className="feld">
          <span>Anmeldename{einrichtung ? ' (mindestens 2 Zeichen: Buchstaben, Ziffern, Punkt, - oder _)' : ''}</span>
          <input value={anmeldename} onChange={(e) => setAnmeldename(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </label>
        <label className="feld">
          <span>Passwort{einrichtung ? ' (mindestens 10 Zeichen)' : ''}</span>
          <input type="password" value={passwort} onChange={(e) => setPasswort(e.target.value)} autoComplete={einrichtung ? 'new-password' : 'current-password'} required />
        </label>
        {fehler && <p className="erfassen__fehler" role="alert">{fehler}</p>}
        <button type="submit" className="knopf knopf--haupt" disabled={laeuft}>
          {einrichtung ? 'Konto anlegen' : 'Anmelden'}
        </button>
      </form>
    </main>
  )
}
