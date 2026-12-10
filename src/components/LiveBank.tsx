import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ImportedRow } from '~/lib/bank'
import { disconnectLiveBank, fetchLiveBank, finishLiveBank, liveBankStatus, startLiveBank, type LiveConnection } from '~/lib/bank-live.functions'
import { usePlus } from '~/lib/plus'
import { useToast } from './Toast'
import { Card, Muted, Pill, PlusBadge, Row, btn } from './ui'

const PLAID_SCRIPT = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'

interface PlaidHandler {
  open(): void
  destroy(): void
}
declare global {
  interface Window {
    Plaid?: { create(config: { token: string; onSuccess(publicToken: string): void; onExit(err: unknown): void }): PlaidHandler }
  }
}

/** Plaid's sign-in screen comes from Plaid's own site, loaded only when she taps Connect. */
function loadPlaid(): Promise<NonNullable<Window['Plaid']>> {
  if (window.Plaid) return Promise.resolve(window.Plaid)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = PLAID_SCRIPT
    s.async = true
    s.onload = () => (window.Plaid ? resolve(window.Plaid) : reject(new Error('Plaid did not load')))
    s.onerror = () => reject(new Error('Plaid did not load'))
    document.head.appendChild(s)
  })
}

const FAILED: Record<string, string> = {
  not_plus: 'Connecting a bank is part of Monelle Plus.',
  not_set_up: 'Bank connections aren’t set up yet. Uploading a statement works the same way.',
  not_ready: 'Your bank is still sending your payments. Try again in a minute.',
  already: 'That bank is already connected.',
  signed_out: 'Please sign in again.',
  failed: 'Something went wrong talking to your bank. Please try again.',
}

/** "Checking ••0000, Savings ••1111 and 12 more": a bank can share many accounts. */
const accountsLine = (names: string[]) =>
  !names.length ? 'Accounts' : names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`

const syncedAt = (iso: string | null) =>
  iso ? `Last checked ${new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'Not checked yet'

/**
 * "Connect your bank" (Monelle Plus). She signs in with her bank on Plaid's own screen;
 * Monelle never sees her bank password. New transactions wait in the review inbox like a
 * statement upload, through onRows.
 */
export function LiveBank({ onRows }: { onRows: (rows: ImportedRow[], connectionId: string) => void }) {
  const plus = usePlus()
  const toast = useToast()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const status = useQuery({ queryKey: ['live-bank'], queryFn: () => liveBankStatus(), staleTime: 60_000 })
  const provider = status.data?.providers[0]
  const connections = status.data?.connections ?? []
  const refresh = () => qc.invalidateQueries({ queryKey: ['live-bank'] })

  async function getNew(c: Pick<LiveConnection, 'id'>) {
    setBusy(c.id)
    try {
      const r = await fetchLiveBank({ data: { connectionId: c.id } })
      if (!r.ok) return toast.show(FAILED[r.reason] ?? FAILED.failed!)
      onRows(r.rows, c.id)
      void refresh()
    } catch {
      toast.show(FAILED.failed!)
    } finally {
      setBusy(null)
    }
  }

  async function connect() {
    if (!provider) return
    setBusy('connect')
    try {
      const start = await startLiveBank({ data: { provider: provider.id as 'plaid' } })
      if (!start.ok) {
        setBusy(null)
        return toast.show(FAILED[start.reason] ?? FAILED.failed!)
      }
      const Plaid = await loadPlaid()
      const handler = Plaid.create({
        token: start.linkToken,
        onSuccess: (publicToken) => {
          handler.destroy()
          void (async () => {
            try {
              const done = await finishLiveBank({ data: { provider: provider.id as 'plaid', publicToken } })
              if (!done.ok) return toast.show(FAILED[done.reason] ?? FAILED.failed!)
              toast.show('Your bank is connected.')
              await refresh()
              await getNew({ id: done.connectionId })
            } catch {
              toast.show(FAILED.failed!)
            } finally {
              setBusy(null)
            }
          })()
        },
        onExit: () => {
          handler.destroy()
          setBusy(null)
        },
      })
      handler.open()
    } catch {
      setBusy(null)
      toast.show('Couldn’t open the bank sign-in. Check your internet connection and try again.')
    }
  }

  async function disconnect(c: LiveConnection) {
    if (!window.confirm(`Disconnect ${c.institution}? Monelle stops getting new transactions from it. What’s already here stays.`)) return
    setBusy(c.id)
    try {
      const r = await disconnectLiveBank({ data: { connectionId: c.id } })
      toast.show(r.ok ? `${c.institution} is disconnected.` : FAILED.failed!)
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  if (!provider) {
    return (
      <Card data-testid="live-bank">
        <Row>
          <h2>Connect your bank</h2>
          <Pill tone="joint">Coming soon</Pill>
        </Row>
        <Muted className="mt-1.5">
          {plus.active
            ? 'Live connections are coming to Monelle Plus soon: your payments will arrive by themselves and wait here for you to check. Until then, uploading a statement works the same way.'
            : 'Coming soon with Monelle Plus: your payments arrive by themselves and wait here for you to check. Uploading a statement stays free.'}
        </Muted>
      </Card>
    )
  }

  return (
    <Card data-testid="live-bank">
      <Row>
        <h2>Connect your bank</h2>
        <PlusBadge />
      </Row>
      <Muted className="mt-1.5">
        Your payments come in by themselves and wait here for you to check, just like a statement. When you tap Connect your bank, a secure screen opens from Plaid, a company
        many banking apps use to link to banks. Sign in to your bank there. Monelle never sees your bank password and can’t move money.
      </Muted>

      {connections.map((c) => (
        <div key={c.id} data-testid="live-connection" className="mt-3 rounded-[18px] bg-warm px-4 py-3">
          <p className="font-semibold">{c.institution}</p>
          <p className="text-sm text-soft">{accountsLine(c.accountNames)}</p>
          <p className="text-sm text-soft">{syncedAt(c.lastSyncedAt)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {plus.active && (
              <button type="button" className={btn('solid', 'sm')} disabled={!!busy} onClick={() => void getNew(c)}>
                {busy === c.id ? 'Checking…' : 'Get new payments'}
              </button>
            )}
            <button type="button" className={btn('ghost', 'sm')} disabled={!!busy} onClick={() => void disconnect(c)}>
              Disconnect
            </button>
          </div>
        </div>
      ))}

      {plus.active ? (
        <button type="button" className={btn(connections.length ? 'ghost' : 'solid', 'md', 'mt-3 w-full')} disabled={!!busy} onClick={() => void connect()}>
          {busy === 'connect' ? 'Opening…' : connections.length ? 'Connect another bank' : 'Connect your bank'}
        </button>
      ) : (
        <Muted className="mt-2">
          Connecting a bank is part of Monelle Plus. Uploading a statement stays free.{' '}
          <Link to="/profile" hash="plus">
            About Monelle Plus
          </Link>
        </Muted>
      )}
    </Card>
  )
}
