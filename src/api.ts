import type { Buchung } from './domain/kassenbuch.ts'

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

export type BuchungEingabe = Pick<Buchung, 'datum' | 'beleg' | 'beschreibung' | 'kategorie' | 'mwst' | 'richtung' | 'betrag'>

export class ApiFehler extends Error {
  status: number
  constructor(status: number, meldung: string) {
    super(meldung)
    this.status = status
  }
}

async function anfrage<T>(methode: string, pfad: string, body?: unknown): Promise<T> {
  const istDatei = body instanceof Blob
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
  buchAnlegen: (d: Partial<Kassenbuch> & { name: string }) => anfrage<Kassenbuch>('POST', '/buecher', d),
  buch: (id: number) => anfrage<{ buch: Kassenbuch; buchungen: Buchung[] }>('GET', `/buecher/${id}`),
  buchen: (buchId: number, d: BuchungEingabe) => anfrage<Buchung>('POST', `/buecher/${buchId}/buchungen`, d),
  aendern: (buchId: number, id: string, d: BuchungEingabe) => anfrage<Buchung>('PATCH', `/buecher/${buchId}/buchungen/${id}`, d),
  loeschen: (buchId: number, id: string) => anfrage<unknown>('DELETE', `/buecher/${buchId}/buchungen/${id}`),
  stornieren: (buchId: number, id: string) => anfrage<Buchung>('POST', `/buecher/${buchId}/buchungen/${id}/storno`),
  festschreiben: (buchId: number, bis: string) => anfrage<Kassenbuch>('POST', `/buecher/${buchId}/festschreiben`, { bis }),

  importVorschau: (datei: Blob) =>
    anfrage<{ besitzer: { name1: string; name2: string } | null; anzahl: number; hinweise: string[] }>('POST', '/buecher/import?vorschau=1', datei),
  importieren: (datei: Blob, name: string) =>
    anfrage<{ buch: Kassenbuch; anzahl: number; hinweise: string[] }>('POST', `/buecher/import?name=${encodeURIComponent(name)}`, datei),
}
