import { z } from 'zod'

/** Where to go after signing in: the helper flow, or choosing a new password. Only these places, so it can't be used to redirect elsewhere. */
export const Next = z.object({ next: z.enum(['helper', 'shared', 'reset']).optional().catch(undefined) })
export type NextPlace = z.infer<typeof Next>['next']
export const nextPath = (n: NextPlace): '/helper' | '/shared' | '/reset-password' | '/home' =>
  n === 'helper' ? '/helper' : n === 'shared' ? '/shared' : n === 'reset' ? '/reset-password' : '/home'
