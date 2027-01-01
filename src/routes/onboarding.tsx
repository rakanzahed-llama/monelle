import { useState, type ReactNode } from 'react'
import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Card, Field, btn, inputCls, parseAmount } from '~/components/ui'
import { getSessionUser } from '~/lib/auth.functions'
import { withTimeLimit } from '~/lib/time-limit'
import { formatMoney as fmt } from '~/lib/format'
import { duration } from '~/lib/dates'
import { previewPlan, Answers, type AnswersInput, type BillKey, type OnboardingPreview } from '~/lib/onboarding'
import { BILL_EVERY, readEvery, DAY_OPTIONS, isDate, readDay } from '~/lib/days'
import { monthlyFromBill } from '~/lib/finance'
import { NoIncomeSteps, coverText } from '~/components/NoIncome'
import { whatNow } from '~/lib/failures'
import { reportFailure } from '~/lib/report-failure'
import { finishOnboarding } from '~/lib/onboarding.functions'
import { getBrowserSupabase } from '~/lib/supabase/client'
import { signOut } from '~/lib/sign-out'
import { listShares } from '~/lib/shared-data'

export const Route = createFileRoute('/onboarding')({
  beforeLoad: async () => {
    const user = await withTimeLimit(getSessionUser())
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
  /** shared: has children and shares their costs; own: has children, doesn't share costs; grown: they're adults; none: no children. */
  kids: 'shared' | 'own' | 'grown' | 'none' | null
  split: string
  /** Asked only for "Starting fresh" and "Prefer not to say". */
  partner: boolean | null
  /** She has no money coming in right now. */
  noPay: boolean
  pay: string
  payEvery: 'monthly' | 'two_weeks' | 'weekly'
  payDay: string
  nextPay: string
  billDays: Partial<Record<BillKey, string>>
  /** Months between payments, once she says a bill isn't monthly, and the next date it's due. */
  billEvery: Partial<Record<BillKey, string>>
  billNext: Partial<Record<BillKey, string>>
  support: boolean
  supAmt: string
  supDay: string
  rent: string
  utilities: string
  insurance: string
  phone: string
  childcare: string
  supportPaid: string
  streaming: string
  health: string
  household: string
  pets: string
  legal: string
  groceries: string
  transport: string
  kidsCosts: string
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
  partner: null,
  noPay: false,
  pay: '',
  payEvery: 'monthly',
  payDay: '',
  nextPay: '',
  billDays: {},
  billEvery: {},
  billNext: {},
  support: false,
  supAmt: '',
  supDay: '',
  rent: '',
  utilities: '',
  insurance: '',
  phone: '',
  childcare: '',
  supportPaid: '',
  streaming: '',
  health: '',
  household: '',
  pets: '',
  legal: '',
  groceries: '',
  transport: '',
  kidsCosts: '',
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

/** "Starting fresh" and "Prefer not to say" don't tell us whether there is a former partner, so setup asks. */
const asksPartner = (d: Draft) => d.situation === 'starting_fresh' || d.situation === 'prefer_not_to_say'
/** No former partner to ask about: she is widowed, or said she shares nothing with one. */
const onHerOwn = (d: Draft) => d.situation === 'widowed' || (asksPartner(d) && d.partner === false)

/** She has children she looks after or pays for (not grown up). */
const hasYoungKids = (d: Draft) => d.kids === 'shared' || d.kids === 'own'

/** Draft (what she has typed) -> validated answers, or null if something is out of range. */
function toAnswers(d: Draft, fallbackName: string): Answers | null {
  // With no former partner, the questions about one aren't asked, so earlier answers to them don't count.
  const alone = onHerOwn(d)
  const days = Object.fromEntries(Object.entries(d.billDays).flatMap(([key, v]) => (readDay(v) ? [[key, readDay(v)]] : [])))
  const r = Answers.safeParse({
    firstName: d.firstName.trim() || fallbackName,
    situation: d.situation || 'prefer_not_to_say',
    involvement: d.involvement || 'new',
    sharesChildCosts: d.kids === 'shared' && !alone,
    // Grown-up children: no childcare, school costs or child support, so Monelle leaves those out.
    hasChildren: d.kids !== 'none' && d.kids !== 'grown',
    childSharePct: clampInt(d.split, 0, 100, 50),
    hasFormerPartner: asksPartner(d) ? d.partner : null,
    pay: d.noPay ? 0 : Math.max(0, n(d.pay)),
    payEvery: d.payEvery,
    payDay: readDay(d.payDay),
    nextPayOn: isDate(d.nextPay) ? d.nextPay : null,
    support: !alone && !d.noPay && d.support && n(d.supAmt) > 0 ? { amount: n(d.supAmt), day: readDay(d.supDay) } : null,
    billDays: days,
    billEvery: Object.fromEntries(Object.entries(d.billEvery).flatMap(([key, v]) => (readEvery(v) > 1 ? [[key, readEvery(v)]] : []))),
    billNext: Object.fromEntries(Object.entries(d.billNext).filter(([, v]) => isDate(v))),
    rent: Math.max(0, n(d.rent)),
    utilities: Math.max(0, n(d.utilities)),
    insurance: Math.max(0, n(d.insurance)),
    phone: Math.max(0, n(d.phone)),
    // Child costs only count while she says she has children.
    childcare: hasYoungKids(d) ? Math.max(0, n(d.childcare)) : 0,
    supportPaid: alone ? 0 : Math.max(0, n(d.supportPaid)),
    streaming: Math.max(0, n(d.streaming)),
    health: Math.max(0, n(d.health)),
    household: Math.max(0, n(d.household)),
    pets: Math.max(0, n(d.pets)),
    legal: Math.max(0, n(d.legal)),
    groceries: Math.max(0, n(d.groceries)),
    transport: Math.max(0, n(d.transport)),
    kidsCosts: hasYoungKids(d) ? Math.max(0, n(d.kidsCosts)) : 0,
    accounts: d.accounts.map((a) => ({ name: a.name.trim().slice(0, 60), type: a.type, balance: n(a.balance), owner: a.owner })),
    debts: d.debts.map((x) => ({ name: x.name.trim().slice(0, 60), balance: Math.max(0, n(x.balance)), rate: x.rate.trim() ? Math.min(100, Math.max(0, n(x.rate))) : null, minimum: Math.max(0, n(x.minimum)), minimumChecked: x.minimum.trim() !== '', owner: alone && x.owner === 'former_partner' ? 'joint' : x.owner })),
    emergencyMonthly: Math.max(0, n(d.efMonthly)),
    goal: d.goalTitle.trim() && n(d.goalTarget) > 0 ? { title: d.goalTitle.trim().slice(0, 60), target: n(d.goalTarget), monthly: Math.max(0, n(d.goalMonthly)) } : null,
  })
  return r.success ? r.data : null
}
const EMPTY = toAnswers(fresh(), '')!

/** Account kinds in everyday words. */
const KIND = { checking: 'Everyday account', savings: 'Savings', retirement: 'Retirement or pension', other: 'Something else' } as const

const STEPS = ['situation', 'involve', 'kids', 'income', 'fixed', 'variable', 'other', 'accounts', 'debts', 'goals'] as const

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
  const set = (patch: Partial<Draft>) => {
    setErr('')
    setD((x) => ({ ...x, ...patch }))
  }
  const parsed = toAnswers(d, knownName)
  const answers = parsed ?? EMPTY
  const P = previewPlan(answers)
  const name = d.firstName.trim() || knownName
  const k = STEPS[step]
  const done = step >= STEPS.length
  const alone = onHerOwn(d)

  function validate(): string {
    if (!parsed) return 'One of the amounts looks too large. Please check it.'
    if (k === 'situation' && !name) return 'Tell us what to call you.'
    if (k === 'situation' && !d.situation) return 'Choose one to continue.'
    if (k === 'situation' && asksPartner(d) && d.partner === null) return 'Choose Yes or No to continue.'
    if (k === 'involve' && !d.involvement) return 'Choose one to continue.'
    if (k === 'kids' && d.kids === null) return 'Choose one to continue.'
    if (k === 'income' && !d.noPay && !(n(d.pay) > 0 || (!alone && d.support && n(d.supAmt) > 0))) return 'Type how much comes in. If nothing does, tick “I don’t have money coming in right now”.'
    if (k === 'goals' && d.goalTitle.trim() && !(n(d.goalTarget) > 0)) return `How much will “${d.goalTitle.trim()}” cost? A guess is fine. To skip it for now, clear its name.`
    return ''
  }

  /** Everything one bill row needs: its amount, and when it comes. */
  const billRow = (key: BillKey) => ({
    id: key,
    value: d[key],
    onChange: (v: string) => set({ [key]: v }),
    day: d.billDays[key] ?? '',
    onDay: (v: string) => setD((x) => ({ ...x, billDays: { ...x.billDays, [key]: v } })),
    every: d.billEvery[key],
    onEvery: (v: string) => setD((x) => ({ ...x, billEvery: { ...x.billEvery, [key]: v } })),
    next: d.billNext[key] ?? '',
    onNext: (v: string) => setD((x) => ({ ...x, billNext: { ...x.billNext, [key]: v } })),
  })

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
      setErr(r.reason === 'signed_out' ? 'You’ve been signed out. Please sign in again.' : `That didn’t save. ${whatNow(null, 'Go to my home')}`)
    } catch (e) {
      reportFailure('setup', e)
      setErr(`That didn’t save. ${whatNow(e, 'Go to my home')}`)
    }
    setBusy(false)
  }

  if (done)
    return (
      <Solo>
        <h1 className="text-[32px] leading-tight">Here’s your starting point{name ? `, ${name}` : ''}</h1>
        {P.income === 0 ? (
          <>
            <Card className="mt-3.5 rounded-[28px] px-[22px] py-5" data-testid="start-no-income">
              <p className="text-base text-soft">A month of bills, groceries and transport</p>
              <p className="soft text-[52px] leading-[1.05]">{fmt(P.essentials)}</p>
              {coverText(P.covered) && <p className="mt-1 text-base">{coverText(P.covered)}</p>}
              <p className="mt-2 text-[15px] text-soft">Knowing this number helps when you ask for help or look for work. When money starts coming in, open What’s mine and tap Add income.</p>
            </Card>
            <div className="mt-3.5 rounded-[26px] bg-sage-bg px-5 py-[18px] text-sage-dark">
              <p className="text-[13px] font-bold tracking-[0.03em] uppercase">What to do first</p>
              <NoIncomeSteps />
            </div>
          </>
        ) : (
          <>
        <Card className="mt-3.5 rounded-[28px] px-[22px] py-5">
          <p className="text-base text-soft">Your spending money each month</p>
          <p className="soft text-[52px] leading-[1.05]" data-testid="start-flexible">
            {fmt(P.flexibleAllowance)}
          </p>
          <p className="text-base text-soft">
            That’s about <b className="font-semibold text-ink">{fmt(P.weekly)} a week</b>.
          </p>
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[15px]">
            <span className="text-soft">Money coming in</span>
            <span className="text-right tabular-nums">{fmt(P.income)}</span>
            <span className="text-soft">Bills, groceries and transport</span>
            <span className="text-right tabular-nums">− {fmt(P.essentials)}</span>
            <span className="text-soft">Saving</span>
            <span className="text-right tabular-nums">− {fmt(P.savings)}</span>
            <span className="text-soft">Safety cushion to aim for</span>
            <span className="text-right tabular-nums">{fmt(P.emergencyTarget)}</span>
          </div>
        </Card>
        {P.debtsToCheck.length > 0 && (
          <div className="mt-3.5 rounded-[22px] bg-peach px-4 py-3.5 text-[15px] text-amber" data-testid="start-debts">
            <p>
              <b>This may look higher than it really is.</b> You weren’t sure what you pay each month on {P.debtsToCheck.length === 1 ? P.debtsToCheck[0] : 'your debts'}. You can add it on Home when you find out.
            </p>
          </div>
        )}
        {P.shortfall > 0 && (
          <div className="mt-4">
            <PreviewAlert p={P} />
          </div>
        )}
        <div className="mt-3.5 rounded-[26px] bg-sage-bg px-5 py-[18px] text-sage-dark">
          <p className="text-[13px] font-bold tracking-[0.03em] uppercase">What’s next</p>
          <p className="mt-2 text-base">You’ve already taken a big step just by setting up. Next: put your first month of bills aside{!alone && d.support ? ', and record each support payment as it arrives' : ''}.</p>
        </div>
          </>
        )}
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

  const hasKids = hasYoungKids(d)
  let title: ReactNode = ''
  let sub = ''
  let body: ReactNode = null

  if (k === 'situation') {
    title = name ? `Hi ${name}. What’s brought you here?` : 'What’s brought you here?'
    sub = 'This helps Monelle talk about what matters to you. You can change it later.'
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
            ['separated', 'Separated', 'Living apart, nothing final yet'],
            ['divorced', 'Divorced', ''],
            ['widowed', 'Widowed', ''],
            ['starting_fresh', 'Starting fresh', 'Another big change'],
            ['prefer_not_to_say', 'Prefer not to say', ''],
          ]}
        />
        {asksPartner(d) && (
          <fieldset className="mt-5" data-testid="ask-partner">
            <legend className="mb-1 text-[17px] font-semibold">Do you share money, bills or children with a former partner?</legend>
            <p className="mb-3 text-[15px] text-soft">Say yes if one of you pays the other support, too. If no, Monelle leaves those parts out.</p>
            <Choice
              value={d.partner === null ? '' : d.partner ? 'yes' : 'no'}
              onPick={(v) => set({ partner: v === 'yes' })}
              options={[
                ['yes', 'Yes', ''],
                ['no', 'No', ''],
              ]}
            />
          </fieldset>
        )}
      </>
    )
  } else if (k === 'involve') {
    title = 'Before this, who looked after the money at home?'
    sub = 'No wrong answers. Many people are figuring this out for the first time.'
    body = (
      <Choice
        value={d.involvement}
        onPick={(v) => set({ involvement: v })}
        options={[
          ['me', 'Mostly me', ''],
          ['shared', 'Both of us', ''],
          ['partner', 'Mostly my partner', ''],
          ['new', 'This is all new to me', ''],
        ]}
      />
    )
  } else if (k === 'kids') {
    title = 'Do you have children?'
    sub = alone
      ? 'So Monelle only asks about costs you really have.'
      : 'So Monelle only asks about costs you really have. If you share costs like school or clothes with a former partner, it can keep track of who paid.'
    body = (
      <>
        <Choice
          value={alone && d.kids === 'shared' ? 'own' : (d.kids ?? '')}
          onPick={(v) => set({ kids: v as Draft['kids'] })}
          options={
            alone
              ? [
                  ['own', 'Yes, I look after them', ''],
                  ['grown', 'Yes, but they’re grown up', 'No childcare or school costs'],
                  ['none', 'No', ''],
                ]
              : [
                  ['shared', 'Yes, and we share their costs', 'You and your former partner'],
                  ['own', 'Yes, but we don’t share their costs', ''],
                  ['grown', 'Yes, but they’re grown up', 'No childcare, school costs or child support'],
                  ['none', 'No', ''],
                ]
          }
        />
        {d.kids === 'shared' && !alone && (
          <div className="mt-4">
            <Field label="How much of these costs do you pay? (%)" htmlFor="ob_split">
              <input id="ob_split" className={inputCls} type="number" min={0} max={100} inputMode="numeric" value={d.split} onChange={(e) => set({ split: e.target.value })} />
            </Field>
          </div>
        )}
      </>
    )
  } else if (k === 'income') {
    title = 'How much money comes in each month?'
    sub = 'Use what lands in your bank account, after tax. A rough amount is fine.'
    body = (
      <>
        {!d.noPay && (
          <>
            <label htmlFor="ob_payEvery" className="block pt-1 font-semibold">
              How often are you paid?
            </label>
            <select id="ob_payEvery" className={`${inputCls} mt-1.5 mb-1.5`} value={d.payEvery} onChange={(e) => set({ payEvery: e.target.value as Draft['payEvery'] })}>
              <option value="monthly">Once a month</option>
              <option value="two_weeks">Every two weeks</option>
              <option value="weekly">Every week</option>
            </select>
            <MoneyRow id="pay" label={d.payEvery === 'monthly' ? 'Your pay, pension or benefits each month' : 'Your pay, pension or benefits each time'} hint="After tax" value={d.pay} onChange={(v) => set({ pay: v })} />
            {d.payEvery === 'monthly' ? (
              <DayRow id="payDay" label="Which day does it arrive?" value={d.payDay} onChange={(v) => set({ payDay: v })} />
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_150px] items-center gap-2.5 py-2">
                <label htmlFor="ob_nextPay">
                  <span className="font-semibold">Your next pay day</span>
                  <br />
                  <span className="text-sm text-soft">Leave it empty if you’re not sure</span>
                </label>
                <input id="ob_nextPay" type="date" className={inputCls} value={d.nextPay} onChange={(e) => set({ nextPay: e.target.value })} />
              </div>
            )}
          </>
        )}
        {!alone && !d.noPay && (
          <label className="flex cursor-pointer items-start gap-3 py-3">
            <input type="checkbox" className="mt-0.5 size-[22px] flex-none accent-sage" checked={d.support} onChange={(e) => set({ support: e.target.checked })} />
            <span>My former partner pays me {hasKids ? 'child or spousal support' : 'support'}</span>
          </label>
        )}
        {!alone && !d.noPay && d.support && (
          <>
            <MoneyRow id="supAmt" label="Support each month" value={d.supAmt} onChange={(v) => set({ supAmt: v })} />
            <DayRow id="supDay" label="Which day does support usually arrive?" value={d.supDay} onChange={(v) => set({ supDay: v })} />
          </>
        )}
        <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-[18px] bg-warm px-4 py-3">
          <input
            type="checkbox"
            className="mt-0.5 size-[22px] flex-none accent-sage"
            checked={d.noPay}
            onChange={(e) => {
              // Saving can wait while nothing is coming in. Only the suggested amount changes, never one she typed.
              const on = e.target.checked
              set({ noPay: on, ...(on && d.efMonthly === '100' ? { efMonthly: '' } : !on && d.efMonthly === '' ? { efMonthly: '100' } : {}) })
            }}
          />
          <span>
            I don’t have money coming in right now
            <span className="block text-sm text-soft">That’s OK. Monelle can still help you plan. Add it later, when it starts.</span>
          </span>
        </label>
      </>
    )
  } else if (k === 'fixed') {
    title = 'Your bills each month'
    sub = 'If you split a bill, put only what you pay. Leave a box empty if you don’t have that bill. Type an amount, and Monelle asks when it’s due.'
    body = (
      <>
        <BillRow label="Rent or mortgage" {...billRow('rent')} />
        <BillRow label="Utilities" hint="Power, water, internet" {...billRow('utilities')} />
        <BillRow label="Insurance" hint="Car, home, health" {...billRow('insurance')} />
        <BillRow label="Phone" {...billRow('phone')} />
        <BillRow label="Streaming and apps" hint="Netflix, Spotify, apps you pay for" {...billRow('streaming')} />
        {hasKids && <BillRow label="Childcare" hint="Daycare, after-school care, a sitter" {...billRow('childcare')} />}
        {!alone && <BillRow label="Support I pay" hint={hasKids ? 'Child or spousal support you pay your former partner' : 'Money you pay your former partner each month'} {...billRow('supportPaid')} />}
        <p className="mt-2 text-sm text-soft">Payments on cards or loans come in a later step.</p>
      </>
    )
  } else if (k === 'variable') {
    title = hasKids ? 'Groceries, getting around and the kids' : 'Groceries and getting around'
    sub = 'Roughly what you spend in a normal month. A guess is fine.'
    body = (
      <>
        <MoneyRow id="groceries" label="Groceries" value={d.groceries} onChange={(v) => set({ groceries: v })} />
        <MoneyRow id="transport" label="Transport" hint="Gas, bus or train, parking" value={d.transport} onChange={(v) => set({ transport: v })} />
        {hasKids && <MoneyRow id="kidsCosts" label="School and kids’ clothes" hint="Uniforms, school things, lunches, diapers" value={d.kidsCosts} onChange={(v) => set({ kidsCosts: v })} />}
      </>
    )
  } else if (k === 'other') {
    title = 'Anything else you pay for?'
    sub = 'Roughly, in a normal month. Leave a box empty if it doesn’t apply to you.'
    body = (
      <>
        <MoneyRow id="health" label="Health" hint="Doctor, dentist, medicine, therapy" value={d.health} onChange={(v) => set({ health: v })} />
        <MoneyRow id="household" label="Household" hint="Cleaning things, toiletries, small repairs" value={d.household} onChange={(v) => set({ household: v })} />
        <MoneyRow id="pets" label="Pets" hint="Food, vet, pet insurance" value={d.pets} onChange={(v) => set({ pets: v })} />
        <MoneyRow id="legal" label="Legal and moving" hint="Lawyer, court, mediation, movers, storage" value={d.legal} onChange={(v) => set({ legal: v })} />
      </>
    )
  } else if (k === 'accounts') {
    title = 'Where is your money now?'
    sub = 'Your bank accounts and savings. A rough amount is fine. Not sure? Skip this and add them later.'
    const upd = (i: number, patch: Partial<Draft['accounts'][number]>) => set({ accounts: d.accounts.map((a, j) => (j === i ? { ...a, ...patch } : a)) })
    body = (
      <>
        {d.accounts.map((a, i) => (
          <div key={i} className="grid grid-cols-2 items-end gap-2 border-t border-line py-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_40px]">
            <Small label="Name" className="col-span-2 sm:col-span-1">
              <input className={edCls} value={a.name} aria-label={`Account ${i + 1} name`} onChange={(e) => upd(i, { name: e.target.value })} />
            </Small>
            <Small label="Kind">
              <select className={edCls} value={a.type} aria-label={`Account ${i + 1} type`} onChange={(e) => upd(i, { type: e.target.value as AccountType })}>
                {(['checking', 'savings', 'retirement', 'other'] as const).map((t) => (
                  <option key={t} value={t}>
                    {KIND[t]}
                  </option>
                ))}
              </select>
            </Small>
            <Small label="How much is in it">
              <input className={edCls} type="number" inputMode="decimal" placeholder="$0" value={a.balance} aria-label={`Account ${i + 1} balance`} onChange={(e) => upd(i, { balance: e.target.value })} />
            </Small>
            <RemoveBtn label={`Remove account ${i + 1}`} onClick={() => set({ accounts: d.accounts.filter((_, j) => j !== i) })} />
            <div className="col-span-full flex gap-2">
              {(['mine', 'joint'] as const).map((o) => (
                <button key={o} type="button" aria-pressed={a.owner === o} onClick={() => upd(i, { owner: o })} className={chipCls(a.owner === o)}>
                  {o === 'mine' ? 'Just mine' : alone ? 'Joint, in both names' : 'Joint, shared with former partner'}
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
    title = 'Do you owe money on anything?'
    sub = 'Credit cards, loans, or money borrowed from the bank. You don’t need exact numbers. Nothing owed? Skip this.'
    const upd = (i: number, patch: Partial<Draft['debts'][number]>) => set({ debts: d.debts.map((a, j) => (j === i ? { ...a, ...patch } : a)) })
    body = (
      <>
        {d.debts.map((x, i) => (
          <div key={i} className="grid grid-cols-2 items-end gap-2 border-t border-line py-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,.8fr)_minmax(0,1fr)_40px]">
            <Small label="Name" className="col-span-2 sm:col-span-1">
              <input className={edCls} value={x.name} aria-label={`Debt ${i + 1} name`} onChange={(e) => upd(i, { name: e.target.value })} />
            </Small>
            <Small label="How much you owe">
              <input className={edCls} type="number" inputMode="decimal" placeholder="$0" value={x.balance} aria-label={`Debt ${i + 1} balance`} onChange={(e) => upd(i, { balance: e.target.value })} />
            </Small>
            <Small label="Interest % (if you know)">
              <input className={edCls} type="number" inputMode="decimal" value={x.rate} aria-label={`Debt ${i + 1} interest rate`} onChange={(e) => upd(i, { rate: e.target.value })} />
            </Small>
            <Small label="You pay each month">
              <input className={edCls} type="number" inputMode="decimal" placeholder="Not sure" value={x.minimum} aria-label={`Debt ${i + 1} minimum payment`} onChange={(e) => upd(i, { minimum: e.target.value })} />
            </Small>
            <Small label="Whose">
              <select className={edCls} value={alone && x.owner === 'former_partner' ? 'joint' : x.owner} aria-label={`Debt ${i + 1} owner`} onChange={(e) => upd(i, { owner: e.target.value as DebtOwner })}>
                <option value="mine">Mine</option>
                <option value="joint">Joint (shared)</option>
                {!alone && <option value="former_partner">Former partner’s</option>}
              </select>
            </Small>
            <RemoveBtn label={`Remove debt ${i + 1}`} onClick={() => set({ debts: d.debts.filter((_, j) => j !== i) })} />
          </div>
        ))}
        <button type="button" className={btn('ghost', 'sm')} onClick={() => set({ debts: [...d.debts, { name: '', balance: '', rate: '', minimum: '', owner: 'mine' }] })}>
          Add a debt
        </button>
        <p className="mt-2.5 text-sm text-soft">What you pay each month on your own debts is added to your bills. Not sure how much? Leave it empty. If you don’t pay anything, put 0.</p>
      </>
    )
  } else if (k === 'goals') {
    title = 'Last one: a little savings'
    sub = 'A safety cushion is money kept aside for surprises, like a car repair. Even a little each month helps.'
    body = (
      <>
        <MoneyRow
          id="efMonthly"
          label="How much can you put in your safety cushion each month?"
          hint={`A monthly amount, not the total. Over time, aim for ${fmt(P.emergencyTarget)}: enough for 3 months of bills, groceries and transport. You can change it later on Goals.`}
          value={d.efMonthly}
          onChange={(v) => set({ efMonthly: v })}
        />
        <div className="mt-3">
          <Field label="Something else to save for (optional)" htmlFor="ob_goalTitle">
            <input id="ob_goalTitle" className={inputCls} value={d.goalTitle} maxLength={60} placeholder={hasKids ? 'e.g. Kids summer camp' : 'e.g. A short break'} onChange={(e) => set({ goalTitle: e.target.value })} />
          </Field>
        </div>
        {/* Only once she has named it, so it's clear what these two are about. */}
        {d.goalTitle.trim() && (
          <div className="mt-3 rounded-[20px] bg-warm px-4 py-2.5" role="group" aria-label={d.goalTitle.trim()}>
            <MoneyRow id="goalTarget" label="How much will it cost?" hint="The full price. A guess is fine." value={d.goalTarget} onChange={(v) => set({ goalTarget: v })} />
            <MoneyRow id="goalMonthly" label="How much can you save for it each month?" hint="Not sure yet? Leave it empty." value={d.goalMonthly} onChange={(v) => set({ goalMonthly: v })} />
          </div>
        )}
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
      <p className="mt-2.5 min-h-5 text-[13px] text-amber" role="alert">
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
        {/* Only while the step is still empty, so skipping never throws away what she typed. */}
        {((k === 'accounts' && d.accounts.every((a) => !a.balance.trim())) || (k === 'debts' && d.debts.every((x) => !x.name.trim() && !x.balance.trim()))) && (
          <button
            type="button"
            className={btn('plain', 'md')}
            onClick={() => {
              set(k === 'accounts' ? { accounts: [] } : { debts: [] })
              go(step + 1)
            }}
          >
            Skip this for now
          </button>
        )}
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
  if (p.income === 0)
    return (
      <Alert tone="ok">
        <p>
          Nothing is coming in right now, so <b>saving can wait</b>. Leave these boxes empty if you like. You can start any time on Goals.
        </p>
      </Alert>
    )
  const ef = p.emergencyReached ? 'Your savings already cover your safety cushion.' : p.emergencyMonths ? `At this rate you’d reach your ${fmt(p.emergencyTarget)} safety cushion in about ${duration(p.emergencyMonths)}.` : ''
  if (p.shortfall > 0)
    return (
      <Alert tone="warn">
        <p>
          <b>Your plan is {fmt(p.shortfall)} short each month.</b> Money in: {fmt(p.income)}. Bills, groceries and transport: {fmt(p.essentials)}. Saving: {fmt(p.savings)}. More is going out than coming in. Try smaller monthly savings above. You can raise them later.
        </p>
      </Alert>
    )
  return (
    <Alert tone="ok">
      <p>
        That leaves <b>{fmt(p.flexibleAllowance)}</b> a month of spending money, about {fmt(p.weekly)} a week. {ef}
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

/** "Which day?" with "Not sure yet" first, so nothing is guessed without saying so. */
function DayRow({ id, label, about, value, onChange, small }: { id: string; label: string; /** Read out before the label, where the row above shows it. */ about?: string; value: string; onChange: (v: string) => void; small?: boolean }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_150px] items-center gap-2.5 ${small ? 'pb-2' : 'py-2'}`}>
      <label htmlFor={`ob_${id}`} className={small ? 'text-[15px] text-soft' : 'font-semibold'}>
        {about && <span className="sr-only">{about}: </span>}
        {about ? <span className="inline-block first-letter:uppercase">{label}</span> : label}
      </label>
      <select id={`ob_${id}`} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {DAY_OPTIONS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  )
}

/** A bill: its amount and, once she has typed one, when it's due. Most come monthly, so the other choice stays out of the way. */
function BillRow({ day, onDay, every, onEvery, next, onNext, ...row }: { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void; day: string; onDay: (v: string) => void; every: string | undefined; onEvery: (v: string) => void; next: string; onNext: (v: string) => void }) {
  const months = readEvery(every ?? '1')
  return (
    <>
      <MoneyRow {...row} />
      {n(row.value) > 0 && (
        <>
          {every !== undefined && (
            <div className="grid grid-cols-[minmax(0,1fr)_180px] items-center gap-2.5 pb-2">
              <label htmlFor={`ob_${row.id}Every`} className="text-[15px] text-soft">
                <span className="sr-only">{row.label}: </span>
                How often
              </label>
              <select id={`ob_${row.id}Every`} className={inputCls} value={every} onChange={(e) => onEvery(e.target.value)}>
                {BILL_EVERY.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          )}
          {months === 1 ? (
            <DayRow id={`${row.id}Day`} about={row.label} label="due on the" value={day} onChange={onDay} small />
          ) : (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_180px] items-center gap-2.5 pb-2">
                <label htmlFor={`ob_${row.id}Next`} className="text-[15px] text-soft">
                  <span className="sr-only">{row.label}: </span>
                  Next due
                </label>
                <input id={`ob_${row.id}Next`} className={inputCls} type="date" value={next} onChange={(e) => onNext(e.target.value)} />
              </div>
              <p className="pb-2 text-sm text-soft">
                That’s {fmt(monthlyFromBill(n(row.value), months))} to put aside each month. Leave the date empty if you’re not sure.
              </p>
            </>
          )}
          {every === undefined && (
            <button type="button" className="-mt-1 mb-1 min-h-11 text-[15px] font-semibold text-sage" onClick={() => onEvery('12')}>
              <span className="sr-only">{row.label}: </span>
              Doesn’t come every month?
            </button>
          )}
        </>
      )}
    </>
  )
}

function MoneyRow({ id, label, hint, value, onChange }: { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void }) {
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
        inputMode="decimal"
        min={0}
        placeholder="$0"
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
