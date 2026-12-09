/**
 * Monelle Plus codes: users can't see or change codes, can only read their own
 * redemptions, and can only redeem through redeem_plus_code(), which checks expiry,
 * remaining uses, repeat use and rate limits.
 */
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, SERVICE, noSession)
const anon = createClient(URL, ANON, noSession)
const runId = randomBytes(4).toString('hex').toUpperCase()

interface U {
  id: string
  db: SupabaseClient
}
async function makeUser(label: string): Promise<U> {
  const email = `mona-plus-${runId.toLowerCase()}-${label}@example.com`
  const password = randomBytes(18).toString('base64url')
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  const db = createClient(URL, ANON, noSession)
  const s = await db.auth.signInWithPassword({ email, password })
  if (s.error) throw s.error
  return { id: data.user.id, db }
}

const code = (name: string) => `T${runId}${name}`.slice(0, 32)
const CODES = { good: code('GOOD0001'), once: code('ONCE0001'), old: code('OLD00001') }
let A: U
let B: U
let C: U

const redeem = async (u: U | { db: SupabaseClient }, c: string) => {
  const { data, error } = await u.db.rpc('redeem_plus_code', { p_code: c })
  if (error) throw error
  return data as { ok: boolean; reason?: string; plus_until?: string }
}

beforeAll(async () => {
  ;[A, B, C] = await Promise.all([makeUser('a'), makeUser('b'), makeUser('c')])
  const ins = await admin.from('plus_codes').insert([
    { code: CODES.good, plus_days: 30, uses_remaining: 5 },
    { code: CODES.once, plus_days: 7, uses_remaining: 1 },
    { code: CODES.old, plus_days: 30, uses_remaining: 5, expires_at: '2020-01-01T00:00:00Z' },
  ])
  if (ins.error) throw ins.error
})

afterAll(async () => {
  await admin.from('plus_codes').delete().in('code', Object.values(CODES))
  for (const u of [A, B, C]) if (u) await admin.auth.admin.deleteUser(u.id)
})

describe('codes table', () => {
  it('signed-in users and visitors can’t read, add or change codes', async () => {
    for (const db of [A.db, anon]) {
      const read = await db.from('plus_codes').select('*')
      expect(read.error !== null || (read.data ?? []).length === 0).toBe(true)
      expect((await db.from('plus_codes').insert({ code: code('FORGED01'), plus_days: 3660, uses_remaining: 99 })).error).not.toBeNull()
      const upd = await db.from('plus_codes').update({ uses_remaining: 99 }).eq('code', CODES.once).select()
      expect(upd.data ?? []).toEqual([])
    }
    const { data } = await admin.from('plus_codes').select('uses_remaining').eq('code', CODES.once).single()
    expect(data?.uses_remaining).toBe(1)
  })
})

describe('redeeming', () => {
  it('grants Plus for the code’s length, accepting lower case and dashes', async () => {
    const before = Date.now()
    const pretty = CODES.good.toLowerCase().replace(/(.{4})/g, '$1-')
    const r = await redeem(A, pretty)
    expect(r.ok).toBe(true)
    const days = (new Date(r.plus_until!).getTime() - before) / 86_400_000
    expect(days).toBeGreaterThan(29.9)
    expect(days).toBeLessThan(30.1)
    const { data } = await admin.from('plus_codes').select('uses_remaining').eq('code', CODES.good).single()
    expect(data?.uses_remaining).toBe(4)
  })

  it('can’t be used twice by the same person', async () => {
    expect(await redeem(A, CODES.good)).toEqual({ ok: false, reason: 'already_used' })
  })

  it('a second code adds on to the time she already has', async () => {
    const first = await A.db.from('plus_redemptions').select('plus_until').single()
    const r = await redeem(A, CODES.once)
    expect(r.ok).toBe(true)
    const added = (new Date(r.plus_until!).getTime() - new Date(first.data!.plus_until).getTime()) / 86_400_000
    expect(Math.round(added)).toBe(7)
  })

  it('stops when uses run out, and refuses expired or unknown codes', async () => {
    expect(await redeem(B, CODES.once)).toEqual({ ok: false, reason: 'used_up' })
    expect(await redeem(B, CODES.old)).toEqual({ ok: false, reason: 'expired' })
    expect(await redeem(B, 'NOTAREALCODE123')).toEqual({ ok: false, reason: 'invalid' })
  })

  it('signed-out visitors can’t redeem', async () => {
    const { error } = await anon.rpc('redeem_plus_code', { p_code: CODES.good })
    expect(error).not.toBeNull()
  })

  it('limits guessing to 10 tries an hour', async () => {
    for (let i = 0; i < 10; i++) await redeem(C, `WRONGCODE${i}000`)
    expect(await redeem(C, CODES.good)).toEqual({ ok: false, reason: 'too_many_attempts' })
    // She can’t clear her own attempts.
    const del = await C.db.from('plus_code_attempts').delete().eq('user_id', C.id).select()
    expect(del.data ?? []).toEqual([])
  })
})

describe('redemptions', () => {
  it('she can read only her own, and can’t add, change or remove any', async () => {
    const mine = await A.db.from('plus_redemptions').select('user_id')
    expect(mine.data?.length).toBe(2)
    expect((await B.db.from('plus_redemptions').select('*')).data).toEqual([])
    expect((await B.db.from('plus_redemptions').insert({ user_id: B.id, code: CODES.good, plus_until: '2099-01-01T00:00:00Z' })).error).not.toBeNull()
    const upd = await A.db.from('plus_redemptions').update({ plus_until: '2099-01-01T00:00:00Z' }).eq('user_id', A.id).select()
    expect(upd.data ?? []).toEqual([])
    const del = await A.db.from('plus_redemptions').delete().eq('user_id', A.id).select()
    expect(del.data ?? []).toEqual([])
  })

  it('are deleted with her account', async () => {
    await admin.auth.admin.deleteUser(A.id)
    for (const t of ['plus_redemptions', 'plus_code_attempts'] as const) {
      const { count } = await admin.from(t).select('*', { count: 'exact', head: true }).eq('user_id', A.id)
      expect(count, t).toBe(0)
    }
    A = undefined as unknown as U
  })
})
