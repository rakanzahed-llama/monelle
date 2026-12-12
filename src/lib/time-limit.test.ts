import { describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { TOO_LONG, noAnswer, patientFetch, retryOnce, tookTooLong, withTimeLimit } from './time-limit'

const READ = 'https://db.example.com/rest/v1/debts?select=*'
/** Never answers, but stops when told to, like a real request. */
const stuck = (init?: RequestInit) =>
  new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
const ok = () => Promise.resolve(new Response('[{"id":1}]', { status: 200, headers: { 'content-type': 'application/json' } }))

describe('patientFetch', () => {
  it('asks once more when the first try gets stuck', async () => {
    const base = vi.fn<typeof fetch>().mockImplementationOnce((_u, i) => stuck(i)).mockImplementationOnce(ok)
    const res = await patientFetch(base, 20)(READ)
    expect(await res.json()).toEqual([{ id: 1 }])
    expect(base).toHaveBeenCalledTimes(2)
  })

  it('gives up after two stuck tries, and Supabase does not add tries of its own', async () => {
    const base = vi.fn<typeof fetch>().mockImplementation((_u, i) => stuck(i))
    const db = createClient('https://db.example.com', 'key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: patientFetch(base, 20) } })
    const { error } = await db.from('debts').select('*')
    expect(tookTooLong(error)).toBe(true)
    expect(base).toHaveBeenCalledTimes(2)
  })

  it('also notices an answer that starts and then stops', async () => {
    const half = (init?: RequestInit) =>
      Promise.resolve(new Response(new ReadableStream({ start: (c) => { c.enqueue(new Uint8Array([91])); init?.signal?.addEventListener('abort', () => c.error(new Error('cut off'))) } })))
    const base = vi.fn<typeof fetch>().mockImplementationOnce((_u, i) => half(i)).mockImplementationOnce(ok)
    expect((await patientFetch(base, 20)(READ)).status).toBe(200)
    expect(base).toHaveBeenCalledTimes(2)
  })

  it('tries signing in twice, and says no answer came', async () => {
    const base = vi.fn<typeof fetch>().mockImplementation((_u, i) => stuck(i))
    const db = createClient('https://db.example.com', 'key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: patientFetch(base, 20, 20) } })
    const { error } = await db.auth.signInWithPassword({ email: 'a@example.com', password: 'long-password' })
    expect(noAnswer(error)).toBe(true)
    expect(base).toHaveBeenCalledTimes(2)
  })

  it('sends a sign-up only once', async () => {
    const base = vi.fn<typeof fetch>().mockImplementation((_u, i) => stuck(i))
    await expect(patientFetch(base, 20, 20)('https://db.example.com/auth/v1/signup', { method: 'POST' })).rejects.toThrow(TOO_LONG)
    expect(base).toHaveBeenCalledTimes(1)
  })

  it('does not call a wrong password a bad connection', async () => {
    const base = vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(Response.json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, { status: 400 })))
    const db = createClient('https://db.example.com', 'key', { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: patientFetch(base) } })
    const { error } = await db.auth.signInWithPassword({ email: 'a@example.com', password: 'long-password' })
    expect(error?.code).toBe('invalid_credentials')
    expect(noAnswer(error)).toBe(false)
  })

  it('never stops or repeats a save or a renewed sign-in', async () => {
    for (const [url, method] of [[READ, 'POST'], [READ, 'PATCH'], [READ, 'DELETE'], ['https://db.example.com/auth/v1/token?grant_type=refresh_token', 'POST']] as const) {
      const base = vi.fn<typeof fetch>().mockImplementation(() => new Promise((r) => setTimeout(() => r(new Response(null, { status: 204 })), 60)))
      expect((await patientFetch(base, 10, 10)(url, { method })).status).toBe(204)
      expect(base).toHaveBeenCalledTimes(1)
    }
  })

  it('passes other failures and cancellations straight on', async () => {
    const down = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(patientFetch(down, 20)(READ)).rejects.toThrow('Failed to fetch')
    expect(down).toHaveBeenCalledTimes(1)
    const c = new AbortController()
    const waiting = patientFetch((_u, i) => stuck(i), 1000)(READ, { signal: c.signal })
    c.abort()
    await expect(waiting).rejects.toThrow('Aborted')
  })
})

describe('withTimeLimit and retryOnce', () => {
  it('gives up on anything that never finishes', async () => {
    await expect(withTimeLimit(new Promise(() => undefined), 10)).rejects.toThrow(TOO_LONG)
    await expect(withTimeLimit(Promise.resolve(5), 10)).resolves.toBe(5)
  })
  it('tries again once after a quick failure, never after a long wait', () => {
    expect(retryOnce(0, new Error('500'))).toBe(true)
    expect(retryOnce(1, new Error('500'))).toBe(false)
    expect(retryOnce(0, new Error(`AbortError: ${TOO_LONG}`))).toBe(false)
  })
})
