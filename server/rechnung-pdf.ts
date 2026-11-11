import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import PDFDocument from 'pdfkit'
import { berechneRechnung, formatiereMenge, positionsNetto, type Position, type PreisBasis } from '../src/domain/rechnung.ts'

/** Absenderdaten, wie sie auf der Rechnung stehen (Abbild des Rechnungsprofils) */
export interface Absender {
  firma: string
  inhaber: string
  strasse: string
  plz: string
  ort: string
  telefon: string
  email: string
  web: string
  steuernummer: string
  ustId: string
  bank: string
  iban: string
  bic: string
  akzentfarbe: string
}

export interface RechnungsDaten {
  typ: 'rechnung' | 'storno'
  nummer: string | null
  /** Nummer der stornierten Rechnung bei Stornorechnungen */
  stornoZu?: string | null
  datum: string
  leistung: string
  faelligAm: string
  empfName: string
  empfZusatz: string
  empfStrasse: string
  empfPlz: string
  empfOrt: string
  empfLand: string
  empfUstId: string
  betreff: string
  einleitung: string
  schlusstext: string
  positionen: Position[]
  kleinunternehmer: boolean
  preisBasis: PreisBasis
}

const require = createRequire(import.meta.url)
const fontOrdner = join(dirname(require.resolve('@fontsource/manrope/package.json')), 'files')
const SCHRIFT = readFileSync(join(fontOrdner, 'manrope-latin-400-normal.woff'))
const SCHRIFT_FETT = readFileSync(join(fontOrdner, 'manrope-latin-700-normal.woff'))

const mm = (wert: number) => wert * 2.8346
const SEITE_B = mm(210)
const RAND_L = mm(25)
const RAND_R = mm(20)
const INHALT_B = SEITE_B - RAND_L - RAND_R
const FUSS_Y = mm(266)
const TEXT = '#1d2422'
const LEISE = '#66706d'
const LINIE = '#d9dfdc'

const euro = (cent: number) => `${(cent / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
const datumDe = (iso: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '')
const sichereFarbe = (farbe: string) => (/^#[0-9a-f]{6}$/i.test(farbe) ? farbe : '#0a7c72')

/** Erzeugt das Rechnungs-PDF. Entwürfe erhalten ein „Entwurf“-Wasserzeichen. */
export function erzeugeRechnungsPdf(
  r: RechnungsDaten,
  absender: Absender,
  logo: { daten: Buffer } | null,
  optionen: { entwurf: boolean },
): Promise<Buffer> {
  const akzent = sichereFarbe(absender.akzentfarbe)
  const summen = berechneRechnung(r.positionen, r.kleinunternehmer, r.preisBasis)
  const brutto = r.preisBasis === 'brutto' && !r.kleinunternehmer
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: mm(20), bottom: mm(34), left: RAND_L, right: RAND_R },
    bufferPages: true,
    info: {
      Title: `${r.typ === 'storno' ? 'Stornorechnung' : 'Rechnung'} ${r.nummer ?? 'Entwurf'}`,
      Author: absender.firma || absender.inhaber,
    },
  })
  doc.registerFont('normal', SCHRIFT)
  doc.registerFont('fett', SCHRIFT_FETT)
  const teile: Buffer[] = []
  doc.on('data', (t: Buffer) => teile.push(t))
  const fertig = new Promise<Buffer>((ok) => doc.on('end', () => ok(Buffer.concat(teile))))

  // --- Kopf: Firmenname links, Logo rechts ---------------------------------
  const absenderName = absender.firma || absender.inhaber
  doc.font('fett').fontSize(15).fillColor(akzent).text(absenderName, RAND_L, mm(18), { width: mm(100) })
  if (logo) {
    try {
      doc.image(logo.daten, SEITE_B - RAND_R - mm(60), mm(12), { fit: [mm(60), mm(26)], align: 'right' })
    } catch {
      // Unlesbares Bild: Rechnung trotzdem erzeugen
    }
  }

  // --- Anschriftfeld nach DIN 5008 (Form B) --------------------------------
  const ruecksende = [absenderName, absender.strasse, [absender.plz, absender.ort].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
  doc.font('normal').fontSize(7).fillColor(LEISE).text(ruecksende, RAND_L, mm(47), { width: mm(85), lineBreak: false, ellipsis: true })
  doc.moveTo(RAND_L, mm(50.5)).lineTo(RAND_L + mm(85), mm(50.5)).lineWidth(0.4).strokeColor(LINIE).stroke()
  const anschrift = [r.empfName, r.empfZusatz, r.empfStrasse, [r.empfPlz, r.empfOrt].filter(Boolean).join(' '), r.empfLand].filter(Boolean)
  doc.font('normal').fontSize(10).fillColor(TEXT).text(anschrift.join('\n'), RAND_L, mm(53), { width: mm(85), lineGap: 1.5 })

  // --- Informationsblock rechts --------------------------------------------
  const info: [string, string][] = [
    [r.typ === 'storno' ? 'Stornorechnung' : 'Rechnungsnummer', r.nummer ?? '(wird beim Stellen vergeben)'],
    ...(r.stornoZu ? ([['Zu Rechnung', r.stornoZu]] as [string, string][]) : []),
    ['Rechnungsdatum', datumDe(r.datum)],
    ['Leistungsdatum', r.leistung || datumDe(r.datum)],
    ...(r.typ === 'rechnung' ? ([['Zahlbar bis', datumDe(r.faelligAm)]] as [string, string][]) : []),
    ...(r.empfUstId ? ([['Ihre USt-IdNr.', r.empfUstId]] as [string, string][]) : []),
  ]
  let infoY = mm(53)
  for (const [label, wert] of info) {
    doc.font('normal').fontSize(8.5).fillColor(LEISE).text(label, mm(125), infoY, { width: mm(30) })
    doc.font('fett').fontSize(8.5).fillColor(TEXT).text(wert, mm(155), infoY, { width: SEITE_B - RAND_R - mm(155), align: 'right' })
    infoY += mm(5)
  }

  // --- Falz- und Lochmarken -------------------------------------------------
  for (const y of [105, 148.5, 210]) {
    doc.moveTo(mm(4), mm(y)).lineTo(mm(y === 148.5 ? 9 : 7), mm(y)).lineWidth(0.4).strokeColor(LINIE).stroke()
  }

  // --- Betreff und Einleitung -----------------------------------------------
  let y = Math.max(mm(100), infoY + mm(8))
  const titel = r.typ === 'storno' ? `Stornorechnung ${r.nummer ?? ''}`.trim() : `${r.betreff || 'Rechnung'} ${r.nummer ?? ''}`.trim()
  doc.font('fett').fontSize(16).fillColor(akzent).text(titel, RAND_L, y, { width: INHALT_B })
  y = doc.y + mm(5)
  if (r.einleitung.trim()) {
    doc.font('normal').fontSize(10).fillColor(TEXT).text(r.einleitung.trim(), RAND_L, y, { width: INHALT_B, lineGap: 2 })
    y = doc.y + mm(6)
  }

  // --- Positionstabelle ------------------------------------------------------
  const ohneSteuer = r.kleinunternehmer
  const spalten = ohneSteuer
    ? [{ t: 'Pos.', b: 12, a: 'left' }, { t: 'Bezeichnung', b: 0, a: 'left' }, { t: 'Menge', b: 28, a: 'right' }, { t: 'Einzelpreis', b: 26, a: 'right' }, { t: 'Gesamt', b: 26, a: 'right' }]
    : [{ t: 'Pos.', b: 12, a: 'left' }, { t: 'Bezeichnung', b: 0, a: 'left' }, { t: 'Menge', b: 24, a: 'right' }, { t: brutto ? 'Einzelpreis brutto' : 'Einzelpreis', b: 28, a: 'right' }, { t: 'USt.', b: 12, a: 'right' }, { t: brutto ? 'Gesamt brutto' : 'Gesamt', b: 25, a: 'right' }]
  const fest = spalten.reduce((s, sp) => s + sp.b, 0)
  const breiten = spalten.map((sp) => (sp.b ? mm(sp.b) : INHALT_B - mm(fest)))
  const xs = breiten.map((_, i) => RAND_L + breiten.slice(0, i).reduce((s, b) => s + b, 0))

  const tabellenkopf = () => {
    doc.font('fett').fontSize(8.5).fillColor(LEISE)
    spalten.forEach((sp, i) => doc.text(sp.t, xs[i], y, { width: breiten[i] - (i === spalten.length - 1 ? 0 : mm(2)), align: sp.a as 'left' | 'right' }))
    y += mm(5)
    doc.moveTo(RAND_L, y).lineTo(RAND_L + INHALT_B, y).lineWidth(1).strokeColor(akzent).stroke()
    y += mm(2.5)
  }
  const neueSeiteWennNoetig = (hoehe: number, mitKopf: boolean) => {
    if (y + hoehe > FUSS_Y - mm(8)) {
      doc.addPage()
      y = mm(25)
      if (mitKopf) tabellenkopf()
    }
  }

  tabellenkopf()
  r.positionen.forEach((p, i) => {
    const textB = breiten[1] - mm(3)
    doc.font('fett').fontSize(9.5)
    const hTitel = doc.heightOfString(p.bezeichnung || '–', { width: textB })
    doc.font('normal').fontSize(8.5)
    const hBeschr = p.beschreibung ? doc.heightOfString(p.beschreibung, { width: textB }) + mm(1) : 0
    neueSeiteWennNoetig(hTitel + hBeschr + mm(4), true)

    const werte = ohneSteuer
      ? [String(i + 1), '', `${formatiereMenge(p.menge)} ${p.einheit}`.trim(), euro(p.einzelpreis), euro(positionsNetto(p))]
      : [String(i + 1), '', `${formatiereMenge(p.menge)} ${p.einheit}`.trim(), euro(p.einzelpreis), `${p.mwst} %`, euro(positionsNetto(p))]
    doc.font('normal').fontSize(9.5).fillColor(TEXT)
    werte.forEach((w, s) => {
      if (s === 1) return
      doc.text(w, xs[s], y, { width: breiten[s] - (s === spalten.length - 1 ? 0 : mm(2)), align: spalten[s].a as 'left' | 'right' })
    })
    doc.font('fett').fontSize(9.5).text(p.bezeichnung || '–', xs[1], y, { width: textB })
    if (p.beschreibung) {
      doc.font('normal').fontSize(8.5).fillColor(LEISE).text(p.beschreibung, xs[1], y + hTitel + mm(1), { width: textB })
    }
    y += hTitel + hBeschr + mm(2.5)
    doc.moveTo(RAND_L, y).lineTo(RAND_L + INHALT_B, y).lineWidth(0.4).strokeColor(LINIE).stroke()
    y += mm(2.5)
  })

  // --- Summen ----------------------------------------------------------------
  const summenZeilen: [string, string, boolean][] = ohneSteuer
    ? []
    : brutto
      ? [
          ['Summe netto', euro(summen.netto), false],
          ...summen.jeSatz.map((s): [string, string, boolean] => [`enthaltene ${s.satz} % USt. auf ${euro(s.netto)}`, euro(s.steuer), false]),
        ]
      : [
          ['Summe netto', euro(summen.netto), false],
          ...summen.jeSatz.map((s): [string, string, boolean] => [`zzgl. ${s.satz} % USt. auf ${euro(s.netto)}`, euro(s.steuer), false]),
        ]
  neueSeiteWennNoetig(mm(8) * (summenZeilen.length + 2), false)
  y += mm(1)
  const summenX = RAND_L + INHALT_B - mm(95)
  for (const [label, wert] of summenZeilen) {
    doc.font('normal').fontSize(9.5).fillColor(TEXT).text(label, summenX, y, { width: mm(65) })
    doc.text(wert, summenX + mm(65), y, { width: mm(30), align: 'right' })
    y += mm(5.5)
  }
  doc.moveTo(summenX, y).lineTo(RAND_L + INHALT_B, y).lineWidth(1).strokeColor(akzent).stroke()
  y += mm(2.5)
  doc.font('fett').fontSize(11.5).fillColor(TEXT).text(r.typ === 'storno' ? 'Gutschriftbetrag' : 'Rechnungsbetrag', summenX, y, { width: mm(60) })
  doc.text(euro(summen.brutto), summenX + mm(55), y, { width: mm(40), align: 'right' })
  y += mm(9)

  // --- Hinweise und Schlusstext --------------------------------------------
  const hinweise: string[] = []
  if (ohneSteuer) hinweise.push('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.')
  if (r.typ === 'storno' && r.stornoZu) hinweise.push(`Diese Stornorechnung hebt die Rechnung ${r.stornoZu} vollständig auf.`)
  const schluss = r.schlusstext.replaceAll('{FAELLIG}', datumDe(r.faelligAm)).trim()
  if (schluss && r.typ === 'rechnung') hinweise.push(schluss)
  for (const h of hinweise) {
    doc.font('normal').fontSize(9.5)
    neueSeiteWennNoetig(doc.heightOfString(h, { width: INHALT_B }) + mm(3), false)
    doc.fillColor(TEXT).text(h, RAND_L, y, { width: INHALT_B, lineGap: 2 })
    y = doc.y + mm(3)
  }

  // --- Fußzeile und Seitenzahlen auf jeder Seite ----------------------------
  const spalte1 = [absenderName, absender.firma && absender.inhaber ? `Inhaber: ${absender.inhaber}` : '', absender.strasse, [absender.plz, absender.ort].filter(Boolean).join(' ')].filter(Boolean)
  const spalte2 = [absender.telefon && `Tel. ${absender.telefon}`, absender.email, absender.web, absender.steuernummer && `Steuernr. ${absender.steuernummer}`, absender.ustId && `USt-IdNr. ${absender.ustId}`].filter(Boolean) as string[]
  const spalte3 = [absender.bank, absender.iban && `IBAN ${absender.iban}`, absender.bic && `BIC ${absender.bic}`].filter(Boolean) as string[]
  const seiten = doc.bufferedPageRange()
  for (let i = 0; i < seiten.count; i++) {
    doc.switchToPage(i)
    // Fußzeile liegt unterhalb des Satzspiegels: Rand aufheben, sonst bricht pdfkit auf eine neue Seite um
    doc.page.margins.bottom = 0
    if (optionen.entwurf) {
      doc.save().rotate(-35, { origin: [SEITE_B / 2, mm(160)] })
      doc.font('fett').fontSize(90).fillColor('#e4e9e7').text('ENTWURF', 0, mm(140), { width: SEITE_B, align: 'center', lineBreak: false })
      doc.restore()
    }
    doc.moveTo(RAND_L, FUSS_Y).lineTo(RAND_L + INHALT_B, FUSS_Y).lineWidth(0.4).strokeColor(LINIE).stroke()
    const spB = INHALT_B / 3
    ;[spalte1, spalte2, spalte3].forEach((zeilen, s) => {
      doc.font('normal').fontSize(7).fillColor(LEISE).text(zeilen.join('\n'), RAND_L + s * spB, FUSS_Y + mm(2), { width: spB - mm(3), lineGap: 1, lineBreak: true, height: mm(26) })
    })
    if (seiten.count > 1) {
      doc.font('normal').fontSize(7).fillColor(LEISE).text(`Seite ${i + 1} von ${seiten.count}`, RAND_L, FUSS_Y - mm(5), { width: INHALT_B, align: 'right', lineBreak: false })
    }
  }

  doc.end()
  return fertig
}
