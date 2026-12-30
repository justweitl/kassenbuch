import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import PDFDocument from 'pdfkit'
import type { Cent } from '../src/domain/geld.ts'
import type { SteuerPosten, SteuerUebersicht, Zeile } from '../src/domain/kassenbuch.ts'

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
  steuer: SteuerUebersicht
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
const SPALTEN: { titel: string; breite: number; ausrichtung: Ausrichtung }[] = [
  { titel: 'Datum', breite: 17, ausrichtung: 'left' },
  { titel: 'Nr.', breite: 8, ausrichtung: 'right' },
  { titel: 'Beleg', breite: 15, ausrichtung: 'left' },
  { titel: 'Buchungstext', breite: 0, ausrichtung: 'left' },
  { titel: 'Kategorie', breite: 22, ausrichtung: 'left' },
  { titel: 'MwSt', breite: 10.5, ausrichtung: 'right' },
  { titel: 'MwSt €', breite: 14, ausrichtung: 'right' },
  { titel: 'Einnahme', breite: 18, ausrichtung: 'right' },
  { titel: 'Ausgabe', breite: 18, ausrichtung: 'right' },
  { titel: 'Bestand', breite: 19, ausrichtung: 'right' },
]
const FEST = SPALTEN.reduce((s, sp) => s + sp.breite, 0)
const BREITEN = SPALTEN.map((sp) => (sp.breite ? mm(sp.breite) : INHALT_B - mm(FEST)))
const XS = BREITEN.map((_, i) => RAND + BREITEN.slice(0, i).reduce((s, b) => s + b, 0))
const PAD = mm(1.2)

/**
 * Kassenbuch eines Monats als PDF (A4 hoch): Tabelle mit rund 45 Buchungen je Seite,
 * Tabellenkopf auf jeder Seite, Summen, Auswertung nach Steuersätzen und Kassensturz-Felder.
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
  for (const z of d.zeilen) {
    const storno = Boolean(z.storniertDurch || z.stornoVon)
    zeile([
      datumDe(z.datum),
      `${z.nr}${z.festgeschrieben ? '' : '*'}`,
      z.beleg,
      `${z.beschreibung}${z.storniertDurch ? ' (storniert)' : ''}`,
      z.kategorie,
      `${z.mwst} %`,
      z.mwstBetrag ? euro(z.mwstBetrag) : '',
      z.richtung === 'eingang' ? euro(z.betrag) : '',
      z.richtung === 'ausgang' ? euro(z.betrag) : '',
      euro(z.bestand),
    ], { farbe: storno ? '#555' : undefined })
  }
  if (d.zeilen.length === 0) zeile(['', '', '', 'Keine Buchungen in diesem Zeitraum.', '', '', '', '', '', ''], { zusammen: [3, 9] })

  // Summen
  const summeY = y
  zeile(['', '', '', `Summe ${monatsname}`, '', '', '', euro(d.eingaenge), euro(d.ausgaenge), ''], { fett: true, zusammen: [3, 6] })
  doc.moveTo(RAND, summeY).lineTo(RAND + INHALT_B, summeY).lineWidth(0.7).strokeColor('#000').stroke()
  zeile(['', '', '', `Endbestand ${datumDe(bis)}`, '', '', '', '', '', euro(d.endbestand)], { fett: true, zusammen: [3, 8] })
  doc.moveTo(RAND, y + 1.2).lineTo(RAND + INHALT_B, y + 1.2).lineWidth(0.5).strokeColor('#000').stroke()

  // --- Auswertung und Kassensturz -----------------------------------------------
  const auswertungZeilen = 2 + Math.max(1, d.steuer.einnahmen.length) + Math.max(1, d.steuer.ausgaben.length) + 3
  const blockH = mm(5) * auswertungZeilen + mm(10)
  y += mm(6)
  if (y + blockH > UNTEN) {
    doc.addPage()
    y = RAND
  }
  const aB = mm(110)
  const aSp = [mm(30), mm(14), mm(22), mm(20), mm(24)]
  const aX = aSp.map((_, i) => RAND + aSp.slice(0, i).reduce((s, b) => s + b, 0))
  const aStart = y
  const aZeile = (werte: string[], o: { kopf?: boolean; fett?: boolean } = {}) => {
    const h = mm(4.8)
    if (o.kopf) doc.rect(RAND, y, aB, h).fill(GRAU)
    doc.font(o.kopf || o.fett ? 'fett' : 'normal').fontSize(o.kopf ? 7.2 : SCHRIFTGROESSE).fillColor('#000')
    werte.forEach((w, i) => w && doc.text(w, aX[i] + PAD, y + mm(1.2), { width: aSp[i] - 2 * PAD, align: i === 0 ? 'left' : 'right', lineBreak: false }))
    y += h
    if (o.kopf || o.fett) doc.moveTo(RAND, y).lineTo(RAND + aB, y).lineWidth(0.3).strokeColor('#888').stroke()
  }
  const steuerBlock = (titel: string, posten: SteuerPosten[]) => {
    if (posten.length === 0) return aZeile([titel, '', '', '', 'keine'])
    posten.forEach((p, i) => aZeile([i === 0 ? titel : '', `${p.satz} %`, euro(p.netto), euro(p.mwst), euro(p.brutto)]))
    const s = posten.reduce((a, p) => ({ n: a.n + p.netto, m: a.m + p.mwst, b: a.b + p.brutto }), { n: 0, m: 0, b: 0 })
    aZeile([`${titel} gesamt`, '', euro(s.n), euro(s.m), euro(s.b)], { fett: true })
  }
  aZeile(['Auswertung', 'Satz', 'Netto', 'MwSt', 'Brutto'], { kopf: true })
  steuerBlock('Einnahmen', d.steuer.einnahmen)
  steuerBlock('Ausgaben', d.steuer.ausgaben)
  const st = d.steuer
  doc.font('fett').fontSize(SCHRIFTGROESSE).text(
    `Umsatzsteuer ${euro(st.umsatzsteuer)} − Vorsteuer ${euro(st.vorsteuer)} = ${st.zahllast >= 0 ? 'Zahllast' : 'Erstattung'} ${euro(Math.abs(st.zahllast))}`,
    RAND + PAD, y + mm(1.4), { width: aB - 2 * PAD },
  )
  y += mm(6)
  doc.rect(RAND, aStart, aB, y - aStart).lineWidth(0.5).strokeColor('#888').stroke()

  // Kassensturz rechts neben der Auswertung
  const kX = RAND + aB + mm(10)
  const kB = INHALT_B - aB - mm(10)
  doc.font('normal').fontSize(8).fillColor('#000')
  doc.text('Kassenbestand gezählt am:', kX, aStart + mm(2), { width: kB })
  doc.moveTo(kX + mm(38), aStart + mm(5)).lineTo(kX + kB, aStart + mm(5)).lineWidth(0.4).strokeColor('#000').stroke()
  doc.text('Gezählter Betrag:', kX, aStart + mm(11), { width: kB })
  doc.moveTo(kX + mm(26), aStart + mm(14)).lineTo(kX + kB - mm(4), aStart + mm(14)).stroke()
  doc.text('€', kX + kB - mm(3), aStart + mm(11))
  doc.moveTo(kX, aStart + mm(30)).lineTo(kX + kB, aStart + mm(30)).stroke()
  doc.fillColor(LEISE).text('Unterschrift', kX, aStart + mm(31), { width: kB })

  if (d.zeilen.some((z) => !z.festgeschrieben)) {
    doc.font('normal').fontSize(7).fillColor(LEISE).text('* Buchung noch nicht festgeschrieben.', RAND, y + mm(3), { width: INHALT_B })
  }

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
