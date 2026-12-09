import { createServerFn } from '@tanstack/react-start'
import { verifiedUserId } from './mfa.server'
import { isPlusUser, questionsThisMonth } from './mona/limits'
import { serverEnv } from './server-env.server'
import { getServerSupabase } from './supabase/supabase.server'
import { getServiceSupabase } from './supabase/service.server'

export interface MonaAllowance {
  used: number
  limit: number
  plus: boolean
}

/** How many Ask Monelle questions she has used this month, for the line under the input. */
export const getMonaAllowance = createServerFn({ method: 'GET' }).handler(async (): Promise<MonaAllowance | null> => {
  const userId = await verifiedUserId(getServerSupabase())
  if (!userId) return null
  const env = serverEnv()
  const service = getServiceSupabase()
  const plus = await isPlusUser(service, userId)
  return { used: await questionsThisMonth(service, userId), limit: plus ? env.MONA_PLUS_PER_MONTH : env.MONA_AI_PER_MONTH, plus }
})
