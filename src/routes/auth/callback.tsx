import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { getServerSupabase } from '~/lib/supabase/supabase.server'

const Query = z.object({ code: z.string().min(1).max(2048), next: z.enum(['reset']).optional().catch(undefined) })

/** Finishes Google sign-in, email confirmation and password reset links: swaps the one-time code for a session cookie. */
export const Route = createFileRoute('/auth/callback')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url)
        const reset = url.searchParams.get('next') === 'reset'
        const parsed = Query.safeParse({ code: url.searchParams.get('code'), next: url.searchParams.get('next') ?? undefined })
        let to = reset ? '/forgot-password?error=link' : '/login?error=link'
        if (parsed.success) {
          const { error } = await getServerSupabase().auth.exchangeCodeForSession(parsed.data.code)
          if (!error) to = reset ? '/reset-password' : '/home'
        }
        return new Response(null, { status: 303, headers: { Location: to } })
      },
    },
  },
})
