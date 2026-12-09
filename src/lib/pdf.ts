/**
 * Draws a Report (reports.ts) as a PDF, entirely on her device: nothing is uploaded.
 * Headings, wrapped paragraphs and tables that continue across pages, a header with
 * her name and the date, and the footer on every page.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { reportDate, type Report, type ReportTable } from './reports'

const PAGE = { w: 612, h: 792 } // US Letter
const M = { x: 48, top: 56, bottom: 60 }
const WIDTH = PAGE.w - M.x * 2
const INK = rgb(0.13, 0.15, 0.13)
const SOFT = rgb(0.4, 0.43, 0.4)
const SAGE = rgb(0.24, 0.4, 0.33)
const LINE = rgb(0.85, 0.85, 0.82)
const FILL = rgb(0.95, 0.95, 0.92)

/** Standard PDF fonts only cover Western European text; anything else becomes "?" rather than failing. */
const SWAP: Record<string, string> = { '−': '-', '‑': '-', ' ': ' ', ' ': ' ', ' ': ' ' }
function safeText(font: PDFFont, text: string, cache: Map<string, string>): string {
  let out = ''
  for (const raw of text.replace(/[\r\n\t]+/g, ' ')) {
    const ch = SWAP[raw] ?? raw
    let ok = cache.get(ch)
    if (ok === undefined) {
      try {
        font.encodeText(ch)
        ok = ch
      } catch {
        ok = '?'
      }
      cache.set(ch, ok)
    }
    out += ok
  }
  return out
}

interface Ctx {
  doc: PDFDocument
  page: PDFPage
  y: number
  regular: PDFFont
  bold: PDFFont
  cache: Map<string, string>
  report: Report
}

function wrap(font: PDFFont, size: number, text: string, width: number): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  const fits = (s: string) => font.widthOfTextAtSize(s, size) <= width
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (fits(next)) {
      line = next
      continue
    }
    if (line) lines.push(line)
    // A single word too long for the line is broken by character.
    let rest = word
    while (!fits(rest) && rest.length > 1) {
      let i = rest.length - 1
      while (i > 1 && !fits(rest.slice(0, i))) i--
      lines.push(rest.slice(0, i))
      rest = rest.slice(i)
    }
    line = rest
  }
  if (line || !lines.length) lines.push(line)
  return lines
}

function newPage(c: Ctx) {
  c.page = c.doc.addPage([PAGE.w, PAGE.h])
  c.y = PAGE.h - M.top
  if (c.doc.getPageCount() > 1) {
    const t = safeText(c.regular, `${c.report.title} · ${c.report.name} · Generated ${reportDate(c.report.generatedOn)}`, c.cache)
    c.page.drawText(t, { x: M.x, y: PAGE.h - 34, size: 8, font: c.regular, color: SOFT })
  }
}

function ensure(c: Ctx, height: number) {
  if (c.y - height < M.bottom) newPage(c)
}

function text(c: Ctx, s: string, opts: { size: number; bold?: boolean; color?: ReturnType<typeof rgb>; gapAfter?: number; indent?: number }) {
  const font = opts.bold ? c.bold : c.regular
  const lh = opts.size * 1.35
  const lines = wrap(font, opts.size, safeText(font, s, c.cache), WIDTH - (opts.indent ?? 0))
  for (const line of lines) {
    ensure(c, lh)
    c.y -= lh
    c.page.drawText(line, { x: M.x + (opts.indent ?? 0), y: c.y + opts.size * 0.3, size: opts.size, font, color: opts.color ?? INK })
  }
  c.y -= opts.gapAfter ?? 0
}

const CELL = { size: 8.5, pad: 4, lh: 11 }

function columnWidths(c: Ctx, t: ReportTable): number[] {
  const n = t.columns.length
  const all = [t.columns, ...t.rows, ...(t.total ? [t.total] : [])]
  const natural = Array.from({ length: n }, (_, i) => Math.max(...all.map((r, ri) => (ri === 0 ? c.bold : c.regular).widthOfTextAtSize(safeText(c.regular, r[i] ?? '', c.cache), CELL.size))) + CELL.pad * 2 + 1)
  const numeric = Array.from({ length: n }, (_, i) => !!t.numeric?.[i])
  const total = natural.reduce((a, b) => a + b, 0)
  if (total <= WIDTH) {
    const textNatural = natural.filter((_, i) => !numeric[i]).reduce((a, b) => a + b, 0) || 1
    return natural.map((w, i) => (numeric[i] ? w : w + ((WIDTH - total) * w) / textNatural))
  }
  const fixed = natural.map((w, i) => (numeric[i] ? Math.min(w, 110) : 0))
  const room = WIDTH - fixed.reduce((a, b) => a + b, 0)
  const textNatural = natural.filter((_, i) => !numeric[i]).reduce((a, b) => a + b, 0) || 1
  const widths = natural.map((w, i) => (numeric[i] ? fixed[i]! : Math.max(44, (room * w) / textNatural)))
  // Minimum widths can push past the page; shrink text columns back to fit.
  const over = widths.reduce((a, b) => a + b, 0) - WIDTH
  if (over > 0) {
    const textTotal = widths.filter((_, i) => !numeric[i]).reduce((a, b) => a + b, 0)
    return widths.map((w, i) => (numeric[i] ? w : w - (over * w) / textTotal))
  }
  return widths
}

function drawTable(c: Ctx, t: ReportTable) {
  const widths = columnWidths(c, t)
  const row = (cells: string[], kind: 'head' | 'body' | 'total') => {
    const font = kind === 'body' ? c.regular : c.bold
    const lines = cells.map((cell, i) => wrap(font, CELL.size, safeText(font, cell ?? '', c.cache), widths[i]! - CELL.pad * 2))
    const height = Math.max(...lines.map((l) => l.length)) * CELL.lh + CELL.pad * 2
    return { lines, height, font }
  }
  const head = row(t.columns, 'head')
  const draw = (r: ReturnType<typeof row>, kind: 'head' | 'body' | 'total') => {
    if (kind !== 'head' && c.y - r.height < M.bottom) {
      newPage(c)
      draw(head, 'head')
    }
    const top = c.y
    if (kind === 'head') c.page.drawRectangle({ x: M.x, y: top - r.height, width: WIDTH, height: r.height, color: FILL })
    let x = M.x
    r.lines.forEach((lines, i) => {
      const w = widths[i]!
      lines.forEach((line, li) => {
        const lw = r.font.widthOfTextAtSize(line, CELL.size)
        const lx = t.numeric?.[i] ? x + w - CELL.pad - lw : x + CELL.pad
        c.page.drawText(line, { x: lx, y: top - CELL.pad - (li + 1) * CELL.lh + 2.5, size: CELL.size, font: r.font, color: kind === 'head' ? SOFT : INK })
      })
      x += w
    })
    c.y -= r.height
    c.page.drawLine({ start: { x: M.x, y: c.y }, end: { x: M.x + WIDTH, y: c.y }, thickness: kind === 'total' ? 0 : 0.5, color: LINE })
    if (kind === 'total') c.page.drawLine({ start: { x: M.x, y: top }, end: { x: M.x + WIDTH, y: top }, thickness: 1, color: INK })
  }
  ensure(c, head.height + CELL.lh * 2)
  draw(head, 'head')
  for (const cells of t.rows) draw(row(cells, 'body'), 'body')
  if (t.total) draw(row(t.total, 'total'), 'total')
  c.y -= 10
}

export async function renderPdf(report: Report): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`${report.title}, ${report.name}`)
  doc.setCreator('Monelle')
  doc.setProducer('Monelle')
  doc.setCreationDate(new Date(`${report.generatedOn}T12:00:00Z`))
  const c: Ctx = { doc, page: undefined as unknown as PDFPage, y: 0, regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold), cache: new Map(), report }
  newPage(c)

  text(c, report.title, { size: 20, bold: true, color: SAGE, gapAfter: 4 })
  text(c, `Name: ${report.name}`, { size: 10.5 })
  text(c, `Generated: ${reportDate(report.generatedOn)}`, { size: 10.5, gapAfter: 14 })

  for (const s of report.sections) {
    ensure(c, 60)
    text(c, s.heading, { size: 14, bold: true, color: SAGE, gapAfter: 4 })
    for (const b of s.blocks) {
      if (b.kind === 'p') text(c, b.text, { size: 9.5, color: INK, gapAfter: 6 })
      else if (b.kind === 'h3') {
        ensure(c, 50)
        text(c, b.text, { size: 10.5, bold: true, gapAfter: 3 })
      } else drawTable(c, b.table)
    }
    c.y -= 8
  }

  const pages = doc.getPages()
  const footer = safeText(c.regular, report.footer, c.cache)
  pages.forEach((page, i) => {
    page.drawLine({ start: { x: M.x, y: 40 }, end: { x: PAGE.w - M.x, y: 40 }, thickness: 0.5, color: LINE })
    page.drawText(footer, { x: M.x, y: 28, size: 8, font: c.regular, color: SOFT })
    const n = `Page ${i + 1} of ${pages.length}`
    page.drawText(n, { x: PAGE.w - M.x - c.regular.widthOfTextAtSize(n, 8), y: 28, size: 8, font: c.regular, color: SOFT })
  })
  return doc.save()
}
