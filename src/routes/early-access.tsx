import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { Email, btnCls, inputCls } from '~/components/AuthForm'
import { LegalLinks } from '~/components/LegalPage'
import { Logo } from '~/components/Logo'
import { LoadingText } from '~/components/PageLoading'
import { Sunrise } from '~/components/Sunrise'
import { btn } from '~/components/ui'
import { INVITE_TOKEN } from '~/lib/early-access'
import { joinEarlyAccess, leaveEarlyAccess } from '~/lib/early-access.functions'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { shareMeta } from '~/lib/share-meta'
import { withTimeLimit } from '~/lib/time-limit'

const Search = z.object({
  /** From "Leave the list" in her invitation email. */
  leave: z.string().regex(INVITE_TOKEN).optional().catch(undefined),
  /** Her invitation link didn't work any more. */
  old: z.boolean().optional().catch(undefined),
})

/** Where Instagram and other posts send people: she leaves her email, and we invite a few people at a time. */
export const Route = createFileRoute('/early-access')({
  validateSearch: Search,
  head: () => ({ meta: shareMeta('Early access · Monelle', '/early-access') }),
  component: EarlyAccess,
})

function EarlyAccess() {
  const { leave, old } = Route.useSearch()
  const [joined, setJoined] = useState(false)
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col bg-bg">
      <Sunrise className="h-[clamp(190px,30vh,280px)]" />
      <div className="relative -mt-8 flex flex-1 flex-col gap-3.5 rounded-t-[32px] bg-bg px-6 pt-7 pb-[calc(28px+env(safe-area-inset-bottom))]">
        {leave ? <Leave token={leave} /> : joined ? <Joined /> : <Join old={!!old} onDone={() => setJoined(true)} />}
        <LegalLinks className="mt-1 justify-center" />
      </div>
    </main>
  )
}

const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="rounded-[12px] bg-rose-bg px-3.5 py-2.5 text-[15px] text-rose">
    {children}
  </p>
)

function Join({ old, onDone }: { old: boolean; onDone: () => void }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const parsed = Email.safeParse(email.trim())
    if (!parsed.success) return setError(parsed.error.issues[0]!.message)
    setBusy(true)
    try {
      const answer = await withTimeLimit(joinEarlyAccess({ data: { email: parsed.data } }))
      if (answer === 'ok') return onDone()
      setError(answer === 'busy' ? 'A lot of people are joining right now, so you’re not on the list yet. Please try again in an hour.' : `You’re not on the list yet. ${whatNow(null, 'Join the list')}`)
    } catch (err) {
      reportFailure('sign-in', err, { signedOut: true })
      // It may have gone through. Joining twice does no harm.
      setError(`We don’t know if that worked. ${whatNow(err, 'Join the list')}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Logo />
      <h1 className="text-[34px] leading-[1.1]">Your money, figured out together.</h1>
      <p className="text-[17px] leading-[1.45] text-soft">Monelle is the money companion for women starting a new chapter on their own. See what you can spend, what’s coming up and what to do next. We’re letting people in a few at a time.</p>
      {old && (
        <p role="status" className="rounded-[18px] bg-peach px-4 py-3 text-amber">
          That invitation has run out, or it was already used. If you’ve made your account, tap Sign in below. If not, join the list again and we’ll send you a new one.
        </p>
      )}
      <form onSubmit={onSubmit} noValidate className="grid gap-3">
        <label className="grid gap-1.5">
          <span className="text-base font-semibold">Your email</span>
          <input className={inputCls} type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-describedby="early-note" />
        </label>
        {error && <Problem>{error}</Problem>}
        <button className={btnCls} disabled={busy}>
          {busy ? <LoadingText then="Still trying…">One moment…</LoadingText> : 'Join the list'}
        </button>
        <p id="early-note" className="text-sm text-soft">
          Use an email only you can open. We’ll only write about your invitation, and you can leave the list from that email.
        </p>
      </form>
      <div className="min-h-2 flex-1" />
      {/* A full page load: /demo turns on demo mode on the server, then opens Home. */}
      <a href="/demo" className="inline-flex min-h-11 items-center self-center text-base font-semibold">
        See an example first
      </a>
      <p className="text-center text-[15px] text-soft">
        Already have an account?{' '}
        <Link to="/login" className="inline-flex min-h-11 items-center font-semibold">
          Sign in
        </Link>
      </p>
    </>
  )
}

function Joined() {
  return (
    <>
      <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-sage text-on-sage">
        <svg width="30" height="30" viewBox="0 0 24 24">
          <path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <div role="status" className="grid gap-3.5">
        <h1 className="text-[34px] leading-[1.1]">You’re on the list.</h1>
        <p className="text-[17px] leading-[1.45] text-soft">You won’t get an email today. We’ll write to you when it’s your turn, so there’s nothing else to do for now.</p>
      </div>
      <div className="rounded-[22px] bg-sage-bg px-5 py-[18px] text-sage-dark">
        <h2 className="font-sans text-[17px] font-semibold">What to look for</h2>
        <p className="mt-1">
          An email from <b className="font-semibold">Monelle</b> called “Your invitation is ready”. It won’t mention money in the subject.
        </p>
      </div>
      <div className="min-h-2 flex-1" />
      <a href="/demo" className={btn('plain', 'md', 'min-h-14 text-[17px]')}>
        See an example of Monelle
      </a>
    </>
  )
}

/** A button, not straight away: some email apps open every link to check it. */
function Leave({ token }: { token: string }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'failed'>('ask')
  if (state === 'done')
    return (
      <div role="status" className="grid gap-3.5">
        <h1 className="text-[34px] leading-[1.1]">You’re off the list.</h1>
        <p className="text-[17px] text-soft">We’ve deleted your email from it, and your invitation no longer works. You can close this page.</p>
      </div>
    )
  return (
    <>
      <Logo />
      <h1 className="text-[34px] leading-[1.1]">Leave the list?</h1>
      <p className="text-[17px] leading-[1.45] text-soft">We’ll delete your email from the list, and your invitation will stop working. If you already made an account, it stays as it is.</p>
      {state === 'failed' && <Problem>You may still be on the list. {whatNow(null, 'Leave the list')}</Problem>}
      <button
        type="button"
        className={btnCls}
        disabled={state === 'busy'}
        onClick={async () => {
          setState('busy')
          const ok = await withTimeLimit(leaveEarlyAccess({ data: { token } })).catch(() => false)
          setState(ok ? 'done' : 'failed')
        }}
      >
        {state === 'busy' ? <LoadingText then="Still trying…">One moment…</LoadingText> : 'Leave the list'}
      </button>
    </>
  )
}
