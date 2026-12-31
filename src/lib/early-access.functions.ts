import { createHash } from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { INVITE_TOKEN } from './early-access'
import { signupIsOpen } from './early-access.server'
import { logServerError } from './errors.server'
import { errorCode } from './failures'
import { getServiceSupabase } from './supabase/service.server'

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')
const Token = z.string().regex(INVITE_TOKEN)

/** Adds her email to the early access list. The answer never says whether it was already there, or has an account. */
export const joinEarlyAccess = createServerFn({ method: 'POST' })
  .validator(z.object({ email: z.email().max(254) }))
  .handler(async ({ data }): Promise<'ok' | 'busy' | 'failed'> => {
    try {
      const { data: answer, error } = await getServiceSupabase().rpc('join_early_access', { p_email: data.email })
      if (error) throw error
      return answer === 'ok' ? 'ok' : 'busy'
    } catch (e) {
      await logServerError('early-access', new Error(`Joining the list failed (${errorCode(e)})`))
      return 'failed'
    }
  })

/** "Leave the list" in her invitation email: deletes her email. Already gone counts as done. */
export const leaveEarlyAccess = createServerFn({ method: 'POST' })
  .validator(z.object({ token: Token }))
  .handler(async ({ data }): Promise<boolean> => {
    try {
      const { error } = await getServiceSupabase().from('early_access').delete().eq('invite_hash', hashOf(data.token))
      if (error) throw error
      return true
    } catch (e) {
      await logServerError('early-access', new Error(`Leaving the list failed (${errorCode(e)})`))
      return false
    }
  })

/** Whether anyone can create an account, and the email an invitation link was sent to, if it still works. */
export const checkSignup = createServerFn({ method: 'GET' })
  .validator(z.object({ invite: Token.optional() }))
  .handler(async ({ data }): Promise<{ open: boolean; email: string | null }> => {
    const invited = async () => {
      if (!data.invite) return null
      const { data: row, error } = await getServiceSupabase().from('early_access').select('email').eq('invite_hash', hashOf(data.invite)).gt('invite_expires_at', new Date().toISOString()).maybeSingle()
      if (error) throw error
      return row?.email ?? null
    }
    try {
      const [open, email] = await Promise.all([signupIsOpen(), invited()])
      return { open, email }
    } catch (e) {
      // Show the form: the database still refuses anyone who isn't invited while sign-up is closed.
      await logServerError('early-access', new Error(`Checking an invitation failed (${errorCode(e)})`))
      return { open: true, email: null }
    }
  })
