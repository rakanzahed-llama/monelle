import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { publicEnv } from '~/lib/env'
import { patientFetch } from '~/lib/time-limit'
import type { Database } from './database.types'

export type Supabase = SupabaseClient<Database>

let client: Supabase | undefined

/** Browser client. Uses the public key only; Row-Level Security limits it to her own rows. */
export function getBrowserSupabase(): Supabase {
  if (!client) {
    const c = createBrowserClient<Database>(publicEnv.VITE_SUPABASE_URL, publicEnv.VITE_SUPABASE_ANON_KEY, { global: { fetch: patientFetch() } })
    // Quick exit removes the sign-in cookies; make sure this client doesn't put them back.
    if (typeof window !== "undefined") window.addEventListener(QUICK_EXIT_EVENT, () => {
      void c.auth.stopAutoRefresh()
      void c.auth.signOut({ scope: 'local' }).catch(() => undefined)
    })
    client = c
  }
  return client
}

/** Sent by the quick exit script (QuickExit.tsx). */
export const QUICK_EXIT_EVENT = 'mona-quick-exit'
