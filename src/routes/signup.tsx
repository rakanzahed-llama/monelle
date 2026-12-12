import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthForm, AuthShell } from '~/components/AuthForm'
import { getSessionUser } from '~/lib/auth.functions'
import { withTimeLimit } from '~/lib/time-limit'
import { Next, nextPath } from '~/lib/next'
import { shareMeta } from '~/lib/share-meta'

export const Route = createFileRoute('/signup')({
  validateSearch: Next,
  beforeLoad: async ({ search }) => {
    if (await withTimeLimit(getSessionUser())) throw redirect({ to: nextPath(search.next) })
  },
  head: () => ({ meta: shareMeta('Create account · Monelle', '/signup') }),
  component: Signup,
})

function Signup() {
  const { next } = Route.useSearch()
  return (
    <AuthShell title="Create your account" sub={next === 'helper' ? 'Create an account to see what was shared with you. Your account is private to you.' : 'It’s free and private: only you can see what you add. Next, a few short questions to set up your plan. It takes about 5 minutes.'}>
      <AuthForm mode="signup" next={next} />
    </AuthShell>
  )
}
