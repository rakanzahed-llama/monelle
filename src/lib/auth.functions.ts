import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { DEMO_COOKIE } from '~/lib/demo'
import { DEMO_USER_ID } from '~/lib/fixtures/demo'
import { needsSecondStep, sessionClaims } from '~/lib/mfa.server'
import { getServerSupabase } from '~/lib/supabase/supabase.server'

export interface SessionUser {
  id: string
  email: string | null
  /** True once she has finished onboarding. */
  onboarded: boolean
  /** Looking around with example data: not signed in, nothing is saved. */
  demo: boolean
  /** She has two-step sign-in on and hasn't entered her code in this session yet. */
  needsCode: boolean
}

/** The signed-in user for this request, verified on the server, or null. */
export const getSessionUser = createServerFn({ method: 'GET' }).handler(async (): Promise<SessionUser | null> => {
  const db = getServerSupabase()
  const claims = await sessionClaims(db)
  if (!claims) return null
  const { sub, email } = claims
  const needsCode = await needsSecondStep(db, claims.aal)
  // Until the code is entered, the database returns none of her data (two-step policy).
  const profile = needsCode ? null : await db.from('profiles').select('onboarded_at').eq('user_id', sub).maybeSingle()
  // Not being able to check isn't the same as not set up: never send her back through setup for it.
  if (profile?.error) throw new Error('Could not check her profile')
  return { id: sub, email: typeof email === 'string' ? email : null, onboarded: !!profile?.data?.onboarded_at, demo: false, needsCode }
})

/** Who is viewing the app: the signed-in user, or the example household if she chose to look around. */
export const getViewer = createServerFn({ method: 'GET' }).handler(async (): Promise<SessionUser | null> => {
  const user = await getSessionUser()
  if (user) return user
  if (getCookie(DEMO_COOKIE) === '1') return { id: DEMO_USER_ID, email: null, onboarded: true, demo: true, needsCode: false }
  return null
})
