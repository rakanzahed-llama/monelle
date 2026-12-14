import { afterEach, describe, expect, it, vi } from 'vitest'
import { turnOffReminders } from './push-client'
import type { Supabase } from './supabase/client'

vi.mock('./report-failure', () => ({ reportFailure: vi.fn() }))
const device = (unsubscribe: () => Promise<boolean>) =>
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'https://push.example/1', unsubscribe }) } }) } })
const db = (error: unknown) => ({ from: () => ({ delete: () => ({ eq: async () => ({ error }) }) }) }) as unknown as Supabase
const broken = { code: '57014' }

afterEach(() => vi.unstubAllGlobals())

describe('turning off reminders', () => {
  it('is off when either half worked', async () => {
    device(async () => true)
    expect(await turnOffReminders(db(null))).toBeNull()
    expect(await turnOffReminders(db(broken))).toBeNull()
    device(() => Promise.reject(new Error('no')))
    expect(await turnOffReminders(db(null))).toBeNull()
  })
  it('never says off when neither did', async () => {
    device(async () => false)
    expect(await turnOffReminders(db(broken))).toEqual({ error: broken })
    device(() => Promise.reject(new Error('no')))
    expect(await turnOffReminders(db(broken))).toEqual({ error: broken })
  })
})
