import { createClient } from '@supabase/supabase-js'
import { publicEnv } from '~/lib/env'
import { serverEnv } from '~/lib/server-env.server'
import type { Database } from './database.types'

/**
 * Service-role client: bypasses Row-Level Security. Server-only, and used only for
 * the Ask Monelle usage log, which users can read but must not be able to change.
 */
export function getServiceSupabase() {
  return createClient<Database>(publicEnv.VITE_SUPABASE_URL, serverEnv().SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
