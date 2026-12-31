/**
 * The early access list: nobody but the server can read it, join it directly or open and close sign-up,
 * and joining twice looks the same as joining once. What happens while sign-up is closed isn't tested
 * here: this is the real project, so closing it would turn real people away.
 */
import { randomBytes } from 'node:crypto'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

config({ path: '.env.local', quiet: true })
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }
const URL = process.env.VITE_SUPABASE_URL ?? ''
const ANON = process.env.VITE_SUPABASE_ANON_KEY ?? ''
const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', noSession)
const anon = createClient(URL, ANON, noSession)
const user = createClient(URL, ANON, noSession)
const run = randomBytes(4).toString('hex')
const waiting = `mona-early-${run}-a@example.com`
const member = `mona-early-${run}-b@example.com`
let userId = ''

const rows = async (email: string) => {
  const { data, error } = await admin.from('early_access').select('email').eq('email', email)
  if (error) throw error
  return data.length
}
const join = async (email: string) => {
  const { data, error } = await admin.rpc('join_early_access', { p_email: email })
  if (error) throw error
  return data
}

beforeAll(async () => {
  expect(await join(member)).toBe('ok')
  expect(await rows(member)).toBe(1)
  const password = randomBytes(18).toString('base64url')
  const { data, error } = await admin.auth.admin.createUser({ email: member, password, email_confirm: true })
  if (error) throw error
  userId = data.user.id
  const s = await user.auth.signInWithPassword({ email: member, password })
  if (s.error) throw s.error
})
afterAll(async () => {
  await admin.from('early_access').delete().in('email', [waiting, member])
  if (userId) await admin.auth.admin.deleteUser(userId)
})

describe('early access', () => {
  it('making an account takes her off the list, and she isn’t added again', async () => {
    expect(await rows(member)).toBe(0)
    expect(await join(member)).toBe('ok')
    expect(await rows(member)).toBe(0)
  })
  it('joining twice gives the same answer and one row', async () => {
    expect(await join(waiting.toUpperCase())).toBe('ok')
    expect(await join(waiting)).toBe('ok')
    expect(await rows(waiting)).toBe(1)
  })
  it.each([['signed out', anon], ['signed in', user]])('%s: can’t see or change anything', async (_, db) => {
    expect((await db.from('early_access').select('email')).error).not.toBeNull()
    expect((await db.from('early_access').insert({ email: 'x@example.com' })).error).not.toBeNull()
    expect((await db.from('early_access').delete().eq('email', waiting)).error).not.toBeNull()
    expect((await db.from('signup_settings').select('open')).error).not.toBeNull()
    expect((await db.from('signup_settings').update({ open: false }).eq('id', true)).error).not.toBeNull()
    expect((await db.rpc('join_early_access', { p_email: 'x@example.com' })).error).not.toBeNull()
    expect(await rows(waiting)).toBe(1)
  })
})
