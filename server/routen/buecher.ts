import { and, asc, desc, eq, isNull, lte, max } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { MWST_SAETZE } from '../../src/domain/geld.ts'
import { zerlegeBrutto } from '../../src/domain/geld.ts'
import { ersterNegativerTag, monatsseite, sortiere, steuerUebersicht, verursachtMinus, type Buchung } from '../../src/domain/kassenbuch.ts'
import { fehler, leseJson, type AppUmgebung } from '../app.ts'
import type { Db } from '../db/index.ts'
import { buchungen, kassenbuecher, protokoll } from '../db/schema.ts'
import { FgsImportFehler, leseCdb } from '../import/fgs-cdb.ts'
import { erzeugeKassenbuchPdf } from '../kassenbuch-pdf.ts'

type BuchungZeile = typeof buchungen.$inferSelect
type BuchZeile = typeof kassenbuecher.$inferSelect
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const heuteIso = () => new Date().toLocaleDateString('sv-SE')
const datumLesbar = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`

const isoDatum = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum im Format JJJJ-MM-TT angeben.')
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'Ungültiges Datum.')

const buchSchema = z.object({
  name: z.string().trim().min(1, 'Name des Kassenbuchs fehlt.').max(100),
  firma: z.string().trim().max(200).default(''),
  inhaber: z.string().trim().max(200).default(''),
  strasse: z.string().trim().max(200).default(''),
  plz: z.string().trim().max(20).default(''),
  ort: z.string().trim().max(100).default(''),
})

const buchungSchema = z.object({
  datum: isoDatum,
  beleg: z.string().trim().max(60).default(''),
  beschreibung: z.string().trim().min(1, 'Buchungstext fehlt.').max(300),
  kategorie: z.string().trim().max(100).default(''),
  mwst: z.number().refine((s) => (MWST_SAETZE as readonly number[]).includes(s), 'MwSt-Satz muss 0, 7 oder 19 % sein.'),
  richtung: z.enum(['eingang', 'ausgang']),
  betrag: z.number().int('Betrag in ganzen Cent angeben.').positive('Betrag muss größer als 0 sein.').max(100_000_000_00),
})
export type BuchungEingabe = z.infer<typeof buchungSchema>

/** Darstellung für die Oberfläche (entspricht dem Typ Buchung im Frontend) */
function alsBuchung(z: BuchungZeile, storniertDurch?: number): Buchung & { stornoVon: string | null; storniertDurch: string | null } {
  return {
    id: String(z.id),
    nr: z.nr,
    datum: z.datum,
    beleg: z.beleg,
    beschreibung: z.beschreibung,
    kategorie: z.kategorie,
    mwst: z.mwstSatz,
    richtung: z.richtung,
    betrag: z.betrag,
    festgeschrieben: z.festgeschriebenAm !== null,
    stornoVon: z.stornoVon === null ? null : String(z.stornoVon),
    storniertDurch: storniertDurch === undefined ? null : String(storniertDurch),
  }
}

const aktiveBuchungen = (db: Db | Tx, buchId: number) =>
  db.select().from(buchungen).where(and(eq(buchungen.buchId, buchId), isNull(buchungen.geloeschtAm)))
    .orderBy(asc(buchungen.datum), asc(buchungen.nr)).all()

type BestandsZeile = { id?: number; datum: string; nr: number; richtung: 'eingang' | 'ausgang'; betrag: number }
const alsDomaene = (alle: BestandsZeile[]) =>
  alle.map((b) => ({ ...b, id: String(b.id ?? 'neu'), beleg: '', beschreibung: '', kategorie: '', mwst: 0, festgeschrieben: false }))

/**
 * Prüft, dass die Änderung den Kassenbestand nicht ins Minus bringt und ein bestehendes Minus
 * (z. B. aus importierten Altdaten) nicht vergrößert.
 */
function pruefeBestand(vorher: BestandsZeile[], nachher: BestandsZeile[]) {
  const tag = verursachtMinus(alsDomaene(vorher), alsDomaene(nachher))
  if (tag) fehler(409, `Damit wäre der Kassenbestand am ${datumLesbar(tag)} negativ. Ein Kassenbestand kann nicht unter 0 € fallen.`)
}

/** Kein Datum vor dem letzten Festschreibungs-Stichtag (Rückdatieren in abgeschlossene Zeiträume) */
function pruefeDatumOffen(buch: BuchZeile, datum: string, was: string) {
  if (buch.festgeschriebenBis && datum < buch.festgeschriebenBis) {
    fehler(409, `${was}: Das Kassenbuch ist bis ${datumLesbar(buch.festgeschriebenBis)} festgeschrieben. Buchungen davor sind nicht mehr möglich.`)
  }
}

function pruefeNichtFestgeschrieben(b: BuchungZeile, was: string) {
  if (b.festgeschriebenAm) fehler(409, `${was}: Buchung Nr. ${b.nr} ist festgeschrieben. Korrekturen nur per Storno.`)
}

function pruefeNichtInZukunft(datum: string) {
  if (datum > heuteIso()) fehler(400, 'Buchungen in der Zukunft sind nicht möglich.')
}

const naechsteNr = (tx: Tx, buchId: number) =>
  (tx.select({ n: max(buchungen.nr) }).from(buchungen).where(eq(buchungen.buchId, buchId)).get()?.n ?? 0) + 1

const json = (wert: unknown) => JSON.stringify(wert)

/** Lädt ein Kassenbuch des angemeldeten Benutzers oder antwortet mit 404. */
export function ladeBuch(db: Db | Tx, benutzerId: number, id: string): BuchZeile {
  const buch = db.select().from(kassenbuecher)
    .where(and(eq(kassenbuecher.id, Number(id)), eq(kassenbuecher.benutzerId, benutzerId))).get()
  if (!buch) fehler(404, 'Kassenbuch nicht gefunden.')
  return buch
}

/**
 * Legt mehrere Buchungen in einem Kassenbuch an (z. B. eine je Steuersatz aus einer bar bezahlten
 * Rechnung). Prüft dieselben Regeln wie die Einzelerfassung. Muss innerhalb einer Transaktion laufen.
 */
export function legeBuchungenAn(tx: Tx, buch: BuchZeile, benutzerId: number, posten: BuchungEingabe[]): BuchungZeile[] {
  for (const p of posten) {
    pruefeNichtInZukunft(p.datum)
    pruefeDatumOffen(buch, p.datum, 'Buchung nicht möglich')
  }
  const erste = naechsteNr(tx, buch.id)
  const vorher = aktiveBuchungen(tx, buch.id)
  pruefeBestand(vorher, [...vorher, ...posten.map((p, i) => ({ ...p, nr: erste + i, id: -1 - i }))])
  return posten.map((p, i) => {
    const zeile = tx.insert(buchungen).values({ ...werte(p), buchId: buch.id, nr: erste + i, erstelltVon: benutzerId }).returning().get()
    tx.insert(protokoll).values({ buchId: buch.id, buchungId: zeile.id, benutzerId, aktion: 'angelegt', nachher: json(zeile) }).run()
    return zeile
  })
}


export function buecherRouten() {
  const r = new Hono<AppUmgebung>()

  function ladeBuchung(tx: Tx, buch: BuchZeile, id: string): BuchungZeile {
    const b = tx.select().from(buchungen)
      .where(and(eq(buchungen.id, Number(id)), eq(buchungen.buchId, buch.id), isNull(buchungen.geloeschtAm))).get()
    if (!b) fehler(404, 'Buchung nicht gefunden.')
    return b
  }

  r.get('/', (c) => {
    const liste = c.var.db.select().from(kassenbuecher)
      .where(eq(kassenbuecher.benutzerId, c.var.benutzer.id)).orderBy(asc(kassenbuecher.name)).all()
    return c.json(liste)
  })

  r.post('/', async (c) => {
    const daten = await leseJson(c.req.raw, buchSchema)
    const { db, benutzer } = c.var
    const buch = db.transaction((tx) => {
      const neu = tx.insert(kassenbuecher).values({ ...daten, benutzerId: benutzer.id }).returning().get()
      tx.insert(protokoll).values({ buchId: neu.id, benutzerId: benutzer.id, aktion: 'buch_angelegt', nachher: json(neu) }).run()
      return neu
    })
    return c.json(buch, 201)
  })

  r.patch('/:id', async (c) => {
    const daten = await leseJson(c.req.raw, buchSchema.partial())
    const { db, benutzer } = c.var
    const buch = db.transaction((tx) => {
      const alt = ladeBuch(tx, benutzer.id, c.req.param('id'))
      const neu = tx.update(kassenbuecher).set(daten).where(eq(kassenbuecher.id, alt.id)).returning().get()
      tx.insert(protokoll).values({ buchId: alt.id, benutzerId: benutzer.id, aktion: 'buch_geaendert', vorher: json(alt), nachher: json(neu) }).run()
      return neu
    })
    return c.json(buch)
  })

  /** Kassenbuch mit allen gültigen Buchungen */
  r.get('/:id', (c) => {
    const { db, benutzer } = c.var
    const buch = ladeBuch(db, benutzer.id, c.req.param('id'))
    const zeilen = aktiveBuchungen(db, buch.id)
    const stornos = new Map(zeilen.filter((z) => z.stornoVon !== null).map((z) => [z.stornoVon!, z.id]))
    return c.json({ buch, buchungen: zeilen.map((z) => alsBuchung(z, stornos.get(z.id))) })
  })

  r.post('/:id/buchungen', async (c) => {
    const daten = await leseJson(c.req.raw, buchungSchema)
    const { db, benutzer } = c.var
    const neu = db.transaction((tx) => {
      const buch = ladeBuch(tx, benutzer.id, c.req.param('id'))
      const [zeile] = legeBuchungenAn(tx, buch, benutzer.id, [daten])
      return alsBuchung(zeile)
    })
    return c.json(neu, 201)
  })

  r.patch('/:id/buchungen/:bid', async (c) => {
    const daten = await leseJson(c.req.raw, buchungSchema)
    const { db, benutzer } = c.var
    const geaendert = db.transaction((tx) => {
      const buch = ladeBuch(tx, benutzer.id, c.req.param('id'))
      const alt = ladeBuchung(tx, buch, c.req.param('bid'))
      pruefeNichtFestgeschrieben(alt, 'Änderung nicht möglich')
      pruefeDatumOffen(buch, daten.datum, 'Änderung nicht möglich')
      pruefeNichtInZukunft(daten.datum)
      if (alt.stornoVon !== null) fehler(409, 'Stornobuchungen können nicht geändert werden.')
      const vorher = aktiveBuchungen(tx, buch.id)
      pruefeBestand(vorher, vorher.map((b) => (b.id === alt.id ? { ...b, ...daten } : b)))
      const neu = tx.update(buchungen).set({ ...werte(daten), geaendertAm: new Date().toISOString() })
        .where(eq(buchungen.id, alt.id)).returning().get()
      tx.insert(protokoll).values({ buchId: buch.id, buchungId: alt.id, benutzerId: benutzer.id, aktion: 'geaendert', vorher: json(alt), nachher: json(neu) }).run()
      return alsBuchung(neu)
    })
    return c.json(geaendert)
  })

  /** Löschen nur vor der Festschreibung. Die Nummer bleibt belegt, das Protokoll hält den Inhalt fest. */
  r.delete('/:id/buchungen/:bid', (c) => {
    const { db, benutzer } = c.var
    db.transaction((tx) => {
      const buch = ladeBuch(tx, benutzer.id, c.req.param('id'))
      const alt = ladeBuchung(tx, buch, c.req.param('bid'))
      pruefeNichtFestgeschrieben(alt, 'Löschen nicht möglich')
      if (tx.select().from(buchungen).where(and(eq(buchungen.stornoVon, alt.id), isNull(buchungen.geloeschtAm))).get()) {
        fehler(409, 'Diese Buchung wurde storniert und kann nicht gelöscht werden.')
      }
      const vorher = aktiveBuchungen(tx, buch.id)
      pruefeBestand(vorher, vorher.filter((b) => b.id !== alt.id))
      tx.update(buchungen).set({ geloeschtAm: new Date().toISOString() }).where(eq(buchungen.id, alt.id)).run()
      tx.insert(protokoll).values({ buchId: buch.id, buchungId: alt.id, benutzerId: benutzer.id, aktion: 'geloescht', vorher: json(alt) }).run()
    })
    return c.json({ ok: true })
  })

  /** Storno: Gegenbuchung mit heutigem Datum; die ursprüngliche Buchung bleibt unverändert. */
  r.post('/:id/buchungen/:bid/storno', (c) => {
    const { db, benutzer } = c.var
    const storno = db.transaction((tx) => {
      const buch = ladeBuch(tx, benutzer.id, c.req.param('id'))
      const alt = ladeBuchung(tx, buch, c.req.param('bid'))
      if (alt.stornoVon !== null) fehler(409, 'Eine Stornobuchung kann nicht erneut storniert werden.')
      if (tx.select().from(buchungen).where(and(eq(buchungen.stornoVon, alt.id), isNull(buchungen.geloeschtAm))).get()) {
        fehler(409, `Buchung Nr. ${alt.nr} ist bereits storniert.`)
      }
      const datum = heuteIso()
      pruefeDatumOffen(buch, datum, 'Storno nicht möglich')
      const nr = naechsteNr(tx, buch.id)
      const gegen = { datum, nr, richtung: alt.richtung === 'eingang' ? 'ausgang' as const : 'eingang' as const, betrag: alt.betrag }
      const vorher = aktiveBuchungen(tx, buch.id)
      pruefeBestand(vorher, [...vorher, gegen])
      const zeile = tx.insert(buchungen).values({
        ...gegen,
        buchId: buch.id,
        beleg: alt.beleg,
        beschreibung: `Storno Nr. ${alt.nr}: ${alt.beschreibung}`.slice(0, 300),
        kategorie: alt.kategorie,
        mwstSatz: alt.mwstSatz,
        stornoVon: alt.id,
        erstelltVon: benutzer.id,
      }).returning().get()
      tx.insert(protokoll).values({ buchId: buch.id, buchungId: zeile.id, benutzerId: benutzer.id, aktion: 'storniert', vorher: json(alt), nachher: json(zeile) }).run()
      return alsBuchung(zeile)
    })
    return c.json(storno, 201)
  })

  r.post('/:id/festschreiben', async (c) => {
    const { bis } = await leseJson(c.req.raw, z.object({ bis: isoDatum }))
    const { db, benutzer } = c.var
    const buch = db.transaction((tx) => {
      const alt = ladeBuch(tx, benutzer.id, c.req.param('id'))
      if (bis > heuteIso()) fehler(400, 'Festschreiben ist höchstens bis heute möglich.')
      if (alt.festgeschriebenBis && bis < alt.festgeschriebenBis) {
        fehler(409, `Das Kassenbuch ist bereits bis ${datumLesbar(alt.festgeschriebenBis)} festgeschrieben.`)
      }
      const jetzt = new Date().toISOString()
      const betroffen = tx.update(buchungen).set({ festgeschriebenAm: jetzt })
        .where(and(eq(buchungen.buchId, alt.id), isNull(buchungen.geloeschtAm), isNull(buchungen.festgeschriebenAm), lte(buchungen.datum, bis)))
        .returning({ id: buchungen.id, nr: buchungen.nr }).all()
      const neu = tx.update(kassenbuecher).set({ festgeschriebenBis: bis }).where(eq(kassenbuecher.id, alt.id)).returning().get()
      tx.insert(protokoll).values({
        buchId: alt.id, benutzerId: benutzer.id, aktion: 'festgeschrieben',
        vorher: json({ festgeschriebenBis: alt.festgeschriebenBis }),
        nachher: json({ festgeschriebenBis: bis, buchungen: betroffen.map((b) => b.nr) }),
      }).run()
      return neu
    })
    return c.json(buch)
  })

  /**
   * Kassenbuch löschen. Zur Bestätigung muss der Name des Kassenbuchs mitgeschickt werden.
   * Achtung: Geschäftliche Kassenbücher sind 10 Jahre aufzubewahren; vorher exportieren.
   */
  r.post('/:id/loeschen', async (c) => {
    const { name } = await leseJson(c.req.raw, z.object({ name: z.string() }))
    const { db, benutzer } = c.var
    db.transaction((tx) => {
      const buch = ladeBuch(tx, benutzer.id, c.req.param('id'))
      if (name.trim() !== buch.name) fehler(400, `Zur Bestätigung den Namen „${buch.name}“ genau so eingeben.`)
      tx.delete(protokoll).where(eq(protokoll.buchId, buch.id)).run()
      tx.delete(buchungen).where(eq(buchungen.buchId, buch.id)).run()
      tx.delete(kassenbuecher).where(eq(kassenbuecher.id, buch.id)).run()
      console.log(`Kassenbuch ${buch.id} („${buch.name}“) gelöscht von Benutzer ${benutzer.anmeldename}`)
    })
    return c.json({ ok: true })
  })

  /** Druckfassung eines Monats als PDF. ?monat=JJJJ-MM (Vorgabe: aktueller Monat) */
  r.get('/:id/druck.pdf', async (c) => {
    const { db, benutzer } = c.var
    const buch = ladeBuch(db, benutzer.id, c.req.param('id'))
    const monat = c.req.query('monat') ?? heuteIso().slice(0, 7)
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monat)) fehler(400, 'Monat im Format JJJJ-MM angeben.')
    const zeilen = aktiveBuchungen(db, buch.id)
    const stornos = new Map(zeilen.filter((z) => z.stornoVon !== null).map((z) => [z.stornoVon!, z.id]))
    const seite = monatsseite(zeilen.map((z) => alsBuchung(z, stornos.get(z.id))), monat)
    const pdf = await erzeugeKassenbuchPdf({
      firma: buch.firma || benutzer.name,
      anschrift: [buch.inhaber, buch.strasse, [buch.plz, buch.ort].filter(Boolean).join(' ')].filter(Boolean),
      kasse: buch.name,
      monat,
      uebertrag: seite.uebertrag,
      zeilen: seite.zeilen,
      eingaenge: seite.eingaenge,
      ausgaenge: seite.ausgaenge,
      endbestand: seite.endbestand,
      steuer: steuerUebersicht(seite.zeilen),
    }, new Date())
    const art = c.req.query('download') ? 'attachment' : 'inline'
    return new Response(new Uint8Array(pdf), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `${art}; filename="Kassenbuch_${dateinamenTeil(buch.name)}_${monat}.pdf"`,
        'cache-control': 'no-store',
      },
    })
  })

  /** CSV für Excel und Steuerberater (Semikolon, deutsches Zahlenformat). ?von=JJJJ-MM-TT&bis=JJJJ-MM-TT */
  r.get('/:id/export.csv', (c) => {
    const { db, benutzer } = c.var
    const buch = ladeBuch(db, benutzer.id, c.req.param('id'))
    const von = c.req.query('von') ?? '0000-00-00'
    const bis = c.req.query('bis') ?? '9999-99-99'
    const zeilen = aktiveBuchungen(db, buch.id)
    const nrVon = new Map(zeilen.map((z) => [z.id, z.nr]))
    const stornoDurch = new Map(zeilen.filter((z) => z.stornoVon !== null).map((z) => [z.stornoVon!, z.nr]))

    const kopf = ['Datum', 'Nr.', 'Beleg', 'Buchungstext', 'Kategorie', 'MwSt-Satz', 'Netto', 'MwSt', 'Einnahme', 'Ausgabe', 'Bestand', 'Festgeschrieben', 'Storno von Nr.', 'Storniert durch Nr.']
    const csv = [kopf.map(feld).join(';')]
    let bestand = 0
    for (const z of sortiere(zeilen.map((x) => ({ ...alsBuchung(x), roh: x })))) {
      bestand += z.richtung === 'eingang' ? z.betrag : -z.betrag
      if (z.datum < von || z.datum > bis) continue
      const { netto, mwst } = zerlegeBrutto(z.betrag, z.mwst)
      csv.push([
        datumLesbar(z.datum), String(z.nr), z.beleg, z.beschreibung, z.kategorie, `${z.mwst} %`,
        euro(netto), euro(mwst), z.richtung === 'eingang' ? euro(z.betrag) : '', z.richtung === 'ausgang' ? euro(z.betrag) : '',
        euro(bestand), z.festgeschrieben ? 'ja' : 'nein',
        z.roh.stornoVon !== null ? String(nrVon.get(z.roh.stornoVon) ?? '') : '', String(stornoDurch.get(z.roh.id) ?? ''),
      ].map(feld).join(';'))
    }
    const dateiname = `Kassenbuch_${dateinamenTeil(buch.name)}_${von === '0000-00-00' ? 'alle' : `${von}_bis_${bis}`}.csv`
    // BOM, damit Excel Umlaute richtig erkennt
    return new Response(`\uFEFF${csv.join('\r\n')}\r\n`, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${dateiname}"`,
      },
    })
  })

  /** Vollständige Sicherung eines Kassenbuchs inkl. gelöschter Buchungen und Protokoll */
  r.get('/:id/export.json', (c) => {
    const { db, benutzer } = c.var
    const buch = ladeBuch(db, benutzer.id, c.req.param('id'))
    const daten = {
      format: 'kassenbuch-sicherung',
      version: 1,
      erstelltAm: new Date().toISOString(),
      buch,
      buchungen: db.select().from(buchungen).where(eq(buchungen.buchId, buch.id)).orderBy(asc(buchungen.nr)).all(),
      protokoll: db.select().from(protokoll).where(eq(protokoll.buchId, buch.id)).orderBy(asc(protokoll.id)).all(),
    }
    return new Response(JSON.stringify(daten, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="Kassenbuch_${dateinamenTeil(buch.name)}_Sicherung_${heuteIso()}.json"`,
      },
    })
  })

  r.get('/:id/protokoll', (c) => {
    const { db, benutzer } = c.var
    const buch = ladeBuch(db, benutzer.id, c.req.param('id'))
    const eintraege = db.select().from(protokoll).where(eq(protokoll.buchId, buch.id)).orderBy(desc(protokoll.id)).all()
    return c.json(eintraege.map((e) => ({
      ...e,
      vorher: e.vorher ? JSON.parse(e.vorher) : null,
      nachher: e.nachher ? JSON.parse(e.nachher) : null,
    })))
  })

  /**
   * Import einer FGS-Kassenbuch-Datei (.Cdb) als neues Kassenbuch.
   * Mit ?vorschau=1 wird nur gelesen und nichts gespeichert.
   * Importierte Buchungen werden bis zur letzten Buchung festgeschrieben, da sie aus einem
   * bereits geführten Kassenbuch stammen. Werte werden unverändert übernommen.
   */
  r.post('/import', bodyLimit({ maxSize: 50 * 1024 * 1024, onError: () => fehler(413, 'Die Datei ist zu groß (höchstens 50 MB).') }), async (c) => {
    const daten = new Uint8Array(await c.req.arrayBuffer())
    let gelesen
    try {
      gelesen = leseCdb(daten)
    } catch (e) {
      if (e instanceof FgsImportFehler) fehler(400, e.message)
      throw e
    }
    const zeilen = gelesen.buchungen.flatMap((b) => {
      const teile: { richtung: 'eingang' | 'ausgang'; betrag: number }[] = []
      if (b.eingang > 0) teile.push({ richtung: 'eingang', betrag: b.eingang })
      if (b.ausgang > 0) teile.push({ richtung: 'ausgang', betrag: b.ausgang })
      return teile.map((t) => ({ ...b, ...t }))
    })
    const hinweise = gelesen.buchungen.flatMap((b) => b.hinweise.map((h) => `Alt-Nr. ${b.nr} vom ${datumLesbar(b.datum)}: ${h}`))
    const negativ = ersterNegativerTag(zeilen.map((z, i) => ({ ...z, id: '', nr: i + 1, beleg: '', mwst: z.mwstProzent, festgeschrieben: false })))
    if (negativ) hinweise.push(`Der Kassenbestand der Altdaten ist am ${datumLesbar(negativ)} negativ.`)

    if (c.req.query('vorschau')) {
      return c.json({ besitzer: gelesen.besitzer, anzahl: zeilen.length, buchungen: zeilen, hinweise })
    }

    const name = (c.req.query('name') ?? '').trim().slice(0, 100) || 'Importiertes Kassenbuch'
    const { db, benutzer } = c.var
    const buch = db.transaction((tx) => {
      const b = gelesen.besitzer
      const neu = tx.insert(kassenbuecher).values({
        benutzerId: benutzer.id,
        name,
        firma: b ? [b.name1, b.name2].filter(Boolean).join(' ') : '',
        strasse: b?.strasse ?? '',
        plz: b?.plz ?? '',
        ort: b?.ort ?? '',
        festgeschriebenBis: zeilen.length ? zeilen.reduce((m, z) => (z.datum > m ? z.datum : m), zeilen[0].datum) : null,
      }).returning().get()
      tx.insert(protokoll).values({ buchId: neu.id, benutzerId: benutzer.id, aktion: 'buch_angelegt', nachher: json(neu) }).run()
      zeilen.forEach((z, i) => {
        const zeile = tx.insert(buchungen).values({
          buchId: neu.id,
          nr: i + 1,
          datum: z.datum,
          beleg: '',
          beschreibung: z.beschreibung || '(ohne Text)',
          kategorie: z.kategorie,
          mwstSatz: z.mwstProzent,
          richtung: z.richtung,
          betrag: z.betrag,
          festgeschriebenAm: new Date().toISOString(),
          erstelltVon: benutzer.id,
        }).returning().get()
        tx.insert(protokoll).values({
          buchId: neu.id, buchungId: zeile.id, benutzerId: benutzer.id, aktion: 'importiert',
          vorher: json({ quelle: 'FGS Kassenbuch', altId: z.altId, altNr: z.nr, erfasstAm: z.erfasstAm, hinweise: z.hinweise }),
          nachher: json(zeile),
        }).run()
      })
      return neu
    })
    return c.json({ buch, anzahl: zeilen.length, hinweise }, 201)
  })

  return r
}

function werte(d: BuchungEingabe) {
  return {
    datum: d.datum,
    beleg: d.beleg,
    beschreibung: d.beschreibung,
    kategorie: d.kategorie,
    mwstSatz: d.mwst,
    richtung: d.richtung,
    betrag: d.betrag,
  }
}

const euro = (cent: number) => (cent / 100).toFixed(2).replace('.', ',')
const dateinamenTeil = (name: string) => name.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60) || 'Kassenbuch'

/** CSV-Feld: in Anführungszeichen wenn nötig; Formel-Einschleusung in Excel verhindern */
function feld(wert: string) {
  let w = wert
  if (/^[=+\-@\t\r]/.test(w) && !/^-?\d+(,\d+)?$/.test(w)) w = `'${w}`
  return /[;"\r\n]/.test(w) ? `"${w.replace(/"/g, '""')}"` : w
}
