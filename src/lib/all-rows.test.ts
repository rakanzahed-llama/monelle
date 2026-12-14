import { describe, expect, it } from 'vitest'
import { PAGE_ROWS, allRows } from './all-rows'

/** Like the database: never more than a page, and no sign that there's more. */
const table = (n: number) => {
  const rows = Array.from({ length: n }, (_, i) => i)
  const asked: number[] = []
  return { asked, read: async (a: number, b: number) => (asked.push(a), { data: rows.slice(a, Math.min(b + 1, a + PAGE_ROWS)), error: null }) }
}

describe('reading every row', () => {
  it('gets them all, once each, past 1,000', async () => {
    for (const n of [0, 3, PAGE_ROWS - 1, PAGE_ROWS, PAGE_ROWS + 1, 2500]) {
      const out = await allRows(table(n).read)
      expect(out).toHaveLength(n)
      expect(new Set(out).size).toBe(n)
    }
  })

  it('asks only once for a short list', async () => {
    const t = table(3)
    await allRows(t.read)
    expect(t.asked).toEqual([0])
  })

  it('fails rather than leaving some out', async () => {
    const t = table(2500)
    await expect(allRows(async (a, b) => (a >= PAGE_ROWS ? { data: null, error: { code: '57014' } } : t.read(a, b)))).rejects.toEqual({ code: '57014' })
  })
})
