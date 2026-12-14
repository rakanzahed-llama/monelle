import { describe, expect, it } from 'vitest'
import { codeRefused, withoutCode } from './link-problem'

const q = (s: string) => withoutCode(new URLSearchParams(s))

describe('why a sign-in link didn’t work', () => {
  it('too old or already used', () => {
    expect(q('error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toBe('expired')
    expect(q('')).toBe('expired')
  })
  it('she said no on Google’s screen', () => expect(q('error=access_denied')).toBe('cancelled'))
  it('our side', () => {
    expect(q('error=server_error&error_code=unexpected_failure')).toBe('ours')
    expect(codeRefused({ status: 500 })).toBe('ours')
    expect(codeRefused({ name: 'AuthRetryableFetchError', status: 0 })).toBe('ours')
  })
  it('opened on a different phone or computer', () => expect(codeRefused({ name: 'AuthPKCECodeVerifierMissingError', status: 400 })).toBe('opened'))
})
