import { useState, type FormEvent } from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { AuthShell } from '~/components/AuthForm'
import { LoadingText } from '~/components/PageLoading'
import { btn, inputCls } from '~/components/ui'
import { getSessionUser } from '~/lib/auth.functions'
import { Next, nextPath } from '~/lib/next'
import { signOut } from '~/lib/sign-out'
import { isBroken } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { noAnswer, withTimeLimit } from '~/lib/time-limit'

const NO_ANSWER = 'We couldn’t reach Monelle just now. Check that you’re connected to the internet, then type the newest code and tap Continue.'

const Code = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from the code app on your phone.')

/** The second step of sign-in, for accounts with two-step sign-in turned on. */
export const Route = createFileRoute('/verify')({
  validateSearch: Next,
  beforeLoad: async ({ search }) => {
    const user = await withTimeLimit(getSessionUser())
    if (!user) throw redirect({ to: '/login', search: { next: search.next }, replace: true })
    if (!user.needsCode) throw redirect({ to: nextPath(search.next), replace: true })
  },
  head: () => ({ meta: [{ title: 'Enter your code · Monelle' }] }),
  component: Verify,
})

function Verify() {
  const qc = useQueryClient()
  const { next } = Route.useSearch()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [lost, setLost] = useState(false)

  function broken(err: unknown) {
    reportFailure('sign-in', err, { signedOut: true })
    setError('We couldn’t check your code. The problem is on our side, not yours. In a few minutes, type the newest code and tap Continue.')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    const parsed = Code.safeParse(code.replace(/\s/g, ''))
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    setBusy(true)
    const db = getBrowserSupabase()
    const factors = await db.auth.mfa.listFactors()
    const totp = factors.data?.totp.find((f) => f.status === 'verified')
    if (!totp) {
      setBusy(false)
      if (isBroken(factors.error)) return broken(factors.error)
      return setError(noAnswer(factors.error) ? NO_ANSWER : 'We couldn’t check your code app. Please sign in again.')
    }
    const { error: err } = await db.auth.mfa.challengeAndVerify({ factorId: totp.id, code: parsed.data })
    if (err) {
      setBusy(false)
      setCode('')
      if (isBroken(err)) return broken(err)
      return setError(noAnswer(err) ? NO_ANSWER : err.status === 429 ? 'Too many tries. Please wait a minute and try again.' : 'That code didn’t work. Codes change every 30 seconds, so try the newest one.')
    }
    // A full page load, so the server sees the upgraded session.
    window.location.replace(nextPath(next))
  }

  return (
    <AuthShell title="Enter your code" sub="Open the code app on your phone, like Google Authenticator, find Monelle and type the 6-digit code you see.">
      <form onSubmit={(e) => void submit(e)} noValidate>
        <label htmlFor="mfa-code" className="mb-1.5 block text-sm font-semibold">
          6-digit code
        </label>
        <input
          id="mfa-code"
          className={`${inputCls} text-center text-2xl tracking-[0.3em]`}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoFocus
        />
        {error && (
          <p role="alert" className="mt-3 rounded-[12px] bg-rose-bg px-3.5 py-2.5 text-sm text-rose">
            {error}
          </p>
        )}
        <button className={btn('solid', 'md', 'mt-4 w-full')} disabled={busy}>
          {busy ? <LoadingText then="Still trying…">Checking…</LoadingText> : 'Continue'}
        </button>
      </form>
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <button type="button" className={btn('plain', 'sm')} onClick={() => setLost((x) => !x)} aria-expanded={lost}>
          Lost your phone?
        </button>
        <button type="button" className={btn('plain', 'sm')} onClick={() => void signOut(qc)}>
          Sign out
        </button>
      </div>
      {lost && (
        <p className="mt-2 text-sm text-soft">
          If you saved your setup key when you turned this on, open an authenticator app on your new phone, choose to enter a setup key (instead of scanning), and type it in. Then enter the code it shows here. If you didn’t save it, contact Monelle support from the email on your account and we’ll help you get back in safely. For your protection, we’ll ask some questions first.
        </p>
      )}
    </AuthShell>
  )
}
