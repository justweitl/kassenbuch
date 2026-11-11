import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { fileURLToPath } from 'node:url'
import * as schema from './schema.ts'

export type Db = ReturnType<typeof oeffneDatenbank>

/** Öffnet (oder erstellt) die Datenbank und bringt das Schema auf den neuesten Stand. */
export function oeffneDatenbank(pfad: string) {
  const sqlite = new Database(pfad)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  const db = drizzle(sqlite, { schema })
  migrate(db, { migrationsFolder: fileURLToPath(new URL('./migrationen', import.meta.url)) })
  return db
}
