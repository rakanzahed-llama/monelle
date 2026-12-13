import { reportError } from './errors.functions'
import { CRASHED } from './ops-alert'

const sent = new Set<string>()
const MAX_PER_PAGE = 10

/**
 * Sends an error to the private error log. Same message once per page load; at most 10.
 * `crashed`: she saw "Something went wrong" instead of the page, so it counts as a real failure.
 */
export function report(e: unknown, crashed = false): void {
  // After quick exit the page is emptied on purpose, so React's complaints aren't real errors.
  if (document.documentElement.hasAttribute('data-exited')) return
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : 'Non-error thrown')
  const message = `${crashed ? CRASHED : ''}${err.name}: ${err.message}`
  if (sent.has(message) || sent.size >= MAX_PER_PAGE) return
  sent.add(message)
  void reportError({ data: { message: message.slice(0, 2000), stack: err.stack?.slice(0, 8000) ?? null, route: location.pathname } }).catch(() => undefined)
}

/** Catches errors nothing else handled. Returns a function that removes the listeners. */
export function installErrorReporting(): () => void {
  const onError = (ev: ErrorEvent) => report(ev.error ?? ev.message)
  const onRejection = (ev: PromiseRejectionEvent) => report(ev.reason)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
  }
}
