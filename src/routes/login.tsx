import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthForm, AuthShell } from '~/components/AuthForm'
import { getSessionUser } from '~/lib/auth.functions'
import { withTimeLimit } from '~/lib/time-limit'
import { Next, nextPath } from '~/lib/next'
import { shareMeta } from '~/lib/share-meta'

export const Route = createFileRoute('/login')({
  validateSearch: Next,
  beforeLoad: async ({ search }) => {
    if (await withTimeLimit(getSessionUser())) throw redirect({ to: nextPath(search.next) })
  },
  head: () => ({ meta: shareMeta('Sign in · Monelle', '/login') }),
  component: Login,
})

function Login() {
  const { next } = Route.useSearch()
  return (
    <AuthShell title="Welcome back" sub={next ? 'Sign in to see what was shared with you.' : 'Use the email and password you chose when you made your account.'}>
      <AuthForm mode="login" next={next} />
    </AuthShell>
  )
}
