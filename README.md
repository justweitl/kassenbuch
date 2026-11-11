# Kassenbuch

Browserbasierte Kassenbuch-Software für PC und Tablet (Handy als spätere Ausbaustufe).
Ersetzt die bisher genutzte Desktop-Software „FGS Kassenbuch 7.5.3“.

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver
npm test         # Unit-Tests (Vitest)
npm run lint     # oxlint
npm run build    # Typprüfung + Produktions-Build
```

## Stack

- Vite + React + TypeScript
- Vitest für Tests
- Geldbeträge intern immer als ganze Cent (`src/domain/geld.ts`)

## Dokumentation

- [Anforderungen aus der Altsoftware](docs/anforderungen.md)
- [Entscheidungen](docs/entscheidungen.md)
- [Design-Konzept](docs/design.md)
