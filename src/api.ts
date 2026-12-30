import type { Buchung } from './domain/kassenbuch.ts'
import type { Position, PreisBasis } from './domain/rechnung.ts'

export interface Benutzer {
  id: number
  name: string
  anmeldename: string
  istAdmin: boolean
}

export interface Kassenbuch {
  id: number
  name: string
  firma: string
  inhaber: string
  strasse: string
  plz: string
  ort: string
  festgeschriebenBis: string | null
}

export interface Rechnungsprofil {
  firma: string
  inhaber: string
  strasse: string
  plz: string
  ort: string
  telefon: string
  email: string
  web: string
  steuernummer: string
  ustId: string
  bank: string
  iban: string
  bic: string
  kleinunternehmer: boolean
  preisBasis: PreisBasis
  zahlungszielTage: number
  nummernFormat: string
  naechsteNummer: number
  akzentfarbe: string
  einleitung: string
  schlusstext: string
  hatLogo: boolean
}

export interface Vorlage {
  id: number
  bezeichnung: string
  beschreibung: string
  einheit: string
  einzelpreis: number
  preisBasis: PreisBasis
  mwstSatz: number
}

export interface Empfaenger {
  empfName: string
  empfZusatz: string
  empfStrasse: string
  empfPlz: string
  empfOrt: string
  empfLand: string
  empfEmail: string
  empfUstId: string
}

export interface Rechnung extends Empfaenger {
  id: number
  status: 'entwurf' | 'gestellt' | 'bezahlt' | 'storniert'
  typ: 'rechnung' | 'storno'
  nummer: string | null
  stornoVon: number | null
  datum: string
  leistung: string
  faelligAm: string
  betreff: string
  einleitung: string
  schlusstext: string
  positionen: Position[]
  kleinunternehmer: boolean
  preisBasis: PreisBasis
  summeNetto: number
  summeSteuer: number
  summeBrutto: number
  gestelltAm: string | null
  bezahltAm: string | null
  zahlungsart: 'bar' | 'ueberweisung' | 'sonstige' | null
  kassenbuchId: number | null
  buchungIds: number[]
  hatPdf: boolean
}

export type RechnungEingabe = Partial<Omit<Rechnung, 'id' | 'status' | 'typ' | 'nummer' | 'stornoVon' | 'summeNetto' | 'summeSteuer' | 'summeBrutto' | 'gestelltAm' | 'bezahltAm' | 'zahlungsart' | 'kassenbuchId' | 'buchungIds' | 'hatPdf'>>

export type BuchungEingabe = Pick<Buchung, 'datum' | 'beleg' | 'beschreibung' | 'kategorie' | 'mwst' | 'richtung' | 'betrag'>

export class ApiFehler extends Error {
  status: number
  constructor(status: number, meldung: string) {
    super(meldung)
    this.status = status
  }
}

async function anfrage<T>(methode: string, pfad: string, body?: unknown): Promise<T> {
  const istDatei = body instanceof Blob || body instanceof ArrayBuffer
  let res: Response
  try {
    res = await fetch(`/api${pfad}`, {
      method: methode,
      credentials: 'same-origin',
      headers: body === undefined && methode !== 'POST' ? {} : { 'content-type': istDatei ? 'application/octet-stream' : 'application/json' },
      body: body === undefined ? (methode === 'POST' ? '{}' : undefined) : istDatei ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiFehler(0, 'Der Server ist nicht erreichbar. Prüfe die Verbindung und versuche es erneut.')
  }
  const daten = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiFehler(res.status, daten.fehler ?? `Unerwarteter Fehler (${res.status}).`)
  return daten as T
}

export const api = {
  status: () => anfrage<{ eingerichtet: boolean }>('GET', '/status'),
  einrichten: (d: { name: string; anmeldename: string; passwort: string }) => anfrage<Benutzer>('POST', '/einrichtung', d),
  anmelden: (d: { anmeldename: string; passwort: string }) => anfrage<Benutzer>('POST', '/anmelden', d),
  abmelden: () => anfrage<unknown>('POST', '/abmelden'),
  ich: () => anfrage<Benutzer>('GET', '/ich'),

  passwortAendern: (alt: string, neu: string) => anfrage<unknown>('POST', '/ich/passwort', { alt, neu }),
  benutzerListe: () => anfrage<Benutzer[]>('GET', '/benutzer'),
  benutzerAnlegen: (d: { name: string; anmeldename: string; passwort: string }) => anfrage<Benutzer>('POST', '/benutzer', d),
  benutzerAendern: (id: number, d: { name?: string; istAdmin?: boolean }) => anfrage<Benutzer>('PATCH', `/benutzer/${id}`, d),
  passwortZuruecksetzen: (id: number, neu: string) => anfrage<unknown>('POST', `/benutzer/${id}/passwort`, { neu }),

  buecher: () => anfrage<Kassenbuch[]>('GET', '/buecher'),
  buchAendern: (id: number, d: Partial<Omit<Kassenbuch, 'id' | 'festgeschriebenBis'>>) => anfrage<Kassenbuch>('PATCH', `/buecher/${id}`, d),
  buchLoeschen: (id: number, name: string) => anfrage<unknown>('POST', `/buecher/${id}/loeschen`, { name }),
  exportCsvUrl: (id: number, von?: string, bis?: string) =>
    `/api/buecher/${id}/export.csv${von && bis ? `?von=${von}&bis=${bis}` : ''}`,
  exportJsonUrl: (id: number) => `/api/buecher/${id}/export.json`,
  druckUrl: (id: number, monat: string) => `/api/buecher/${id}/druck.pdf?monat=${monat}`,
  buchAnlegen: (d: Partial<Kassenbuch> & { name: string }) => anfrage<Kassenbuch>('POST', '/buecher', d),
  buch: (id: number) => anfrage<{ buch: Kassenbuch; buchungen: Buchung[] }>('GET', `/buecher/${id}`),
  buchen: (buchId: number, d: BuchungEingabe) => anfrage<Buchung>('POST', `/buecher/${buchId}/buchungen`, d),
  aendern: (buchId: number, id: string, d: BuchungEingabe) => anfrage<Buchung>('PATCH', `/buecher/${buchId}/buchungen/${id}`, d),
  loeschen: (buchId: number, id: string) => anfrage<unknown>('DELETE', `/buecher/${buchId}/buchungen/${id}`),
  stornieren: (buchId: number, id: string) => anfrage<Buchung>('POST', `/buecher/${buchId}/buchungen/${id}/storno`),
  festschreiben: (buchId: number, bis: string) => anfrage<Kassenbuch>('POST', `/buecher/${buchId}/festschreiben`, { bis }),

  rechnungsprofil: () => anfrage<Rechnungsprofil>('GET', '/rechnungen/profil'),
  rechnungsprofilSpeichern: (d: Partial<Rechnungsprofil>) => anfrage<Rechnungsprofil>('PUT', '/rechnungen/profil', d),
  logoHochladen: (datei: Blob) => anfrage<unknown>('PUT', '/rechnungen/profil/logo', datei),
  logoEntfernen: () => anfrage<unknown>('DELETE', '/rechnungen/profil/logo'),
  logoUrl: () => `/api/rechnungen/profil/logo?t=${Date.now()}`,

  vorlagen: () => anfrage<Vorlage[]>('GET', '/rechnungen/vorlagen'),
  vorlageAnlegen: (d: Omit<Vorlage, 'id'>) => anfrage<Vorlage>('POST', '/rechnungen/vorlagen', d),
  vorlageAendern: (id: number, d: Partial<Omit<Vorlage, 'id'>>) => anfrage<Vorlage>('PATCH', `/rechnungen/vorlagen/${id}`, d),
  vorlageLoeschen: (id: number) => anfrage<unknown>('DELETE', `/rechnungen/vorlagen/${id}`),

  empfaenger: () => anfrage<Empfaenger[]>('GET', '/rechnungen/empfaenger'),
  rechnungen: () => anfrage<Rechnung[]>('GET', '/rechnungen'),
  rechnung: (id: number) => anfrage<Rechnung>('GET', `/rechnungen/${id}`),
  rechnungAnlegen: (d: RechnungEingabe = {}) => anfrage<Rechnung>('POST', '/rechnungen', d),
  rechnungSpeichern: (id: number, d: RechnungEingabe) => anfrage<Rechnung>('PATCH', `/rechnungen/${id}`, d),
  rechnungLoeschen: (id: number) => anfrage<unknown>('DELETE', `/rechnungen/${id}`),
  rechnungStellen: (id: number) => anfrage<Rechnung>('POST', `/rechnungen/${id}/stellen`),
  rechnungBezahlt: (id: number, d: { zahlungsart: 'bar' | 'ueberweisung' | 'sonstige'; datum: string; kassenbuchId?: number }) =>
    anfrage<Rechnung>('POST', `/rechnungen/${id}/bezahlt`, d),
  rechnungStornieren: (id: number) => anfrage<Rechnung>('POST', `/rechnungen/${id}/stornieren`),
  rechnungPdfUrl: (id: number, download = false) => `/api/rechnungen/${id}/pdf${download ? '?download=1' : ''}`,

  importVorschau: (datei: Blob) =>
    anfrage<{ besitzer: { name1: string; name2: string } | null; anzahl: number; hinweise: string[] }>('POST', '/buecher/import?vorschau=1', datei),
  importieren: (datei: Blob, name: string) =>
    anfrage<{ buch: Kassenbuch; anzahl: number; hinweise: string[] }>('POST', `/buecher/import?name=${encodeURIComponent(name)}`, datei),
}
