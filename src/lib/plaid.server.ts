/**
 * Plaid (US banks), for live bank connections. Server-only: the keys come from
 * server-env and Plaid is called with fetch, so nothing here reaches the browser.
 * Monelle only reads transactions; it never asks Plaid to move money.
 */
import type { ImportedRow } from './bank'
import type { LinkedBank, LinkSession, LiveBankProvider } from './bank-live.server'
import type { IsoDate } from './finance'
import { serverEnv } from './server-env.server'

/** The bank is still sending its first transactions: try again in a minute. */
export class ProviderNotReady extends Error {}

export class PlaidError extends Error {
  constructor(readonly code: string) {
    super(`Plaid: ${code}`)
  }
}

const host = (env: 'sandbox' | 'production') => `https://${env}.plaid.com`

async function plaid<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const env = serverEnv()
  const res = await fetch(`${host(env.PLAID_ENV)}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env.PLAID_CLIENT_ID, secret: env.PLAID_SECRET, ...body }),
    signal: AbortSignal.timeout(20_000),
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    // Only Plaid's error code is kept: never the request, which holds tokens.
    const code = String(json.error_code ?? res.status)
    if (code === 'PRODUCT_NOT_READY') throw new ProviderNotReady(code)
    throw new PlaidError(code)
  }
  return json as T
}

interface PlaidAccount {
  account_id: string
  name: string
  official_name?: string | null
  mask?: string | null
}
interface PlaidTransaction {
  transaction_id: string
  account_id: string
  amount: number
  date: string
  name: string
  merchant_name?: string | null
  pending: boolean
}

const accountName = (a: PlaidAccount) => (a.mask ? `${a.name} ••${a.mask}` : a.name)

/**
 * Plaid transactions as statement rows. Plaid's amounts already match bank_items
 * (positive = money out). Pending ones are left out until they post, so the same
 * payment never shows twice.
 */
export function toRows(transactions: readonly PlaidTransaction[], accounts: readonly PlaidAccount[]): ImportedRow[] {
  const names = new Map(accounts.map((a) => [a.account_id, accountName(a)]))
  return transactions
    .filter((t) => !t.pending)
    .map((t) => ({
      externalId: `plaid:${t.transaction_id}`,
      description: (t.merchant_name || t.name).trim().slice(0, 200),
      amount: Math.round(t.amount * 100) / 100,
      postedOn: t.date,
      accountName: names.get(t.account_id) ?? null,
    }))
}

export const plaidProvider: LiveBankProvider = {
  id: 'plaid',
  label: 'Plaid',
  countries: ['US'],

  configured() {
    const env = serverEnv()
    return !!env.PLAID_CLIENT_ID && !!env.PLAID_SECRET
  },

  async createLinkSession(userId: string): Promise<LinkSession> {
    const r = await plaid<{ link_token: string; expiration: string }>('/link/token/create', {
      // A neutral name: it shows on the bank sign-in screens, and discreet mode may be on.
      client_name: 'Budget',
      user: { client_user_id: userId },
      products: ['transactions'],
      transactions: { days_requested: 90 },
      country_codes: ['US'],
      language: 'en',
    })
    return { linkToken: r.link_token, expiresAt: r.expiration }
  },

  async exchange(publicToken: string): Promise<LinkedBank> {
    const { access_token, item_id } = await plaid<{ access_token: string; item_id: string }>('/item/public_token/exchange', { public_token: publicToken })
    const acc = await plaid<{ accounts: PlaidAccount[]; item: { institution_id?: string | null } }>('/accounts/get', { access_token })
    let institution = 'Your bank'
    if (acc.item.institution_id) {
      const inst = await plaid<{ institution: { name: string } }>('/institutions/get_by_id', { institution_id: acc.item.institution_id, country_codes: ['US'] }).catch(() => null)
      if (inst) institution = inst.institution.name
    }
    return { accessToken: access_token, providerRef: item_id, institution, accountNames: acc.accounts.map(accountName) }
  },

  async transactions(accessToken: string, from: IsoDate, to: IsoDate): Promise<ImportedRow[]> {
    const all: PlaidTransaction[] = []
    let accounts: PlaidAccount[] = []
    // Plaid pages at most 500 at a time; a month is far less, but stop after a few pages either way.
    for (let page = 0; page < 5; page++) {
      const r = await plaid<{ transactions: PlaidTransaction[]; accounts: PlaidAccount[]; total_transactions: number }>('/transactions/get', {
        access_token: accessToken,
        start_date: from,
        end_date: to,
        options: { count: 500, offset: all.length },
      })
      accounts = r.accounts
      all.push(...r.transactions)
      if (all.length >= r.total_transactions || !r.transactions.length) break
    }
    return toRows(all, accounts)
  },

  async disconnect(accessToken: string) {
    try {
      await plaid('/item/remove', { access_token: accessToken })
    } catch (e) {
      // Already disconnected: an earlier try worked, or she stopped it at her bank.
      if (!(e instanceof PlaidError && (e.code === 'ITEM_NOT_FOUND' || e.code === 'INVALID_ACCESS_TOKEN'))) throw e
    }
  },
}
