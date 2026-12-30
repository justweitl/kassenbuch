import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import PDFDocument from 'pdfkit'
import type { Cent } from '../src/domain/geld.ts'
import type { Zeile } from '../src/domain/kassenbuch.ts'

export interface KassenbuchDruck {
  firma: string
  anschrift: string[]
  kasse: string
  /** JJJJ-MM */
  monat: string
  uebertrag: Cent
  zeilen: Zeile[]
  eingaenge: Cent
  ausgaenge: Cent
  endbestand: Cent
}

const require = createRequire(import.meta.url)
const fontOrdner = join(dirname(require.resolve('@fontsource/manrope/package.json')), 'files')
const SCHRIFT = readFileSync(join(fontOrdner, 'manrope-latin-400-normal.woff'))
const SCHRIFT_FETT = readFileSync(join(fontOrdner, 'manrope-latin-700-normal.woff'))

const mm = (w: number) => w * 2.8346
const SEITE_B = mm(210)
const SEITE_H = mm(297)
const RAND = mm(12)
const INHALT_B = SEITE_B - 2 * RAND
const UNTEN = SEITE_H - mm(16)
const GRAU = '#e9eeec'
const ZEBRA = '#f6f8f7'
const LINIE = '#c9d0cd'
const LEISE = '#5f6b68'
const SCHRIFTGROESSE = 7.8

const euro = (cent: number) => `${(cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const datumDe = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const letzterTag = (monat: string) => {
  const tag = new Date(Date.UTC(Number(monat.slice(0, 4)), Number(monat.slice(5, 7)), 0)).getUTCDate()
  return `${monat}-${String(tag).padStart(2, '0')}`
}

type Ausrichtung = 'left' | 'right'
/**
 * Spalten der Tabelle. Die Breite richtet sich nach dem längsten Inhalt der Spalte (höchstens
 * „max“ Millimeter); der Buchungstext bekommt den restlichen Platz. So passen auch lange
 * Buchungsnummern, und leere Spalten (z. B. ohne Belegnummern) nehmen kaum Platz weg.
 */
const SPALTEN: { titel: string; ausrichtung: Ausrichtung; max?: number; rest?: true }[] = [
  { titel: 'Datum', ausrichtung: 'left' },
  { titel: 'Nr.', ausrichtung: 'right' },
  { titel: 'Beleg', ausrichtung: 'left', max: 26 },
  { titel: 'Buchungstext', ausrichtung: 'left', rest: true },
  { titel: 'Kategorie', ausrichtung: 'left', max: 32 },
  { titel: 'MwSt', ausrichtung: 'right' },
  { titel: 'MwSt €', ausrichtung: 'right' },
  { titel: 'Einnahme', ausrichtung: 'right' },
  { titel: 'Ausgabe', ausrichtung: 'right' },
  { titel: 'Bestand', ausrichtung: 'right' },
]
const TEXT_MIN = mm(45)
const PAD = mm(1.2)

/**
 * Kassenbuch eines Monats als PDF (A4 hoch): Tabelle mit rund 45 Buchungen je Seite,
 * Tabellenkopf auf jeder Seite, Monatssumme und Endbestand.
 */
export function erzeugeKassenbuchPdf(d: KassenbuchDruck, gedruckt: Date): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: RAND, bottom: 0, left: RAND, right: RAND },
    bufferPages: true,
    info: { Title: `Kassenbuch ${d.kasse} ${MONATE[Number(d.monat.slice(5, 7)) - 1]} ${d.monat.slice(0, 4)}`, Author: d.firma },
  })
  doc.registerFont('normal', SCHRIFT)
  doc.registerFont('fett', SCHRIFT_FETT)

  // Zelleninhalte vorab, damit sich die Spaltenbreiten danach richten können
  const buchungsZeilen = d.zeilen.map((z) => [
    datumDe(z.datum),
    String(z.nr),
    z.beleg,
    `${z.beschreibung}${z.storniertDurch ? ' (storniert)' : ''}`,
    z.kategorie,
    `${z.mwst} %`,
    z.mwstBetrag ? euro(z.mwstBetrag) : '',
    z.richtung === 'eingang' ? euro(z.betrag) : '',
    z.richtung === 'ausgang' ? euro(z.betrag) : '',
    euro(z.bestand),
  ])
  const zusatz = ['', '', '', '', '', '', '', euro(d.eingaenge), euro(d.ausgaenge), euro(d.endbestand)]
  const BREITEN = SPALTEN.map((sp, i) => {
    if (sp.rest) return 0
    doc.font('fett').fontSize(7.2)
    let breite = doc.widthOfString(sp.titel)
    doc.font('normal').fontSize(SCHRIFTGROESSE)
    for (const werte of [...buchungsZeilen, zusatz]) if (werte[i]) breite = Math.max(breite, doc.widthOfString(werte[i]) * (werte === zusatz ? 1.08 : 1))
    if (i === 9) breite = Math.max(breite, doc.widthOfString(euro(d.uebertrag)))
    return Math.min(breite + 2 * PAD + 1, sp.max ? mm(sp.max) : Infinity)
  })
  // Reicht der Platz für den Buchungstext nicht, Beleg und Kategorie anteilig kürzen
  const fest = () => BREITEN.reduce((s, b) => s + b, 0)
  const ueberschuss = fest() + TEXT_MIN - INHALT_B
  if (ueberschuss > 0) {
    const kuerzbar = BREITEN[2] + BREITEN[4]
    BREITEN[2] -= (ueberschuss * BREITEN[2]) / kuerzbar
    BREITEN[4] -= (ueberschuss * BREITEN[4]) / kuerzbar
  }
  BREITEN[3] = INHALT_B - fest()
  const XS = BREITEN.map((_, i) => RAND + BREITEN.slice(0, i).reduce((s, b) => s + b, 0))

  const teile: Buffer[] = []
  doc.on('data', (t: Buffer) => teile.push(t))
  const fertig = new Promise<Buffer>((ok) => doc.on('end', () => ok(Buffer.concat(teile))))

  const von = `${d.monat}-01`
  const bis = letzterTag(d.monat)
  const monatsname = `${MONATE[Number(d.monat.slice(5, 7)) - 1]} ${d.monat.slice(0, 4)}`

  // --- Kopf (nur erste Seite) ---------------------------------------------
  doc.font('fett').fontSize(9.5).fillColor('#000').text(d.firma, RAND, RAND, { width: mm(70) })
  doc.font('normal').fontSize(8).fillColor('#000').text(d.anschrift.join('\n'), RAND, doc.y, { width: mm(70) })
  const kopfUnten = doc.y
  doc.font('fett').fontSize(14).text(`Kassenbuch ${d.kasse}`, RAND, RAND - mm(1), { width: INHALT_B, align: 'center' })
  doc.font('normal').fontSize(8).text(`${monatsname}: ${datumDe(von)} bis ${datumDe(bis)}`, RAND, doc.y + mm(0.5), { width: INHALT_B, align: 'center' })
  const gedrucktText = `Gedruckt am ${gedruckt.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })}`
  doc.fontSize(7.5).fillColor(LEISE).text(gedrucktText, RAND, RAND, { width: INHALT_B, align: 'right' })
  let y = Math.max(kopfUnten, doc.y) + mm(4)

  // --- Tabelle ----------------------------------------------------------------
  const tabellenkopf = () => {
    const h = mm(5)
    doc.rect(RAND, y, INHALT_B, h).fill(GRAU)
    doc.moveTo(RAND, y).lineTo(RAND + INHALT_B, y).lineWidth(0.5).strokeColor('#888').stroke()
    doc.moveTo(RAND, y + h).lineTo(RAND + INHALT_B, y + h).stroke()
    doc.font('fett').fontSize(7.2).fillColor('#000')
    SPALTEN.forEach((sp, i) => doc.text(sp.titel, XS[i] + PAD, y + mm(1.4), { width: BREITEN[i] - 2 * PAD, align: sp.ausrichtung, lineBreak: false }))
    y += h
  }

  /** Eine Tabellenzeile; Texte in Buchungstext und Kategorie dürfen umbrechen */
  let zeilenNr = 0
  const zeile = (werte: string[], o: { fett?: boolean; kursiv?: boolean; farbe?: string; zusammen?: [number, number] } = {}) => {
    doc.font(o.fett ? 'fett' : 'normal').fontSize(SCHRIFTGROESSE)
    const breiteVon = (i: number) => (o.zusammen && i === o.zusammen[0] ? BREITEN.slice(o.zusammen[0], o.zusammen[1] + 1).reduce((s, b) => s + b, 0) : BREITEN[i])
    const hoehe = Math.max(...werte.map((w, i) => (w ? doc.heightOfString(w, { width: breiteVon(i) - 2 * PAD }) : 0)), doc.currentLineHeight()) + mm(1.6)
    if (y + hoehe > UNTEN) {
      doc.addPage()
      y = RAND
      tabellenkopf()
      zeilenNr = 0
    }
    if (zeilenNr++ % 2 === 1 && !o.fett) doc.rect(RAND, y, INHALT_B, hoehe).fill(ZEBRA)
    doc.fillColor(o.farbe ?? '#000').font(o.fett ? 'fett' : 'normal').fontSize(SCHRIFTGROESSE)
    werte.forEach((w, i) => {
      if (!w || (o.zusammen && i > o.zusammen[0] && i <= o.zusammen[1])) return
      doc.text(w, XS[i] + PAD, y + mm(0.8), { width: breiteVon(i) - 2 * PAD, align: SPALTEN[i].ausrichtung, oblique: o.kursiv ? 8 : 0 } as PDFKit.Mixins.TextOptions)
    })
    y += hoehe
    doc.moveTo(RAND, y).lineTo(RAND + INHALT_B, y).lineWidth(0.3).strokeColor(LINIE).stroke()
  }

  tabellenkopf()
  zeile([datumDe(von), '', '', 'Übertrag aus dem Vormonat (Anfangsbestand)', '', '', '', '', '', euro(d.uebertrag)], { kursiv: true, zusammen: [3, 8] })
  d.zeilen.forEach((z, i) => zeile(buchungsZeilen[i], { farbe: z.storniertDurch || z.stornoVon ? '#555' : undefined }))
  if (d.zeilen.length === 0) zeile(['', '', '', 'Keine Buchungen in diesem Zeitraum.', '', '', '', '', '', ''], { zusammen: [3, 9] })

  // Summen
  const summeY = y
  zeile(['', '', '', `Summe ${monatsname}`, '', '', '', euro(d.eingaenge), euro(d.ausgaenge), ''], { fett: true, zusammen: [3, 6] })
  doc.moveTo(RAND, summeY).lineTo(RAND + INHALT_B, summeY).lineWidth(0.7).strokeColor('#000').stroke()
  zeile(['', '', '', `Endbestand ${datumDe(bis)}`, '', '', '', '', '', euro(d.endbestand)], { fett: true, zusammen: [3, 8] })
  doc.moveTo(RAND, y + 1.2).lineTo(RAND + INHALT_B, y + 1.2).lineWidth(0.5).strokeColor('#000').stroke()

  // --- Seitenzahlen ----------------------------------------------------------------
  const seiten = doc.bufferedPageRange()
  for (let i = 0; i < seiten.count; i++) {
    doc.switchToPage(i)
    doc.font('normal').fontSize(7).fillColor(LEISE)
    doc.text(`Kassenbuch ${d.kasse}, ${monatsname}`, RAND, SEITE_H - mm(10), { width: INHALT_B / 2, lineBreak: false })
    doc.text(`Seite ${i + 1} von ${seiten.count}`, RAND + INHALT_B / 2, SEITE_H - mm(10), { width: INHALT_B / 2, align: 'right', lineBreak: false })
  }

  doc.end()
  return fertig
}
