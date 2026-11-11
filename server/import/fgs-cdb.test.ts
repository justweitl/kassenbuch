import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { entschluesseleCdb, FgsImportFehler, leseCdb } from './fgs-cdb.ts'

const beispiel = readFileSync(new URL('./fixtures/beispiel.Cdb', import.meta.url))

describe('FGS-Import', () => {
  it('entschlüsselt zu einer gültigen SQLite-Datei', () => {
    expect(entschluesseleCdb(beispiel).subarray(0, 15).toString('latin1')).toBe('SQLite format 3')
  })

  it('liest Inhaber und Buchungen wie in der Altsoftware angezeigt', () => {
    const { besitzer, buchungen } = leseCdb(beispiel)
    expect(besitzer).toMatchObject({ name1: 'Dima', name2: 'Test', strasse: 'Teststraße', plz: '12345', ort: 'Teststadt' })
    expect(buchungen).toEqual([
      expect.objectContaining({ nr: '1', datum: '2026-11-11', beschreibung: 'Jawollo', kategorie: 'Test', mwstProzent: 198, eingang: 21300, ausgang: 0, hinweise: ['Ungültiger MwSt-Satz 198 %'] }),
      expect.objectContaining({ nr: '2', datum: '2026-11-11', beschreibung: 'testt', kategorie: 'Test', mwstProzent: 19, eingang: 0, ausgang: 500, hinweise: [] }),
    ])
  })

  it('lehnt fremde Dateien mit verständlicher Meldung ab', () => {
    expect(() => entschluesseleCdb(new Uint8Array(1024))).toThrow(FgsImportFehler)
    expect(() => entschluesseleCdb(new Uint8Array(10))).toThrow(FgsImportFehler)
  })
})
