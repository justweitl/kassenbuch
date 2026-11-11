import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { erstelleApp } from './app.ts'
import { oeffneDatenbank, type Db } from './db/index.ts'
import { buchungen } from './db/schema.ts'

let app: ReturnType<typeof erstelleApp>
let db: Db

beforeEach(() => {
  db = oeffneDatenbank(':memory:')
  app = erstelleApp(db, { sichereCookies: false })
})

/** Kleiner Client, der das Sitzungs-Cookie mitführt */
function client() {
  let cookie = ''
  async function anfrage(methode: string, pfad: string, body?: unknown) {
    const istDatei = body instanceof Uint8Array
    const res = await app.request(pfad, {
      method: methode,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body !== undefined ? { 'content-type': istDatei ? 'application/octet-stream' : 'application/json' } : {}),
      },
      body: body === undefined ? undefined : istDatei ? body : JSON.stringify(body),
    })
    const gesetzt = res.headers.get('set-cookie')
    if (gesetzt) cookie = gesetzt.split(';')[0]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, daten: (await res.json()) as any }
  }
  return {
    get: (p: string) => anfrage('GET', p),
    post: (p: string, b: unknown = {}) => anfrage('POST', p, b),
    patch: (p: string, b: unknown) => anfrage('PATCH', p, b),
    delete: (p: string) => anfrage('DELETE', p),
  }
}

const admin = { name: 'Test Admin', anmeldename: 'admin', passwort: 'geheim-genug-123' }

async function eingerichtet() {
  const c = client()
  await c.post('/api/einrichtung', admin)
  const { daten: buch } = await c.post('/api/buecher', { name: 'Hauptkasse', firma: 'Studio Test' })
  return { c, buch }
}

const buchung = (ueber: Record<string, unknown> = {}) => ({
  datum: '2026-01-05', beleg: 'Q-1', beschreibung: 'Bareinlage', kategorie: 'Privateinlage', mwst: 0, richtung: 'eingang', betrag: 10000, ...ueber,
})

describe('Einrichtung und Anmeldung', () => {
  it('legt den ersten Benutzer als Admin an und nur einmal', async () => {
    const c = client()
    expect((await c.get('/api/status')).daten).toEqual({ eingerichtet: false })
    const r = await c.post('/api/einrichtung', admin)
    expect(r.status).toBe(201)
    expect(r.daten).toMatchObject({ anmeldename: 'admin', istAdmin: true })
    expect((await c.get('/api/ich')).status).toBe(200)
    expect((await client().post('/api/einrichtung', admin)).status).toBe(409)
    // Kurze Anmeldenamen wie Initialen sind erlaubt, einzelne Zeichen nicht
    expect((await c.post('/api/benutzer', { name: 'D W', anmeldename: 'dw', passwort: 'geheim-genug-123' })).status).toBe(201)
    expect((await c.post('/api/benutzer', { name: 'X', anmeldename: 'x', passwort: 'geheim-genug-123' })).status).toBe(400)
  })

  it('verweigert falsche Passwörter und unangemeldete Zugriffe', async () => {
    await client().post('/api/einrichtung', admin)
    const c = client()
    expect((await c.get('/api/buecher')).status).toBe(401)
    expect((await c.post('/api/anmelden', { anmeldename: 'admin', passwort: 'falsch' })).status).toBe(401)
    expect((await c.post('/api/anmelden', { anmeldename: 'Admin', passwort: admin.passwort })).status).toBe(200)
    expect((await c.get('/api/buecher')).status).toBe(200)
    await c.post('/api/abmelden')
    expect((await c.get('/api/buecher')).status).toBe(401)
  })

  it('lehnt Formular-Anfragen ab (CSRF-Schutz)', async () => {
    const res = await app.request('/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'a=b' })
    expect(res.status).toBe(400)
  })

  it('trennt die Kassenbücher verschiedener Benutzer', async () => {
    const { c, buch } = await eingerichtet()
    await c.post('/api/benutzer', { name: 'Zweite Person', anmeldename: 'zweite', passwort: 'auch-geheim-456' })
    const andere = client()
    await andere.post('/api/anmelden', { anmeldename: 'zweite', passwort: 'auch-geheim-456' })
    expect((await andere.get('/api/buecher')).daten).toEqual([])
    expect((await andere.get(`/api/buecher/${buch.id}`)).status).toBe(404)
    expect((await andere.post('/api/benutzer', { name: 'X', anmeldename: 'xyz', passwort: 'irgendwas-langes' })).status).toBe(403)
  })
})

describe('Buchungen', () => {
  it('vergibt fortlaufende Nummern und prüft die Eingaben', async () => {
    const { c, buch } = await eingerichtet()
    const pfad = `/api/buecher/${buch.id}/buchungen`
    expect((await c.post(pfad, buchung())).daten).toMatchObject({ nr: 1, festgeschrieben: false })
    expect((await c.post(pfad, buchung({ richtung: 'ausgang', betrag: 2380, mwst: 19, beschreibung: 'Papier' }))).daten.nr).toBe(2)

    const ungueltig = await c.post(pfad, buchung({ mwst: 198 }))
    expect(ungueltig.status).toBe(400)
    expect(ungueltig.daten.fehler).toMatch(/0, 7 oder 19/)
    expect((await c.post(pfad, buchung({ datum: '2999-01-01' }))).status).toBe(400)
    expect((await c.post(pfad, buchung({ betrag: 12.5 }))).status).toBe(400)
  })

  it('lässt den Kassenbestand nie negativ werden', async () => {
    const { c, buch } = await eingerichtet()
    const pfad = `/api/buecher/${buch.id}/buchungen`
    await c.post(pfad, buchung({ datum: '2026-01-10' }))
    const r = await c.post(pfad, buchung({ datum: '2026-01-09', richtung: 'ausgang', betrag: 500 }))
    expect(r.status).toBe(409)
    expect(r.daten.fehler).toMatch(/09\.01\.2026 negativ/)
  })

  it('blockiert bei negativen Altdaten keine Einnahmen, aber weitere Ausgaben', async () => {
    const { c, buch } = await eingerichtet()
    // Wie aus einem FGS-Import: Bestand in den Altdaten bereits negativ
    db.insert(buchungen).values([
      { buchId: buch.id, nr: 1, datum: '2026-01-05', beschreibung: 'Alt', mwstSatz: 0, richtung: 'eingang', betrag: 1000, erstelltVon: 1 },
      { buchId: buch.id, nr: 2, datum: '2026-01-06', beschreibung: 'Alt', mwstSatz: 0, richtung: 'ausgang', betrag: 1500, erstelltVon: 1 },
    ]).run()
    const pfad = `/api/buecher/${buch.id}/buchungen`
    expect((await c.post(pfad, buchung({ datum: '2026-01-07', betrag: 5500 }))).status).toBe(201)
    expect((await c.post(pfad, buchung({ datum: '2026-01-07', richtung: 'ausgang', betrag: 6000 }))).status).toBe(409)
  })

  it('erlaubt Ändern und Löschen nur vor der Festschreibung, danach nur Storno', async () => {
    const { c, buch } = await eingerichtet()
    const pfad = `/api/buecher/${buch.id}/buchungen`
    const { daten: einlage } = await c.post(pfad, buchung())
    const { daten: papier } = await c.post(pfad, buchung({ datum: '2026-01-06', richtung: 'ausgang', betrag: 2380, mwst: 19, beschreibung: 'Papier' }))
    const { daten: falsch } = await c.post(pfad, buchung({ datum: '2026-01-07', richtung: 'ausgang', betrag: 100, beschreibung: 'Tippfehler' }))

    expect((await c.patch(`${pfad}/${papier.id}`, { ...buchung({ datum: '2026-01-06', richtung: 'ausgang', betrag: 2390, mwst: 19, beschreibung: 'Papier A4' }) })).daten.betrag).toBe(2390)
    expect((await c.delete(`${pfad}/${falsch.id}`)).status).toBe(200)

    // Nummer 3 bleibt belegt
    expect((await c.post(pfad, buchung({ datum: '2026-01-08', beschreibung: 'Einnahme' }))).daten.nr).toBe(4)

    expect((await c.post(`/api/buecher/${buch.id}/festschreiben`, { bis: '2026-01-07' })).status).toBe(200)
    const gesperrt = await c.patch(`${pfad}/${einlage.id}`, buchung({ betrag: 1 }))
    expect(gesperrt.status).toBe(409)
    expect(gesperrt.daten.fehler).toMatch(/festgeschrieben/)
    expect((await c.delete(`${pfad}/${einlage.id}`)).status).toBe(409)
    // Rückdatieren vor den Stichtag ist verboten, am Stichtag selbst darf weiter gebucht werden
    expect((await c.post(pfad, buchung({ datum: '2026-01-06' }))).status).toBe(409)

    // Die Buchung vom 08.01. (Nr. 4) liegt nach dem Stichtag und bleibt änderbar
    const { daten: d4 } = await c.get(`/api/buecher/${buch.id}`)
    expect(d4.buchungen.find((b: { nr: number }) => b.nr === 4).festgeschrieben).toBe(false)

    const storno = await c.post(`${pfad}/${papier.id}/storno`)
    expect(storno.status).toBe(201)
    expect(storno.daten).toMatchObject({ nr: 5, richtung: 'eingang', betrag: 2390, stornoVon: String(papier.id) })
    expect((await c.post(`${pfad}/${papier.id}/storno`)).status).toBe(409)

    const { daten } = await c.get(`/api/buecher/${buch.id}`)
    expect(daten.buchungen.map((b: { nr: number }) => b.nr)).toEqual([1, 2, 4, 5])
    expect(daten.buchungen.find((b: { id: string }) => b.id === String(papier.id))).toMatchObject({ festgeschrieben: true, storniertDurch: storno.daten.id })

    const { daten: prot } = await c.get(`/api/buecher/${buch.id}/protokoll`)
    expect(prot.map((p: { aktion: string }) => p.aktion)).toEqual(['storniert', 'festgeschrieben', 'angelegt', 'geloescht', 'geaendert', 'angelegt', 'angelegt', 'angelegt', 'buch_angelegt'])
    expect(prot.find((p: { aktion: string }) => p.aktion === 'geaendert')).toMatchObject({ vorher: { betrag: 2380 }, nachher: { betrag: 2390 } })
  })
})

describe('Import aus FGS Kassenbuch', () => {
  const datei = new Uint8Array(readFileSync(new URL('./import/fixtures/beispiel.Cdb', import.meta.url)))

  it('zeigt eine Vorschau mit Hinweisen, ohne zu speichern', async () => {
    const { c } = await eingerichtet()
    const r = await c.post('/api/buecher/import?vorschau=1', datei)
    expect(r.status).toBe(200)
    expect(r.daten.anzahl).toBe(2)
    expect(r.daten.hinweise).toEqual(['Alt-Nr. 1 vom 11.11.2026: Ungültiger MwSt-Satz 198 %'])
    expect((await c.get('/api/buecher')).daten).toHaveLength(1)
  })

  it('legt ein festgeschriebenes Kassenbuch mit den Altdaten an', async () => {
    const { c } = await eingerichtet()
    const r = await c.post('/api/buecher/import?name=Altbestand', datei)
    expect(r.status).toBe(201)
    expect(r.daten.buch).toMatchObject({ name: 'Altbestand', firma: 'Dima Test', ort: 'Teststadt', festgeschriebenBis: '2026-11-11' })
    const { daten } = await c.get(`/api/buecher/${r.daten.buch.id}`)
    expect(daten.buchungen).toEqual([
      expect.objectContaining({ nr: 1, beschreibung: 'Jawollo', mwst: 198, richtung: 'eingang', betrag: 21300, festgeschrieben: true }),
      expect.objectContaining({ nr: 2, beschreibung: 'testt', mwst: 19, richtung: 'ausgang', betrag: 500, festgeschrieben: true }),
    ])
  })

  it('meldet fremde Dateien verständlich', async () => {
    const { c } = await eingerichtet()
    const r = await c.post('/api/buecher/import', new Uint8Array(2048))
    expect(r.status).toBe(400)
    expect(r.daten.fehler).toMatch(/nicht entschlüsseln/)
  })
})
