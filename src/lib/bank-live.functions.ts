import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import type { ImportedRow } from './bank'
import { liveProvider, liveProviders, ProviderNotReady } from './bank-live.server'
import { todayIso } from './dates'
import { logServerError } from './errors.server'
import { monthStart } from './finance'
import { verifiedUserId } from './mfa.server'
import { isPlusUser } from './mona/limits'
import { getServerSupabase } from './supabase/supabase.server'
import { getServiceSupabase } from './supabase/service.server'

/**
 * Live bank connections (Monelle Plus). The provider's access token is only ever read
 * here, with the service role, after verifiedUserId(); every query names her user_id.
 * Fetched transactions go back to the browser as statement rows, and the Bank page
 * puts them in the review inbox exactly like an upload.
 */

export interface LiveConnection {
  id: string
  provider: string
  institution: string
  accountNames: string[]
  lastSyncedAt: string | null
}

export interface LiveBankStatus {
  providers: { id: string; label: string; countries: string[] }[]
  connections: LiveConnection[]
}

/** Which providers this server offers, and her live connections. */
export const liveBankStatus = createServerFn({ method: 'GET' }).handler(async (): Promise<LiveBankStatus> => {
  const providers = liveProviders().map((p) => ({ id: p.id, label: p.label, countries: [...p.countries] }))
  const userId = await verifiedUserId(getServerSupabase())
  if (!userId) return { providers, connections: [] }
  const { data, error } = await getServiceSupabase()
    .from('bank_connections')
    .select('id, provider, institution, account_names, last_synced_at')
    .eq('user_id', userId)
    .neq('provider', 'csv')
    .order('created_at')
  // Never look as if she has no bank connected when we couldn't check.
  if (error) throw new Error(`Could not load her banks (${error.code})`)
  return {
    providers,
    connections: data.map((c) => ({ id: c.id, provider: c.provider, institution: c.institution, accountNames: c.account_names, lastSyncedAt: c.last_synced_at })),
  }
})

type Fail = { ok: false; reason: 'signed_out' | 'not_plus' | 'not_set_up' | 'not_ready' | 'failed' | 'already' }

async function plusUser(): Promise<{ userId: string } | Fail> {
  const userId = await verifiedUserId(getServerSupabase())
  if (!userId) return { ok: false, reason: 'signed_out' }
  if (!(await isPlusUser(getServiceSupabase(), userId))) return { ok: false, reason: 'not_plus' }
  return { userId }
}

/** Starts the provider's own sign-in screen for her. */
export const startLiveBank = createServerFn({ method: 'POST' })
  .validator(z.object({ provider: z.enum(['plaid', 'lean', 'tarabut']) }))
  .handler(async ({ data }): Promise<{ ok: true; linkToken: string } | Fail> => {
    const who = await plusUser()
    if (!('userId' in who)) return who
    const provider = liveProvider(data.provider)
    if (!provider) return { ok: false, reason: 'not_set_up' }
    try {
      const s = await provider.createLinkSession(who.userId)
      return { ok: true, linkToken: s.linkToken }
    } catch (e) {
      await logServerError('live-bank/start', e, who.userId)
      return { ok: false, reason: 'failed' }
    }
  })

/** After she signs in with her bank: keeps the access token server-side and records the connection. */
export const finishLiveBank = createServerFn({ method: 'POST' })
  .validator(z.object({ provider: z.enum(['plaid', 'lean', 'tarabut']), publicToken: z.string().min(10).max(500) }))
  .handler(async ({ data }): Promise<{ ok: true; connectionId: string } | Fail> => {
    const who = await plusUser()
    if (!('userId' in who)) return who
    const provider = liveProvider(data.provider)
    if (!provider) return { ok: false, reason: 'not_set_up' }
    const db = getServiceSupabase()
    try {
      const linked = await provider.exchange(data.publicToken)
      const conn = await db
        .from('bank_connections')
        .insert({ user_id: who.userId, provider: provider.id, institution: linked.institution, account_names: linked.accountNames, provider_ref: linked.providerRef })
        .select('id')
        .single()
      if (conn.error) {
        // The same bank login twice: give back the new token and keep the first connection.
        await provider.disconnect(linked.accessToken).catch((e) => logServerError('live-bank/disconnect', e, who.userId))
        if (conn.error.code === '23505') return { ok: false, reason: 'already' }
        throw new Error(`bank_connections insert: ${conn.error.code}`)
      }
      const secret = await db.from('bank_connection_secrets').insert({ connection_id: conn.data.id, user_id: who.userId, access_token: linked.accessToken })
      if (secret.error) {
        await db.from('bank_connections').delete().eq('id', conn.data.id).eq('user_id', who.userId)
        await provider.disconnect(linked.accessToken).catch((e) => logServerError('live-bank/disconnect', e, who.userId))
        throw new Error(`bank_connection_secrets insert: ${secret.error.code}`)
      }
      return { ok: true, connectionId: conn.data.id }
    } catch (e) {
      await logServerError('live-bank/finish', e, who.userId)
      return { ok: false, reason: 'failed' }
    }
  })

async function secretFor(userId: string, connectionId: string) {
  const db = getServiceSupabase()
  const conn = await db.from('bank_connections').select('id, provider').eq('id', connectionId).eq('user_id', userId).maybeSingle()
  if (conn.error) throw new Error(`Could not load the bank connection (${conn.error.code})`)
  if (!conn.data) return null
  const secret = await db.from('bank_connection_secrets').select('access_token').eq('connection_id', connectionId).eq('user_id', userId).maybeSingle()
  if (secret.error) throw new Error(`Could not load the bank connection (${secret.error.code})`)
  return { provider: conn.data.provider, accessToken: secret.data?.access_token ?? null }
}

/** This month's posted transactions from one connection, as statement rows for the review inbox. */
export const fetchLiveBank = createServerFn({ method: 'POST' })
  .validator(z.object({ connectionId: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ ok: true; rows: ImportedRow[] } | Fail> => {
    const who = await plusUser()
    if (!('userId' in who)) return who
    const found = await secretFor(who.userId, data.connectionId)
    const provider = found && liveProvider(found.provider)
    if (!found?.accessToken || !provider) return { ok: false, reason: 'not_set_up' }
    const today = todayIso()
    try {
      const rows = await provider.transactions(found.accessToken, monthStart(today), today)
      await getServiceSupabase().from('bank_connections').update({ last_synced_at: new Date().toISOString() }).eq('id', data.connectionId).eq('user_id', who.userId)
      return { ok: true, rows }
    } catch (e) {
      if (e instanceof ProviderNotReady) return { ok: false, reason: 'not_ready' }
      await logServerError('live-bank/fetch', e, who.userId)
      return { ok: false, reason: 'failed' }
    }
  })

/**
 * Disconnects a bank: revokes access at the provider, then deletes the connection and its
 * token. If the provider doesn't confirm, both are kept, so she isn't told it stopped when it
 * didn't and can try again. Works without Plus, so she can always stop sharing. Items already in her inbox stay.
 */
export const disconnectLiveBank = createServerFn({ method: 'POST' })
  .validator(z.object({ connectionId: z.string().uuid() }))
  .handler(async ({ data }): Promise<{ ok: true } | Fail> => {
    const userId = await verifiedUserId(getServerSupabase())
    if (!userId) return { ok: false, reason: 'signed_out' }
    try {
      const found = await secretFor(userId, data.connectionId)
      if (!found) return { ok: true } // already gone
      if (found.accessToken) {
        const provider = liveProvider(found.provider)
        if (!provider) throw new Error('The bank provider is not set up')
        await provider.disconnect(found.accessToken)
      }
      const { error } = await getServiceSupabase().from('bank_connections').delete().eq('id', data.connectionId).eq('user_id', userId)
      if (error) throw new Error(`bank_connections delete: ${error.code}`)
      return { ok: true }
    } catch (e) {
      await logServerError('live-bank/disconnect', e, userId)
      return { ok: false, reason: 'failed' }
    }
  })
