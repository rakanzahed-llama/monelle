import type { SessionUser } from './auth.functions'
import { DEMO_COOKIE } from './demo'

/**
 * Who is signed in, kept in this page's memory so moving between pages doesn't wait for the server.
 * Without it every tap waited for "is she still signed in?" and looked as if nothing had happened.
 *
 * The answer is still checked on every move, just behind the page. If it changed (signed out on another
 * device, someone else signed in, a code is needed), it's forgotten and `changed` runs, which loads
 * the page afresh: her numbers leave this page's memory and the server sends her to the right place. Her data is safe either way: the database checks every request.
 */
export function viewerMemory(ask: () => Promise<SessionUser | null>, cookies: () => string) {
  let known: SessionUser | null = null
  let checking = false

  const usable = (u: SessionUser | null): u is SessionUser => !!u && u.onboarded && !u.needsCode
  /** The sign-in cookie is gone the moment she signs out here, in any tab: then never go by memory. */
  const stillHere = (u: SessionUser) =>
    cookies()
      .split(';')
      .some((c) => (u.demo ? c.trim().startsWith(`${DEMO_COOKIE}=1`) : c.trim().startsWith('sb-')))

  const remember = (u: SessionUser | null) => {
    known = usable(u) ? u : null
  }

  return {
    remember,
    async get(changed: () => void): Promise<SessionUser | null> {
      const now = known
      if (!now || !stillHere(now)) {
        known = null
        const answer = await ask()
        remember(answer)
        return answer
      }
      if (!checking) {
        checking = true
        void ask()
          .then((answer) => {
            if (known !== now) return
            if (usable(answer) && answer.id === now.id && answer.demo === now.demo) return
            known = null
            changed()
          })
          // No answer isn't "signed out". Her page is already open, and anything that needs the internet says so itself.
          .catch(() => undefined)
          .finally(() => {
            checking = false
          })
      }
      return now
    },
  }
}
