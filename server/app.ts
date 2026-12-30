import { and, count, eq, gt } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { z } from 'zod'
import { hashePasswort, hasheToken, MIN_PASSWORTLAENGE, neuesToken, pruefePasswort } from './auth.ts'
import type { Db } from './db/index.ts'
import { benutzer, sitzungen } from './db/schema.ts'
import { buecherRouten } from './routen/buecher.ts'
import { rechnungsRouten } from './routen/rechnungen.ts'

export interface AngemeldeterBenutzer {
  id: number
  name: string
  anmeldename: string
  istAdmin: boolean
}

export type AppUmgebung = {
  Variables: { db: Db; benutzer: AngemeldeterBenutzer }
}

export interface AppOptionen {
  /** Cookies nur über HTTPS senden (hinter Reverse-Proxy mit TLS) */
  sichereCookies: boolean
}

const COOKIE = 'kb_sitzung'
const SITZUNGSDAUER_TAGE = 30

/** Wirft einen 400-Fehler mit einer Meldung, die die Oberfläche direkt anzeigen kann. */
export function fehler(status: 400 | 401 | 403 | 404 | 409 | 413 | 429, meldung: string): never {
  throw new HTTPException(status, { res: Response.json({ fehler: meldung }, { status }) })
}

export async function leseJson<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  let daten: unknown
  try {
    daten = await req.json()
  } catch {
    fehler(400, 'Die Anfrage enthält kein gültiges JSON.')
  }
  const ergebnis = schema.safeParse(daten)
  if (!ergebnis.success) fehler(400, ergebnis.error.issues[0]?.message ?? 'Ungültige Eingabe.')
  return ergebnis.data
}

const anmeldeSchema = z.object({
  anmeldename: z.string().trim().toLowerCase().min(1, 'Anmeldename fehlt.'),
  passwort: z.string().min(1, 'Passwort fehlt.'),
})

const neuerBenutzerSchema = z.object({
  name: z.string().trim().min(1, 'Name fehlt.').max(100),
  anmeldename: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,40}$/, 'Anmeldename: 2 bis 40 Zeichen, nur Kleinbuchstaben, Ziffern, Punkt, Binde- und Unterstrich.'),
  passwort: z.string().min(MIN_PASSWORTLAENGE, `Das Passwort muss mindestens ${MIN_PASSWORTLAENGE} Zeichen lang sein.`).max(200),
})

/** Einfache Bremse gegen Passwort-Raten: höchstens 10 Fehlversuche je Anmeldename in 15 Minuten. */
const fehlversuche = new Map<string, { anzahl: number; seit: number }>()
function pruefeBremse(name: string) {
  const eintrag = fehlversuche.get(name)
  if (eintrag && Date.now() - eintrag.seit < 15 * 60_000 && eintrag.anzahl >= 10) {
    fehler(429, 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.')
  }
}
function merkeFehlversuch(name: string) {
  const eintrag = fehlversuche.get(name)
  if (!eintrag || Date.now() - eintrag.seit >= 15 * 60_000) fehlversuche.set(name, { anzahl: 1, seit: Date.now() })
  else eintrag.anzahl++
}

export function erstelleApp(db: Db, optionen: AppOptionen) {
  const app = new Hono<AppUmgebung>()

  app.use(secureHeaders())
  app.use('/api/*', async (c, next) => {
    // Finanzdaten nie im Browser-Cache ablegen
    c.header('Cache-Control', 'no-store')
    c.set('db', db)
    // POST nur als JSON oder Datei-Upload: Formulare fremder Seiten können diese Typen nicht
    // ohne CORS-Freigabe senden (Schutz gegen CSRF). PATCH/DELETE können Formulare gar nicht senden.
    if (c.req.method === 'POST') {
      const typ = c.req.header('content-type') ?? ''
      if (!typ.startsWith('application/json') && !typ.startsWith('application/octet-stream')) {
        fehler(400, 'Nur JSON-Anfragen werden angenommen.')
      }
    }
    await next()
  })

  async function starteSitzung(c: Context<AppUmgebung>, benutzerId: number) {
    const token = neuesToken()
    const ablauf = new Date(Date.now() + SITZUNGSDAUER_TAGE * 86_400_000)
    db.insert(sitzungen).values({ tokenHash: hasheToken(token), benutzerId, laeuftAb: ablauf.toISOString() }).run()
    setCookie(c, COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: optionen.sichereCookies,
      path: '/',
      expires: ablauf,
    })
  }

  const alsAntwort = (b: typeof benutzer.$inferSelect): AngemeldeterBenutzer => ({
    id: b.id, name: b.name, anmeldename: b.anmeldename, istAdmin: b.istAdmin,
  })

  // --- Öffentlich ---------------------------------------------------------

  app.get('/api/status', (c) => {
    const [{ anzahl }] = db.select({ anzahl: count() }).from(benutzer).all()
    return c.json({ eingerichtet: anzahl > 0 })
  })

  /** Legt beim ersten Start den ersten Benutzer (Admin) an. */
  app.post('/api/einrichtung', async (c) => {
    const daten = await leseJson(c.req.raw, neuerBenutzerSchema)
    const [{ anzahl }] = db.select({ anzahl: count() }).from(benutzer).all()
    if (anzahl > 0) fehler(409, 'Die Einrichtung ist bereits abgeschlossen. Bitte anmelden.')
    const neu = db.insert(benutzer).values({
      name: daten.name, anmeldename: daten.anmeldename, passwortHash: await hashePasswort(daten.passwort), istAdmin: true,
    }).returning().get()
    await starteSitzung(c, neu.id)
    return c.json(alsAntwort(neu), 201)
  })

  app.post('/api/anmelden', async (c) => {
    const { anmeldename, passwort } = await leseJson(c.req.raw, anmeldeSchema)
    pruefeBremse(anmeldename)
    const b = db.select().from(benutzer).where(eq(benutzer.anmeldename, anmeldename)).get()
    if (!b || !(await pruefePasswort(passwort, b.passwortHash))) {
      merkeFehlversuch(anmeldename)
      fehler(401, 'Anmeldename oder Passwort ist falsch.')
    }
    fehlversuche.delete(anmeldename)
    await starteSitzung(c, b.id)
    return c.json(alsAntwort(b))
  })

  // --- Ab hier nur angemeldet ----------------------------------------------

  app.use('/api/*', async (c, next) => {
    const token = getCookie(c, COOKIE)
    const sitzung = token
      ? db.select().from(sitzungen)
          .where(and(eq(sitzungen.tokenHash, hasheToken(token)), gt(sitzungen.laeuftAb, new Date().toISOString())))
          .get()
      : undefined
    const b = sitzung && db.select().from(benutzer).where(eq(benutzer.id, sitzung.benutzerId)).get()
    if (!b) fehler(401, 'Bitte anmelden.')
    c.set('benutzer', alsAntwort(b))
    await next()
  })

  app.post('/api/abmelden', (c) => {
    const token = getCookie(c, COOKIE)
    if (token) db.delete(sitzungen).where(eq(sitzungen.tokenHash, hasheToken(token))).run()
    deleteCookie(c, COOKIE, { path: '/' })
    return c.json({ ok: true })
  })

  app.get('/api/ich', (c) => c.json(c.var.benutzer))

  app.post('/api/ich/passwort', async (c) => {
    const { alt, neu } = await leseJson(c.req.raw, z.object({
      alt: z.string(),
      neu: z.string().min(MIN_PASSWORTLAENGE, `Das neue Passwort muss mindestens ${MIN_PASSWORTLAENGE} Zeichen lang sein.`).max(200),
    }))
    const b = db.select().from(benutzer).where(eq(benutzer.id, c.var.benutzer.id)).get()!
    if (!(await pruefePasswort(alt, b.passwortHash))) fehler(400, 'Das bisherige Passwort ist falsch.')
    db.update(benutzer).set({ passwortHash: await hashePasswort(neu) }).where(eq(benutzer.id, b.id)).run()
    // Alle anderen Sitzungen beenden
    db.delete(sitzungen).where(eq(sitzungen.benutzerId, b.id)).run()
    await starteSitzung(c, b.id)
    return c.json({ ok: true })
  })

  /** Familienmitglieder anlegen (nur Admin) */
  app.get('/api/benutzer', (c) => {
    if (!c.var.benutzer.istAdmin) fehler(403, 'Nur Administratoren dürfen Benutzer verwalten.')
    return c.json(db.select().from(benutzer).all().map(alsAntwort))
  })

  app.post('/api/benutzer', async (c) => {
    if (!c.var.benutzer.istAdmin) fehler(403, 'Nur Administratoren dürfen Benutzer verwalten.')
    const daten = await leseJson(c.req.raw, neuerBenutzerSchema)
    if (db.select().from(benutzer).where(eq(benutzer.anmeldename, daten.anmeldename)).get()) {
      fehler(409, `Der Anmeldename „${daten.anmeldename}“ ist schon vergeben.`)
    }
    const neu = db.insert(benutzer).values({
      name: daten.name, anmeldename: daten.anmeldename, passwortHash: await hashePasswort(daten.passwort),
    }).returning().get()
    return c.json(alsAntwort(neu), 201)
  })

  /** Passwort eines Benutzers zurücksetzen (nur Admin). Beendet alle Sitzungen dieses Benutzers. */
  app.post('/api/benutzer/:id/passwort', async (c) => {
    if (!c.var.benutzer.istAdmin) fehler(403, 'Nur Administratoren dürfen Passwörter zurücksetzen.')
    const { neu } = await leseJson(c.req.raw, z.object({
      neu: z.string().min(MIN_PASSWORTLAENGE, `Das neue Passwort muss mindestens ${MIN_PASSWORTLAENGE} Zeichen lang sein.`).max(200),
    }))
    const ziel = db.select().from(benutzer).where(eq(benutzer.id, Number(c.req.param('id')))).get()
    if (!ziel) fehler(404, 'Benutzer nicht gefunden.')
    db.update(benutzer).set({ passwortHash: await hashePasswort(neu) }).where(eq(benutzer.id, ziel.id)).run()
    db.delete(sitzungen).where(eq(sitzungen.benutzerId, ziel.id)).run()
    if (ziel.id === c.var.benutzer.id) await starteSitzung(c, ziel.id)
    return c.json({ ok: true })
  })

  /** Name oder Admin-Recht ändern (nur Admin). Das eigene Admin-Recht kann man sich nicht nehmen. */
  app.patch('/api/benutzer/:id', async (c) => {
    if (!c.var.benutzer.istAdmin) fehler(403, 'Nur Administratoren dürfen Benutzer verwalten.')
    const daten = await leseJson(c.req.raw, z.object({
      name: z.string().trim().min(1, 'Name fehlt.').max(100).optional(),
      istAdmin: z.boolean().optional(),
    }))
    const id = Number(c.req.param('id'))
    if (id === c.var.benutzer.id && daten.istAdmin === false) fehler(409, 'Du kannst dir das Admin-Recht nicht selbst entziehen.')
    const neu = db.update(benutzer).set(daten).where(eq(benutzer.id, id)).returning().get()
    if (!neu) fehler(404, 'Benutzer nicht gefunden.')
    return c.json(alsAntwort(neu))
  })

  app.route('/api/buecher', buecherRouten())
  app.route('/api/rechnungen', rechnungsRouten())

  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse()
    console.error(err)
    return c.json({ fehler: 'Interner Fehler. Bitte später erneut versuchen.' }, 500)
  })

  return app
}
