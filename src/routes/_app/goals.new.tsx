import { useMemo, useState } from 'react'
import { hasChildren } from '~/lib/kids'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Icon } from '~/components/Icon'
import { Disclaimer, btn, inputCls, parseAmount } from '~/components/ui'
import { goalOutlook, plan, roundMoney, suggestedWeekly, weeklyToMonthly, type GoalKind } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { goalKindsFor, goalsSummary, monthLabel, roughly } from '~/lib/goals'
import { useChange } from '~/lib/household'

export const Route = createFileRoute('/_app/goals/new')({
  head: () => ({ meta: [{ title: 'New goal · Monelle' }] }),
  component: NewGoal,
})

/** Amounts to offer for each kind of goal; the middle one is picked first. */
const AMOUNTS: Record<GoalKind, [number, number, number]> = {
  feeling_safe: [500, 1000, 2000],
  home: [2000, 5000, 10000],
  kids: [400, 600, 800],
  freedom: [400, 600, 800],
  future: [1000, 2500, 5000],
  other: [300, 600, 1000],
}

const PLACEHOLDER: Record<GoalKind, string> = {
  feeling_safe: 'e.g. Money for car repairs',
  home: 'e.g. A deposit for our own place',
  kids: 'e.g. Summer camp',
  freedom: 'e.g. A weekend by the sea with the kids',
  future: 'e.g. Savings for when I retire',
  other: 'e.g. A new laptop',
}

type How = 'leftovers' | 'fixed' | 'both'

const NewGoalInput = z.object({
  title: z.string().trim().min(1).max(60),
  kind: z.enum(['feeling_safe', 'home', 'kids', 'freedom', 'future', 'other']),
  target: z.number().positive().max(1_000_000),
  amount: z.number().min(0).max(1_000_000),
})

function NewGoal() {
  const { view, error } = useMoney()
  const { change } = useChange()
  const navigate = useNavigate()
  const [step, setStep] = useState<1 | 2>(1)
  const [kind, setKind] = useState<GoalKind | null>(null)
  const [title, setTitle] = useState('')
  const [target, setTarget] = useState<number | null>(null)
  const [other, setOther] = useState('')
  const [how, setHow] = useState<How>('leftovers')
  const [cadence, setCadence] = useState<'week' | 'month'>('week')
  const [amountText, setAmountText] = useState('')
  const [err, setErr] = useState('')
  const weeklyLeftover = useMemo(() => (view ? goalsSummary(view.data, view.today).weeklyLeftover : 0), [view])
  if (!view) return <PageLoading error={error} />
  const { today, h } = view

  const amounts = AMOUNTS[kind ?? 'other']
  const goalTarget = target ?? (other ? roundMoney(parseAmount(other)) : 0)
  const perWeek = suggestedWeekly(goalTarget, view.spending.weekly)
  const suggested = cadence === 'week' ? perWeek : Math.floor(weeklyToMonthly(perWeek) / 5) * 5
  const fixed = amountText === '' ? suggested : roundMoney(parseAmount(amountText))
  const fixedMonthly = cadence === 'week' ? weeklyToMonthly(fixed) : fixed
  const outlook = (o: How) => goalOutlook({ current: 0, target: goalTarget, monthly: o === 'leftovers' ? 0 : fixedMonthly, sundayLeftovers: o !== 'fixed' }, weeklyLeftover, today)
  const chosen = outlook(how)
  // What the plan does to her month: a fixed amount is set aside before flexible money.
  const after = plan({ ...h, goals: [...h.goals, { id: 'new', title, isEmergencyFund: false, targetAmount: goalTarget, currentAmount: 0, monthlyContribution: how === 'leftovers' ? 0 : fixedMonthly }] })

  function next() {
    if (!kind) return setErr('Pick what this goal is for.')
    if (!title.trim()) return setErr('Give your goal a name.')
    setErr('')
    if (target === null && !other) setTarget(AMOUNTS[kind][1])
    setStep(2)
  }

  function start() {
    const parsed = NewGoalInput.safeParse({ title, kind, target: goalTarget, amount: how === 'leftovers' ? 0 : fixed })
    if (!parsed.success) return setErr(goalTarget > 0 ? 'Please check the amounts.' : 'Pick how much you need.')
    if (how !== 'leftovers' && !(fixed > 0)) return setErr('Enter how much to put aside.')
    const id = crypto.randomUUID()
    change(
      [
        {
          kind: 'insert',
          list: 'goals',
          row: {
            id,
            title: parsed.data.title,
            kind: parsed.data.kind,
            is_emergency_fund: false,
            target_amount: parsed.data.target,
            current_amount: 0,
            monthly_contribution: how === 'leftovers' ? 0 : fixedMonthly,
            cadence: how === 'leftovers' ? 'month' : cadence,
            sunday_leftovers: how !== 'fixed',
          },
        },
      ],
      { message: 'Goal added' },
    )
    void navigate({ to: '/goals/$id', params: { id } })
  }

  const header = (
    <div className="mb-5 flex items-center gap-3 pr-[76px] md:pr-0">
      {step === 1 ? (
        <Link to="/goals" aria-label="Back to goals" className="grid size-11 flex-none place-items-center rounded-full bg-card text-ink shadow-card">
          <Icon name="back" size={20} strokeWidth={2} />
        </Link>
      ) : (
        <button type="button" aria-label="Back to step 1" onClick={() => setStep(1)} className="grid size-11 flex-none place-items-center rounded-full bg-card text-ink shadow-card">
          <Icon name="back" size={20} strokeWidth={2} />
        </button>
      )}
      <div>
        <h1 className="text-[27px]">New goal</h1>
        <p className="mt-0.5 text-sm text-soft">Step {step} of 2</p>
      </div>
    </div>
  )

  if (step === 1)
    return (
      <>
        {header}
        <div className="grid gap-3.5">
          <h2 className="text-[28px] leading-tight" id="kind-q">
            What are you saving for?
          </h2>
          <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-labelledby="kind-q">
            {goalKindsFor(hasChildren(view.data)).map((k) => {
              const on = kind === k.kind
              return (
                <label
                  key={k.kind}
                  className={`relative flex min-h-[92px] cursor-pointer flex-col justify-between gap-2 rounded-[22px] border-2 px-4 py-3.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sage ${on ? 'border-peach-bar bg-peach' : 'border-transparent bg-card shadow-card'}`}
                >
                  <input type="radio" name="kind" value={k.kind} checked={on} onChange={() => setKind(k.kind)} className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-[22px] opacity-0" />
                  <span className={on ? 'text-amber' : 'text-sage'}>
                    <Icon name={k.icon} size={24} />
                  </span>
                  <span className="text-base font-semibold">{k.label}</span>
                </label>
              )
            })}
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="goal-name" className="text-base font-semibold">
              Name it in your own words
            </label>
            <input id="goal-name" className={inputCls} value={title} maxLength={60} placeholder={PLACEHOLDER[kind ?? 'other']} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <p className="text-[13px] text-amber empty:hidden" role="alert">
            {err}
          </p>
          <button type="button" className={btn('solid', 'md', 'mt-2 min-h-14 w-full text-[17px]')} onClick={next}>
            Continue
          </button>
        </div>
      </>
    )

  const ready = (o: How) => {
    const out = outlook(o)
    if (goalTarget <= 0) return 'Pick an amount first'
    if (!out.readyBy) return o === 'leftovers' ? 'Ready date shows after your first full week' : 'Enter an amount'
    return `Ready by ${monthLabel(out.readyBy, today)}`
  }
  const options: { key: How; title: string; sub: string }[] = [
    { key: 'leftovers', title: 'Add my Sunday leftovers', sub: `${ready('leftovers')} · no change to your budget` },
    { key: 'fixed', title: `${fmt(fixed)} every ${cadence}`, sub: `${ready('fixed')} · ${fmt(fixed)} less to spend each ${cadence}` },
    { key: 'both', title: 'Both, the fastest way', sub: ready('both') },
  ]

  return (
    <>
      {header}
      <div className="grid gap-3.5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 flex-none place-items-center rounded-full bg-peach-2" aria-hidden="true">
            <span className="soft text-[22px] text-amber">M</span>
          </span>
          <p className="soft text-[23px] leading-snug">Here’s a plan for {title.trim() ? `“${title.trim()}”` : 'your goal'}.</p>
        </div>

        <div className="rounded-[26px] bg-card px-5 py-4 shadow-card">
          <p className="text-sm text-soft">You’ll need about</p>
          <p className="soft text-[40px] leading-tight">{goalTarget > 0 ? fmt(goalTarget) : '–'}</p>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="How much you need">
            {amounts.map((a) => (
              <button key={a} type="button" role="radio" aria-checked={target === a} onClick={() => (setTarget(a), setOther(''))} className={`min-h-11 rounded-full px-4 text-sm font-semibold ${target === a ? 'bg-sage text-on-sage' : 'bg-line text-ink'}`}>
                {fmt(a)}
              </button>
            ))}
            <button type="button" role="radio" aria-checked={target === null} onClick={() => setTarget(null)} className={`min-h-11 rounded-full px-4 text-sm font-semibold ${target === null ? 'bg-sage text-on-sage' : 'bg-line text-ink'}`}>
              Other
            </button>
          </div>
          {target === null && (
            <div className="mt-3 grid gap-1.5">
              <label htmlFor="goal-other" className="text-[15px] font-semibold">
                How much do you need?
              </label>
              <input id="goal-other" className={inputCls} type="number" inputMode="decimal" min={1} step="any" placeholder="Type an amount, like 8000" value={other} onChange={(e) => setOther(e.target.value)} />
            </div>
          )}
        </div>

        <p className="text-[17px] font-semibold" id="how-q">
          How would you like to get there?
        </p>
        <div className="grid gap-2.5" role="radiogroup" aria-labelledby="how-q">
          {options.map((o) => {
            const on = how === o.key
            return (
              <label key={o.key} className={`relative flex cursor-pointer items-center gap-3 rounded-[22px] border-2 px-4 py-3.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-sage ${on ? 'border-sage-bar bg-sage-bg' : 'border-transparent bg-card shadow-card'}`}>
                <input type="radio" name="how" value={o.key} checked={on} onChange={() => setHow(o.key)} aria-label={o.title} className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-[22px] opacity-0" />
                <span className={`size-[22px] flex-none rounded-full ${on ? 'border-[7px] border-sage' : 'border-2 border-sand'}`} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-base font-semibold">{o.title}</span>
                  <span className={`block text-sm ${on ? 'text-sage-dark' : 'text-soft'}`}>{o.sub}</span>
                </span>
              </label>
            )
          })}
        </div>

        {how !== 'leftovers' && (
          <div className="grid gap-2 rounded-[22px] bg-card px-4 py-3.5 shadow-card">
            <label htmlFor="goal-amount" className="text-[15px] font-semibold">
              How much each {cadence}?
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input id="goal-amount" className={`${inputCls} max-w-[140px]`} type="number" inputMode="decimal" min={1} step="any" value={amountText === '' ? String(suggested) : amountText} onChange={(e) => setAmountText(e.target.value)} />
              {(['week', 'month'] as const).map((c) => (
                <button key={c} type="button" aria-pressed={cadence === c} onClick={() => (setCadence(c), setAmountText(''))} className={`min-h-11 rounded-full px-4 text-sm font-semibold ${cadence === c ? 'bg-sage text-on-sage' : 'bg-line text-ink'}`}>
                  Each {c}
                </button>
              ))}
            </div>
            <p className="text-sm text-soft">Monelle doesn’t move money. Each {cadence}, move it to your savings in your bank app, then open this goal and tap I put money aside.</p>
          </div>
        )}

        {after.flexibleAllowance < 0 && how !== 'leftovers' && (
          <p className="rounded-[20px] bg-rose-bg px-4 py-3 text-[15px] text-rose" role="alert">
            With this plan, your month would be {fmt(-after.flexibleAllowance)} short. Try a smaller amount, or Sunday leftovers only.
          </p>
        )}

        {chosen.next && goalTarget > 0 && (
          <div className="flex items-center gap-3 rounded-[20px] bg-peach px-4 py-3.5">
            <span className="text-amber" aria-hidden="true">
              <Icon name="path" size={22} />
            </span>
            <p className="text-[15px] text-amber">
              First stop: <b>{fmt(chosen.next.amount)}</b>
              {chosen.nextBy ? `, in ${roughly(chosen.nextBy, today)}.` : '.'}
            </p>
          </div>
        )}

        <p className="text-[13px] text-amber empty:hidden" role="alert">
          {err}
        </p>
        <button type="button" className={btn('solid', 'md', 'min-h-14 w-full text-[17px]')} onClick={start}>
          Start my goal
        </button>
        <p className="text-center text-sm text-soft">Goals are free, and you can have as many as you like.</p>
      </div>
      <Disclaimer />
    </>
  )
}
