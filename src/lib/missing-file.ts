/**
 * A file of the app that couldn't be loaded, usually because a new Monelle went live while she had it open.
 * The router reloads the page once for that by itself (TanStack's lazyRouteComponent). If it's still missing
 * after that, the error screen must not blame her connection when Monelle answers: the problem is ours.
 */

/** Chrome, Firefox, Safari and Vite's own words for a file of the app that couldn't be loaded. */
const MISSING = /dynamically imported module|Importing a module script failed|Unable to preload CSS/i

export function isMissingFile(error: unknown): boolean {
  const e = error as { message?: unknown } | null
  return MISSING.test(String(e?.message ?? error ?? ''))
}

/** Whether Monelle answers at all. Any answer counts, even "the database is down". */
export async function monelleAnswers(): Promise<boolean> {
  try {
    await fetch('/api/health', { cache: 'no-store' })
    return true
  } catch {
    return false
  }
}
