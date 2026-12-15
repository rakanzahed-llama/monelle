/**
 * Ask Monelle's data: the usage log (read-only for users, so limits can't be reset)
 * and the thread functions (own threads only; a card can be decided only once).
 */
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appOverLimit, isPlusUser, overLimit, questionsThisMonth } from '../../src/lib/mona/limits'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, SERVICE, noSession)
const runId = randomBytes(4).toString('hex')

async function makeUser(label: string): Promise<{ id: string; db: SupabaseClient }> {
  const email = `mona-rls-${runId}-${label}@example.com`
  const password = randomBytes(18).toString('base64url')
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  const db = createClient(URL, ANON, noSession)
  const s = await db.auth.signInWithPassword({ email, password })
  if (s.error) throw s.error
  return { id: data.user.id, db }
}

let a: { id: string; db: SupabaseClient }
let b: { id: string; db: SupabaseClient }
let threadA = ''
let usageA = ''

beforeAll(async () => {
  ;[a, b] = await Promise.all([makeUser('ma'), makeUser('mb')])
  const u = await admin.from('ai_usage').insert({ user_id: a.id, cost_usd: 0.5, status: 'done' }).select('id').single()
  if (u.error) throw u.error
  usageA = u.data.id
  const t = await a.db.from('chat_threads').insert({ title: 'Test', proposals: { p1: { id: 'p1', status: 'pending' } } }).select('id').single()
  if (t.error) throw t.error
  threadA = t.data.id
})

afterAll(async () => {
  await Promise.all([a, b].filter(Boolean).map((u) => admin.auth.admin.deleteUser(u.id)))
})

describe('ai_usage', () => {
  it('she can read her own usage, nobody else can', async () => {
    expect((await a.db.from('ai_usage').select('id')).data).toEqual([{ id: usageA }])
    expect((await b.db.from('ai_usage').select('id')).data).toEqual([])
    expect((await createClient(URL, ANON, noSession).from('ai_usage').select('id')).error).not.toBeNull()
  })

  it('she cannot add, change or delete usage, so she cannot reset her limits', async () => {
    expect((await a.db.from('ai_usage').insert({ user_id: a.id })).error).not.toBeNull()
    expect((await a.db.from('ai_usage').update({ cost_usd: 0 }).eq('id', usageA)).error).not.toBeNull()
    await a.db.from('ai_usage').delete().eq('id', usageA)
    const row = await admin.from('ai_usage').select('cost_usd').eq('id', usageA).single()
    expect(row.data?.cost_usd).toBe(0.5)
  })
})

describe('thread functions', () => {
  it('another user cannot decide her cards or overwrite her thread', async () => {
    const r = await b.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p1', p_status: 'confirmed' })
    expect(r.data).toBe(false)
    const s = await b.db.rpc('save_chat_turn', { p_thread: threadA, p_messages: [], p_display: [], p_proposals: {}, p_title: 'x' })
    expect(s.error).not.toBeNull()
    const t = await admin.from('chat_threads').select('proposals').eq('id', threadA).single()
    expect(t.data?.proposals).toEqual({ p1: { id: 'p1', status: 'pending' } })
  })

  it('a card can be decided once; a confirmed one can only be marked failed', async () => {
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p1', p_status: 'confirmed' })).data).toBe(true)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p1', p_status: 'confirmed' })).data).toBe(false)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p1', p_status: 'cancelled' })).data).toBe(false)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p1', p_status: 'failed' })).data).toBe(true)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'nope', p_status: 'confirmed' })).data).toBe(false)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p1', p_status: 'pending' })).error).not.toBeNull()
  })

  it('saving a turn merges new cards and keeps decided ones', async () => {
    const r = await a.db.rpc('save_chat_turn', { p_thread: threadA, p_messages: [{ role: 'user', content: 'hi' }], p_display: [{ kind: 'user', text: 'hi' }], p_proposals: { p2: { id: 'p2', status: 'pending' } }, p_title: 'hi' })
    expect(r.error).toBeNull()
    const t = await a.db.from('chat_threads').select('proposals, messages, title').eq('id', threadA).single()
    expect(t.data).toEqual({ proposals: { p1: { id: 'p1', status: 'failed' }, p2: { id: 'p2', status: 'pending' } }, messages: [{ role: 'user', content: 'hi' }], title: 'Test' })
  })

  it('a confirmed card can be undone once, and Monelle is told again', async () => {
    const cur = await admin.from('chat_threads').select('proposals').eq('id', threadA).single()
    const proposals = { ...(cur.data?.proposals as object), p3: { id: 'p3', status: 'confirmed', noted: true } }
    expect((await admin.from('chat_threads').update({ proposals }).eq('id', threadA)).error).toBeNull()
    expect((await b.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p3', p_status: 'undone' })).data).toBe(false)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p2', p_status: 'undone' })).data).toBe(false)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p3', p_status: 'undone' })).data).toBe(true)
    expect((await a.db.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p3', p_status: 'undone' })).data).toBe(false)
    const t = await admin.from('chat_threads').select('proposals').eq('id', threadA).single()
    expect((t.data?.proposals as Record<string, unknown>).p3).toEqual({ id: 'p3', status: 'undone' })
  })

  it('signed-out visitors cannot call either function', async () => {
    const anon = createClient(URL, ANON, noSession)
    expect((await anon.rpc('set_proposal_status', { p_thread: threadA, p_proposal: 'p1', p_status: 'confirmed' })).error).not.toBeNull()
    expect((await anon.rpc('save_chat_turn', { p_thread: threadA, p_messages: [], p_display: [], p_proposals: {}, p_title: 'x' })).error).not.toBeNull()
  })
})

describe('monthly question limit', () => {
  it('counts this calendar month’s questions, not failed ones or last month’s', async () => {
    const c = await makeUser('mc')
    try {
      const now = new Date()
      const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 86_400_000).toISOString()
      // Every row names its time: a bulk insert fills a missing column with null, not its default.
      const at = now.toISOString()
      const rows = [
        { user_id: c.id, status: 'done', cost_usd: 0.01, created_at: at },
        { user_id: c.id, status: 'started', cost_usd: 0, created_at: at },
        { user_id: c.id, status: 'failed', cost_usd: 0, created_at: at },
        { user_id: c.id, status: 'done', cost_usd: 0.01, created_at: lastMonth },
      ]
      expect((await admin.from('ai_usage').insert(rows)).error).toBeNull()
      expect(await questionsThisMonth(admin, c.id, now)).toBe(2)
      // Someone else's questions never count against her.
      expect(await questionsThisMonth(admin, a.id, now)).toBe(1)

      const limits = { perMinute: 100, perMonth: 3, costCap: 5 }
      expect(await overLimit(admin, c.id, limits, now)).toBeNull()
      expect(await overLimit(admin, c.id, { ...limits, perMonth: 2 }, now)).toBe('per_month')
      // Per minute counts every request, failed ones too (stops rapid retries).
      expect(await overLimit(admin, c.id, { ...limits, perMinute: 3 }, now)).toBe('per_minute')
      expect(await overLimit(admin, c.id, { ...limits, costCap: 0.01 }, now)).toBe('monthly_cap')
      expect(await isPlusUser(admin, c.id, now)).toBe(false)
    } finally {
      await admin.auth.admin.deleteUser(c.id)
    }
  })
})

describe('stop for everyone together', () => {
  it('adds up every user’s cost, and only the server can ask', async () => {
    const now = new Date()
    const total = Number((await admin.rpc('ai_cost_since', { p_since: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString() })).data)
    // At least her $0.50 from beforeAll, plus whatever real use there is this month.
    expect(total).toBeGreaterThanOrEqual(0.5)
    expect(await appOverLimit(admin, { perDay: 1e9, perMonth: 1e9 }, now)).toBeNull()
    expect(await appOverLimit(admin, { perDay: 1e9, perMonth: 0.5 }, now)).toBe('app_month')
    expect(await appOverLimit(admin, { perDay: 0.5, perMonth: 1e9 }, now)).toBe('app_day')
    // She can't see what everyone spends, and signed-out visitors can't either.
    expect((await a.db.rpc('ai_cost_since', { p_since: '2000-01-01T00:00:00Z' })).error).not.toBeNull()
    expect((await createClient(URL, ANON, noSession).rpc('ai_cost_since', { p_since: '2000-01-01T00:00:00Z' })).error).not.toBeNull()
  })
})
