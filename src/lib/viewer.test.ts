import { describe, expect, it, vi } from 'vitest'
import type { SessionUser } from './auth.functions'
import { viewerMemory } from './viewer'

const her: SessionUser = { id: 'a', email: null, onboarded: true, demo: false, needsCode: false }
const settle = () => new Promise((r) => setTimeout(r, 0))
const SIGNED_IN = 'x=1; sb-abc-auth-token=1'

describe('who is signed in, remembered between pages', () => {
  it('waits for the server the first time, then answers without waiting and checks behind the page', async () => {
    const ask = vi.fn(async (): Promise<SessionUser | null> => her)
    const v = viewerMemory(ask, () => SIGNED_IN)
    const changed = vi.fn()
    expect(await v.get(changed)).toBe(her)
    ask.mockReturnValueOnce(new Promise(() => undefined)) // never answers
    expect(await v.get(changed)).toBe(her)
    expect(ask).toHaveBeenCalledTimes(2)
    // One check at a time.
    expect(await v.get(changed)).toBe(her)
    expect(ask).toHaveBeenCalledTimes(2)
    expect(changed).not.toHaveBeenCalled()
  })

  it.each([
    ['signed out', null],
    ['someone else', { ...her, id: 'b' }],
    ['needs her code', { ...her, needsCode: true }],
  ])('%s: forgets her and asks again', async (_name, answer) => {
    const ask = vi.fn(async (): Promise<SessionUser | null> => answer)
    const v = viewerMemory(ask, () => SIGNED_IN)
    v.remember(her)
    const changed = vi.fn()
    await v.get(changed)
    await settle()
    expect(changed).toHaveBeenCalledTimes(1)
    // Next time it waits for the real answer.
    expect(await v.get(changed)).toBe(answer)
  })

  it('never goes by memory once the sign-in cookie is gone', async () => {
    let cookies = SIGNED_IN
    const v = viewerMemory(async () => null, () => cookies)
    v.remember(her)
    cookies = 'x=1'
    expect(await v.get(() => undefined)).toBeNull()
  })

  it('no answer is not signed out', async () => {
    const v = viewerMemory(() => Promise.reject(new Error('offline')), () => SIGNED_IN)
    v.remember(her)
    const changed = vi.fn()
    expect(await v.get(changed)).toBe(her)
    await settle()
    expect(changed).not.toHaveBeenCalled()
    expect(await v.get(changed)).toBe(her)
  })

  it('does not remember someone who still has a step to finish', async () => {
    const ask = vi.fn(async () => ({ ...her, onboarded: false }))
    const v = viewerMemory(ask, () => SIGNED_IN)
    await v.get(() => undefined)
    await v.get(() => undefined)
    expect(ask).toHaveBeenCalledTimes(2)
  })
})
