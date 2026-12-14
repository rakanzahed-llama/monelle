import { useState, type FormEvent } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { AuthShell, Email, btnCls, inputCls } from '~/components/AuthForm'
import { LoadingText } from '~/components/PageLoading'
import { isBroken, whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'

const Search = z.object({ error: z.enum(['link', 'ours']).optional().catch(undefined) })

/** Asks for a link to choose a new password. The link opens /auth/callback?next=reset, then /reset-password. */
export const Route = createFileRoute('/forgot-password')({
  validateSearch: Search,
  head: () => ({ meta: [{ title: 'Forgot your password · Monelle' }] }),
  component: ForgotPassword,
})

function ForgotPassword() {
  const { error: linkError } = Route.useSearch()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = Email.safeParse(email.trim())
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Please enter a valid email address.')
    setBusy(true)
    const { error: err } = await getBrowserSupabase().auth.resetPasswordForEmail(parsed.data, {
      redirectTo: `${window.location.origin}/auth/callback?next=reset`,
    })
    setBusy(false)
    if (err?.status === 429) return setError('Too many tries in a short time. Please wait a few minutes and try again.')
    if (isBroken(err)) {
      reportFailure('sign-in', err, { signedOut: true })
      return setError(`We couldn’t send the link. ${whatNow(null, 'Send me a link')}`)
    }
    if (err) return setError('We couldn’t send the link just now. Check that you’re connected to the internet, then tap Send me a link again.')
    // Supabase answers the same whether or not the account exists, so this page never reveals it.
    setSent(true)
  }

  if (sent) {
    return (
      <AuthShell title="Check your email" sub="If there’s a Monelle account for that email, we’ve sent it a link to choose a new password." back="/login">
        <div role="status" className="grid gap-3 text-[17px]">
          <p>1. Open the email from Monelle. If you can’t see it, look in your spam folder.</p>
          <p>2. Tap Choose a new password. Open it on this phone or computer, the one you’re using now.</p>
          <p>3. The link works once, for 1 hour.</p>
        </div>
        <button type="button" className={`${btnCls} mt-6`} onClick={() => setSent(false)}>
          Send it again
        </button>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Forgot your password" sub="Enter the email you use for Monelle. We’ll send you a link to choose a new password." back="/login">
      {linkError === 'ours' && (
        <p role="alert" className="mb-4 rounded-[18px] bg-peach px-4 py-3 text-amber">
          We couldn’t open that link. The problem is on our side, not yours. Wait a few minutes, then ask for a new link below.
        </p>
      )}
      {linkError === 'link' && (
        <p role="alert" className="mb-3.5 rounded-[12px] bg-rose-bg px-3.5 py-2.5 text-sm text-rose">
          That link didn’t work. It may be more than 1 hour old, already used, or opened on a different phone or computer. Ask for a new one below.
        </p>
      )}
      <form onSubmit={(e) => void onSubmit(e)} noValidate>
        <label className="mb-3.5 grid gap-1.5">
          <span className="text-base font-semibold">Email</span>
          <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        {error && (
          <p role="alert" className="mb-3.5 rounded-[12px] bg-rose-bg px-3.5 py-2.5 text-sm text-rose">
            {error}
          </p>
        )}
        <button className={btnCls} disabled={busy}>
          {busy ? <LoadingText then="Still trying…">One moment…</LoadingText> : 'Send me a link'}
        </button>
      </form>
      <p className="mt-5 text-center text-[15px] text-soft">
        Remembered it? <Link to="/login">Sign in</Link>
      </p>
    </AuthShell>
  )
}
