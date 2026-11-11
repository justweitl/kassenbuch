import { sql } from 'drizzle-orm'
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const jetzt = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

export const benutzer = sqliteTable('benutzer', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  anmeldename: text('anmeldename').notNull().unique(),
  name: text('name').notNull(),
  passwortHash: text('passwort_hash').notNull(),
  istAdmin: integer('ist_admin', { mode: 'boolean' }).notNull().default(false),
  erstelltAm: text('erstellt_am').notNull().default(jetzt),
})

export const sitzungen = sqliteTable('sitzungen', {
  /** SHA-256 des Sitzungstokens; das Token selbst steht nur im Cookie */
  tokenHash: text('token_hash').primaryKey(),
  benutzerId: integer('benutzer_id').notNull().references(() => benutzer.id, { onDelete: 'cascade' }),
  laeuftAb: text('laeuft_ab').notNull(),
})

export const kassenbuecher = sqliteTable('kassenbuecher', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  benutzerId: integer('benutzer_id').notNull().references(() => benutzer.id),
  name: text('name').notNull(),
  firma: text('firma').notNull().default(''),
  inhaber: text('inhaber').notNull().default(''),
  strasse: text('strasse').notNull().default(''),
  plz: text('plz').notNull().default(''),
  ort: text('ort').notNull().default(''),
  /**
   * Stichtag der letzten Festschreibung (JJJJ-MM-TT). Neue oder geänderte Buchungen dürfen
   * nicht vor diesem Tag liegen (kein Rückdatieren in abgeschlossene Zeiträume).
   */
  festgeschriebenBis: text('festgeschrieben_bis'),
  erstelltAm: text('erstellt_am').notNull().default(jetzt),
})

export const buchungen = sqliteTable(
  'buchungen',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    buchId: integer('buch_id').notNull().references(() => kassenbuecher.id),
    /** Fortlaufende Nummer je Kassenbuch, wird nie neu vergeben */
    nr: integer('nr').notNull(),
    datum: text('datum').notNull(),
    beleg: text('beleg').notNull().default(''),
    beschreibung: text('beschreibung').notNull(),
    kategorie: text('kategorie').notNull().default(''),
    mwstSatz: integer('mwst_satz').notNull(),
    richtung: text('richtung', { enum: ['eingang', 'ausgang'] }).notNull(),
    /** Bruttobetrag in Cent, immer positiv */
    betrag: integer('betrag').notNull(),
    /** Gesetzt, wenn diese Buchung eine andere storniert */
    stornoVon: integer('storno_von'),
    /** Zeitpunkt der Festschreibung; danach unveränderbar */
    festgeschriebenAm: text('festgeschrieben_am'),
    /** Gesetzt, wenn die Buchung (vor der Festschreibung) gelöscht wurde; die Nummer bleibt belegt */
    geloeschtAm: text('geloescht_am'),
    erstelltVon: integer('erstellt_von').notNull().references(() => benutzer.id),
    erstelltAm: text('erstellt_am').notNull().default(jetzt),
    geaendertAm: text('geaendert_am'),
  },
  (t) => [uniqueIndex('buchungen_buch_nr').on(t.buchId, t.nr)],
)

export const protokoll = sqliteTable('protokoll', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  buchId: integer('buch_id').notNull().references(() => kassenbuecher.id),
  buchungId: integer('buchung_id'),
  benutzerId: integer('benutzer_id').notNull().references(() => benutzer.id),
  zeitpunkt: text('zeitpunkt').notNull().default(jetzt),
  aktion: text('aktion', {
    enum: ['angelegt', 'geaendert', 'geloescht', 'storniert', 'festgeschrieben', 'importiert', 'buch_angelegt', 'buch_geaendert'],
  }).notNull(),
  /** JSON-Abbild vor der Änderung */
  vorher: text('vorher'),
  /** JSON-Abbild nach der Änderung */
  nachher: text('nachher'),
})
