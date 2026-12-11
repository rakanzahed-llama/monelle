import { describe, expect, it } from 'vitest'
import { buildAlert, type AlertInput } from './ops-alert'

const base: AlertInput = { today: '2026-12-11', errors: [], aiLastDay: [], aiMonthCost: 0, aiDailyLimit: 5, aiMonthlyLimit: 100 }

describe('daily alert email', () => {
  it('sends nothing on a quiet day', () => {
    expect(buildAlert({ ...base, aiLastDay: [{ status: 'done', cost: 0.02 }], aiMonthCost: 3 })).toBeNull()
  })

  it('counts errors by page, most first', () => {
    const a = buildAlert({
      ...base,
      errors: [
        { source: 'server', route: '/api/mona' },
        { source: 'client', route: '/budget' },
        { source: 'server', route: '/api/mona' },
      ],
    })!
    expect(a.subject).toBe('Monelle: 3 errors')
    expect(a.text).toContain('Errors: 3\n  2 × Server · /api/mona\n  1 × Browser · /budget')
  })

  it('alerts on failed questions and on AI cost over the limits', () => {
    const a = buildAlert({ ...base, aiLastDay: [{ status: 'failed', cost: 0 }, { status: 'done', cost: 6 }], aiMonthCost: 120 })!
    expect(a.subject).toBe('Monelle: 1 failed Ask Monelle, AI cost alert')
    expect(a.text).toContain('2 questions, 1 failed, $6.00 today, $120.00 this month.')
    expect(a.text).toContain('over your $5.00 daily alert')
    expect(a.text).toContain('over your $100.00 monthly alert')
  })

  it('never includes anything but counts, pages and totals', () => {
    const a = buildAlert({ ...base, errors: [{ source: 'client', route: null }] })!
    expect(a.text).toContain('1 × Browser · unknown page')
    expect(Object.keys(base)).toEqual(['today', 'errors', 'aiLastDay', 'aiMonthCost', 'aiDailyLimit', 'aiMonthlyLimit'])
  })
})
