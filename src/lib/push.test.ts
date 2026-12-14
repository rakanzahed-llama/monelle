import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ devices: [{ id: 'd1', user_id: 'u1', endpoint: 'https://web.push.apple.com/x', p256dh: 'k', auth: 'a', last_sent_on: null }], updated: 0 }))
const send = vi.hoisted(() => vi.fn())
vi.mock('web-push', () => ({ sendNotification: send }))
vi.mock('./supabase/service.server', () => ({
  getServiceSupabase: () => ({
    from: () => ({
      delete: () => ({ lt: async () => ({ error: null }) }),
      select: () => ({ or: () => ({ order: () => ({ range: async () => ({ data: db.devices, error: null }) }) }) }),
      update: () => ({ eq: () => ({ eq: async () => (db.updated++, { error: null }) }) }),
    }),
  }),
}))
vi.mock('./household-data', () => ({ fetchHousehold: async () => ({ profile: { discreet_mode: false } }) }))
vi.mock('./reminders', () => ({ pickReminder: () => 'checkin', prefsFrom: () => ({}) }))

import { REMINDER_TOPIC, pushReason } from './push.server'
import { runDailyReminders } from './reminders.server'
import { releaseName } from './server-env.server'

beforeEach(() => {
  send.mockReset().mockResolvedValue({ statusCode: 201 })
  db.updated = 0
  vi.stubEnv('VERCEL', '')
  vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'x'.repeat(30))
  vi.stubEnv('VAPID_PRIVATE_KEY', 'x'.repeat(30))
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'x'.repeat(30))
  vi.stubEnv('VAPID_SUBJECT', 'https://example.com')
})
afterEach(() => vi.unstubAllEnvs())

describe('sending reminders', () => {
  it('uses a topic Apple accepts', () => {
    expect(REMINDER_TOPIC).toMatch(/^[A-Za-z0-9_-]{1,32}$/)
    // Read as base64, a length of 1 more than a multiple of 4 can't be decoded: 13 letters was refused.
    expect(REMINDER_TOPIC.length % 4).not.toBe(1)
  })

  it('never sends from a computer, only from the live site', async () => {
    expect(await runDailyReminders('2026-12-12')).toMatchObject({ sent: 0, skipped: 1, failed: 0 })
    expect(send).not.toHaveBeenCalled()
    expect(db.updated).toBe(0)

    vi.stubEnv('VERCEL', '1')
    expect(await runDailyReminders('2026-12-12')).toMatchObject({ sent: 1, skipped: 0, failed: 0 })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]![2]).toMatchObject({ topic: REMINDER_TOPIC })
    expect(db.updated).toBe(1)
  })

  it('logs only a one-word reason from the push service', () => {
    expect(pushReason('{"reason":"BadWebPushTopic"}')).toBe(' (BadWebPushTopic)')
    expect(pushReason('{"reason":"token abc123 for someone"}')).toBe('')
    expect(pushReason('<html>')).toBe('')
    expect(pushReason(undefined)).toBe('')
  })

  it('marks errors from a computer, so the alert email can leave them out', () => {
    expect(releaseName()).toBe('local')
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abcdef1234567890')
    expect(releaseName()).toBe('abcdef123456')
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '')
    vi.stubEnv('VERCEL', '1')
    expect(releaseName()).toBe('hosted')
  })
})
