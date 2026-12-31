import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { Logo } from '~/components/Logo'
import { PasswordField } from '~/components/PasswordField'
import { LoadingText } from '~/components/PageLoading'
import { leaveDemo } from '~/lib/demo'
import { nextPath, type NextPlace } from '~/lib/next'
import { isBroken, whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { noAnswer } from '~/lib/time-limit'

export const Email = z.email('Please enter a valid email address.')
export const Password = z.string().min(10, 'Please use at least 10 characters.').max(72, 'Please use 72 characters or fewer.')
const FirstName = z.string().trim().min(1, 'Please tell us what to call you.').max(80)

export const inputCls =
  'min-h-[52px] w-full rounded-[18px] border-0 bg-card px-4 py-2.5 text-[17px] shadow-card focus-visible:outline-2 focus-visible:outline-sage'
export const btnCls =
  'inline-flex min-h-14 w-full items-center justify-center rounded-full bg-sage px-5 py-2.5 text-[17px] font-semibold text-on-sage disabled:opacity-45'
export const ghostCls =
  'inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-card px-5 py-2.5 text-[17px] font-semibold text-ink shadow-card disabled:opacity-45'

/** A labelled input. A hint sits under the label, linked to the input with `hintId`. */
function Field({ label, hint, hintId, children }: { label: string; hint?: string; hintId?: string; children: ReactNode }) {
  return (
    <label className="mb-3.5 grid gap-1.5">
      <span className="text-base font-semibold">{label}</span>
      {hint && (
        <span id={hintId} className="-mt-1 text-sm text-soft">
          {hint}
        </span>
      )}
      {children}
    </label>
  )
}

/** Sign-up errors from Supabase, in plain words. Kept general so they don't say whether an account exists. */
function signupError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('password')) return 'Please choose a longer password that isn’t easy to guess.'
  if (m.includes('email') && (m.includes('invalid') || m.includes('format'))) return 'That email address doesn’t look right. Please check it.'
  return 'We couldn’t create an account with that email. If you already have one, tap Sign in below.'
}

export function AuthShell({ title, sub, back = '/', children }: { title: string; sub: string; back?: '/' | '/login'; children: ReactNode }) {
  return (
    <main className="grid min-h-screen justify-items-center px-5 pt-[calc(30px+env(safe-area-inset-top))] pb-10 md:pt-16">
      <div className="flex w-full max-w-[440px] flex-col">
        <Logo className="mb-5" />
        <div className="flex items-center gap-3">
          <Link to={back} aria-label="Back" className="grid size-11 flex-none place-items-center rounded-full bg-card text-ink shadow-card">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
              <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <h1 className="text-[27px]">{title}</h1>
        </div>
        <p className="mt-3.5 mb-5 text-[17px] text-soft">{sub}</p>
        {children}
        <div className="mt-6 rounded-[20px] bg-sage-bg px-[18px] py-3.5">
          <p className="text-[15px] text-sage-dark">We never sell your data. You can delete everything, for good, at any time.</p>
        </div>
      </div>
    </main>
  )
}

export function AuthForm({ mode, next, invitedEmail }: { mode: 'login' | 'signup'; next?: NextPlace; invitedEmail?: string | null }) {
  const router = useRouter()
  const [firstName, setFirstName] = useState('')
  const [email, setEmail] = useState(invitedEmail ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = z
      .object({ email: Email, password: Password, firstName: mode === 'signup' ? FirstName : z.string() })
      .safeParse({ email, password, firstName })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check the form.')
      return
    }
    setBusy(true)
    const supabase = getBrowserSupabase()
    const { data, error: err } =
      mode === 'signup'
        ? await supabase.auth.signUp({
            email: parsed.data.email,
            password: parsed.data.password,
            options: {
              data: { first_name: parsed.data.firstName },
              emailRedirectTo: `${window.location.origin}/auth/callback`,
            },
          })
        : await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password })
    if (err) {
      setBusy(false)
      // Keep the message general so it doesn't reveal whether an account exists.
      if (err.status === 429) setError('Too many tries in a short time. Please wait a few minutes and try again.')
      else if (isBroken(err)) {
        reportFailure('sign-in', err, { signedOut: true })
        setError(`${mode === 'login' ? 'We couldn’t sign you in.' : 'We couldn’t create your account.'} ${whatNow(null, mode === 'login' ? 'Sign in' : 'Create account')}`)
      } else if (noAnswer(err))
        setError(
          mode === 'login'
            ? 'We couldn’t reach Monelle just now. Check that you’re connected to the internet, then tap Sign in again.'
            : 'We couldn’t reach Monelle just now. If you get an email from us, open it and tap the link inside. If not, check that you’re connected to the internet, then tap Create account again.',
        )
      // Supabase only says "not confirmed" once the password is right.
      else if (mode === 'login' && err.code === 'email_not_confirmed') setError('Please confirm your email first. Open the email from Monelle and tap the link inside, then sign in here.')
      else setError(mode === 'login' ? 'That email and password don’t match. Check for a typo, or tap Forgot your password? to choose a new one.' : signupError(err.message))
      return
    }
    if (!data.session) {
      setBusy(false)
      setNotice(
        `We’ve sent an email to ${parsed.data.email}. Open it and tap the link inside to finish. It can take a minute, so check your spam folder too. ${next ? 'After that, open the invite link again.' : 'You can close this page.'}`,
      )
      return
    }
    leaveDemo() // her own account replaces the example household
    await router.invalidate()
    await router.navigate({ to: nextPath(next), replace: true })
    setBusy(false)
  }

  async function google() {
    setError(null)
    const { error: err } = await getBrowserSupabase().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (err) setError('Google sign-in isn’t available right now. Please use email instead.')
  }

  if (notice) return <p role="status">{notice}</p>

  return (
    <>
      <form onSubmit={onSubmit} noValidate>
        {mode === 'signup' && (
          <Field label="First name" hint="So Monelle knows what to call you. A nickname is fine." hintId="hint-name">
            <input className={inputCls} value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" aria-describedby="hint-name" />
          </Field>
        )}
        <Field label="Email" hint={invitedEmail ? 'Your invitation only works with this email. We’ll send a link there to confirm it.' : mode === 'signup' ? 'Use an email only you can open. We’ll send a link there to confirm it.' : undefined} hintId="hint-email">
          <input className={inputCls} type="email" readOnly={!!invitedEmail} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-describedby={mode === 'signup' ? 'hint-email' : undefined} />
        </Field>
        <PasswordField
          label="Password"
          hint={mode === 'signup' ? 'At least 10 characters. Choose a new one that nobody else knows.' : undefined}
          hintId="hint-password"
          value={password}
          onChange={setPassword}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          inputClass={inputCls}
        />
        {mode === 'login' && (
          <p className="-mt-1.5 mb-3.5 text-right">
            <Link to="/forgot-password" className="inline-flex min-h-11 items-center text-[15px] font-semibold">
              Forgot your password?
            </Link>
          </p>
        )}
        {error && (
          <p role="alert" className="mb-3.5 rounded-[12px] bg-rose-bg px-3.5 py-2.5 text-sm text-rose">
            {error}
          </p>
        )}
        {mode === 'signup' && (
          <p className="mb-3.5 text-sm text-soft">
            By creating an account, you confirm you’re 18 or over and agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy policy</Link>.
          </p>
        )}
        <button className={btnCls} disabled={busy}>
          {busy ? <LoadingText then="Still trying…">One moment…</LoadingText> : mode === 'signup' ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <div className="my-4 flex items-center gap-3 text-sm text-soft">
        <span className="h-px flex-1 bg-sand" />
        or
        <span className="h-px flex-1 bg-sand" />
      </div>
      <button type="button" className={ghostCls} onClick={google}>
        Continue with Google
      </button>
      <p className="mt-5 text-center text-[15px] text-soft">
        {mode === 'signup' ? (
          <>
            Already have an account? <Link to="/login" search={{ next }}>Sign in</Link>
          </>
        ) : (
          <>
            New to Monelle? <Link to="/signup" search={{ next }}>Create an account</Link>
          </>
        )}
      </p>
    </>
  )
}
