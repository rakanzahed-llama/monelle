import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { AuthForm, AuthShell } from '~/components/AuthForm'
import { getSessionUser } from '~/lib/auth.functions'
import { LINK_MESSAGE, LINK_PROBLEMS } from '~/lib/link-problem'
import { withTimeLimit } from '~/lib/time-limit'
import { Next, nextPath } from '~/lib/next'
import { shareMeta } from '~/lib/share-meta'

export const Route = createFileRoute('/login')({
  validateSearch: Next.extend({ error: z.enum(LINK_PROBLEMS).optional().catch(undefined) }),
  beforeLoad: async ({ search }) => {
    if (await withTimeLimit(getSessionUser())) throw redirect({ to: nextPath(search.next) })
  },
  head: () => ({ meta: shareMeta('Sign in · Monelle', '/login') }),
  component: Login,
})

function Login() {
  const { next, error } = Route.useSearch()
  return (
    <AuthShell title="Welcome back" sub={next ? 'Sign in to see what was shared with you.' : 'Use the email and password you chose when you made your account.'}>
      {error && (
        <p role="alert" className="mb-4 rounded-[18px] bg-peach px-4 py-3 text-amber">
          {LINK_MESSAGE[error]}
        </p>
      )}
      <AuthForm mode="login" next={next} />
    </AuthShell>
  )
}
