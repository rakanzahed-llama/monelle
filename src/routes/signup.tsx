import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { AuthForm, AuthShell } from '~/components/AuthForm'
import { getSessionUser } from '~/lib/auth.functions'
import { INVITE_TOKEN } from '~/lib/early-access'
import { checkSignup } from '~/lib/early-access.functions'
import { withTimeLimit } from '~/lib/time-limit'
import { Next, nextPath } from '~/lib/next'
import { shareMeta } from '~/lib/share-meta'

export const Route = createFileRoute('/signup')({
  validateSearch: Next.extend({ invite: z.string().regex(INVITE_TOKEN).optional().catch(undefined) }),
  beforeLoad: async ({ search }) => {
    const [user, signup] = await withTimeLimit(Promise.all([getSessionUser(), checkSignup({ data: { invite: search.invite } })]))
    if (user) throw redirect({ to: nextPath(search.next) })
    // Only invited people for now: everyone else can join the list.
    if (!signup.open && !signup.email) throw redirect({ to: '/early-access', search: search.invite ? { old: true } : {} })
    return { invitedEmail: signup.email }
  },
  head: () => ({ meta: shareMeta('Create account · Monelle', '/signup') }),
  component: Signup,
})

function Signup() {
  const { next } = Route.useSearch()
  const { invitedEmail } = Route.useRouteContext()
  return (
    <AuthShell title="Create your account" sub={next === 'helper' ? 'Create an account to see what was shared with you. Your account is private to you.' : 'It’s free and private: only you can see what you add. Next, a few short questions to set up your plan. It takes about 5 minutes.'}>
      <AuthForm mode="signup" next={next} invitedEmail={invitedEmail} />
    </AuthShell>
  )
}
