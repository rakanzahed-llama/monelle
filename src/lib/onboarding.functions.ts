import { createServerFn } from '@tanstack/react-start'
import { logServerError } from '~/lib/errors.server'
import { errorCode } from '~/lib/failures'
import { sessionClaims } from '~/lib/mfa.server'
import { Answers, onboardingRows } from '~/lib/onboarding'
import { getServerSupabase } from '~/lib/supabase/supabase.server'

export type FinishResult = { ok: true } | { ok: false; reason: 'signed_out' | 'already_done' | 'failed' }

/**
 * Saves her onboarding answers as her starting plan, in one transaction.
 * Input is validated with Zod; the plan is rebuilt here from the answers with
 * finance.ts, so nothing the browser computed is trusted.
 */
export const finishOnboarding = createServerFn({ method: 'POST' })
  .validator(Answers)
  .handler(async ({ data }): Promise<FinishResult> => {
    const db = getServerSupabase()
    let claims: Awaited<ReturnType<typeof sessionClaims>>
    try {
      claims = await sessionClaims(db)
    } catch (e) {
      await logServerError('setup', e)
      return { ok: false, reason: 'failed' }
    }
    if (!claims) return { ok: false, reason: 'signed_out' }
    const { error } = await db.rpc('complete_onboarding', onboardingRows(data))
    if (!error) return { ok: true }
    if (error.code === 'P0001') return { ok: false, reason: 'already_done' }
    await logServerError('setup', new Error(`complete_onboarding failed (${errorCode(error)})`), claims.sub)
    return { ok: false, reason: 'failed' }
  })
