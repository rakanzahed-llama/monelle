import { describe, expect, it } from 'vitest'
import type { SpendStatus } from './finance'
import { nextMonthStart, spendHeadline, spendWords } from './spend-words'

const fmt = (n: number) => `$${n.toFixed(2)}`
const o = { until: 'until Sunday', monthLeft: 300, month: 'December', today: '2026-12-09' }
const st = (x: Partial<SpendStatus>): SpendStatus => ({ scope: 'week', state: 'ok', left: 100, overBy: 0, budget: 161.54, month: 'ok', ...x })
const text = (w: ReturnType<typeof spendWords>) => `${w.note.before}${w.note.strong ?? ''}${w.note.after ?? ''}`

describe('spendWords', () => {
  it('never shows a negative number to spend', () => {
    for (const s of [st({ state: 'over', left: 0, overBy: 40 }), st({ scope: 'month', state: 'over', left: 0, overBy: 996.82, month: 'over' })]) {
      const w = spendWords(s, { ...o, monthLeft: -996.82 }, fmt)
      expect(w.amount).not.toContain('-')
      expect(w.label).not.toBe('You can still spend')
      expect(w.over).toBe(true)
      expect(text(w)).not.toContain('-')
    }
  })

  it('the month ran over: says by how much and where to look', () => {
    const w = spendWords(st({ scope: 'month', state: 'over', left: 0, overBy: 996.82, month: 'over' }), { ...o, monthLeft: -996.82 }, fmt)
    expect(w).toMatchObject({ chip: 'Over this month', label: 'December’s spending money ran over by', amount: '$996.82', under: null })
    expect(text(w)).toContain('Below is what happened')
  })

  it('all used for the month: when it starts again', () => {
    const w = spendWords(st({ scope: 'month', state: 'spent', left: 0 }), { ...o, monthLeft: 0 }, fmt)
    expect(w).toMatchObject({ chip: 'All used', amount: '$0.00', under: 'until January 1' })
  })

  it('almost used: a chip and a gentle line', () => {
    expect(spendWords(st({ state: 'close', left: 20 }), o, fmt)).toMatchObject({ chip: 'Almost used', label: 'You can still spend', amount: '$20.00' })
    expect(text(spendWords(st({ state: 'close', left: 20, month: 'close' }), { ...o, monthLeft: 60 }, fmt))).toBe('Only $60.00 is left for the rest of December. Going gently will help it last.')
  })

  it('a calm week has no chip', () => {
    const w = spendWords(st({}), o, fmt)
    expect(w.chip).toBeNull()
    expect(text(w)).toBe('That’s part of the $300.00 you have left to spend in December.')
  })

  it('headlines follow the same status', () => {
    expect(spendHeadline(st({ scope: 'month', state: 'over' }))).toBe('This month ran over. Here’s what happened.')
    expect(spendHeadline(st({ state: 'spent' }))).toBe('This week’s money is used. Monday starts fresh.')
  })

  it('next month starts on the 1st, across the year end', () => {
    expect(nextMonthStart('2026-12-09')).toBe('January 1')
    expect(nextMonthStart('2026-11-30')).toBe('December 1')
  })
})
