import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { erstelleApp } from './app.ts'
import { oeffneDatenbank } from './db/index.ts'

const datenbankPfad = process.env.KASSENBUCH_DB ?? './daten/kassenbuch.sqlite'
const port = Number(process.env.PORT ?? 3000)
const sichereCookies = process.env.KASSENBUCH_HTTPS === '1'

mkdirSync(dirname(datenbankPfad), { recursive: true })
const db = oeffneDatenbank(datenbankPfad)
const app = erstelleApp(db, { sichereCookies })

// Gebaute Oberfläche ausliefern; unbekannte Pfade fallen auf index.html zurück
app.use('/*', serveStatic({ root: './dist' }))
app.get('*', serveStatic({ path: './dist/index.html' }))

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Kassenbuch läuft auf http://localhost:${info.port} (Datenbank: ${datenbankPfad})`)
})
