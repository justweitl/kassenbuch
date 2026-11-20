import { beforeEach, describe, expect, it } from 'vitest'
import { erstelleApp } from './app.ts'
import { oeffneDatenbank } from './db/index.ts'

let app: ReturnType<typeof erstelleApp>
beforeEach(() => {
  app = erstelleApp(oeffneDatenbank(':memory:'), { sichereCookies: false })
})

function client() {
  let cookie = ''
  async function anfrage(methode: string, pfad: string, body?: unknown) {
    const datei = body instanceof Uint8Array
    const res = await app.request(pfad, {
      method: methode,
      headers: { ...(cookie ? { cookie } : {}), 'content-type': datei ? 'application/octet-stream' : 'application/json' },
      body: body === undefined ? (methode === 'POST' ? '{}' : undefined) : datei ? body : JSON.stringify(body),
    })
    const gesetzt = res.headers.get('set-cookie')
    if (gesetzt) cookie = gesetzt.split(';')[0]
    const typ = res.headers.get('content-type') ?? ''
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const daten: any = typ.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer())
    return { status: res.status, daten, typ, headers: res.headers }
  }
  return {
    get: (p: string) => anfrage('GET', p),
    post: (p: string, b?: unknown) => anfrage('POST', p, b),
    put: (p: string, b: unknown) => anfrage('PUT', p, b),
    patch: (p: string, b: unknown) => anfrage('PATCH', p, b),
    delete: (p: string) => anfrage('DELETE', p),
  }
}

const profil = {
  firma: 'Studio Test', inhaber: 'Max Muster', strasse: 'Hauptstr. 1', plz: '12345', ort: 'Teststadt',
  steuernummer: '12/345/67890', iban: 'DE02120300000000202051', zahlungszielTage: 14,
}
const empfaenger = { empfName: 'Familie Berger', empfStrasse: 'Lindenweg 4', empfPlz: '12345', empfOrt: 'Teststadt' }
const positionen = [
  { bezeichnung: 'Fotoshooting', beschreibung: '', menge: 1, einheit: 'pauschal', einzelpreis: 24900, mwst: 19 },
  { bezeichnung: 'Fotobuch', beschreibung: '', menge: 1, einheit: 'Stk.', einzelpreis: 3990, mwst: 7 },
]

async function bereit() {
  const c = client()
  await c.post('/api/einrichtung', { name: 'Admin', anmeldename: 'admin', passwort: 'geheim-genug-123' })
  await c.put('/api/rechnungen/profil', profil)
  return c
}

describe('Rechnungen', () => {
  it('verwaltet Vorlagen je Benutzer', async () => {
    const c = await bereit()
    const { daten: v } = await c.post('/api/rechnungen/vorlagen', { bezeichnung: 'Passbilder', einheit: 'Satz', einzelpreis: 1500, mwstSatz: 19 })
    expect(v).toMatchObject({ bezeichnung: 'Passbilder', einzelpreis: 1500 })
    expect((await c.post('/api/rechnungen/vorlagen', { bezeichnung: 'X', einzelpreis: 100, mwstSatz: 16 })).status).toBe(400)
    await c.post('/api/benutzer', { name: 'Zweite', anmeldename: 'zw', passwort: 'geheim-genug-456' })
    const andere = client()
    await andere.post('/api/anmelden', { anmeldename: 'zw', passwort: 'geheim-genug-456' })
    expect((await andere.get('/api/rechnungen/vorlagen')).daten).toEqual([])
    expect((await c.get('/api/rechnungen/vorlagen')).daten).toHaveLength(1)
  })

  it('stellt eine Rechnung mit fortlaufender Nummer und archiviert das PDF', async () => {
    const c = await bereit()
    const { daten: entwurf } = await c.post('/api/rechnungen', { datum: '2026-11-11', ...empfaenger, positionen })
    expect(entwurf).toMatchObject({ status: 'entwurf', nummer: null, faelligAm: '2026-11-25', summeNetto: 28890, summeSteuer: 4731 + 279, summeBrutto: 33900 })

    const vorschau = await c.get(`/api/rechnungen/${entwurf.id}/pdf`)
    expect(vorschau.typ).toBe('application/pdf')
    expect(vorschau.daten.subarray(0, 5).toString()).toBe('%PDF-')

    const { daten: gestellt } = await c.post(`/api/rechnungen/${entwurf.id}/stellen`)
    expect(gestellt).toMatchObject({ status: 'gestellt', nummer: 'RE-2026-0001', hatPdf: true, absender: { firma: 'Studio Test' } })
    expect((await c.patch(`/api/rechnungen/${entwurf.id}`, { empfName: 'Andere' })).status).toBe(409)
    expect((await c.delete(`/api/rechnungen/${entwurf.id}`)).status).toBe(409)

    // Spätere Profiländerungen ändern das archivierte PDF nicht
    const vorher = (await c.get(`/api/rechnungen/${entwurf.id}/pdf`)).daten
    await c.put('/api/rechnungen/profil', { firma: 'Neuer Name' })
    expect((await c.get(`/api/rechnungen/${entwurf.id}/pdf`)).daten.equals(vorher)).toBe(true)

    const { daten: zweite } = await c.post('/api/rechnungen', { datum: '2026-11-11', ...empfaenger, positionen })
    expect((await c.post(`/api/rechnungen/${zweite.id}/stellen`)).daten.nummer).toBe('RE-2026-0002')
  })

  it('verlangt die Pflichtangaben nach § 14 UStG', async () => {
    const c = client()
    await c.post('/api/einrichtung', { name: 'Admin', anmeldename: 'admin', passwort: 'geheim-genug-123' })
    const { daten: r } = await c.post('/api/rechnungen', { positionen })
    const antwort = await c.post(`/api/rechnungen/${r.id}/stellen`)
    expect(antwort.status).toBe(400)
    expect(antwort.daten.fehler).toMatch(/Steuernummer oder USt-IdNr/)
    expect(antwort.daten.fehler).toMatch(/Name des Empfängers/)
  })

  it('übernimmt eine Barzahlung je Steuersatz ins Kassenbuch', async () => {
    const c = await bereit()
    const { daten: buch } = await c.post('/api/buecher', { name: 'Hauptkasse' })
    const { daten: r } = await c.post('/api/rechnungen', { datum: '2026-11-11', ...empfaenger, positionen })
    expect((await c.post(`/api/rechnungen/${r.id}/bezahlt`, { zahlungsart: 'bar', datum: '2026-11-11', kassenbuchId: buch.id })).status).toBe(409)
    await c.post(`/api/rechnungen/${r.id}/stellen`)
    const bezahlt = await c.post(`/api/rechnungen/${r.id}/bezahlt`, { zahlungsart: 'bar', datum: '2026-11-11', kassenbuchId: buch.id })
    expect(bezahlt.daten).toMatchObject({ status: 'bezahlt', zahlungsart: 'bar', kassenbuchId: buch.id })
    expect(bezahlt.daten.buchungIds).toHaveLength(2)

    const { daten } = await c.get(`/api/buecher/${buch.id}`)
    expect(daten.buchungen).toEqual([
      expect.objectContaining({ beleg: 'RE-2026-0001', richtung: 'eingang', mwst: 19, betrag: 29631, kategorie: 'Erlöse 19 %' }),
      expect.objectContaining({ beleg: 'RE-2026-0001', richtung: 'eingang', mwst: 7, betrag: 4269, kategorie: 'Erlöse 7 %' }),
    ])
    expect((await c.post(`/api/rechnungen/${r.id}/bezahlt`, { zahlungsart: 'ueberweisung', datum: '2026-11-11' })).status).toBe(409)
  })

  it('storniert per Stornorechnung; die Erstattung bar wird als Ausgabe gebucht', async () => {
    const c = await bereit()
    const { daten: buch } = await c.post('/api/buecher', { name: 'Hauptkasse' })
    const { daten: r } = await c.post('/api/rechnungen', { datum: '2026-11-11', ...empfaenger, positionen })
    await c.post(`/api/rechnungen/${r.id}/stellen`)
    await c.post(`/api/rechnungen/${r.id}/bezahlt`, { zahlungsart: 'bar', datum: '2026-11-11', kassenbuchId: buch.id })

    const { status, daten: storno } = await c.post(`/api/rechnungen/${r.id}/stornieren`)
    expect(status).toBe(201)
    expect(storno).toMatchObject({ typ: 'storno', status: 'gestellt', nummer: 'RE-2026-0002', stornoVon: r.id, summeBrutto: -33900 })
    expect((await c.get(`/api/rechnungen/${r.id}`)).daten.status).toBe('storniert')
    expect((await c.post(`/api/rechnungen/${r.id}/stornieren`)).status).toBe(409)

    await c.post(`/api/rechnungen/${storno.id}/bezahlt`, { zahlungsart: 'bar', datum: '2026-11-11', kassenbuchId: buch.id })
    const { daten } = await c.get(`/api/buecher/${buch.id}`)
    const bestand = daten.buchungen.reduce((s: number, b: { richtung: string; betrag: number }) => s + (b.richtung === 'eingang' ? b.betrag : -b.betrag), 0)
    expect(bestand).toBe(0)
  })

  it('rechnet Bruttorechnungen centgenau und bucht genau die Bruttobeträge', async () => {
    const c = await bereit()
    await c.put('/api/rechnungen/profil', { preisBasis: 'brutto' })
    const { daten: buch } = await c.post('/api/buecher', { name: 'Hauptkasse' })
    const brutto = [
      { bezeichnung: 'Passbilder', beschreibung: '', menge: 1, einheit: 'Satz', einzelpreis: 1500, mwst: 19 },
      { bezeichnung: 'Fotobuch', beschreibung: '', menge: 1, einheit: 'Stk.', einzelpreis: 11900, mwst: 7 },
    ]
    const { daten: r } = await c.post('/api/rechnungen', { datum: '2026-11-11', ...empfaenger, positionen: brutto })
    expect(r).toMatchObject({ preisBasis: 'brutto', summeBrutto: 13400, summeSteuer: 239 + 779, summeNetto: 1261 + 11121 })
    await c.post(`/api/rechnungen/${r.id}/stellen`)
    await c.post(`/api/rechnungen/${r.id}/bezahlt`, { zahlungsart: 'bar', datum: '2026-11-11', kassenbuchId: buch.id })
    const { daten } = await c.get(`/api/buecher/${buch.id}`)
    expect(daten.buchungen.map((b: { betrag: number }) => b.betrag)).toEqual([1500, 11900])
  })

  it('nimmt nur PNG/JPG als Logo an', async () => {
    const c = await bereit()
    expect((await c.put('/api/rechnungen/profil/logo', new Uint8Array([1, 2, 3]))).status).toBe(400)
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
    expect((await c.put('/api/rechnungen/profil/logo', png)).status).toBe(200)
    expect((await c.get('/api/rechnungen/profil')).daten.hatLogo).toBe(true)
    expect((await c.get('/api/rechnungen/profil/logo')).typ).toBe('image/png')
  })
})
