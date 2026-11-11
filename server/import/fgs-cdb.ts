import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { istMwstSatz, type Cent } from '../../src/domain/geld.ts'
import { FGS_SCHLUESSELSTROM_BASE64, FGS_SEITENGROESSE } from './fgs-schluessel.ts'

const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'latin1')
const schluessel = Buffer.from(FGS_SCHLUESSELSTROM_BASE64, 'base64')

export class FgsImportFehler extends Error {}

/** Entschlüsselt den Inhalt einer .Cdb-Datei zu einer normalen SQLite-Datenbank. */
export function entschluesseleCdb(daten: Uint8Array): Buffer {
  if (daten.length === 0 || daten.length % FGS_SEITENGROESSE !== 0) {
    throw new FgsImportFehler('Die Datei ist keine FGS-Kassenbuch-Datenbank (unerwartete Dateigröße).')
  }
  const klar = Buffer.alloc(daten.length)
  for (let i = 0; i < daten.length; i++) klar[i] = daten[i] ^ schluessel[i % FGS_SEITENGROESSE]
  if (!klar.subarray(0, 16).equals(SQLITE_HEADER)) {
    throw new FgsImportFehler('Die Datei ließ sich nicht entschlüsseln. Ist es eine .Cdb-Datei aus FGS Kassenbuch?')
  }
  if (klar.readUInt16BE(16) !== FGS_SEITENGROESSE) {
    throw new FgsImportFehler('Die Datei verwendet eine unbekannte Seitengröße und kann noch nicht importiert werden.')
  }
  return klar
}

export interface FgsBesitzer {
  name1: string
  name2: string
  strasse: string
  plz: string
  ort: string
  email: string
  waehrung: string
}

export interface FgsBuchung {
  /** Primärschlüssel in der Altdatenbank */
  altId: number
  /** ISO-Datum JJJJ-MM-TT */
  datum: string
  nr: string
  beschreibung: string
  kategorie: string
  mwstProzent: number
  eingang: Cent
  ausgang: Cent
  /** Zeitpunkt der Erfassung laut Altsoftware, z. B. "11.11.2026 08:18:17" */
  erfasstAm: string | null
  /** Hinweise zu auffälligen Werten, die nach dem Import geprüft werden sollten */
  hinweise: string[]
}

export interface FgsKassenbuch {
  besitzer: FgsBesitzer | null
  buchungen: FgsBuchung[]
}

const text = (wert: unknown): string => (wert == null ? '' : String(wert))
const zuCent = (wert: unknown): Cent => Math.round(Number(wert ?? 0) * 100)

function zuIsoDatum(datumB: string): string {
  if (!/^\d{8}$/.test(datumB)) throw new FgsImportFehler(`Unbekanntes Datumsformat: "${datumB}"`)
  return `${datumB.slice(0, 4)}-${datumB.slice(4, 6)}-${datumB.slice(6, 8)}`
}

/** Liest Inhaber und Buchungen aus einer .Cdb-Datei. */
export function leseCdb(daten: Uint8Array): FgsKassenbuch {
  const verzeichnis = mkdtempSync(join(tmpdir(), 'fgs-import-'))
  const pfad = join(verzeichnis, 'kassenbuch.sqlite')
  try {
    writeFileSync(pfad, entschluesseleCdb(daten))
    const db = new DatabaseSync(pfad, { readOnly: true })
    try {
      const b = db.prepare('SELECT * FROM Besitzer ORDER BY ID LIMIT 1').get()
      const besitzer: FgsBesitzer | null = b
        ? {
            name1: text(b.Name1),
            name2: text(b.Name2),
            strasse: text(b.street),
            plz: text(b.plz),
            ort: text(b.ort),
            email: text(b.email),
            waehrung: text(b.Waehrung),
          }
        : null

      const buchungen = db
        .prepare('SELECT * FROM cb2 ORDER BY DatumB, sNUM, ID')
        .all()
        .map((z): FgsBuchung => {
          const mwstProzent = Number(z.Tax ?? 0)
          const eingang = zuCent(z.GeldIN)
          const ausgang = zuCent(z.GeldOut)
          const hinweise: string[] = []
          if (!istMwstSatz(mwstProzent)) hinweise.push(`Ungültiger MwSt-Satz ${mwstProzent} %`)
          if (eingang !== 0 && ausgang !== 0) hinweise.push('Eingang und Ausgang gleichzeitig gefüllt')
          if (eingang < 0 || ausgang < 0) hinweise.push('Negativer Betrag')
          return {
            altId: Number(z.ID),
            datum: zuIsoDatum(text(z.DatumB)),
            nr: text(z.lfdNr),
            beschreibung: text(z.Beschreibung),
            kategorie: text(z.Categorie),
            mwstProzent,
            eingang,
            ausgang,
            erfasstAm: z.cdb1 == null ? null : text(z.cdb1),
            hinweise,
          }
        })
      return { besitzer, buchungen }
    } finally {
      db.close()
    }
  } finally {
    rmSync(verzeichnis, { recursive: true, force: true })
  }
}
