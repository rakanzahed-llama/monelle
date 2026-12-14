/** save_changes: every part of a change or none, only her own rows, and a card is marked with its change. */
import { randomBytes, randomUUID } from 'node:crypto'
import { config } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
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
const goal = randomUUID()
const save = (db: SupabaseClient, p_ops: unknown[], card: Record<string, string> = {}) => db.rpc('save_changes', { p_ops, ...card })
const saved = async () => Number((await admin.from('savings_goals').select('current_amount').eq('id', goal).single()).data?.current_amount)
const records = async () => (await admin.from('goal_contributions').select('id').eq('goal_id', goal)).data?.length
const putAside = (total: number, id: string = randomUUID()) => [
  { kind: 'update', table: 'savings_goals', id: goal, patch: { current_amount: total } },
  { kind: 'insert', table: 'goal_contributions', row: { id, goal_id: goal, amount: 30, contributed_on: '2026-12-14' } },
]

beforeAll(async () => {
  ;[a, b] = await Promise.all([makeUser('sa'), makeUser('sb')])
  const g = await save(a.db, [{ kind: 'insert', table: 'savings_goals', row: { id: goal, title: 'Camp', current_amount: 10 } }])
  if (g.error) throw g.error
})
afterAll(async () => {
  await Promise.all([a, b].filter(Boolean).map((u) => admin.auth.admin.deleteUser(u.id)))
})

describe('save_changes', () => {
  it('saves every part, or none', async () => {
    const id = randomUUID()
    expect((await save(a.db, putAside(40, id))).data).toBe(true)
    expect([await saved(), await records()]).toEqual([40, 1])
    // The record already exists, so its goal must not go up either.
    expect((await save(a.db, putAside(70, id))).error?.code).toBe('23505')
    expect([await saved(), await records()]).toEqual([40, 1])
  })

  it('never touches someone else’s rows', async () => {
    expect((await save(b.db, [{ kind: 'update', table: 'savings_goals', id: goal, patch: { current_amount: 0 } }])).error?.code).toBe('P0002')
    expect((await save(b.db, [{ kind: 'put', table: 'savings_goals', rows: [{ id: goal, title: 'Mine' }] }])).error?.code).toBe('42501')
    expect((await save(b.db, [{ kind: 'insert', table: 'savings_goals', row: { id: randomUUID(), title: 'x', user_id: a.id } }])).error?.code).toBe('42501')
    await save(b.db, [{ kind: 'remove', table: 'savings_goals', ids: [goal] }])
    expect(await saved()).toBe(40)
  })

  it('only changes the tables the screens change, and only when signed in', async () => {
    for (const table of ['plus_codes', 'ai_usage', 'helpers', 'bank_connection_secrets']) expect((await save(a.db, [{ kind: 'insert', table, row: { id: randomUUID() } }])).error?.code).toBe('22023')
    expect((await save(createClient(URL, ANON, noSession), [])).error).not.toBeNull()
  })

  it('a card is confirmed only if its change saved, and only once', async () => {
    const t = await a.db.from('chat_threads').insert({ title: 'Test', proposals: { p: { id: 'p', status: 'pending' } } }).select('id').single()
    if (t.error) throw t.error
    const card = (p_status: string) => ({ p_thread: t.data.id as string, p_proposal: 'p', p_status })
    const status = async () => ((await a.db.from('chat_threads').select('proposals').eq('id', t.data.id).single()).data?.proposals as { p: { status: string } }).p.status
    expect((await save(a.db, [{ kind: 'insert', table: 'goal_contributions', row: { id: 'nope' } }], card('confirmed'))).error).not.toBeNull()
    expect(await status()).toBe('pending')
    expect((await save(b.db, [], card('confirmed'))).data).toBe(false)
    expect((await save(a.db, putAside(70), card('confirmed'))).data).toBe(true)
    expect(await status()).toBe('confirmed')
    expect((await save(a.db, putAside(100), card('confirmed'))).data).toBe(false)
    expect(await saved()).toBe(70)
    expect((await save(a.db, [], card('undone'))).data).toBe(true)
    expect(await status()).toBe('undone')
  })
})
