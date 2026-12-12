import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { LoadFailed, LoadingText } from '~/components/PageLoading'
import { AuthShell } from '~/components/AuthForm'
import { btn } from '~/components/ui'
import { getSessionUser } from '~/lib/auth.functions'
import { withTimeLimit } from '~/lib/time-limit'
import { sectionLabel } from '~/lib/helpers'
import { listShares } from '~/lib/shared-data'
import { getBrowserSupabase } from '~/lib/supabase/client'

/** Everyone who has shared parts of their Monelle with this helper. */
export const Route = createFileRoute('/shared/')({
  beforeLoad: async () => {
    const viewer = await withTimeLimit(getSessionUser())
    if (!viewer) throw redirect({ to: '/login', search: { next: 'shared' }, replace: true })
    if (viewer.needsCode) throw redirect({ to: '/verify', search: { next: 'shared' }, replace: true })
    return { viewer }
  },
  head: () => ({ meta: [{ title: 'Shared with me · Monelle' }] }),
  component: SharedList,
})

function SharedList() {
  const { viewer } = Route.useRouteContext()
  const shares = useQuery({ queryKey: ['shares', viewer.id], queryFn: () => listShares(getBrowserSupabase(), viewer.id) })
  return (
    <AuthShell title="Shared with me" sub="People who chose to let you see parts of their Monelle. You can look, but not change anything.">
      {shares.isLoading ? (
        <p className="text-soft">
          <LoadingText />
        </p>
      ) : shares.isLoadingError ? (
        <div className="text-soft">
          <LoadFailed what="what’s shared with you" />
        </div>
      ) : shares.data?.length ? (
        <ul className="m-0 list-none p-0">
          {shares.data.map((s) => (
            <li key={s.id} className="border-t border-line first:border-t-0">
              <Link to="/shared/$ownerId" params={{ ownerId: s.ownerId }} className="block py-3 text-ink no-underline">
                <span className="block font-semibold">{s.ownerName}</span>
                <span className="block text-sm text-soft">{s.sections.map(sectionLabel).join(', ')}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-soft">Nothing is shared with you right now.</p>
      )}
      {viewer.onboarded && (
        <Link to="/home" className={btn('ghost', 'sm', 'mt-4')}>
          My own Monelle
        </Link>
      )}
    </AuthShell>
  )
}
