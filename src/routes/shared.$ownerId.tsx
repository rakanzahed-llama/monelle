import { useEffect, useState } from 'react'
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { LoadFailed, LoadingText } from '~/components/PageLoading'
import { SharedSections } from '~/components/shared/SharedSections'
import { Card, Disclaimer, Pill, Sheet, btn } from '~/components/ui'
import { getSessionUser } from '~/lib/auth.functions'
import { withTimeLimit } from '~/lib/time-limit'
import { todayIso } from '~/lib/dates'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { sectionLabel } from '~/lib/helpers'
import { fetchShared, listShares } from '~/lib/shared-data'
import { getBrowserSupabase } from '~/lib/supabase/client'

/** Read-only view of what one person shared with this helper. */
export const Route = createFileRoute('/shared/$ownerId')({
  beforeLoad: async () => {
    const viewer = await withTimeLimit(getSessionUser())
    if (!viewer) throw redirect({ to: '/login', search: { next: 'shared' }, replace: true })
    if (viewer.needsCode) throw redirect({ to: '/verify', search: { next: 'shared' }, replace: true })
    return { viewer }
  },
  head: () => ({ meta: [{ title: 'Shared with me · Monelle' }] }),
  component: SharedOwner,
})

function SharedOwner() {
  const { ownerId } = Route.useParams()
  const { viewer } = Route.useRouteContext()
  const navigate = useNavigate()
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const today = todayIso()
  const q = useQuery({
    queryKey: ['shared', viewer.id, ownerId, today],
    queryFn: async () => {
      const db = getBrowserSupabase()
      const share = (await listShares(db, viewer.id)).find((s) => s.ownerId === ownerId) ?? null
      if (!share) return null
      return { share, data: await fetchShared(db, share, today) }
    },
  })

  // Lets her see when her helper last looked.
  useEffect(() => {
    // Supabase queries only run once awaited (or .then is called), so it's awaited here.
    if (!q.data) return
    void (async () => {
      const seen = async () => (await getBrowserSupabase().rpc('helper_seen', { p_owner: ownerId })).error
      // One more try: the owner relies on this date to know who has been looking.
      const error = (await seen()) && (await seen())
      if (error) reportFailure('helpers', error)
    })()
  }, [q.data, ownerId])

  async function leave() {
    if (!q.data) return
    setBusy(true)
    setProblem('')
    const { error } = await getBrowserSupabase().from('helpers').delete().eq('id', q.data.share.id).eq('helper_user_id', viewer.id)
    setBusy(false)
    if (error) {
      reportFailure('helpers', error)
      return setProblem(`That didn’t work, so this is still shared with you. ${whatNow(error, 'Stop seeing this')}`)
    }
    void navigate({ to: '/shared' })
  }

  return (
    <main className="mx-auto w-full max-w-[880px] px-4 pt-16 pb-24">
      <Link to="/shared" className="text-sm font-semibold text-sage">
        ← Shared with me
      </Link>
      {q.isLoading ? (
        <p className="mt-6 text-soft">
          <LoadingText />
        </p>
      ) : q.isLoadingError ? (
        <Card className="mt-6 text-soft">
          <LoadFailed what="this" />
        </Card>
      ) : !q.data ? (
        <Card className="mt-6">
          <p className="text-soft">This isn’t shared with you any more.</p>
        </Card>
      ) : (
        <>
          <h1 className="mt-5">Shared by {q.data.share.ownerName}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-soft">
            <Pill tone="joint">Read-only</Pill>
            {q.data.share.sections.map(sectionLabel).join(' · ')}
          </div>
          <p className="mt-3 text-sm text-soft">You can look but not change anything. {q.data.share.ownerName} can stop sharing at any time. Please keep what you see private.</p>
          <div className="mt-6">
            <SharedSections share={q.data.share} data={q.data.data} today={today} />
          </div>
          <button type="button" className={btn('plain', 'sm', 'mt-6')} onClick={() => setLeaving(true)}>
            Stop seeing this
          </button>
          <Sheet open={leaving} onClose={() => setLeaving(false)} label="Stop seeing this">
            <h2>Stop seeing what {q.data.share.ownerName} shared?</h2>
            <p className="mt-2 text-soft">You’d need a new invite to see it again.</p>
            <p className="mt-2 text-[13px] text-amber" role="alert">
              {problem}
            </p>
            <div className="mt-5 flex justify-between gap-3">
              <button type="button" className={btn('plain')} onClick={() => setLeaving(false)}>
                Cancel
              </button>
              <button type="button" className={btn()} onClick={() => void leave()} disabled={busy}>
                Stop seeing this
              </button>
            </div>
          </Sheet>
        </>
      )}
      <Disclaimer />
    </main>
  )
}
