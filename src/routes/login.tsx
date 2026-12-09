import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthForm, AuthShell } from '~/components/AuthForm'
import { getSessionUser } from '~/lib/auth.functions'
import { Next, nextPath } from '~/lib/next'

export const Route = createFileRoute('/login')({
  validateSearch: Next,
  beforeLoad: async ({ search }) => {
    if (await getSessionUser()) throw redirect({ to: nextPath(search.next) })
  },
  head: () => ({ meta: [{ title: 'Sign in · Monelle' }] }),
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
