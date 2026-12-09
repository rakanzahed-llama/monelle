import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthForm, AuthShell } from '~/components/AuthForm'
import { getSessionUser } from '~/lib/auth.functions'
import { Next, nextPath } from '~/lib/next'

export const Route = createFileRoute('/signup')({
  validateSearch: Next,
  beforeLoad: async ({ search }) => {
    if (await getSessionUser()) throw redirect({ to: nextPath(search.next) })
  },
  head: () => ({ meta: [{ title: 'Create account · Monelle' }] }),
  component: Signup,
})

function Signup() {
  const { next } = Route.useSearch()
  return (
    <AuthShell title="Create your account" sub={next === 'helper' ? 'Create an account to see what was shared with you. Your account is private to you.' : 'It’s private. Only you can see what you add.'}>
      <AuthForm mode="signup" next={next} />
    </AuthShell>
  )
}
