import type { ReactNode } from 'react'

export type Bereich = 'buchhaltung' | 'rechnungen'

interface Props {
  aktiv: Bereich
  onWechsel: (bereich: Bereich) => void
}

const BEREICHE: { id: Bereich; titel: string; text: string; icon: ReactNode }[] = [
  {
    id: 'buchhaltung',
    titel: 'Buchhaltung',
    text: 'Kassenbuch und Kassenbericht',
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5m0-15v15m0 0A1.5 1.5 0 0 0 6.5 21H19M9 7.5h6M9 11h6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'rechnungen',
    titel: 'Rechnungen',
    text: 'Erstellen, Vorlagen, Zahlungen',
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 15.5h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
]

/** Große Umschaltung zwischen den Hauptbereichen der Anwendung */
export function Bereichswahl({ aktiv, onWechsel }: Props) {
  return (
    <nav className="bereiche" aria-label="Bereich wählen">
      {BEREICHE.map((b) => (
        <button
          key={b.id}
          type="button"
          className={`bereich${aktiv === b.id ? ' ist-aktiv' : ''}`}
          aria-current={aktiv === b.id ? 'page' : undefined}
          onClick={() => onWechsel(b.id)}
        >
          <span className="bereich__icon">{b.icon}</span>
          <span className="bereich__text">
            <strong>{b.titel}</strong>
            <small>{b.text}</small>
          </span>
        </button>
      ))}
    </nav>
  )
}
