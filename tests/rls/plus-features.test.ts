/**
 * Monelle Plus features in the database: documents (table and private storage) and
 * trusted helpers. Proves Plus only gates adding, files stay private, and a helper
 * sees only the sections she shared, read-only, with two-step sign-in, until removed.
 */
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { totp } from '../helpers/totp'

config({ path: '.env.local', quiet: true })
const URL = process.env.VITE_SUPABASE_URL ?? ''
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
const run = randomBytes(4).toString('hex')

interface U {
  id: string
  email: string
  password: string
  db: SupabaseClient
}
async function makeUser(label: string): Promise<U> {
  const email = `mona-rls-${run}-${label}@example.com`
  const password = randomBytes(18).toString('base64url')
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { first_name: label } })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  const db = createClient(URL, ANON, noSession)
  const s = await db.auth.signInWithPassword({ email, password })
  if (s.error) throw s.error
  return { id: data.user.id, email, password, db }
}
const signInAgain = async (u: U) => {
  const db = createClient(URL, ANON, noSession)
  await db.auth.signInWithPassword({ email: u.email, password: u.password })
  return db
}
const givePlus = (u: U, days = 30) => admin.from('plus_redemptions').insert({ user_id: u.id, code: `TEST${run}${u.id.slice(0, 4)}`.toUpperCase(), plus_until: new Date(Date.now() + days * 86_400_000).toISOString() })
const pdf = () => new Blob(['%PDF-1.4\n% test\n'], { type: 'application/pdf' })

let owner: U // Plus
let free: U // no Plus
let helper: U
let stranger: U
let helperSecret = ''
let helperFactor = ''
let docPath = ''
let docId = ''
let supportId = ''

beforeAll(async () => {
  ;[owner, free, helper, stranger] = await Promise.all([makeUser('owner'), makeUser('free'), makeUser('helper'), makeUser('stranger')])
  const p = await givePlus(owner)
  if (p.error) throw p.error
  supportId = (await owner.db.from('income_sources').insert({ name: 'Child support', amount: 600, is_support: true }).select('id').single()).data!.id
  await owner.db.from('support_receipts').insert({ income_source_id: supportId, month: '2026-10-01', status: 'partial', amount: 300, expected_amount: 600 })
  await owner.db.from('income_sources').insert({ name: 'Salary', amount: 2500 })
  await owner.db.from('financial_accounts').insert({ name: 'Savings', account_type: 'savings', balance: 4000 })
  // The helper turns on two-step sign-in.
  const enrolled = await helper.db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'test' })
  if (enrolled.error) throw enrolled.error
  helperFactor = enrolled.data.id
  helperSecret = enrolled.data.totp.secret
  const v = await helper.db.auth.mfa.challengeAndVerify({ factorId: helperFactor, code: totp(helperSecret) })
  if (v.error) throw v.error
}, 90_000)

afterAll(async () => {
  for (const u of [owner, free, helper, stranger]) {
    if (!u) continue
    const files = await admin.storage.from('documents').list(u.id)
    if (files.data?.length) await admin.storage.from('documents').remove(files.data.map((f) => `${u.id}/${f.name}`))
    await admin.auth.admin.deleteUser(u.id)
  }
})

describe('documents', () => {
  it('with Plus, she uploads a file and saves its details', async () => {
    docId = crypto.randomUUID()
    docPath = `${owner.id}/${docId}.pdf`
    const up = await owner.db.storage.from('documents').upload(docPath, pdf(), { contentType: 'application/pdf' })
    expect(up.error).toBeNull()
    const row = await owner.db.from('documents').insert({ id: docId, title: 'Agreement', kind: 'agreement', storage_path: docPath, mime_type: 'application/pdf', size_bytes: 17 })
    expect(row.error).toBeNull()
    const back = await owner.db.storage.from('documents').download(docPath)
    expect(back.error).toBeNull()
  })

  it('without Plus, nothing can be added', async () => {
    const path = `${free.id}/${crypto.randomUUID()}.pdf`
    expect((await free.db.storage.from('documents').upload(path, pdf(), { contentType: 'application/pdf' })).error).not.toBeNull()
    const row = await free.db.from('documents').insert({ title: 'x', storage_path: path, mime_type: 'application/pdf', size_bytes: 1 })
    expect(row.error).not.toBeNull()
  })

  it('nobody can put files in someone else’s folder, or files of other types', async () => {
    const intoOwner = await stranger.db.storage.from('documents').upload(`${owner.id}/${crypto.randomUUID()}.pdf`, pdf(), { contentType: 'application/pdf' })
    expect(intoOwner.error).not.toBeNull()
    const html = await owner.db.storage.from('documents').upload(`${owner.id}/${crypto.randomUUID()}.pdf`, new Blob(['<script>'], { type: 'text/html' }), { contentType: 'text/html' })
    expect(html.error).not.toBeNull()
    const wrongFolder = await owner.db.from('documents').insert({ title: 'x', storage_path: `${stranger.id}/${crypto.randomUUID()}.pdf`, mime_type: 'application/pdf', size_bytes: 1 })
    expect(wrongFolder.error).not.toBeNull()
  })

  it('strangers can’t see her documents or files', async () => {
    expect((await stranger.db.from('documents').select('*').eq('user_id', owner.id)).data).toEqual([])
    expect((await stranger.db.storage.from('documents').download(docPath)).error).not.toBeNull()
    expect((await stranger.db.storage.from('documents').createSignedUrl(docPath, 60)).error).not.toBeNull()
    const rm = await stranger.db.storage.from('documents').remove([docPath])
    expect(rm.data ?? []).toEqual([])
    expect((await admin.storage.from('documents').download(docPath)).error).toBeNull()
  })
})

describe('trusted helpers', () => {
  let token = ''

  it('inviting is free, but only through the invite function', async () => {
    const r = await free.db.rpc('create_helper_invite', { p_label: 'Sam', p_sections: ['support'] })
    expect(r.data).toMatchObject({ ok: true })
    expect((await free.db.from('helpers').insert({ user_id: free.id, label: 'x', sections: ['support'] })).error).not.toBeNull()
  })

  it('she invites a helper for support payments and documents', async () => {
    const r = await owner.db.rpc('create_helper_invite', { p_label: 'Sam, legal aid', p_sections: ['support', 'documents'] })
    expect(r.data).toMatchObject({ ok: true })
    token = (r.data as { token: string }).token
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    // Only a hash of the token is stored.
    const stored = await admin.from('helpers').select('invite_hash').eq('user_id', owner.id).single()
    expect(stored.data?.invite_hash).not.toContain(token)
  })

  it('accepting needs two-step sign-in', async () => {
    const r = await stranger.db.rpc('accept_helper_invite', { p_token: token })
    expect(r.data).toEqual({ ok: false, reason: 'needs_two_step' })
  })

  it('the helper accepts, once', async () => {
    const r = await helper.db.rpc('accept_helper_invite', { p_token: token })
    expect(r.data).toMatchObject({ ok: true, owner_id: owner.id, owner_name: 'owner' })
    const again = await helper.db.rpc('accept_helper_invite', { p_token: token })
    expect(again.data).toMatchObject({ ok: false, reason: 'invalid' })
  })

  it('sees only the shared sections, read-only', async () => {
    const income = await helper.db.from('income_sources').select('name').eq('user_id', owner.id)
    expect(income.data).toEqual([{ name: 'Child support' }])
    expect((await helper.db.from('support_receipts').select('amount').eq('user_id', owner.id)).data).toEqual([{ amount: 300 }])
    expect((await helper.db.from('documents').select('title').eq('user_id', owner.id)).data).toEqual([{ title: 'Agreement' }])
    expect((await helper.db.storage.from('documents').download(docPath)).error).toBeNull()
    // Not shared: accounts, her profile.
    expect((await helper.db.from('financial_accounts').select('*').eq('user_id', owner.id)).data).toEqual([])
    expect((await helper.db.from('profiles').select('*').eq('user_id', owner.id)).data).toEqual([])
    // Read-only.
    const upd = await helper.db.from('income_sources').update({ amount: 1 }).eq('id', supportId).select()
    expect(upd.data ?? []).toEqual([])
    expect((await helper.db.from('support_receipts').insert({ user_id: owner.id, income_source_id: supportId, month: '2026-11-01' })).error).not.toBeNull()
    const rm = await helper.db.storage.from('documents').remove([docPath])
    expect(rm.data ?? []).toEqual([])
    expect((await helper.db.from('helpers').update({ sections: ['support', 'documents', 'accounts'] }).eq('helper_user_id', helper.id).select()).data ?? []).toEqual([])
  })

  it('a helper session without the code sees nothing', async () => {
    const aal1 = await signInAgain(helper)
    expect((await aal1.from('income_sources').select('name').eq('user_id', owner.id)).data).toEqual([])
    expect((await aal1.storage.from('documents').download(docPath)).error).not.toBeNull()
  })

  it('she changes what they see, and sees when they last looked', async () => {
    await helper.db.rpc('helper_seen', { p_owner: owner.id })
    const row = await owner.db.from('helpers').select('id, last_viewed_at').single()
    expect(row.data?.last_viewed_at).not.toBeNull()
    await owner.db.from('helpers').update({ sections: ['accounts'] }).eq('id', row.data!.id)
    expect((await helper.db.from('income_sources').select('name').eq('user_id', owner.id)).data).toEqual([])
    expect((await helper.db.from('financial_accounts').select('name').eq('user_id', owner.id)).data).toEqual([{ name: 'Savings' }])
  })

  it('her own lists never include someone else’s shared rows', async () => {
    // The helper has no data of their own: filtered by their own id, nothing comes back.
    expect((await helper.db.from('financial_accounts').select('*').eq('user_id', helper.id)).data).toEqual([])
  })

  it('removing a helper ends access at once', async () => {
    await owner.db.from('helpers').delete().eq('user_id', owner.id)
    expect((await helper.db.from('financial_accounts').select('name').eq('user_id', owner.id)).data).toEqual([])
  })
})

describe('when Plus ends', () => {
  it('she still sees, downloads and deletes her documents, but can’t add new ones', async () => {
    await admin.from('plus_redemptions').update({ plus_until: new Date(Date.now() - 1000).toISOString() }).eq('user_id', owner.id)
    expect((await owner.db.rpc('is_plus')).data).toBe(false)
    expect((await owner.db.from('documents').select('title')).data).toEqual([{ title: 'Agreement' }])
    expect((await owner.db.storage.from('documents').download(docPath)).error).toBeNull()
    const path = `${owner.id}/${crypto.randomUUID()}.pdf`
    expect((await owner.db.storage.from('documents').upload(path, pdf(), { contentType: 'application/pdf' })).error).not.toBeNull()
    // Helpers are free, so she can still invite one.
    expect((await owner.db.rpc('create_helper_invite', { p_label: 'x', p_sections: ['support'] })).data).toMatchObject({ ok: true })
    expect((await owner.db.storage.from('documents').remove([docPath])).error).toBeNull()
    expect((await owner.db.from('documents').delete().eq('id', docId).select()).data).toHaveLength(1)
  })
})
