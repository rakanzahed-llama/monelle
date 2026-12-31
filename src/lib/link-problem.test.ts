import { describe, expect, it } from 'vitest'
import { codeRefused, withoutCode } from './link-problem'

const q = (s: string) => withoutCode(new URLSearchParams(s))

describe('why a sign-in link didn’t work', () => {
  it('too old or already used', () => {
    expect(q('error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toBe('expired')
    expect(q('')).toBe('expired')
  })
  it('no invitation while sign-up is closed, but our fault while it is open', () => {
    const refused = new URLSearchParams('error=server_error&error_code=unexpected_failure&error_description=Database+error+saving+new+user')
    expect(withoutCode(refused, false)).toBe('invite')
    expect(withoutCode(refused)).toBe('ours')
    expect(withoutCode(new URLSearchParams('error=server_error'), false)).toBe('ours')
  })
  it('she said no on Google’s screen', () => expect(q('error=access_denied')).toBe('cancelled'))
  it('our side', () => {
    expect(q('error=server_error&error_code=unexpected_failure')).toBe('ours')
    expect(codeRefused({ status: 500 })).toBe('ours')
    expect(codeRefused({ name: 'AuthRetryableFetchError', status: 0 })).toBe('ours')
  })
  it('opened on a different phone or computer', () => expect(codeRefused({ name: 'AuthPKCECodeVerifierMissingError', status: 400 })).toBe('opened'))
})
