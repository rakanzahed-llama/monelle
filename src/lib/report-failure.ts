import { alreadyDecided, failureError, isGone, type Failure } from './failures'
import { report } from './report-client'

/**
 * Notes in the private error log that something she asked for failed: what, and a code. Never what she typed.
 * Skipped when she's signed out (in another tab, say): being refused is right then, not a fault.
 * `signedOut`: for the pages people use before signing in.
 */
export function reportFailure(what: Failure, error: unknown, { signedOut = false } = {}): void {
  // Deleted on another device, or a card decided twice: nothing is broken.
  if (isGone(error) || alreadyDecided(error)) return
  if (typeof window === 'undefined' || (error as { name?: unknown } | null)?.name === 'CancelledError') return
  const entry = failureError(what, error)
  void (async () => {
    if (!signedOut) {
      const { getBrowserSupabase } = await import('./supabase/client')
      if (!(await getBrowserSupabase().auth.getSession()).data.session) return
    }
    report(entry)
  })().catch(() => undefined)
}
