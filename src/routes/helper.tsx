import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { AuthShell } from '~/components/AuthForm'
import { TwoStep } from '~/components/profile/TwoStep'
import { btn } from '~/components/ui'
import { getSessionUser } from '~/lib/auth.functions'
import { withTimeLimit } from '~/lib/time-limit'
import { INVITE_TOKEN_KEY, tokenFromHash } from '~/lib/helpers'
import { LoadFailed } from '~/components/PageLoading'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'

/**
 * Where an invite link lands. The helper signs in (or creates an account), turns on
 * two-step sign-in if they haven't, then accepts. The token comes after "#" in the
 * link, so it never reaches the server until the helper accepts.
 */
export const Route = createFileRoute('/helper')({
  beforeLoad: async () => ({ viewer: await withTimeLimit(getSessionUser()) }),
  head: () => ({ meta: [{ title: 'You’ve been invited · Monelle' }] }),
  component: HelperInvite,
})

const Accepted = z.union([z.object({ ok: z.literal(true), owner_id: z.string(), owner_name: z.string() }), z.object({ ok: z.literal(false), reason: z.string() })])
const REASON: Record<string, string> = {
  invalid: 'This invite link doesn’t work. It may have been used already, or removed. Ask the person who sent it for a new one.',
  expired: 'This invite link has expired. Ask the person who sent it for a new one.',
  own: 'This is your own invite link. Send it to the person you want to share with.',
  already: 'You can already see what this person shared.',
  needs_two_step: 'Please turn on two-step sign-in first.',
}

function readToken(): string | null {
  try {
    return sessionStorage.getItem(INVITE_TOKEN_KEY)
  } catch {
    return null
  }
}

function HelperInvite() {
  const { viewer } = Route.useRouteContext()
  const navigate = useNavigate()
  const [token, setToken] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Keep the token for this tab only, and take it out of the address bar and history.
  useEffect(() => {
    const fromLink = tokenFromHash(window.location.hash)
    if (fromLink) {
      try {
        sessionStorage.setItem(INVITE_TOKEN_KEY, fromLink)
      } catch {
        /* storage blocked: the token still works for this visit */
      }
      history.replaceState(null, '', '/helper')
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the token lives outside React (address bar, session storage)
    setToken(fromLink ?? readToken())
  }, [])

  const level = useQuery({
    queryKey: ['helper-aal', viewer?.id],
    enabled: !!viewer,
    queryFn: async () => {
      const { data, error } = await getBrowserSupabase().auth.mfa.getAuthenticatorAssuranceLevel()
      if (error) throw error
      return data
    },
  })

  async function accept() {
    if (!token) return
    setBusy(true)
    setError('')
    const { data, error: err } = await getBrowserSupabase().rpc('accept_helper_invite', { p_token: token })
    setBusy(false)
    const r = Accepted.safeParse(data)
    if (err || !r.success) {
      const why = err ?? r.error
      reportFailure('helpers', why)
      return setError(`That didn’t work. ${whatNow(why)}`)
    }
    if (!r.data.ok) {
      if (r.data.reason === 'already') void navigate({ to: '/shared' })
      return setError(REASON[r.data.reason] ?? REASON.invalid!)
    }
    try {
      sessionStorage.removeItem(INVITE_TOKEN_KEY)
    } catch {
      /* nothing to clear */
    }
    void navigate({ to: '/shared/$ownerId', params: { ownerId: r.data.owner_id } })
  }

  const intro = 'Someone you know has invited you to see parts of their Monelle, read-only. Monelle is a private money app; they chose exactly what you can see.'

  if (!token)
    return (
      <AuthShell title="Invite link" sub="This page needs the full invite link.">
        <p className="text-sm text-soft">Please open the link you were sent again, exactly as it was. If you’ve already accepted, see what’s shared with you below.</p>
        <Link to="/shared" className={btn('ghost', 'sm', 'mt-3')}>
          Shared with me
        </Link>
      </AuthShell>
    )

  if (!viewer)
    return (
      <AuthShell title="You’ve been invited" sub={intro}>
        <p className="text-sm">To see it, sign in or create a free account. You’ll also set up two-step sign-in, to keep what they share safe.</p>
        <div className="mt-4 grid gap-2">
          <Link to="/signup" search={{ next: 'helper' }} className={btn('solid', 'md', 'w-full')}>
            Create an account
          </Link>
          <Link to="/login" search={{ next: 'helper' }} className={btn('ghost', 'md', 'w-full')}>
            I have an account
          </Link>
        </div>
      </AuthShell>
    )

  if (viewer.needsCode)
    return (
      <AuthShell title="Enter your code first" sub="Your account has two-step sign-in. Enter your code, then come back to accept.">
        <Link to="/verify" search={{ next: 'helper' }} className={btn('solid', 'md', 'w-full')}>
          Enter your code
        </Link>
      </AuthShell>
    )

  const aal2 = level.data?.currentLevel === 'aal2'
  return (
    <AuthShell title="You’ve been invited" sub={intro}>
      {level.isLoadingError ? (
        <div className="text-sm text-soft">
          <LoadFailed what="your two-step sign-in" />
        </div>
      ) : !level.isSuccess ? (
        <p className="text-sm text-soft">One moment…</p>
      ) : aal2 ? (
        <>
          <p className="text-sm">You’ll be able to look, never change anything. They can stop sharing at any time.</p>
          {error && (
            <p role="alert" className="mt-3 rounded-[12px] bg-rose-bg px-3.5 py-2.5 text-sm text-rose">
              {error}
            </p>
          )}
          <button type="button" className={btn('solid', 'md', 'mt-4 w-full')} onClick={() => void accept()} disabled={busy}>
            {busy ? 'One moment…' : 'Accept and view'}
          </button>
        </>
      ) : (
        <>
          <p className="mb-3 text-sm">First, turn on two-step sign-in. It protects what they share with you, even if someone learns your password.</p>
          <TwoStep userId={viewer.id} onDone={() => void level.refetch()} />
        </>
      )}
    </AuthShell>
  )
}
