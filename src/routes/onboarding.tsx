import { useState, type ReactNode } from 'react'
import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Card, Field, btn, inputCls, parseAmount } from '~/components/ui'
import { getSessionUser } from '~/lib/auth.functions'
import { formatMoney as fmt } from '~/lib/format'
import { duration } from '~/lib/dates'
import { previewPlan, Answers, type AnswersInput, type OnboardingPreview } from '~/lib/onboarding'
import { finishOnboarding } from '~/lib/onboarding.functions'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { signOut } from '~/lib/sign-out'
import { listShares } from '~/lib/shared-data'

export const Route = createFileRoute('/onboarding')({
  beforeLoad: async () => {
    const user = await getSessionUser()
    if (!user) throw redirect({ to: '/login', replace: true })
    if (user.needsCode) throw redirect({ to: '/verify', replace: true })
    if (user.onboarded) throw redirect({ to: '/home', replace: true })
    return { user }
  },
  head: () => ({ meta: [{ title: 'Getting started · Monelle' }] }),
  component: Onboarding,
})

type AccountType = AnswersInput['accounts'][number]['type']
type DebtOwner = AnswersInput['debts'][number]['owner']

interface Draft {
  firstName: string
  situation: AnswersInput['situation'] | ''
  involvement: AnswersInput['involvement'] | ''
  /** shared: has children and shares their costs; own: has children, doesn't share costs; none: no children. */
  kids: 'shared' | 'own' | 'none' | null
  split: string
  pay: string
  support: boolean
  supAmt: string
  supDay: string
  rent: string
  utilities: string
  insurance: string
  phone: string
  groceries: string
  transport: string
  accounts: { name: string; type: AccountType; balance: string; owner: 'mine' | 'joint' }[]
  debts: { name: string; balance: string; rate: string; minimum: string; owner: DebtOwner }[]
  efMonthly: string
  goalTitle: string
  goalTarget: string
  goalMonthly: string
}

const fresh = (): Draft => ({
  firstName: '',
  situation: '',
  involvement: '',
  kids: null,
  split: '50',
  pay: '',
  support: false,
  supAmt: '',
  supDay: '5',
  rent: '',
  utilities: '',
  insurance: '',
  phone: '',
  groceries: '',
  transport: '',
  accounts: [{ name: 'Everyday account', type: 'checking', balance: '', owner: 'mine' }],
  debts: [],
  efMonthly: '100',
  goalTitle: '',
  goalTarget: '',
  goalMonthly: '',
})

const n = parseAmount
const clampInt = (v: string, lo: number, hi: number, dflt: number) => {
  const x = Math.round(n(v))
  return Number.isFinite(x) && v.trim() !== '' ? Math.min(hi, Math.max(lo, x)) : dflt
}

/** Draft (what she has typed) -> validated answers, or null if something is out of range. */
function toAnswers(d: Draft, fallbackName: string): Answers | null {
  const r = Answers.safeParse({
    firstName: d.firstName.trim() || fallbackName,
    situation: d.situation || 'prefer_not_to_say',
    involvement: d.involvement || 'new',
    sharesChildCosts: d.kids === 'shared',
    hasChildren: d.kids !== 'none',
    childSharePct: clampInt(d.split, 0, 100, 50),
    pay: Math.max(0, n(d.pay)),
    support: d.support && n(d.supAmt) > 0 ? { amount: n(d.supAmt), day: clampInt(d.supDay, 1, 28, 5) } : null,
    rent: Math.max(0, n(d.rent)),
    utilities: Math.max(0, n(d.utilities)),
    insurance: Math.max(0, n(d.insurance)),
    phone: Math.max(0, n(d.phone)),
    groceries: Math.max(0, n(d.groceries)),
    transport: Math.max(0, n(d.transport)),
    accounts: d.accounts.map((a) => ({ name: a.name.trim().slice(0, 60), type: a.type, balance: n(a.balance), owner: a.owner })),
    debts: d.debts.map((x) => ({ name: x.name.trim().slice(0, 60), balance: Math.max(0, n(x.balance)), rate: x.rate.trim() ? Math.min(100, Math.max(0, n(x.rate))) : null, minimum: Math.max(0, n(x.minimum)), owner: x.owner })),
    emergencyMonthly: Math.max(0, n(d.efMonthly)),
    goal: d.goalTitle.trim() && n(d.goalTarget) > 0 ? { title: d.goalTitle.trim().slice(0, 60), target: n(d.goalTarget), monthly: Math.max(0, n(d.goalMonthly)) } : null,
  })
  return r.success ? r.data : null
}
const EMPTY = toAnswers(fresh(), '')!

const STEPS = ['situation', 'involve', 'kids', 'income', 'fixed', 'variable', 'accounts', 'debts', 'goals'] as const

function Onboarding() {
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const profile = useQuery({
    queryKey: ['profile-name', user.id],
    queryFn: async () => (await getBrowserSupabase().from('profiles').select('first_name').eq('user_id', user.id).single()).data?.first_name ?? '',
  })
  const knownName = profile.data ?? ''
  const [d, setD] = useState<Draft>(fresh)
  const [step, setStep] = useState(0)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }))
  const parsed = toAnswers(d, knownName)
  const answers = parsed ?? EMPTY
  const P = previewPlan(answers)
  const name = d.firstName.trim() || knownName
  const k = STEPS[step]
  const done = step >= STEPS.length

  function validate(): string {
    if (!parsed) return 'One of the amounts looks too large. Please check it.'
    if (k === 'situation' && !name) return 'Tell us what to call you.'
    if (k === 'situation' && !d.situation) return 'Choose one to continue.'
    if (k === 'involve' && !d.involvement) return 'Choose one to continue.'
    if (k === 'kids' && d.kids === null) return 'Choose one of the three answers.'
    if (k === 'income' && !(n(d.pay) > 0 || (d.support && n(d.supAmt) > 0))) return 'Enter your monthly take-home pay.'
    return ''
  }

  const go = (to: number) => {
    setErr('')
    setStep(to)
    window.scrollTo(0, 0)
  }

  async function finish() {
    if (!parsed) return setErr('One of the amounts looks too large. Please go back and check it.')
    setBusy(true)
    setErr('')
    try {
      const r = await finishOnboarding({ data: answers })
      if (r.ok || r.reason === 'already_done') {
        await router.invalidate()
        await router.navigate({ to: '/home', replace: true })
        return
      }
      setErr(r.reason === 'signed_out' ? 'You’ve been signed out. Please sign in again.' : 'That didn’t save. Please try again.')
    } catch {
      setErr('That didn’t save. Please check your connection and try again.')
    }
    setBusy(false)
  }

  if (done)
    return (
      <Solo>
        <h1 className="text-[32px] leading-tight">Here’s your starting point{name ? `, ${name}` : ''}</h1>
        <Card className="mt-3.5 rounded-[28px] px-[22px] py-5">
          <p className="text-base text-soft">Each month you have</p>
          <p className="soft text-[52px] leading-[1.05]" data-testid="start-flexible">
            {fmt(P.flexibleAllowance)}
          </p>
          <p className="text-base text-soft">
            to spend freely. That’s about <b className="font-semibold text-ink">{fmt(P.weekly)} a week</b>.
          </p>
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[15px]">
            <span className="text-soft">Money coming in</span>
            <span className="text-right tabular-nums">{fmt(P.income)}</span>
            <span className="text-soft">Bills and essentials</span>
            <span className="text-right tabular-nums">− {fmt(P.essentials)}</span>
            <span className="text-soft">Saving</span>
            <span className="text-right tabular-nums">− {fmt(P.savings)}</span>
            <span className="text-soft">Safety cushion target</span>
            <span className="text-right tabular-nums">{fmt(P.emergencyTarget)}</span>
          </div>
        </Card>
        {P.shortfall > 0 && (
          <div className="mt-4">
            <PreviewAlert p={P} />
          </div>
        )}
        <div className="mt-3.5 rounded-[26px] bg-sage-bg px-5 py-[18px] text-sage-dark">
          <p className="text-[13px] font-bold tracking-[0.03em] uppercase">Your first stage · Steady</p>
          <p className="mt-2 text-base">You’ve already taken a big step just by setting up. Next: put your first month of bills aside, and record each support payment as it arrives.</p>
        </div>
        <p className="mt-3.5 text-center text-[13px] text-soft">General information, not financial or legal advice. You can change any of this later.</p>
        <p className="mt-2.5 text-[13px] text-amber" role="alert">
          {err}
        </p>
        <div className="mt-4 grid gap-2.5">
          <button type="button" className={btn('solid', 'md', 'min-h-14 text-[17px]')} onClick={() => void finish()} disabled={busy}>
            {busy ? 'Setting up…' : 'Go to my home'}
          </button>
          <button type="button" className={btn('ghost', 'md')} onClick={() => go(STEPS.length - 1)} disabled={busy}>
            Back
          </button>
        </div>
      </Solo>
    )

  let title: ReactNode = ''
  let sub = ''
  let body: ReactNode = null

  if (k === 'situation') {
    title = name ? `Hi ${name}. What’s brought you here?` : 'What’s brought you here?'
    sub = 'This helps Monelle speak to where you are. You can change it later.'
    body = (
      <>
        {!knownName && (
          <Field label="What should we call you?" htmlFor="ob_name">
            <input id="ob_name" className={inputCls} value={d.firstName} maxLength={80} autoComplete="given-name" onChange={(e) => set({ firstName: e.target.value })} />
          </Field>
        )}
        <Choice
          value={d.situation}
          onPick={(v) => set({ situation: v })}
          options={[
            ['separated', 'Separated', 'Living apart, things not finalized'],
            ['divorced', 'Divorced', ''],
            ['widowed', 'Widowed', ''],
            ['starting_fresh', 'Starting fresh', 'A new chapter of another kind'],
            ['prefer_not_to_say', 'Prefer not to say', ''],
          ]}
        />
      </>
    )
  } else if (k === 'involve') {
    title = 'Before this, how involved were you in household money?'
    sub = 'No wrong answers. Many people are figuring this out for the first time.'
    body = (
      <Choice
        value={d.involvement}
        onPick={(v) => set({ involvement: v })}
        options={[
          ['me', 'I handled most of it', ''],
          ['shared', 'We shared it', ''],
          ['partner', 'My partner handled most of it', ''],
          ['new', 'This is all new to me', ''],
        ]}
      />
    )
  } else if (k === 'kids') {
    title = 'Do you share costs for children with a former partner?'
    sub = 'If you do, Monelle can track who paid and who owes.'
    body = (
      <>
        <Choice
          value={d.kids ?? ''}
          onPick={(v) => set({ kids: v as Draft['kids'] })}
          options={[
            ['shared', 'Yes, we share costs', ''],
            ['own', 'I have children, but we don’t share costs', ''],
            ['none', 'I don’t have children', ''],
          ]}
        />
        {d.kids === 'shared' && (
          <div className="mt-4">
            <Field label="Your share of shared child costs (%)" htmlFor="ob_split">
              <input id="ob_split" className={inputCls} type="number" min={0} max={100} inputMode="numeric" value={d.split} onChange={(e) => set({ split: e.target.value })} />
            </Field>
          </div>
        )}
      </>
    )
  } else if (k === 'income') {
    title = 'What comes in each month?'
    sub = 'Use take-home pay, after tax.'
    body = (
      <>
        <MoneyRow id="pay" label="Your take-home pay" hint="Monthly" value={d.pay} onChange={(v) => set({ pay: v })} />
        <label className="flex cursor-pointer items-start gap-3 py-3">
          <input type="checkbox" className="mt-0.5 size-[22px] flex-none accent-sage" checked={d.support} onChange={(e) => set({ support: e.target.checked })} />
          <span>I receive child or spousal support</span>
        </label>
        {d.support && (
          <>
            <MoneyRow id="supAmt" label="Support amount" hint="Monthly" value={d.supAmt} onChange={(v) => set({ supAmt: v })} />
            <MoneyRow id="supDay" label="Usually arrives on day" value={d.supDay} onChange={(v) => set({ supDay: v })} plain />
          </>
        )}
      </>
    )
  } else if (k === 'fixed') {
    title = 'Your fixed monthly bills'
    sub = 'Enter your share only. If a bill is split, put what you pay. Leave blank if it doesn’t apply.'
    body = (
      <>
        <MoneyRow id="rent" label="Rent or mortgage" value={d.rent} onChange={(v) => set({ rent: v })} />
        <MoneyRow id="utilities" label="Utilities" hint="Power, water, internet" value={d.utilities} onChange={(v) => set({ utilities: v })} />
        <MoneyRow id="insurance" label="Insurance" value={d.insurance} onChange={(v) => set({ insurance: v })} />
        <MoneyRow id="phone" label="Phone & subscriptions" value={d.phone} onChange={(v) => set({ phone: v })} />
        <p className="mt-2 text-sm text-soft">Minimum debt payments are added from step 8.</p>
      </>
    )
  } else if (k === 'variable') {
    title = 'Everyday essentials'
    sub = 'Roughly what you spend in a normal month.'
    body = (
      <>
        <MoneyRow id="groceries" label="Groceries" value={d.groceries} onChange={(v) => set({ groceries: v })} />
        <MoneyRow id="transport" label="Transport" hint="Gas, transit, parking" value={d.transport} onChange={(v) => set({ transport: v })} />
      </>
    )
  } else if (k === 'accounts') {
    title = 'Your accounts'
    sub = 'Tag each one: Mine or Joint. Joint accounts are kept out of your own net position.'
    const upd = (i: number, patch: Partial<Draft['accounts'][number]>) => set({ accounts: d.accounts.map((a, j) => (j === i ? { ...a, ...patch } : a)) })
    body = (
      <>
        {d.accounts.map((a, i) => (
          <div key={i} className="grid grid-cols-2 items-end gap-2 border-t border-line py-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_40px]">
            <Small label="Name" className="col-span-2 sm:col-span-1">
              <input className={edCls} value={a.name} aria-label={`Account ${i + 1} name`} onChange={(e) => upd(i, { name: e.target.value })} />
            </Small>
            <Small label="Type">
              <select className={edCls} value={a.type} aria-label={`Account ${i + 1} type`} onChange={(e) => upd(i, { type: e.target.value as AccountType })}>
                {(['checking', 'savings', 'retirement', 'other'] as const).map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </Small>
            <Small label="Balance">
              <input className={edCls} type="number" inputMode="decimal" placeholder="$0" value={a.balance} aria-label={`Account ${i + 1} balance`} onChange={(e) => upd(i, { balance: e.target.value })} />
            </Small>
            <RemoveBtn label={`Remove account ${i + 1}`} onClick={() => set({ accounts: d.accounts.filter((_, j) => j !== i) })} />
            <div className="col-span-full flex gap-2">
              {(['mine', 'joint'] as const).map((o) => (
                <button key={o} type="button" aria-pressed={a.owner === o} onClick={() => upd(i, { owner: o })} className={chipCls(a.owner === o)}>
                  {o === 'mine' ? 'Mine' : 'Joint'}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button type="button" className={btn('ghost', 'sm')} onClick={() => set({ accounts: [...d.accounts, { name: '', type: 'savings', balance: '', owner: 'mine' }] })}>
          Add an account
        </button>
      </>
    )
  } else if (k === 'debts') {
    title = 'Anything you owe?'
    sub = 'Cards, loans, overdrafts. Tag who it belongs to. Skip if none.'
    const upd = (i: number, patch: Partial<Draft['debts'][number]>) => set({ debts: d.debts.map((a, j) => (j === i ? { ...a, ...patch } : a)) })
    body = (
      <>
        {d.debts.map((x, i) => (
          <div key={i} className="grid grid-cols-2 items-end gap-2 border-t border-line py-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,.8fr)_minmax(0,1fr)_40px]">
            <Small label="Name" className="col-span-2 sm:col-span-1">
              <input className={edCls} value={x.name} aria-label={`Debt ${i + 1} name`} onChange={(e) => upd(i, { name: e.target.value })} />
            </Small>
            <Small label="Balance">
              <input className={edCls} type="number" inputMode="decimal" placeholder="$0" value={x.balance} aria-label={`Debt ${i + 1} balance`} onChange={(e) => upd(i, { balance: e.target.value })} />
            </Small>
            <Small label="Rate %">
              <input className={edCls} type="number" inputMode="decimal" value={x.rate} aria-label={`Debt ${i + 1} interest rate`} onChange={(e) => upd(i, { rate: e.target.value })} />
            </Small>
            <Small label="Min/mo">
              <input className={edCls} type="number" inputMode="decimal" placeholder="$0" value={x.minimum} aria-label={`Debt ${i + 1} minimum payment`} onChange={(e) => upd(i, { minimum: e.target.value })} />
            </Small>
            <Small label="Whose">
              <select className={edCls} value={x.owner} aria-label={`Debt ${i + 1} owner`} onChange={(e) => upd(i, { owner: e.target.value as DebtOwner })}>
                <option value="mine">Mine</option>
                <option value="joint">Joint</option>
                <option value="former_partner">Former partner</option>
              </select>
            </Small>
            <RemoveBtn label={`Remove debt ${i + 1}`} onClick={() => set({ debts: d.debts.filter((_, j) => j !== i) })} />
          </div>
        ))}
        <button type="button" className={btn('ghost', 'sm')} onClick={() => set({ debts: [...d.debts, { name: '', balance: '', rate: '', minimum: '', owner: 'mine' }] })}>
          Add a debt
        </button>
        <p className="mt-2.5 text-sm text-soft">Minimums on debts that are Mine go into your fixed bills.</p>
      </>
    )
  } else if (k === 'goals') {
    title = 'Last one: what would you like to save for?'
    sub = 'Start small. Even a little each month builds a cushion.'
    body = (
      <>
        <MoneyRow
          id="efMonthly"
          label="How much can you put into your safety cushion each month?"
          hint={`A monthly amount, not the total. Monelle sets the total for you: 3 months of essentials, which is ${fmt(P.emergencyTarget)}. You can change it later on Goals.`}
          value={d.efMonthly}
          onChange={(v) => set({ efMonthly: v })}
        />
        <div className="mt-3">
          <Field label="Another goal (optional)" htmlFor="ob_goalTitle">
            <input id="ob_goalTitle" className={inputCls} value={d.goalTitle} maxLength={60} placeholder="e.g. Kids summer camp" onChange={(e) => set({ goalTitle: e.target.value })} />
          </Field>
        </div>
        <MoneyRow id="goalTarget" label="Total you want to reach" value={d.goalTarget} onChange={(v) => set({ goalTarget: v })} />
        <MoneyRow id="goalMonthly" label="Save each month" value={d.goalMonthly} onChange={(v) => set({ goalMonthly: v })} />
        <div className="mt-4" aria-live="polite">
          <PreviewAlert p={P} />
        </div>
      </>
    )
  }

  return (
    <Solo>
      <div className="flex items-center gap-2" aria-hidden="true">
        <span className="flex-none text-sm font-semibold text-soft">
          Step {step + 1} of {STEPS.length}
        </span>
        <div className="flex flex-1 gap-1">
          {STEPS.map((s, i) => (
            <i key={s} className={`h-1.5 flex-1 rounded-[9px] ${i <= step ? 'bg-sage' : 'bg-track'}`} />
          ))}
        </div>
      </div>
      <p className="sr-only">
        Step {step + 1} of {STEPS.length}
      </p>
      <h1 className="mt-6 text-[30px] leading-tight">{title}</h1>
      <p className="mt-2 mb-[22px] text-[17px] text-soft">{sub}</p>
      {body}
      <p className="mt-2.5 text-[13px] text-amber" role="alert">
        {err}
      </p>
      <div className="mt-6 grid gap-2.5">
        <button
          type="button"
          className={btn('solid', 'md', 'min-h-14 text-[17px]')}
          onClick={() => {
            const e = validate()
            if (e) setErr(e)
            else go(step + 1)
          }}
        >
          {step === STEPS.length - 1 ? 'See my plan' : 'Continue'}
        </button>
        {step === 0 ? (
          <Link to="/" className={btn('ghost', 'md')}>
            Cancel
          </Link>
        ) : (
          <button type="button" className={btn('ghost', 'md')} onClick={() => go(step - 1)}>
            Back
          </button>
        )}
      </div>
    </Solo>
  )
}

function PreviewAlert({ p }: { p: OnboardingPreview }) {
  const ef = p.emergencyReached ? 'Your savings already cover your safety cushion.' : p.emergencyMonths ? `At this rate you’d reach your ${fmt(p.emergencyTarget)} safety cushion in about ${duration(p.emergencyMonths)}.` : ''
  if (p.shortfall > 0)
    return (
      <Alert tone="warn">
        <p>
          <b>Your plan is {fmt(p.shortfall)} short each month.</b> Money in: {fmt(p.income)}. Bills and essentials: {fmt(p.essentials)}. Saving: {fmt(p.savings)}. More is going out than coming in. Try smaller monthly savings above. You can raise them later.
        </p>
      </Alert>
    )
  return (
    <Alert tone="ok">
      <p>
        That leaves <b>{fmt(p.flexibleAllowance)}</b> a month of flexible money, about {fmt(p.weekly)} a week. {ef}
      </p>
    </Alert>
  )
}

const edCls = 'min-h-11 w-full rounded-[14px] border border-line bg-card px-3 py-2 text-base'
const chipCls = (on: boolean) => `min-h-11 rounded-full px-3.5 py-2 text-[15px] font-semibold ${on ? 'border-2 border-sage-bar bg-sage-bg text-sage-dark' : 'bg-card shadow-card'}`

function Solo({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  return (
    <main className="grid min-h-screen content-start justify-items-center px-5 pt-[calc(30px+env(safe-area-inset-top))] pb-10 sm:px-[5vw] md:pt-[60px]">
      <div className="w-full max-w-[560px]">
        <SharedBanner />
        {children}
        <p className="mt-10 text-center text-sm text-soft">
          Not a good time?{' '}
          <button type="button" className="min-h-9 font-semibold text-sage underline underline-offset-3" onClick={() => void signOut(qc)}>
            Sign out
          </button>{' '}
          and come back later.
        </p>
      </div>
    </main>
  )
}

/** For a trusted helper who has no Monelle of their own: a way straight to what's shared with them. */
function SharedBanner() {
  const { user } = Route.useRouteContext()
  const shares = useQuery({ queryKey: ['shares', user.id], queryFn: () => listShares(getBrowserSupabase(), user.id) })
  if (!shares.data?.length) return null
  return (
    <div className="mb-6 rounded-[20px] bg-slate-bg px-4 py-3 text-sm text-slate">
      <p>
        <b className="text-ink">Someone shared parts of their Monelle with you.</b> You don’t need to set up your own to see it.
      </p>
      <Link to="/shared" className="mt-2 inline-block font-semibold text-sage">
        See what’s shared with me →
      </Link>
    </div>
  )
}


function Choice<V extends string>({ value, onPick, options }: { value: string; onPick: (v: V) => void; options: [V, string, string][] }) {
  return (
    <div className="grid gap-2.5" role="radiogroup">
      {options.map(([v, label, hint]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onPick(v)}
          className={`flex min-h-16 items-center gap-3.5 rounded-[22px] px-[18px] py-3.5 text-left ${value === v ? 'border-2 border-peach-bar bg-peach' : 'border-2 border-transparent bg-card shadow-card'}`}
        >
          <span className={`size-[22px] flex-none rounded-full border-2 ${value === v ? 'border-amber bg-amber shadow-[inset_0_0_0_3px_var(--peach)]' : 'border-sand'}`} />
          <span className="min-w-0">
            <b className="block text-[17px] font-semibold">{label}</b>
            {hint && <span className="block text-sm text-soft">{hint}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}

function MoneyRow({ id, label, hint, value, onChange, plain }: { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void; plain?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_120px] items-center gap-2.5 py-2 sm:grid-cols-[minmax(0,1fr)_150px]">
      <label htmlFor={`ob_${id}`}>
        <span className="font-semibold">{label}</span>
        {hint && (
          <>
            <br />
            <span className="text-sm text-soft">{hint}</span>
          </>
        )}
      </label>
      <input
        id={`ob_${id}`}
        className={`${inputCls} text-right`}
        type="number"
        inputMode={plain ? 'numeric' : 'decimal'}
        min={plain ? 1 : 0}
        max={plain ? 28 : undefined}
        placeholder={plain ? undefined : '$0'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

function Small({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <div className="text-xs font-semibold text-soft">{label}</div>
      {children}
    </div>
  )
}

function RemoveBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="order-first col-span-full h-[30px] w-10 justify-self-end text-[22px] text-soft sm:order-none sm:col-span-1 sm:h-[42px]">
      ×
    </button>
  )
}
