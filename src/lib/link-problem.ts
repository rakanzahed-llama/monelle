import { refusedNewUser } from './early-access'
import { isBroken } from './failures'

/** Why a link in an email, or Google sign-in, didn't sign her in. */
export const LINK_PROBLEMS = ['opened', 'expired', 'cancelled', 'invite', 'ours'] as const
export type LinkProblem = (typeof LINK_PROBLEMS)[number]

/** What the sign-in page says for each. */
export const LINK_MESSAGE: Record<LinkProblem, string> = {
  // The link itself worked, so her email is confirmed. Only the phone or computer she started on can be signed in by it.
  opened: 'That link couldn’t sign you in here. This happens if you open it on a different phone or computer. Your email is probably confirmed already, so type your email and password below.',
  expired: 'That link is too old, or it was already used. Try signing in below. If we ask you to confirm your email first, tap Create an account and type the same email and password. We’ll send you a new link.',
  cancelled: 'You weren’t signed in. You can try again below.',
  // Only while sign-up is closed: Google made it as far as us, but there's no account and no invitation for that email.
  invite: 'There’s no account with that Google email yet, and we’re letting people in a few at a time. If you have an invitation, choose the Google account it was sent to. If not, tap Create an account below to join the list.',
  ours: 'We couldn’t finish signing you in. The problem is on our side, not yours. Please try again in a few minutes.',
}

/** The link came without a code: what its address says about why. */
export function withoutCode(params: URLSearchParams, signupOpen = true): LinkProblem {
  if (!signupOpen && refusedNewUser(params)) return 'invite'
  if (params.get('error') === 'server_error') return 'ours'
  // "No" on Google's own screen. A link that's too old also says access_denied, with its own error code.
  if (params.get('error') === 'access_denied' && !params.get('error_code')) return 'cancelled'
  return 'expired'
}

/** The link had a code, but the sign-in service wouldn't take it. */
export const codeRefused = (error: { name?: string; status?: number }): LinkProblem => (isBroken(error) || error.name === 'AuthRetryableFetchError' ? 'ours' : 'opened')
