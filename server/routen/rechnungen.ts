import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { MWST_SAETZE } from '../../src/domain/geld.ts'
import { berechneRechnung, formatiereNummer, type Position, type PreisBasis } from '../../src/domain/rechnung.ts'
import { fehler, leseJson, type AppUmgebung } from '../app.ts'
import type { Db } from '../db/index.ts'
import { rechnungen, rechnungsprofile, vorlagen } from '../db/schema.ts'
import { erzeugeRechnungsPdf, type Absender } from '../rechnung-pdf.ts'
import { ladeBuch, legeBuchungenAn, type Tx } from './buecher.ts'

type RechnungZeile = typeof rechnungen.$inferSelect
type ProfilZeile = typeof rechnungsprofile.$inferSelect

const heuteIso = () => new Date().toLocaleDateString('sv-SE')
const plusTage = (iso: string, tage: number) => {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + tage)
  return d.toLocaleDateString('sv-SE')
}
const isoDatum = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum im Format JJJJ-MM-TT angeben.')
const mwstSatz = z.number().refine((s) => (MWST_SAETZE as readonly number[]).includes(s), 'MwSt-Satz muss 0, 7 oder 19 % sein.')
const text = (max: number) => z.string().trim().max(max)

const positionSchema = z.object({
  bezeichnung: text(200).min(1, 'Jede Position braucht eine Bezeichnung.'),
  beschreibung: text(1000).default(''),
  menge: z.number().finite().refine((m) => m !== 0 && Math.abs(m) <= 1_000_000, 'Menge darf nicht 0 sein.').transform((m) => Math.round(m * 1000) / 1000),
  einheit: text(20).default(''),
  einzelpreis: z.number().int('Einzelpreis in ganzen Cent angeben.').refine((p) => Math.abs(p) <= 1_000_000_000, 'Einzelpreis zu groß.'),
  mwst: mwstSatz,
})

const profilSchema = z.object({
  firma: text(200), inhaber: text(200), strasse: text(200), plz: text(20), ort: text(100),
  telefon: text(60), email: text(200), web: text(200),
  steuernummer: text(40), ustId: text(20),
  bank: text(100), iban: text(42), bic: text(11),
  kleinunternehmer: z.boolean(),
  preisBasis: z.enum(['netto', 'brutto']),
  zahlungszielTage: z.number().int().min(0).max(365),
  nummernFormat: text(40).refine((f) => f.includes('{NR}'), 'Das Nummernformat muss {NR} enthalten.'),
  naechsteNummer: z.number().int().min(1).max(99_999_999),
  akzentfarbe: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Farbe als #RRGGBB angeben.'),
  einleitung: text(2000), schlusstext: text(2000),
}).partial()

const vorlageSchema = z.object({
  bezeichnung: text(200).min(1, 'Bezeichnung fehlt.'),
  beschreibung: text(1000).default(''),
  einheit: text(20).default('Stk.'),
  einzelpreis: z.number().int('Preis in ganzen Cent angeben.').min(0).max(1_000_000_000),
  preisBasis: z.enum(['netto', 'brutto']).default('netto'),
  mwstSatz: mwstSatz.default(19),
})

const rechnungSchema = z.object({
  datum: isoDatum,
  leistung: text(100),
  faelligAm: isoDatum,
  empfName: text(200), empfZusatz: text(200), empfStrasse: text(200), empfPlz: text(20), empfOrt: text(100),
  empfLand: text(100), empfEmail: text(200), empfUstId: text(20),
  betreff: text(200),
  einleitung: text(2000), schlusstext: text(2000),
  positionen: z.array(positionSchema).max(200),
  kleinunternehmer: z.boolean(),
  preisBasis: z.enum(['netto', 'brutto']),
}).partial()

const json = (w: unknown) => JSON.stringify(w)

function ladeProfil(db: Db | Tx, benutzerId: number): ProfilZeile {
  const p = db.select().from(rechnungsprofile).where(eq(rechnungsprofile.benutzerId, benutzerId)).get()
  if (p) return p
  return db.insert(rechnungsprofile).values({ benutzerId }).returning().get()
}

function alsAbsender(p: ProfilZeile): Absender {
  const { firma, inhaber, strasse, plz, ort, telefon, email, web, steuernummer, ustId, bank, iban, bic, akzentfarbe } = p
  return { firma, inhaber, strasse, plz, ort, telefon, email, web, steuernummer, ustId, bank, iban, bic, akzentfarbe }
}

function alsProfil(p: ProfilZeile) {
  const { logo, ...rest } = p
  return { ...rest, hatLogo: logo !== null && logo.length > 0 }
}

function alsRechnung(r: RechnungZeile) {
  const { pdf, ...rest } = r
  return {
    ...rest,
    positionen: JSON.parse(r.positionen) as Position[],
    absender: r.absender ? (JSON.parse(r.absender) as Absender) : null,
    buchungIds: r.buchungIds ? (JSON.parse(r.buchungIds) as number[]) : [],
    hatPdf: pdf !== null,
  }
}

function ladeRechnung(db: Db | Tx, benutzerId: number, id: string): RechnungZeile {
  const r = db.select().from(rechnungen).where(and(eq(rechnungen.id, Number(id)), eq(rechnungen.benutzerId, benutzerId))).get()
  if (!r) fehler(404, 'Rechnung nicht gefunden.')
  return r
}

/** Summen aus den Positionen neu berechnen */
function summenFuer(positionen: Position[], kleinunternehmer: boolean, basis: PreisBasis) {
  const s = berechneRechnung(positionen, kleinunternehmer, basis)
  return { summeNetto: s.netto, summeSteuer: s.steuer, summeBrutto: s.brutto }
}

/** Pflichtangaben nach § 14 Abs. 4 UStG, bevor eine Rechnung gestellt werden darf */
function pruefePflichtangaben(r: RechnungZeile, p: ProfilZeile) {
  const fehlt: string[] = []
  if (!(p.firma || p.inhaber)) fehlt.push('Firma oder Inhaber (Rechnungen → Einstellungen)')
  if (!p.strasse || !p.plz || !p.ort) fehlt.push('vollständige eigene Anschrift (Rechnungen → Einstellungen)')
  if (!p.steuernummer && !p.ustId) fehlt.push('Steuernummer oder USt-IdNr. (Rechnungen → Einstellungen)')
  if (!r.empfName) fehlt.push('Name des Empfängers')
  if (!r.empfStrasse || !r.empfOrt) fehlt.push('Anschrift des Empfängers')
  if (JSON.parse(r.positionen).length === 0) fehlt.push('mindestens eine Position')
  if (fehlt.length) fehler(400, `Für eine ordnungsgemäße Rechnung fehlt noch: ${fehlt.join(', ')}.`)
  if (r.typ === 'rechnung' && r.summeBrutto <= 0) fehler(400, 'Der Rechnungsbetrag muss größer als 0 € sein.')
}

/**
 * Vergibt die Rechnungsnummer, erzeugt das endgültige PDF und schreibt die Rechnung fest.
 * Das PDF wird außerhalb der Transaktion erzeugt; die Transaktion prüft danach, dass die
 * vorgesehene Nummer noch frei ist.
 */
async function stelle(db: Db, benutzerId: number, id: number, zusatz: { stornoZu?: string | null } = {}) {
  const r = db.select().from(rechnungen).where(eq(rechnungen.id, id)).get()!
  const profil = ladeProfil(db, benutzerId)
  pruefePflichtangaben(r, profil)
  const nr = profil.naechsteNummer
  const nummer = formatiereNummer(profil.nummernFormat, nr, r.datum)
  if (db.select().from(rechnungen).where(and(eq(rechnungen.benutzerId, benutzerId), eq(rechnungen.nummer, nummer))).get()) {
    fehler(409, `Die Rechnungsnummer ${nummer} ist schon vergeben. Bitte unter Rechnungen → Einstellungen die nächste Nummer erhöhen.`)
  }
  const absender = alsAbsender(profil)
  const pdf = await erzeugeRechnungsPdf(
    { ...r, nummer, stornoZu: zusatz.stornoZu, positionen: JSON.parse(r.positionen) },
    absender,
    profil.logo ? { daten: profil.logo } : null,
    { entwurf: false },
  )
  return db.transaction((tx) => {
    const aktuell = ladeProfil(tx, benutzerId)
    const jetzt = tx.select().from(rechnungen).where(eq(rechnungen.id, id)).get()!
    if (aktuell.naechsteNummer !== nr || jetzt.status !== 'entwurf') fehler(409, 'Die Rechnung wurde gleichzeitig geändert. Bitte erneut versuchen.')
    tx.update(rechnungsprofile).set({ naechsteNummer: nr + 1 }).where(eq(rechnungsprofile.benutzerId, benutzerId)).run()
    return tx.update(rechnungen).set({
      status: 'gestellt', nummer, absender: json(absender), pdf, gestelltAm: new Date().toISOString(),
    }).where(eq(rechnungen.id, id)).returning().get()
  })
}

const dateiname = (r: RechnungZeile) =>
  `${r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung'}_${(r.nummer ?? `Entwurf-${r.id}`).replace(/[^\p{L}\p{N}_-]+/gu, '_')}.pdf`

export function rechnungsRouten() {
  const r = new Hono<AppUmgebung>()

  // --- Einstellungen (Absender, Gestaltung) ---------------------------------

  r.get('/profil', (c) => c.json(alsProfil(ladeProfil(c.var.db, c.var.benutzer.id))))

  r.put('/profil', async (c) => {
    const daten = await leseJson(c.req.raw, profilSchema)
    ladeProfil(c.var.db, c.var.benutzer.id)
    const neu = c.var.db.update(rechnungsprofile).set(daten).where(eq(rechnungsprofile.benutzerId, c.var.benutzer.id)).returning().get()
    return c.json(alsProfil(neu))
  })

  r.put('/profil/logo', bodyLimit({ maxSize: 2 * 1024 * 1024, onError: () => fehler(413, 'Das Logo ist zu groß (höchstens 2 MB).') }), async (c) => {
    const daten = Buffer.from(await c.req.arrayBuffer())
    const typ = daten.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      ? 'image/png'
      : daten[0] === 0xff && daten[1] === 0xd8 && daten[2] === 0xff
        ? 'image/jpeg'
        : null
    if (!typ) fehler(400, 'Bitte ein Logo als PNG oder JPG hochladen.')
    ladeProfil(c.var.db, c.var.benutzer.id)
    c.var.db.update(rechnungsprofile).set({ logo: daten, logoTyp: typ }).where(eq(rechnungsprofile.benutzerId, c.var.benutzer.id)).run()
    return c.json({ ok: true })
  })

  r.delete('/profil/logo', (c) => {
    c.var.db.update(rechnungsprofile).set({ logo: null, logoTyp: null }).where(eq(rechnungsprofile.benutzerId, c.var.benutzer.id)).run()
    return c.json({ ok: true })
  })

  r.get('/profil/logo', (c) => {
    const p = ladeProfil(c.var.db, c.var.benutzer.id)
    if (!p.logo || !p.logoTyp) fehler(404, 'Kein Logo hinterlegt.')
    return new Response(new Uint8Array(p.logo), { headers: { 'content-type': p.logoTyp, 'cache-control': 'no-store' } })
  })

  // --- Vorlagen -------------------------------------------------------------

  r.get('/vorlagen', (c) =>
    c.json(c.var.db.select().from(vorlagen).where(eq(vorlagen.benutzerId, c.var.benutzer.id)).orderBy(vorlagen.bezeichnung).all()))

  r.post('/vorlagen', async (c) => {
    const daten = await leseJson(c.req.raw, vorlageSchema)
    return c.json(c.var.db.insert(vorlagen).values({ ...daten, benutzerId: c.var.benutzer.id }).returning().get(), 201)
  })

  r.patch('/vorlagen/:vid', async (c) => {
    const daten = await leseJson(c.req.raw, vorlageSchema.partial())
    const neu = c.var.db.update(vorlagen).set(daten)
      .where(and(eq(vorlagen.id, Number(c.req.param('vid'))), eq(vorlagen.benutzerId, c.var.benutzer.id))).returning().get()
    if (!neu) fehler(404, 'Vorlage nicht gefunden.')
    return c.json(neu)
  })

  r.delete('/vorlagen/:vid', (c) => {
    c.var.db.delete(vorlagen).where(and(eq(vorlagen.id, Number(c.req.param('vid'))), eq(vorlagen.benutzerId, c.var.benutzer.id))).run()
    return c.json({ ok: true })
  })

  /** Bisherige Empfänger als Vorschläge (jüngste zuerst, je Name einmal) */
  r.get('/empfaenger', (c) => {
    const alle = c.var.db.select({
      empfName: rechnungen.empfName, empfZusatz: rechnungen.empfZusatz, empfStrasse: rechnungen.empfStrasse,
      empfPlz: rechnungen.empfPlz, empfOrt: rechnungen.empfOrt, empfLand: rechnungen.empfLand,
      empfEmail: rechnungen.empfEmail, empfUstId: rechnungen.empfUstId,
    }).from(rechnungen).where(eq(rechnungen.benutzerId, c.var.benutzer.id)).orderBy(desc(rechnungen.id)).all()
    const gesehen = new Set<string>()
    return c.json(alle.filter((e) => e.empfName && !gesehen.has(e.empfName) && gesehen.add(e.empfName)).slice(0, 100))
  })

  // --- Rechnungen -------------------------------------------------------------

  r.get('/', (c) => {
    const liste = c.var.db.select().from(rechnungen).where(eq(rechnungen.benutzerId, c.var.benutzer.id)).orderBy(desc(rechnungen.datum), desc(rechnungen.id)).all()
    return c.json(liste.map(alsRechnung))
  })

  /** Neuer Entwurf mit den Vorgaben aus den Einstellungen */
  r.post('/', async (c) => {
    const daten = await leseJson(c.req.raw, rechnungSchema)
    const profil = ladeProfil(c.var.db, c.var.benutzer.id)
    const datum = daten.datum ?? heuteIso()
    const kleinunternehmer = daten.kleinunternehmer ?? profil.kleinunternehmer
    const positionen = daten.positionen ?? []
    const preisBasis = daten.preisBasis ?? profil.preisBasis
    const neu = c.var.db.insert(rechnungen).values({
      einleitung: profil.einleitung,
      schlusstext: profil.schlusstext,
      ...daten,
      benutzerId: c.var.benutzer.id,
      datum,
      faelligAm: daten.faelligAm ?? plusTage(datum, profil.zahlungszielTage),
      kleinunternehmer,
      preisBasis,
      positionen: json(positionen),
      ...summenFuer(positionen, kleinunternehmer, preisBasis),
    }).returning().get()
    return c.json(alsRechnung(neu), 201)
  })

  r.get('/:id', (c) => c.json(alsRechnung(ladeRechnung(c.var.db, c.var.benutzer.id, c.req.param('id')))))

  r.patch('/:id', async (c) => {
    const daten = await leseJson(c.req.raw, rechnungSchema)
    const { db, benutzer } = c.var
    const alt = ladeRechnung(db, benutzer.id, c.req.param('id'))
    if (alt.status !== 'entwurf') fehler(409, 'Gestellte Rechnungen können nicht mehr geändert werden. Korrektur per Storno.')
    const positionen = daten.positionen ?? (JSON.parse(alt.positionen) as Position[])
    const kleinunternehmer = daten.kleinunternehmer ?? alt.kleinunternehmer
    const preisBasis = daten.preisBasis ?? alt.preisBasis
    const neu = db.update(rechnungen).set({
      ...daten,
      positionen: json(positionen),
      ...summenFuer(positionen, kleinunternehmer, preisBasis),
      geaendertAm: new Date().toISOString(),
    }).where(eq(rechnungen.id, alt.id)).returning().get()
    return c.json(alsRechnung(neu))
  })

  r.delete('/:id', (c) => {
    const alt = ladeRechnung(c.var.db, c.var.benutzer.id, c.req.param('id'))
    if (alt.status !== 'entwurf') fehler(409, 'Nur Entwürfe können gelöscht werden. Gestellte Rechnungen werden storniert.')
    c.var.db.delete(rechnungen).where(eq(rechnungen.id, alt.id)).run()
    return c.json({ ok: true })
  })

  r.post('/:id/stellen', async (c) => {
    const alt = ladeRechnung(c.var.db, c.var.benutzer.id, c.req.param('id'))
    if (alt.status !== 'entwurf') fehler(409, 'Diese Rechnung wurde bereits gestellt.')
    return c.json(alsRechnung(await stelle(c.var.db, c.var.benutzer.id, alt.id)))
  })

  /** PDF: gestellte Rechnungen aus dem Archiv, Entwürfe als Vorschau mit Wasserzeichen */
  r.get('/:id/pdf', async (c) => {
    const rech = ladeRechnung(c.var.db, c.var.benutzer.id, c.req.param('id'))
    let pdf = rech.pdf
    if (!pdf) {
      const profil = ladeProfil(c.var.db, c.var.benutzer.id)
      pdf = await erzeugeRechnungsPdf({ ...rech, positionen: JSON.parse(rech.positionen) }, alsAbsender(profil), profil.logo ? { daten: profil.logo } : null, { entwurf: true })
    }
    const art = c.req.query('download') ? 'attachment' : 'inline'
    return new Response(new Uint8Array(pdf), {
      headers: { 'content-type': 'application/pdf', 'content-disposition': `${art}; filename="${dateiname(rech)}"`, 'cache-control': 'no-store' },
    })
  })

  /**
   * Zahlung erfassen. Bei Barzahlung wird je Steuersatz eine Einnahme im gewählten Kassenbuch
   * gebucht (bei Stornorechnungen eine Ausgabe), mit der Rechnungsnummer als Beleg.
   */
  r.post('/:id/bezahlt', async (c) => {
    const daten = await leseJson(c.req.raw, z.object({
      zahlungsart: z.enum(['bar', 'ueberweisung', 'sonstige']),
      datum: isoDatum,
      kassenbuchId: z.number().int().optional(),
    }))
    const { db, benutzer } = c.var
    const ergebnis = db.transaction((tx) => {
      const rech = ladeRechnung(tx, benutzer.id, c.req.param('id'))
      if (rech.status !== 'gestellt') fehler(409, rech.status === 'entwurf' ? 'Die Rechnung muss zuerst gestellt werden.' : 'Für diese Rechnung ist bereits eine Zahlung erfasst oder sie ist storniert.')
      let buchungIds: number[] = []
      if (daten.zahlungsart === 'bar') {
        if (!daten.kassenbuchId) fehler(400, 'Bitte ein Kassenbuch für die Barzahlung wählen.')
        const buch = ladeBuch(tx, benutzer.id, String(daten.kassenbuchId))
        const summen = berechneRechnung(JSON.parse(rech.positionen), rech.kleinunternehmer, rech.preisBasis)
        const text = `${rech.typ === 'storno' ? 'Stornorechnung' : 'Rechnung'} ${rech.nummer}: ${rech.empfName}`.slice(0, 300)
        const posten = summen.jeSatz
          .map((s) => ({ satz: s.satz, brutto: s.netto + s.steuer }))
          .filter((s) => s.brutto !== 0)
          .map((s) => ({
            datum: daten.datum,
            beleg: rech.nummer ?? '',
            beschreibung: text,
            kategorie: `Erlöse ${s.satz} %`,
            mwst: s.satz,
            richtung: s.brutto > 0 ? ('eingang' as const) : ('ausgang' as const),
            betrag: Math.abs(s.brutto),
          }))
        buchungIds = legeBuchungenAn(tx, buch, benutzer.id, posten).map((b) => b.id)
      }
      return tx.update(rechnungen).set({
        status: 'bezahlt',
        bezahltAm: daten.datum,
        zahlungsart: daten.zahlungsart,
        kassenbuchId: daten.zahlungsart === 'bar' ? daten.kassenbuchId : null,
        buchungIds: json(buchungIds),
      }).where(eq(rechnungen.id, rech.id)).returning().get()
    })
    return c.json(alsRechnung(ergebnis))
  })

  /** Stornorechnung erzeugen und stellen; die ursprüngliche Rechnung wird als storniert markiert. */
  r.post('/:id/stornieren', async (c) => {
    const { db, benutzer } = c.var
    const alt = ladeRechnung(db, benutzer.id, c.req.param('id'))
    if (alt.typ !== 'rechnung' || !['gestellt', 'bezahlt'].includes(alt.status)) {
      fehler(409, 'Nur gestellte Rechnungen können storniert werden.')
    }
    const positionen = (JSON.parse(alt.positionen) as Position[]).map((p) => ({ ...p, menge: -p.menge }))
    const entwurf = db.insert(rechnungen).values({
      benutzerId: benutzer.id,
      typ: 'storno',
      stornoVon: alt.id,
      datum: heuteIso(),
      leistung: alt.leistung || alt.datum.split('-').reverse().join('.'),
      faelligAm: heuteIso(),
      empfName: alt.empfName, empfZusatz: alt.empfZusatz, empfStrasse: alt.empfStrasse, empfPlz: alt.empfPlz,
      empfOrt: alt.empfOrt, empfLand: alt.empfLand, empfEmail: alt.empfEmail, empfUstId: alt.empfUstId,
      betreff: 'Stornorechnung',
      einleitung: `hiermit stornieren wir die Rechnung ${alt.nummer} vom ${alt.datum.split('-').reverse().join('.')}.`,
      schlusstext: '',
      positionen: json(positionen),
      kleinunternehmer: alt.kleinunternehmer,
      preisBasis: alt.preisBasis,
      ...summenFuer(positionen, alt.kleinunternehmer, alt.preisBasis),
    }).returning().get()
    try {
      const storno = await stelle(db, benutzer.id, entwurf.id, { stornoZu: alt.nummer })
      db.update(rechnungen).set({ status: 'storniert' }).where(eq(rechnungen.id, alt.id)).run()
      return c.json(alsRechnung(storno), 201)
    } catch (e) {
      db.delete(rechnungen).where(eq(rechnungen.id, entwurf.id)).run()
      throw e
    }
  })

  return r
}
