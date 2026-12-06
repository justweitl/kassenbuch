import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { erstelleApp } from './app.ts'
import { oeffneDatenbank } from './db/index.ts'

const datenbankPfad = process.env.KASSENBUCH_DB ?? './daten/kassenbuch.sqlite'
const port = Number(process.env.PORT ?? 3000)
const sichereCookies = process.env.KASSENBUCH_HTTPS === '1'

let db: ReturnType<typeof oeffneDatenbank>
try {
  mkdirSync(dirname(datenbankPfad), { recursive: true })
  db = oeffneDatenbank(datenbankPfad)
} catch (fehler) {
  const ordner = dirname(datenbankPfad)
  console.error(`
Die Datenbank ${datenbankPfad} lässt sich nicht öffnen oder anlegen.
${fehler instanceof Error ? fehler.message : String(fehler)}

Die App läuft als Benutzer ${process.getuid?.() ?? '?'} und braucht Schreibrechte im Ordner ${ordner}.
Im Docker-Betrieb auf dem Server im Projektordner ausführen:

  mkdir -p daten && chown -R 1000:1000 daten && docker compose up -d

Liegt der Ordner auf einem Netzlaufwerk (NFS, SMB), die Daten auf eine lokale Platte legen.
`)
  process.exit(1)
}
const app = erstelleApp(db, { sichereCookies })

// Gebaute Oberfläche ausliefern; unbekannte Pfade fallen auf index.html zurück
app.use('/*', serveStatic({ root: './dist' }))
app.get('*', serveStatic({ path: './dist/index.html' }))

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Kassenbuch läuft auf http://localhost:${info.port} (Datenbank: ${datenbankPfad})`)
})
