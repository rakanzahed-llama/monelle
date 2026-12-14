import type { QueryClient } from '@tanstack/react-query'
import { turnOffReminders } from '~/lib/push-client'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { withTimeLimit } from '~/lib/time-limit'

/** Signing out must never hang on a bad connection: after this, carry on without an answer. */
const SIGN_OUT_MS = 5_000

/** Remove everything this app keeps in the browser: storage, caches and IndexedDB. */
export async function wipeBrowserData(): Promise<void> {
  try {
    localStorage.clear()
  } catch {
    /* storage blocked */
  }
  try {
    sessionStorage.clear()
  } catch {
    /* storage blocked */
  }
  try {
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((k) => caches.delete(k)))
    }
  } catch {
    /* caches unavailable */
  }
  try {
    const dbs = (await indexedDB.databases?.()) ?? []
    for (const db of dbs) if (db.name) indexedDB.deleteDatabase(db.name)
  } catch {
    /* IndexedDB unavailable */
  }
}

/**
 * Removes her sign-in from this device without asking anyone, as quick exit does. Supabase
 * does this too, but when her sign-in needs renewing it waits for an answer first, and on a bad
 * connection that never comes.
 */
export function forgetSignIn(): void {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  for (const c of document.cookie.split(';')) {
    const name = c.split('=')[0]!.trim()
    if (name.startsWith('sb-')) document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${secure}`
  }
}

/** Ends this device's sign-in, with or without an answer. Call it right before leaving the page. */
export async function endSession(): Promise<void> {
  await withTimeLimit(getBrowserSupabase().auth.signOut({ scope: 'local' }), SIGN_OUT_MS).catch(() => undefined)
  forgetSignIn()
}

/**
 * Sign out on this device and clear all cached data, then hard-navigate so
 * nothing survives in memory. Back does not return to the signed-in page.
 */
export async function signOut(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries()
  queryClient.clear()
  // Someone else may use this device next: stop her reminders on it.
  await withTimeLimit(turnOffReminders(getBrowserSupabase()), SIGN_OUT_MS).catch(() => undefined)
  // Clear the device first: once the session ends, a page guard may move to sign-in
  // straight away, and nothing of hers should be left at that moment.
  await wipeBrowserData()
  await endSession()
  window.location.replace('/login')
}
