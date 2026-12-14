import { describe, expect, it } from 'vitest'
import { errorCode, failureError, isConnection, readFailure, whatNow } from './failures'
import { TOO_LONG } from './time-limit'

/** A database refusal whose message repeats what she typed. */
const refused = Object.assign(new Error('invalid input syntax for type numeric: "Ana owes 450"'), { code: '22P02' })

describe('whose side a failure is on', () => {
  it('her connection, when nothing answered', () => {
    const none = [new TypeError('Failed to fetch'), new TypeError('Load failed'), new TypeError('NetworkError when attempting to fetch resource.'), { message: 'TypeError: Failed to fetch', code: '' }, new Error(TOO_LONG), { name: 'AuthRetryableFetchError', status: 0 }, new TypeError('Importing a module script failed.')]
    for (const e of none) expect(isConnection(e), String((e as Error).message)).toBe(true)
    expect(whatNow(none[0], 'Save')).toBe('Check that you’re connected to the internet, then tap Save again.')
  })

  it('ours, when something answered and refused', () => {
    for (const e of [refused, { code: '57014', message: 'request timed out' }, { code: 'PGRST003', message: 'Timed out' }, { status: 500 }, { name: 'AuthRetryableFetchError', status: 500 }, new TypeError('x is undefined'), null]) expect(isConnection(e)).toBe(false)
    expect(whatNow(refused)).toBe('The problem is on our side, not yours. Please try again in a few minutes.')
  })
})

describe('what goes in the log', () => {
  it('what failed, a code and where in our code, never the message', () => {
    const e = failureError('save', refused)
    expect(e.message).toBe('Failed: save (22P02)')
    expect(e.stack).toContain('failures.test.ts')
    expect(`${e.message}${e.stack}`).not.toContain('Ana')
  })

  it('a code only when it looks like one', () => {
    expect(errorCode({ status: 503 })).toBe('503')
    expect(errorCode({ code: 'Ana owes 450', name: 'PostgrestError' })).toBe('PostgrestError')
    expect(errorCode(undefined)).toBe('unknown')
  })

  it('can be read back, and nothing else can', () => {
    expect(readFailure(String(failureError('two-step', refused)))).toEqual({ what: 'two-step', connection: false })
    expect(readFailure(String(failureError('load', new TypeError('Load failed'))))).toEqual({ what: 'load', connection: true })
    expect(readFailure('Error: Failed: anything (x)')).toBeNull()
    expect(readFailure('TypeError: x is undefined')).toBeNull()
  })
})
