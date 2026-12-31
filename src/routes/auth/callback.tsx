import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { refusedNewUser } from '~/lib/early-access'
import { signupIsOpen } from '~/lib/early-access.server'
import { logServerError } from '~/lib/errors.server'
import { errorCode } from '~/lib/failures'
import { codeRefused, withoutCode, type LinkProblem } from '~/lib/link-problem'
import { getServerSupabase } from '~/lib/supabase/supabase.server'

const Query = z.object({ code: z.string().min(1).max(2048), next: z.enum(['reset']).optional().catch(undefined) })

/** Swaps the one-time code for a session cookie. Returns why it couldn't, or null. */
async function signIn(url: URL): Promise<LinkProblem | null> {
  const parsed = Query.safeParse({ code: url.searchParams.get('code'), next: url.searchParams.get('next') ?? undefined })
  let problem: LinkProblem
  let code = 'no code'
  if (!parsed.success) problem = withoutCode(url.searchParams, !refusedNewUser(url.searchParams) || (await signupIsOpen().catch(() => true)))
  else {
    try {
      const { error } = await getServerSupabase().auth.exchangeCodeForSession(parsed.data.code)
      if (!error) return null
      problem = codeRefused(error)
      code = errorCode(error)
    } catch (e) {
      problem = 'ours'
      code = errorCode(e)
    }
  }
  if (problem === 'ours') await logServerError('sign-in', new Error(`Link or Google sign-in failed (${code})`))
  return problem
}

/** Finishes Google sign-in, email confirmation and password reset links. If it can't, the next page says why. */
export const Route = createFileRoute('/auth/callback')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const reset = url.searchParams.get('next') === 'reset'
        const problem = await signIn(url)
        const to = problem ? (reset ? `/forgot-password?error=${problem === 'ours' ? 'ours' : 'link'}` : `/login?error=${problem}`) : reset ? '/reset-password' : '/home'
        return new Response(null, { status: 303, headers: { Location: to } })
      },
    },
  },
})
