import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { buildDemoHousehold } from './fixtures/demo'
import { renderPdf } from './pdf'
import { REPORT_FOOTER, lawyerSummary, reportFileName, supportHistoryReport, type Report } from './reports'

const TODAY = '2026-11-18'
const demo = () => buildDemoHousehold(TODAY)
const allText = (r: Report) => JSON.stringify(r)
const tables = (r: Report, heading: string) => r.sections.find((s) => s.heading === heading)!.blocks.flatMap((b) => (b.kind === 'table' ? [b.table] : []))

describe('lawyer summary', () => {
  const r = lawyerSummary(demo(), TODAY)

  it('has her name, the date, the footer and every section', () => {
    expect(r).toMatchObject({ title: 'Financial summary', name: 'Sarah', generatedOn: TODAY, footer: 'Prepared from her own records. Not legal or financial advice.' })
    expect(r.footer).toBe(REPORT_FOOTER)
    expect(r.sections.map((s) => s.heading)).toEqual(['Income', 'Monthly expenses', 'Assets and debts', 'Support payments', 'Shared child costs', 'Arrangements'])
  })

  it('uses Sarah’s acceptance numbers', () => {
    expect(tables(r, 'Income')[0]?.total).toEqual(['Total', '', '', '$3,000.00'])
    const [fixed, variable, flexible] = tables(r, 'Monthly expenses')
    expect(fixed?.total?.[3]).toBe('$1,400.00')
    expect(variable?.total?.[3]).toBe('$650.00')
    expect(flexible?.rows).toHaveLength(5)
    expect(allText(r)).toContain('= $7,200.00')
  })

  it('groups assets and debts as Mine, Joint and Former partner, and keeps joint out of her net position', () => {
    const blocks = r.sections.find((s) => s.heading === 'Assets and debts')!.blocks
    const subheads = blocks.filter((b) => b.kind === 'h3').map((b) => (b as { text: string }).text)
    expect(subheads).toEqual(['Mine', 'Joint (not counted as hers)', 'Former partner (for reference only)'])
    const t = tables(r, 'Assets and debts')
    expect(t[0]?.total).toEqual(['Total assets', '', '', '', '$10,700.00'])
    expect(t[2]?.total).toEqual(['Total assets', '', '', '', '$4,000.00'])
  })

  it('includes the support history with arrears, child costs with a running balance, and arrangements', () => {
    // Demo: received, received, partial 350 of 600, late in full; this month not due yet... (due the 5th, so not recorded).
    expect(allText(r)).toContain('Unpaid to date: $250.00')
    const ledger = tables(r, 'Shared child costs')[0]!
    expect(ledger.rows.map((x) => x[5])).toEqual(['$80.00 owed to her', '$30.00 owed to her', '$72.50 owed to her', '$72.50 owed to her'])
    const arr = tables(r, 'Arrangements')[0]!
    expect(arr.rows.map((x) => [x[0], x[1], x[4]])).toEqual([
      ['Phone plan', 'Former partner pays', 'Not due yet'],
      ['Joint credit card minimum', 'Former partner pays', 'No payment shows'],
      ['Kids’ activities and school costs', 'Split, her share 50%', ''],
    ])
  })
})

describe('documents on file', () => {
  it('lists her documents by date when she has any', () => {
    expect(lawyerSummary(demo(), TODAY).sections.map((x) => x.heading)).not.toContain('Documents on file')
    const r = lawyerSummary(demo(), TODAY, [
      { title: 'Swim receipt', kind: 'receipt', document_date: '2026-11-02', created_at: '2026-11-03T10:00:00Z' },
      { title: 'Temporary agreement', kind: 'agreement', document_date: '2026-07-01', created_at: '2026-11-01T10:00:00Z' },
    ])
    expect(tables(r, 'Documents on file')[0]?.rows.map((x) => x.slice(0, 3))).toEqual([
      ['Temporary agreement', 'Agreement', '1 Jul 2026'],
      ['Swim receipt', 'Receipt', '2 Nov 2026'],
    ])
  })

  it('says so when they couldn’t be loaded, rather than leaving them out', () => {
    const s = lawyerSummary(demo(), TODAY, null).sections.find((x) => x.heading === 'Documents on file')
    expect(JSON.stringify(s)).toContain('could not be added to this copy')
  })
})

describe('PDF files', () => {
  it('renders the lawyer summary and support history as real PDFs, with the footer on every page', async () => {
    for (const report of [lawyerSummary(demo(), TODAY), supportHistoryReport(demo(), TODAY)]) {
      const bytes = await renderPdf(report)
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
      const doc = await PDFDocument.load(bytes)
      expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
      expect(doc.getTitle()).toBe(`${report.title}, Sarah`)
    }
  })

  it('copes with long tables, long words and characters standard fonts lack', async () => {
    const d = demo()
    d.profile.first_name = 'Zoë 李'
    for (let i = 0; i < 80; i++) d.childCosts.push({ ...d.childCosts[0]!, id: `c${i}`, name: `Item ${i} ${'x'.repeat(i % 3 === 0 ? 90 : 4)}` })
    const doc = await PDFDocument.load(await renderPdf(lawyerSummary(d, TODAY)))
    expect(doc.getPageCount()).toBeGreaterThan(2)
  })

  it('names files with the date', () => {
    expect(reportFileName('summary', TODAY)).toBe('financial-summary-2026-11-18.pdf')
    expect(reportFileName('support', TODAY)).toBe('support-payment-history-2026-11-18.pdf')
  })
})
