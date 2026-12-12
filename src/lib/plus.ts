/**
 * Monelle Plus status for the browser. Rule: Plus only includes things that cost us money
 * to run (more Ask Monelle questions, documents, live bank connections, WhatsApp).
 * Everything she needs to get steady and reach her goals is free. Plus only gates
 * adding new things: what she made stays hers to see, download and delete when it ends.
 */
import type { IconName } from '~/components/Icon'
import { useQuery } from '@tanstack/react-query'
import { useIsDemo, useUserId } from './household'
import { getBrowserSupabase } from './supabase/client'

export interface PlusStatus {
  active: boolean
  /** When it ends, if active. */
  until: string | null
  loaded: boolean
  /** It couldn't be checked (bad connection). */
  failed: boolean
}

export const plusKey = (userId: string) => ['plus', userId] as const

export function usePlus(): PlusStatus {
  const demo = useIsDemo()
  const userId = useUserId()
  const q = useQuery({
    queryKey: plusKey(userId),
    enabled: !demo,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await getBrowserSupabase().from('plus_redemptions').select('plus_until').eq('user_id', userId).order('plus_until', { ascending: false }).limit(1)
      if (error) throw error
      const until = data[0]?.plus_until ?? null
      return until && new Date(until) > new Date() ? until : null
    },
  })
  // The example household shows what Plus looks like.
  if (demo) return { active: true, until: null, loaded: true, failed: false }
  return { active: !!q.data, until: q.data ?? null, loaded: q.data !== undefined, failed: q.isLoadingError }
}

/** Prices shown on the Monelle Plus section (payment isn't built yet; codes still work). */
export const PLUS_PRICES = { monthly: '$4.99', yearly: '$49', yearlySaving: '18%' } as const

/** Ask Monelle questions a month, free and with Plus (the server's limits default to these). */
export const FREE_QUESTIONS = 30
export const PLUS_QUESTIONS = 100

export interface PlusFeature {
  title: string
  detail: string
  icon: IconName
  /** Not built yet. */
  soon?: boolean
}

/** What Plus includes, in one place for Profile, the notes on Plus features and the terms. */
export const PLUS_FEATURES: PlusFeature[] = [
  { title: `${PLUS_QUESTIONS} Ask Monelle questions a month`, detail: `Instead of ${FREE_QUESTIONS}`, icon: 'mona' },
  { title: 'Documents', detail: 'Keep papers safe and ask Monelle about them', icon: 'documents' },
  { title: 'Live bank connection', detail: 'Payments arrive by themselves', icon: 'payments', soon: true },
  { title: 'Monelle on WhatsApp', detail: 'Check in without opening the app', icon: 'support', soon: true },
]
