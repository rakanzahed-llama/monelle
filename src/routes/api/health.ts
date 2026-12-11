import { createFileRoute } from '@tanstack/react-router'
import { getServiceSupabase } from '~/lib/supabase/service.server'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

/**
 * For an uptime monitor (docs/DEPLOY.md): 200 when the app is running and can reach the
 * database, 503 when it can't. Says nothing else: no counts, versions or error details.
 */
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: async () => {
        try {
          // The cheapest possible query: no rows are read or returned.
          const { error } = await getServiceSupabase().from('error_reports').select('id', { head: true }).limit(0)
          return error ? json(503, { ok: false }) : json(200, { ok: true })
        } catch {
          return json(503, { ok: false })
        }
      },
    },
  },
})
