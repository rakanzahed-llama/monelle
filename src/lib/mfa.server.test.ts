import { describe, expect, it } from 'vitest'
import { CantCheckSignIn, verifiedUserId } from './mfa.server'
import type { Supabase } from './supabase/client'

const db = (claims: unknown, mfa: unknown = { data: true, error: null }) => ({ auth: { getClaims: async () => claims }, rpc: async () => mfa }) as unknown as Supabase
const signedIn = { data: { claims: { sub: 'u1', aal: 'aal1' } }, error: null }

describe('who is signed in', () => {
  it('her, or nobody', async () => {
    expect(await verifiedUserId(db(signedIn))).toBe('u1')
    expect(await verifiedUserId(db({ data: null, error: null }))).toBeNull()
    expect(await verifiedUserId(db({ data: null, error: { name: 'AuthInvalidJwtError', status: 400 } }))).toBeNull()
  })
  it('nobody until her code is entered', async () => expect(await verifiedUserId(db(signedIn, { data: false, error: null }))).toBeNull())
  it('a failed check is never "signed out" or "needs a code", and never lets anyone in', async () => {
    await expect(verifiedUserId(db({ data: null, error: { name: 'AuthRetryableFetchError', status: 503 } }))).rejects.toBeInstanceOf(CantCheckSignIn)
    await expect(verifiedUserId(db(signedIn, { data: null, error: { code: '57014' } }))).rejects.toThrow('(57014)')
  })
})
