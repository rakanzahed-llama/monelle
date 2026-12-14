import { errorCode, isBroken } from './failures'
import type { Supabase } from './supabase/client'

/**
 * We couldn't find out who she is or whether she still needs a code. Never treat that as "signed out"
 * or "needs a code": she'd be told something untrue. Nothing is shown or changed until we know.
 */
export class CantCheckSignIn extends Error {
  constructor(error: unknown) {
    super(`Could not check her sign-in (${errorCode(error)})`)
    this.name = 'CantCheckSignIn'
  }
}

/** Her verified session, or null if she isn't signed in. Throws if the sign-in service failed. */
export async function sessionClaims(db: Supabase) {
  const { data, error } = await db.auth.getClaims()
  if (error && (isBroken(error) || error.name === 'AuthRetryableFetchError')) throw new CantCheckSignIn(error)
  return error || !data ? null : data.claims
}

/**
 * True when she has turned on two-step sign-in but this session hasn't passed it yet.
 * `aal` comes from her verified session claims. The database enforces the same rule
 * (public.mfa_ok), so this only decides where to send her. Throws if it can't be checked.
 */
export async function needsSecondStep(db: Supabase, aal: unknown): Promise<boolean> {
  if (aal === 'aal2') return false
  const { data, error } = await db.rpc('mfa_ok')
  if (error) throw new CantCheckSignIn(error)
  return data === false
}

/** The signed-in user for a server route or function, only once any second step is done. Throws if it can't be checked. */
export async function verifiedUserId(db: Supabase): Promise<string | null> {
  const claims = await sessionClaims(db)
  if (!claims || (await needsSecondStep(db, claims.aal))) return null
  return claims.sub
}
