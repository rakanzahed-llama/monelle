import { afterEach, describe, expect, it, vi } from 'vitest'
import { alreadyDecided, isGone, saveProblem } from './failures'
import type { Op } from './household'
import { saveOps } from './save-ops'
import type { Supabase } from './supabase/client'

type Answer = { data?: unknown; error?: unknown }
/** A stand-in database: notes each request and gives the answers in turn. */
function fakeDb(...answers: Answer[]) {
  const asked: string[] = []
  const next = () => ({ data: null, error: null, ...answers.shift() })
  const from = (table: string) => {
    const steps: string[] = []
    const q: Record<string, unknown> = { then: (ok: (a: unknown) => void) => (asked.push(`${table}.${steps.join('.')}`), ok(next())) }
    for (const k of ['insert', 'update', 'upsert', 'delete', 'eq', 'in', 'select']) q[k] = () => (steps.push(k), q)
    return q
  }
  const rpc = vi.fn<(...args: unknown[]) => Promise<unknown>>(async () => next())
  return { db: { from, rpc } as unknown as Supabase, asked, rpc }
}

const goal: Op = { kind: 'update', list: 'goals', id: 'g', patch: { current_amount: 40 } }
const record: Op = { kind: 'insert', list: 'contributions', row: { id: 'c', goal_id: 'g', amount: 30 } }

afterEach(() => vi.unstubAllGlobals())

describe('saving a change', () => {
  it('several parts go in one request, so never half of them', async () => {
    const { db, asked, rpc } = fakeDb({ data: true })
    await saveOps(db, [goal, record, { kind: 'delete', list: 'debts', id: 'd' }, { kind: 'profile', patch: { first_name: 'Ana' } }], 'u')
    expect(asked).toEqual([])
    expect(rpc).toHaveBeenCalledExactlyOnceWith('save_changes', {
      p_ops: [
        { kind: 'update', table: 'savings_goals', id: 'g', patch: { current_amount: 40 } },
        { kind: 'insert', table: 'goal_contributions', row: { id: 'c', goal_id: 'g', amount: 30 } },
        { kind: 'remove', table: 'debts', ids: ['d'] },
        { kind: 'profile', patch: { first_name: 'Ana' } },
      ],
    })
  })

  it('a card is marked in the same request, and one already decided saves nothing', async () => {
    const card = { threadId: 't', proposalId: 'p', status: 'confirmed' } as const
    const ok = fakeDb({ data: true })
    await saveOps(ok.db, [goal], 'u', card)
    expect(ok.rpc.mock.calls[0]![1]).toMatchObject({ p_thread: 't', p_proposal: 'p', p_status: 'confirmed' })
    const error = await saveOps(fakeDb({ data: false }).db, [goal], 'u', card).catch((e: unknown) => e)
    expect(alreadyDecided(error)).toBe(true)
  })

  it('something deleted on another device is never "Saved"', async () => {
    const error = await saveOps(fakeDb({ data: [] }).db, [goal], 'u').catch((e: unknown) => e)
    expect(isGone(error)).toBe(true)
    expect(saveProblem(error)).toContain('It isn’t there any more.')
    await expect(saveOps(fakeDb({ data: [{ id: 'g' }] }).db, [goal], 'u')).resolves.toBeUndefined()
  })

  it('a category still in use is hidden, on older and newer databases', async () => {
    for (const code of ['23503', '23001']) {
      const { db, asked } = fakeDb({ error: { code, message: 'in use' } })
      await saveOps(db, [{ kind: 'delete', list: 'categories', id: 'c' }], 'u')
      expect(asked).toEqual(['budget_categories.delete.eq.eq', 'budget_categories.update.eq.eq'])
    }
  })

  it('with no signal nothing is sent, and she’s told it didn’t save', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    const { db, asked, rpc } = fakeDb()
    const error = await saveOps(db, [goal, record], 'u').catch((e: unknown) => e)
    expect([asked.length, rpc.mock.calls.length]).toEqual([0, 0])
    vi.unstubAllGlobals() // The signal is back by the time she reads it.
    expect(saveProblem(error)).toBe('That didn’t save. Check that you’re connected to the internet, then try again.')
  })

  it('when the answer never came, it doesn’t claim either way', () => {
    expect(saveProblem(new TypeError('Failed to fetch'))).toMatch(/^We don’t know yet if that was saved\./)
    expect(saveProblem(new TypeError('Failed to fetch'), 'undo')).toMatch(/^We don’t know yet if that was undone\./)
    expect(saveProblem({ code: '23514', message: 'no' }, 'undo')).toBe('That wasn’t undone. The problem is on our side, not yours. Please try again in a few minutes.')
  })
})
