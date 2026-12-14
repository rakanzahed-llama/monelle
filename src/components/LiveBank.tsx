import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ImportedRow } from '~/lib/bank'
import { disconnectLiveBank, fetchLiveBank, finishLiveBank, liveBankStatus, startLiveBank, type LiveConnection } from '~/lib/bank-live.functions'
import { whatNow } from '~/lib/failures'
import { usePlus } from '~/lib/plus'
import { reportFailure } from '~/lib/report-failure'
import { LoadFailed } from './PageLoading'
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
    s.onload = () => (window.Plaid ? resolve(window.Plaid) : reject(new PlaidBlocked()))
    s.onerror = () => reject(new PlaidBlocked())
    document.head.appendChild(s)
  })
}

/** The bank's sign-in screen comes from Plaid. It didn't arrive: a bad connection, or something blocking it. */
class PlaidBlocked extends Error {}

const FAILED: Record<string, string> = {
  not_plus: 'Connecting a bank is part of Monelle Plus.',
  not_set_up: 'Bank connections aren’t set up yet. Uploading a statement works the same way.',
  not_ready: 'Your bank is still sending your payments. Try again in a minute.',
  already: 'That bank is already connected.',
  signed_out: 'Please sign in again.',
  failed: 'That didn’t work. The problem is between us and your bank, not you. Please try again in a few minutes.',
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
    } catch (e) {
      reportFailure('bank', e)
      toast.show(`We couldn’t get your new payments. ${whatNow(e, 'Get new payments')}`)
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
            } catch (e) {
              reportFailure('bank', e)
              void refresh() // it may have been connected before the answer was lost
              toast.show(`We don’t know yet if your bank was connected. ${whatNow(e, 'Connect your bank')}`)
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
    } catch (e) {
      setBusy(null)
      const blocked = e instanceof PlaidBlocked
      if (!blocked) reportFailure('bank', e)
      toast.show(`The bank sign-in didn’t open. ${blocked ? 'Check that you’re connected to the internet. If you use an ad blocker, turn it off for Monelle. Then tap Connect your bank again.' : whatNow(e, 'Connect your bank')}`)
    }
  }

  async function disconnect(c: LiveConnection) {
    if (!window.confirm(`Disconnect ${c.institution}? Monelle stops getting new transactions from it. What’s already here stays.`)) return
    setBusy(c.id)
    try {
      const r = await disconnectLiveBank({ data: { connectionId: c.id } })
      toast.show(r.ok ? `${c.institution} is disconnected.` : r.reason === 'signed_out' ? FAILED.signed_out! : `${c.institution} is still connected. ${whatNow(null, 'Disconnect')}`)
      await refresh()
    } catch (e) {
      reportFailure('bank', e)
      toast.show(`We don’t know yet if ${c.institution} was disconnected. ${whatNow(e, 'Disconnect')}`)
    } finally {
      setBusy(null)
    }
  }

  if (status.isLoadingError)
    return (
      <Card data-testid="live-bank">
        <h2>Connect your bank</h2>
        <div className="mt-1.5 text-soft">
          <LoadFailed what="your connected banks" />
        </div>
      </Card>
    )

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
