/**
 * On a bad connection a request can hang and never answer. These limits make sure she
 * always ends up with her numbers or a "Try again" button, never an endless "Loading".
 */

/** How long to wait for one answer before asking again. */
export const ANSWER_MS = 10_000
/** How long a whole page load may take, whatever is holding it up (two tries, plus a little). */
export const PAGE_MS = 25_000

/** For sign-up, codes and password changes, which are sent only once. */
export const SEND_MS = 15_000

/** True when the phone or computer knows it has no connection at all, so nothing can be sent. */
export const noSignal = () => typeof navigator !== 'undefined' && navigator.onLine === false

export const TOO_LONG = 'This took too long to load'

/** True when we already waited and tried again, so trying again by ourselves would only keep her waiting. */
export function tookTooLong(error: unknown): boolean {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message.includes(TOO_LONG)
}

/** True when signing in failed because no answer came back, not because of what she typed. */
export const noAnswer = (error: { name?: string } | null | undefined) => error?.name === 'AuthRetryableFetchError'

/** For useQuery: one more try after a quick failure, none after a long wait. */
export const retryOnce = (failures: number, error: unknown) => failures < 1 && !tookTooLong(error)

/** Gives up on `work` after `ms`. The work itself isn't stopped, so use this for reading, not saving. */
export function withTimeLimit<D>(work: Promise<D>, ms = PAGE_MS): Promise<D> {
  let timer: ReturnType<typeof setTimeout>
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(TOO_LONG)), ms)
  })
  return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}

/**
 * How often to try a request, and how long to wait each time. Null means leave it alone:
 * - Saves and files: a save that seems stuck may have gone through, so it's never stopped or sent twice.
 * - Renewing her sign-in: Supabase does that by itself and has its own tries.
 */
function patience(url: string, method: string, answerMs: number, sendMs: number): { tries: number; ms: number } | null {
  if (url.includes('/rest/v1/')) return method === 'GET' ? { tries: 2, ms: answerMs } : null
  if (!url.includes('/auth/v1/') || url.includes('grant_type=refresh_token')) return null
  // Signing in twice does no harm. Signing up twice could send two emails, and a code works only once.
  return url.includes('grant_type=password') ? { tries: 2, ms: answerMs } : { tries: 1, ms: sendMs }
}

/** A fetch for the Supabase client that doesn't wait forever for her data or for signing in. */
export function patientFetch(base: typeof fetch = (...a) => fetch(...a), ms = ANSWER_MS, sendMs = SEND_MS): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const plan = patience(url, (init?.method ?? 'GET').toUpperCase(), ms, sendMs)
    if (!plan) return base(input, init)
    for (let i = 0; i < plan.tries; i++) {
      const res = await attempt(base, input, init, plan.ms)
      if (res) return res
    }
    return giveUp()
  }
}

function giveUp(): never {
  // Supabase tries failed requests again by itself, except ones called AbortError.
  throw Object.assign(new Error(TOO_LONG), { name: 'AbortError' })
}

/** One try. Null if it ran out of time; other failures are thrown as they are. */
async function attempt(base: typeof fetch, input: RequestInfo | URL, init: RequestInit | undefined, ms: number): Promise<Response | null> {
  const stop = new AbortController()
  const outer = init?.signal
  const passOn = () => stop.abort(outer?.reason)
  if (outer?.aborted) passOn()
  outer?.addEventListener('abort', passOn)
  let late = false
  const start = () =>
    setTimeout(() => {
      late = true
      stop.abort()
    }, ms)
  let timer = start()
  try {
    const res = await base(input, { ...init, signal: stop.signal })
    // The answer has started, so it isn't stuck: a slow connection gets fresh time for the rest.
    clearTimeout(timer)
    timer = start()
    const body = await res.arrayBuffer()
    return new Response(body.byteLength ? body : null, { status: res.status, statusText: res.statusText, headers: res.headers })
  } catch (e) {
    if (late) return null
    throw e
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', passOn)
  }
}
