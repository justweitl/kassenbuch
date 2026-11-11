import { sql } from 'drizzle-orm'
import { blob, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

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

/** Absender und Gestaltung der Rechnungen, je Benutzer */
export const rechnungsprofile = sqliteTable('rechnungsprofile', {
  benutzerId: integer('benutzer_id').primaryKey().references(() => benutzer.id, { onDelete: 'cascade' }),
  firma: text('firma').notNull().default(''),
  inhaber: text('inhaber').notNull().default(''),
  strasse: text('strasse').notNull().default(''),
  plz: text('plz').notNull().default(''),
  ort: text('ort').notNull().default(''),
  telefon: text('telefon').notNull().default(''),
  email: text('email').notNull().default(''),
  web: text('web').notNull().default(''),
  steuernummer: text('steuernummer').notNull().default(''),
  ustId: text('ust_id').notNull().default(''),
  bank: text('bank').notNull().default(''),
  iban: text('iban').notNull().default(''),
  bic: text('bic').notNull().default(''),
  kleinunternehmer: integer('kleinunternehmer', { mode: 'boolean' }).notNull().default(false),
  /** Vorgabe für neue Rechnungen: Preise netto oder brutto eingeben */
  preisBasis: text('preis_basis', { enum: ['netto', 'brutto'] }).notNull().default('netto'),
  zahlungszielTage: integer('zahlungsziel_tage').notNull().default(14),
  nummernFormat: text('nummern_format').notNull().default('RE-{JJJJ}-{NR}'),
  naechsteNummer: integer('naechste_nummer').notNull().default(1),
  akzentfarbe: text('akzentfarbe').notNull().default('#0a7c72'),
  einleitung: text('einleitung').notNull().default('Sehr geehrte Damen und Herren,\n\nvielen Dank für Ihren Auftrag. Hiermit stelle ich Ihnen folgende Leistungen in Rechnung:'),
  schlusstext: text('schlusstext').notNull().default('Bitte überweisen Sie den Rechnungsbetrag bis zum {FAELLIG} unter Angabe der Rechnungsnummer.'),
  logo: blob('logo', { mode: 'buffer' }),
  logoTyp: text('logo_typ'),
})

/** Produkt- und Dienstleistungsvorlagen, je Benutzer */
export const vorlagen = sqliteTable('vorlagen', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  benutzerId: integer('benutzer_id').notNull().references(() => benutzer.id, { onDelete: 'cascade' }),
  bezeichnung: text('bezeichnung').notNull(),
  beschreibung: text('beschreibung').notNull().default(''),
  einheit: text('einheit').notNull().default('Stk.'),
  /** Einzelpreis in Cent, netto oder brutto je nach preisBasis */
  einzelpreis: integer('einzelpreis').notNull(),
  preisBasis: text('preis_basis', { enum: ['netto', 'brutto'] }).notNull().default('netto'),
  mwstSatz: integer('mwst_satz').notNull().default(19),
  erstelltAm: text('erstellt_am').notNull().default(jetzt),
})

export const rechnungen = sqliteTable(
  'rechnungen',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    benutzerId: integer('benutzer_id').notNull().references(() => benutzer.id),
    status: text('status', { enum: ['entwurf', 'gestellt', 'bezahlt', 'storniert'] }).notNull().default('entwurf'),
    typ: text('typ', { enum: ['rechnung', 'storno'] }).notNull().default('rechnung'),
    /** Wird beim Stellen vergeben, danach unveränderlich */
    nummer: text('nummer'),
    stornoVon: integer('storno_von'),
    datum: text('datum').notNull(),
    /** Leistungsdatum oder -zeitraum als Text, z. B. „11.11.2026“ oder „Oktober 2026“ */
    leistung: text('leistung').notNull().default(''),
    faelligAm: text('faellig_am').notNull(),
    empfName: text('empf_name').notNull().default(''),
    empfZusatz: text('empf_zusatz').notNull().default(''),
    empfStrasse: text('empf_strasse').notNull().default(''),
    empfPlz: text('empf_plz').notNull().default(''),
    empfOrt: text('empf_ort').notNull().default(''),
    empfLand: text('empf_land').notNull().default(''),
    empfEmail: text('empf_email').notNull().default(''),
    empfUstId: text('empf_ust_id').notNull().default(''),
    betreff: text('betreff').notNull().default('Rechnung'),
    einleitung: text('einleitung').notNull().default(''),
    schlusstext: text('schlusstext').notNull().default(''),
    /** JSON: Position[] */
    positionen: text('positionen').notNull().default('[]'),
    kleinunternehmer: integer('kleinunternehmer', { mode: 'boolean' }).notNull().default(false),
    /** Ob die Einzelpreise der Positionen netto oder brutto gemeint sind */
    preisBasis: text('preis_basis', { enum: ['netto', 'brutto'] }).notNull().default('netto'),
    summeNetto: integer('summe_netto').notNull().default(0),
    summeSteuer: integer('summe_steuer').notNull().default(0),
    summeBrutto: integer('summe_brutto').notNull().default(0),
    /** JSON-Abbild des Rechnungsprofils zum Zeitpunkt des Stellens (ohne Logo) */
    absender: text('absender'),
    /** Das gestellte PDF, unveränderlich archiviert */
    pdf: blob('pdf', { mode: 'buffer' }),
    gestelltAm: text('gestellt_am'),
    bezahltAm: text('bezahlt_am'),
    zahlungsart: text('zahlungsart', { enum: ['bar', 'ueberweisung', 'sonstige'] }),
    kassenbuchId: integer('kassenbuch_id').references(() => kassenbuecher.id, { onDelete: 'set null' }),
    /** JSON: IDs der Kassenbuchungen bei Barzahlung */
    buchungIds: text('buchung_ids'),
    erstelltAm: text('erstellt_am').notNull().default(jetzt),
    geaendertAm: text('geaendert_am'),
  },
  (t) => [uniqueIndex('rechnungen_benutzer_nummer').on(t.benutzerId, t.nummer)],
)
