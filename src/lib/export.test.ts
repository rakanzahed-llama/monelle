import { describe, expect, it } from 'vitest'
import { buildTestHousehold } from './fixtures/demo'
import { csvCell, summaryText, toCsv, transactionsCsv } from './export'

describe('exports', () => {
  it('quotes CSV cells only when needed', () => {
    expect(csvCell('Weekly shop')).toBe('Weekly shop')
    expect(csvCell('Cafe, Main St')).toBe('"Cafe, Main St"')
    expect(csvCell('Say "hi"')).toBe('"Say ""hi"""')
    expect(csvCell(12.5)).toBe('12.5')
    expect(csvCell(null)).toBe('')
  })

  it('stops a spreadsheet from running a description as a formula', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`)
    expect(csvCell('+1')).toBe("'+1")
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(csvCell(-5)).toBe('-5')
  })

  it('exports transactions oldest first with category names', () => {
    const d = buildTestHousehold('2026-11-18')
    const lines = transactionsCsv(d.transactions, d.categories).split('\r\n')
    expect(lines[0]).toBe('date,category,bucket,amount,note,source')
    expect(lines[1]).toBe('2026-11-01,Rent,fixed,900,Paid automatically,Added by you')
    expect(lines).toHaveLength(d.transactions.length + 1)
    expect(toCsv([['a', 'b']])).toBe('a,b')
  })

  it('summarises where things stand, counting only what is hers', () => {
    const text = summaryText(buildTestHousehold('2026-11-18'), '2026-11-18')
    expect(text).toContain('Sarah’s money summary, Nov 18')
    expect(text).toContain('Flexible: $700')
    expect(text).toContain('Net position (mine only): $7,200')
    expect(text).toContain('Joint, tracked separately: $4,000 assets, $1,200 debts')
  })
})
