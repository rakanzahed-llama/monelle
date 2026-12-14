import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const log = vi.hoisted(() => ({ broken: false, rows: [] as string[] }))
vi.mock('./supabase/service.server', () => {
  const none = { data: [], error: null }
  // Any chain of filters, ending in no rows.
  const list: Record<string, unknown> = {}
  for (const k of ['select', 'gte', 'neq', 'or', 'order']) list[k] = () => list
  list.range = async () => none
  return {
    getServiceSupabase: () => ({
      from: () => ({
        ...list,
        insert: (r: { message: string }) => ({
          select: () => ({
            single: async () => {
              if (log.broken) return { data: null, error: { code: '53100', message: 'secret detail' } }
              log.rows.push(r.message)
              return { data: { id: '1' }, error: null }
            },
          }),
        }),
        delete: () => ({ eq: async () => (log.rows.pop(), { error: null }) }),
      }),
    }),
  }
})
import { runDailyAlert } from './ops-alert.server'

const fetched = vi.fn()
beforeEach(() => {
  log.broken = false
  fetched.mockReset().mockResolvedValue(new Response('{}'))
  vi.stubGlobal('fetch', fetched)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  for (const k of ['SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY']) vi.stubEnv(k, `re_${'x'.repeat(30)}`)
  vi.stubEnv('ALERT_EMAIL_TO', 'me@example.com')
  vi.stubEnv('ALERT_EMAIL_FROM', 'alerts@example.com')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('a quiet day: no email, and the check leaves nothing in the log', async () => {
  expect(await runDailyAlert()).toEqual({ sent: false, configured: true, errors: 0 })
  expect(log.rows).toEqual([])
  expect(fetched).not.toHaveBeenCalled()
})

it('emails when the log itself is broken, since nothing else would', async () => {
  log.broken = true
  expect(await runDailyAlert()).toMatchObject({ sent: true })
  const body = String(fetched.mock.calls[0]![1].body)
  expect(body).toContain('you won’t hear about other problems')
  expect(body).toContain('53100')
  expect(body).not.toContain('secret detail')
})
