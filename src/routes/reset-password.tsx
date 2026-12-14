import { useState, type FormEvent } from 'react'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthShell, Password, btnCls, ghostCls, inputCls } from '~/components/AuthForm'
import { PasswordField } from '~/components/PasswordField'
import { LoadingText } from '~/components/PageLoading'
import { getSessionUser } from '~/lib/auth.functions'
import { isBroken, whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { noAnswer, withTimeLimit } from '~/lib/time-limit'

/** Choosing a new password, after opening the link from "Forgot your password". */
export const Route = createFileRoute('/reset-password')({
  beforeLoad: async () => {
    const user = await withTimeLimit(getSessionUser())
    if (!user) throw redirect({ to: '/forgot-password', search: { error: 'link' }, replace: true })
    // With two-step sign-in on, her code comes first: the password can't change until then.
    if (user.needsCode) throw redirect({ to: '/verify', search: { next: 'reset' }, replace: true })
  },
  head: () => ({ meta: [{ title: 'Choose a new password · Monelle' }] }),
  component: ResetPassword,
})

function ResetPassword() {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // An earlier try got no answer, so her new password may already be saved.
  const [unsure, setUnsure] = useState(false)
  const [done, setDone] = useState(false)
  // Her password changed, but signing out her other phones and computers didn't work.
  const [stillIn, setStillIn] = useState<{ error: unknown } | null>(null)

  /** Anyone else signed in with the old password (on another phone or computer) is signed out. */
  async function signOutOthers() {
    let failed: unknown = null
    for (let i = 0; i < 2; i++) {
      failed = (await getBrowserSupabase().auth.signOut({ scope: 'others' }).catch((error: unknown) => ({ error }))).error
      if (!failed) break
    }
    if (failed) reportFailure('sign-in', failed)
    setStillIn(failed ? { error: failed } : null)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = Password.safeParse(password)
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Please check your new password.')
    if (password !== again) return setError('The two passwords don’t match. Please type them again.')
    setBusy(true)
    const db = getBrowserSupabase()
    const { error: err } = await db.auth.updateUser({ password: parsed.data })
    if (err && !(unsure && err.code === 'same_password')) {
      setBusy(false)
      if (isBroken(err)) {
        reportFailure('sign-in', err, { signedOut: true })
        setUnsure(true)
        return setError(`We couldn’t change your password. ${whatNow(null, 'Save my new password')}`)
      }
      if (noAnswer(err)) {
        setUnsure(true)
        return setError('We couldn’t reach Monelle, so we don’t know if your new password was saved. Check that you’re connected to the internet, then tap Save my new password again.')
      }
      if (err.code === 'same_password') return setError('That’s the password you already have. Please choose a different one.')
      if (err.code === 'weak_password') return setError('That password is too easy to guess. Please choose a longer one, or add some numbers or symbols.')
      if (err.status === 429) return setError('Too many tries in a short time. Please wait a few minutes and try again.')
      return setError('We couldn’t change your password. Please ask for a new link and try again.')
    }
    await signOutOthers()
    setBusy(false)
    setDone(true)
  }

  if (done && stillIn) {
    return (
      <AuthShell title="Your password is changed" sub="Use your new password next time you sign in.">
        <p role="alert" className="mb-4 rounded-[18px] bg-peach px-4 py-3 text-amber">
          We couldn’t sign you out on your other phones and computers. Someone using one of them may still be able to see your Monelle. {whatNow(stillIn.error, 'Sign out my other devices')}
        </p>
        <button
          type="button"
          className={btnCls}
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void signOutOthers().then(() => setBusy(false))
          }}
        >
          {busy ? 'One moment…' : 'Sign out my other devices'}
        </button>
        <button type="button" className={`${ghostCls} mt-2.5`} onClick={() => window.location.replace('/home')}>
          Go to Monelle
        </button>
      </AuthShell>
    )
  }

  if (done) {
    return (
      <AuthShell title="Your password is changed" sub="We signed you out on your other phones and computers. Use your new password next time you sign in.">
        <p role="status" className="sr-only">
          Your password is changed.
        </p>
        <button type="button" className={btnCls} onClick={() => window.location.replace('/home')}>
          Go to Monelle
        </button>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Choose a new password" sub="Use at least 10 characters. A short sentence you’ll remember works well.">
      <form onSubmit={(e) => void onSubmit(e)} noValidate>
        <PasswordField label="New password" what="new password" value={password} onChange={setPassword} autoComplete="new-password" autoFocus inputClass={inputCls} />
        <PasswordField label="Type it again" what="the one you typed again" value={again} onChange={setAgain} autoComplete="new-password" inputClass={inputCls} />
        {error && (
          <p role="alert" className="mb-3.5 rounded-[12px] bg-rose-bg px-3.5 py-2.5 text-sm text-rose">
            {error}
          </p>
        )}
        <button className={btnCls} disabled={busy}>
          {busy ? <LoadingText then="Still trying…">One moment…</LoadingText> : 'Save my new password'}
        </button>
      </form>
    </AuthShell>
  )
}
