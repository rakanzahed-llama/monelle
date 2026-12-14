import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { isConnection } from '~/lib/failures'
import { Card, btn } from './ui'

/** Asks again for whatever didn't load on this page. */
export function TryAgain({ className }: { className?: string }) {
  const qc = useQueryClient()
  return (
    <button type="button" className={btn('ghost', 'sm', className)} onClick={() => void qc.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' })}>
      Try again
    </button>
  )
}

/** "Loading…", then a word about the wait if it's slow. */
export function LoadingText({ children = 'Loading…', then = 'Still loading. Your connection may be slow.' }: { children?: string; then?: string }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6_000)
    return () => clearTimeout(t)
  }, [])
  return <span aria-live="polite">{slow ? then : children}</span>
}

/** Something on the page didn't load: what, and a button to try again. `unsure`: it's about who can see her information, so don't call it safe. */
export function LoadFailed({ what, unsure = false }: { what: string; unsure?: boolean }) {
  const qc = useQueryClient()
  const errors = qc.getQueryCache().findAll({ type: 'active', predicate: (q) => q.state.status === 'error' }).map((q) => q.state.error)
  // Only blame her connection when nothing answered.
  const ours = errors.find((e) => !isConnection(e))
  return (
    <div role="alert">
      <p>We couldn’t load {what}. {ours ? `The problem is on our side, not yours. ${unsure ? '' : 'Your information is safe. '}Wait a few minutes, then tap Try again.` : 'Check that you’re connected to the internet, then tap Try again.'}</p>
      <TryAgain className="mt-3" />
    </div>
  )
}

/** Shown in place of a page until her numbers are here. */
export function PageLoading({ error }: { error?: boolean }) {
  return (
    // Space on top, so the Exit button never covers it.
    <Card aria-busy={!error} className="mt-12 text-soft md:mt-0">
      {error ? <LoadFailed what="your numbers" /> : <LoadingText>Loading your numbers…</LoadingText>}
    </Card>
  )
}
