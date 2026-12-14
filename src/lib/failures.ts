/**
 * When something she asked for doesn't work: whose side the problem is on, what to tell her, and what goes
 * in the error log. Pure, and shared by the browser, the server and the alert email.
 */
import { TOO_LONG, noSignal } from './time-limit'

/** What can fail. The alert email has a plain sentence for each (ops-alert.ts). */
export const FAILURES = ['delete', 'setup', 'save', 'load', 'documents', 'files', 'helpers', 'plus', 'reminders', 'bank', 'two-step', 'sign-in', 'ask'] as const
export type Failure = (typeof FAILURES)[number]

type Loose = { code?: unknown; status?: unknown; statusCode?: unknown; name?: unknown; message?: unknown } | null | undefined

/** How browsers say a request never got an answer, or that a file is gone because Monelle was just updated. */
const NO_CONNECTION =
  /importing a module script failed|dynamically imported module|unable to preload|load failed|failed to fetch|networkerror|network error|network connection|connection appears to be offline|request timed out|aborterror|AuthRetryableFetchError/i

/** True when we never got an answer, so it may be her connection. An answer from the database is never that. */
export function isConnection(error: unknown): boolean {
  const e = error as Loose
  if (noSignal() || e?.code === OFFLINE) return true
  if (typeof e?.code === 'string' && /^([0-9A-Z]{5}|PGRST\w+)$/.test(e.code)) return false
  // The sign-in service calls its own faults "retryable" too, so go by the status it answered with.
  if (typeof e?.status === 'number' && e.status >= 500) return false
  const text = `${String(e?.name ?? '')} ${String(e?.message ?? error ?? '')}`
  return text.includes(TOO_LONG) || NO_CONNECTION.test(text)
}

/** What she tried to change has been deleted, on another device say. Nobody's fault, and trying again won't help. */
export const GONE = 'P0002'
export const isGone = (error: unknown): boolean => (error as Loose)?.code === GONE

/** An Ask Monelle card that was already confirmed, cancelled or undone, so nothing was saved this time. */
export const DECIDED = 'already_decided'
export const alreadyDecided = (error: unknown): boolean => (error as Loose)?.code === DECIDED

/** We knew there was no connection, so nothing was sent. */
export const OFFLINE = 'offline'

/** For sign-in and password requests: the sign-in service itself failed, so it isn't what she typed. */
export const isBroken = (error: { status?: number } | null | undefined): boolean => (error?.status ?? 0) >= 500

/** A short code for the log. Never the message: a database message can repeat what she typed. */
export function errorCode(error: unknown): string {
  const e = error as Loose
  for (const v of [e?.code, e?.status, e?.statusCode, e?.name]) if ((typeof v === 'string' || typeof v === 'number') && v !== 0 && /^[\w-]{1,40}$/.test(String(v))) return String(v)
  return 'unknown'
}

/** The log entry for a failure: what failed and a code, with where in our code but nothing she typed. */
export function failureError(what: Failure, error: unknown): Error {
  const out = new Error(`Failed: ${what} (${isConnection(error) ? 'no connection' : errorCode(error)})`)
  const stack = (error as { stack?: unknown } | null)?.stack
  // Only the lines that point at code. The first lines of a stack repeat the message.
  out.stack = typeof stack === 'string' ? stack.split('\n').filter((l) => /^\s*at .*:\d+:\d+\)?$|@https?:\S+:\d+:\d+$/.test(l)).join('\n') : undefined
  return out
}

/** Reads a log entry back. Null if it isn't one of ours. */
export function readFailure(message: string): { what: Failure; connection: boolean } | null {
  const m = /^Error: Failed: ([a-z-]+) \(([\w -]+)\)$/.exec(message)
  const what = FAILURES.find((f) => f === m?.[1])
  return what ? { what, connection: m![2] === 'no connection' } : null
}

/** What she can do about it. `button` is the one to tap again. */
export function whatNow(error: unknown, button?: string): string {
  const again = button ? `tap ${button} again` : 'try again'
  return isConnection(error) ? `Check that you’re connected to the internet, then ${again}.` : `The problem is on our side, not yours. Please ${again} in a few minutes.`
}

/** When a change couldn't be saved or undone. */
export function saveProblem(error: unknown, doing: 'save' | 'undo' = 'save'): string {
  const didnt = doing === 'undo' ? 'That wasn’t undone.' : 'That didn’t save.'
  if (isGone(error)) return `${didnt} It isn’t there any more. It may have been deleted on your other phone or computer.`
  // No answer came back, so it may have gone through. Saving again could count it twice.
  if (isConnection(error) && !noSignal() && (error as Loose)?.code !== OFFLINE) return `We don’t know yet if that was ${doing === 'undo' ? 'undone' : 'saved'}. Check that you’re connected to the internet, then look here before you try again.`
  return `${didnt} ${whatNow(error)}`
}
