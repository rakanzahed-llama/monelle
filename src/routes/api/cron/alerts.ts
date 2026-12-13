import { createFileRoute } from '@tanstack/react-router'
import { cronAuthorised } from '~/lib/cron-auth.server'
import { logServerError } from '~/lib/errors.server'
import { runDailyAlert } from '~/lib/ops-alert.server'
import { serverEnv } from '~/lib/server-env.server'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

/**
 * Daily at 06:00 UTC (vite.config.ts): emails whoever runs Monelle, only if something
 * needs them: a real failure, a problem that keeps happening, or high AI cost. Counts only. Needs CRON_SECRET.
 */
export const Route = createFileRoute('/api/cron/alerts')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const env = serverEnv()
        if (!env.CRON_SECRET) return json(503, { error: 'CRON_SECRET is not set' })
        if (!cronAuthorised(request.headers.get('authorization'), env.CRON_SECRET)) return json(401, { error: 'Unauthorized' })
        try {
          return json(200, await runDailyAlert())
        } catch (e) {
          await logServerError('/api/cron/alerts', e)
          return json(500, { error: 'Alert failed' })
        }
      },
    },
  },
})
