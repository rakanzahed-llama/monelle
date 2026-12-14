/**
 * Live bank connections (Monelle Plus). Plaid (US) is connected; Lean or Tarabut (GCC) come later.
 *
 * To add one (Plaid in the US, Lean or Tarabut in the GCC):
 * 1. Create the provider account and keys (a paid service: ask first, see CLAUDE.md).
 * 2. Implement LiveBankProvider below, server-side only, reading its keys from server-env.
 * 3. Add it to PROVIDERS. Fetched transactions go through importOps (bank-actions.ts) in
 *    the browser, so every one still lands in the review inbox and her rules apply.
 * Access tokens live only in bank_connection_secrets (server-only); never bank passwords.
 */
import type { ImportedRow } from './bank'
import type { IsoDate } from './finance'
import { plaidProvider } from './plaid.server'
import { logServerError } from './errors.server'
import { getServiceSupabase } from './supabase/service.server'

export { ProviderNotReady } from './plaid.server'

export interface LinkSession {
  /** What the provider's own sign-in widget needs (e.g. Plaid's link_token). */
  linkToken: string
  expiresAt: string
}

/** What the server keeps after she signs in: the token stays server-side, the rest is shown to her. */
export interface LinkedBank {
  /** Secret key to her data at the provider: stored only in bank_connection_secrets. */
  accessToken: string
  /** The provider's id for this bank login (not secret): bank_connections.provider_ref. */
  providerRef: string
  institution: string
  accountNames: string[]
}

export interface LiveBankProvider {
  readonly id: 'plaid' | 'lean' | 'tarabut'
  readonly label: string
  /** Where it works, for choosing one by her country. */
  readonly countries: readonly string[]
  /** True when its keys are set on this server. */
  configured(): boolean
  /** Starts the provider's sign-in for her (she enters her bank details with the provider, never in Monelle). */
  createLinkSession(userId: string): Promise<LinkSession>
  /** Swaps the provider's one-time result for a long-lived access token. */
  exchange(publicToken: string): Promise<LinkedBank>
  /**
   * Posted transactions between two dates, in the same shape as a statement upload.
   * Throws ProviderNotReady while the bank is still sending its first transactions.
   */
  transactions(accessToken: string, from: IsoDate, to: IsoDate): Promise<ImportedRow[]>
  /** Revokes access at the provider when she disconnects. */
  disconnect(accessToken: string): Promise<void>
}

const PROVIDERS: LiveBankProvider[] = [plaidProvider]

export function liveProviders(): LiveBankProvider[] {
  return PROVIDERS.filter((p) => p.configured())
}

export function liveProvider(id: string): LiveBankProvider | undefined {
  return liveProviders().find((p) => p.id === id)
}

/**
 * For "Delete my data": revokes every live connection at its provider before her rows are deleted.
 * Returns the names of the banks whose provider didn't confirm: those may still be sharing her data.
 */
export async function revokeAllLiveBanks(userId: string): Promise<string[]> {
  const db = getServiceSupabase()
  const conns = await db.from('bank_connections').select('id, provider, institution').eq('user_id', userId).neq('provider', 'csv')
  if (conns.error) throw conns.error
  if (!conns.data.length) return []
  const secrets = await db.from('bank_connection_secrets').select('connection_id, access_token').eq('user_id', userId)
  if (secrets.error) throw secrets.error
  const still: string[] = []
  for (const s of secrets.data) {
    const conn = conns.data.find((c) => c.id === s.connection_id)
    try {
      const provider = conn && liveProvider(conn.provider)
      if (!provider) throw new Error('The bank provider is not set up')
      await provider.disconnect(s.access_token)
    } catch (e) {
      await logServerError('live-bank/disconnect', e)
      still.push(conn?.institution || 'your bank')
    }
  }
  return [...new Set(still)]
}
