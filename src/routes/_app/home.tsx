import { useSyncExternalStore, type ReactNode } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useSheets } from '~/components/Sheets'
import { Icon, type IconName } from '~/components/Icon'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Alert, Bar, Card, Disclaimer, Pill, Stack, btn } from '~/components/ui'
import { daysBetween, debtsWithoutPayment, noIncomeCover, planShortfallMessage, shortfallWarning, spendStatus, sumMoney, upcoming, weekEnd } from '~/lib/finance'
import { spendHeadline, spendWords } from '~/lib/spend-words'
import { WhatHappened } from '~/components/WhatHappened'
import { SupportCard } from '~/components/SupportCard'
import { formatMoney as fmt } from '~/lib/format'
import { inDays, monthName, shortDate } from '~/lib/dates'
import { useChange } from '~/lib/household'
import { useChecklist } from '~/components/useChecklist'
import { SteadyScreen } from '~/components/SteadyScreen'
import { goalsSummary } from '~/lib/goals'
import { STEP_TODO, pathFor } from '~/lib/path'
import { showCheckinCard, weekView } from '~/lib/week'
import { CheckBalances } from '~/components/CheckBalances'
import { CheckDebts } from '~/components/CheckDebts'
import { CheckDays } from '~/components/CheckDays'
import { NoIncomeHome } from '~/components/NoIncome'
import { BigSumCard } from '~/components/BigSumCard'

export const Route = createFileRoute('/_app/home')({
  head: () => ({ meta: [{ title: 'Home · Monelle' }] }),
  component: Home,
})

/** "Good morning" from her own clock; the server (which can't know her time) says "Hello". */
function useGreeting(): string {
  return useSyncExternalStore(
    () => () => {},
    () => {
      const h = new Date().getHours()
      return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
    },
    () => 'Hello',
  )
}

/** A "How is this worked out?" section that opens in place. */
function Breakdown({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group mt-3 border-t border-line pt-2.5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[15px] font-semibold text-sage [&::-webkit-details-marker]:hidden">
        {title}
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" className="flex-none transition-transform group-open:rotate-180">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="mt-1 text-[15px]">{children}</div>
    </details>
  )
}

function Line({ label, value, total }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 ${total ? 'border-t border-line font-semibold' : 'text-soft'}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap tabular-nums">{value}</span>
    </div>
  )
}

/** A "Good to know" row: white, or peach when it needs her. */
function Note({ icon, warm, children, action }: { icon: IconName; warm?: boolean; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`flex gap-3.5 rounded-[22px] px-4 py-3.5 ${warm ? 'bg-peach' : 'bg-card shadow-card'}`}>
      <span className={`grid size-11 flex-none place-items-center rounded-full ${warm ? 'bg-card text-amber' : 'bg-warm text-soft'}`}>
        <Icon name={icon} size={20} />
      </span>
      <div className="min-w-0 flex-1 self-center">
        <div className="text-base font-semibold">{children}</div>
        {action && <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">{action}</div>}
      </div>
    </div>
  )
}

const noteLink = 'inline-flex min-h-11 items-center text-[15px] font-semibold text-amber'

function Home() {
  const { view, error } = useMoney()
  const { openAddSpending } = useSheets()
  const greeting = useGreeting()
  const checklist = useChecklist()
  if (!view) return <PageLoading error={error} />
  const { data, h, today, spending: s } = view
  const p = s.plan
  // Variable spending past its limit comes out of flexible money (rule 7).
  const overspill = sumMoney(s.categories.map((c) => c.overspill))
  const capped = s.leftThisWeek < sumMoney([s.weekly, -s.weekSpent])
  const name = data.profile.first_name
  const shortfall = shortfallWarning(p)
  const end = weekEnd(today)
  const until = end === today ? 'today' : new Date(`${end}T00:00:00`).getDay() === 0 ? 'until Sunday' : `until ${shortDate(end)}`
  const st = spendStatus(s)
  const words = spendWords(st, { until, monthLeft: s.leftThisMonth, month: monthName(today), today }, fmt)

  // "Good to know": at most three short items, the ones that need her first.
  const notes: ReactNode[] = []
  // Support payments have their own card under the headline (SupportCard).
  if (data.reviewCount > 0)
    notes.push(
      <Note key="review" icon="payments" warm action={<Link to="/bank" className={noteLink}>Check them</Link>}>
        <span className="text-[light-dark(#4a3326,var(--ink))]">
          {data.reviewCount} new payment{data.reviewCount > 1 ? 's' : ''} to check. Nothing counts until you include it.
        </span>
      </Note>,
    )
  const noIncome = p.income === 0
  const nextBill = upcoming(h, today, 14).find((b) => b.kind === 'bill' && b.dayChecked)
  if (nextBill)
    notes.push(
      <Note key="bill" icon="month">
        {nextBill.name} of {fmt(nextBill.amount)} is due {daysBetween(today, nextBill.date) <= 1 ? inDays(nextBill.daysAway).toLowerCase() : `on ${shortDate(nextBill.date)}`}. {noIncome ? '' : nextBill.everyMonths > 1 ? `Your plan puts money aside for it each month.` : 'It’s already set aside in your plan.'}
      </Note>,
    )

  return (
    <div className="relative">
      {/* Morning sun, top right (phones). */}
      <svg aria-hidden="true" width="170" height="240" viewBox="0 0 170 240" className="pointer-events-none absolute -top-[118px] -right-5 md:hidden">
        <circle cx="120" cy="120" r="120" fill="var(--sun-1)" />
        <circle cx="120" cy="120" r="78" fill="var(--sun-2)" />
      </svg>
      <Stack className="relative max-w-[640px]">
        <div className="mb-1 pr-[76px] md:pr-0">
          <p className="text-[17px] text-soft" data-testid="home-greeting">
            {greeting}
            {name ? `, ${name}` : ''}
          </p>
          <h1 className="mt-0.5">{noIncome ? 'One step at a time.' : shortfall ? 'Let’s get your plan working.' : spendHeadline(st)}</h1>
        </div>

        {noIncome && <NoIncomeHome plan={p} covered={noIncomeCover(h)} />}
        {noIncome && <CheckBalances data={data} today={today} only="spendable" />}

        {shortfall && !noIncome && (
          <Alert
            tone="over"
            actions={
              <Link to="/budget" className={btn('solid', 'sm')}>
                Look at my month
              </Link>
            }
          >
            <ShortfallText text={planShortfallMessage(shortfall, fmt)} />
          </Alert>
        )}

        {!noIncome && (
        <Card className="rounded-[28px] px-[22px]" data-testid="spend-card">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[17px] text-soft" data-testid="spend-label">
              {words.label}
            </p>
            {words.chip && <Pill tone={words.over ? 'over' : 'warn'}>{words.chip}</Pill>}
          </div>
          <p className={`soft text-[60px] leading-[1.05] ${words.over ? 'text-rose' : ''}`} data-testid="left-week">
            {words.amount}
          </p>
          {words.under && <p className="text-[17px] text-soft">{words.under}</p>}
          {st.scope === 'month' ? (
            <Bar spent={s.flexibleSpent} limit={p.flexibleAllowance} tone={st.state === 'over' ? 'over' : 'ahead'} />
          ) : (
            <Bar spent={s.weekSpent} limit={s.weekly} tone={st.state === 'over' ? 'over' : st.state === 'ok' ? 'ok' : 'ahead'} />
          )}
          <p className="text-[15px] text-soft">
            {words.note.before}
            {words.note.strong && (
              <b className="font-semibold text-ink" data-testid="left-month">
                {words.note.strong}
              </b>
            )}
            {words.note.after}
          </p>
          <Breakdown title="How is this worked out?">
            <Line label="Money coming in" value={fmt(p.income)} />
            <Line label="Bills" value={`− ${fmt(p.fixed)}`} />
            <Line label="Groceries and transport" value={`− ${fmt(p.variable)}`} />
            <Line label="Saving" value={`− ${fmt(p.savings)}`} />
            <Line label="Spending money for the month" value={fmt(p.flexibleAllowance)} total />
            <Line label={overspill > 0 ? `Spent so far, including ${fmt(overspill)} of groceries or transport over plan` : 'Spent so far'} value={`− ${fmt(s.flexibleSpent)}`} />
            <Line label="Spending money left" value={fmt(s.leftThisMonth)} total />
            <p className="mt-3">
              Spending money is what’s left for eating out, clothes, gifts and fun. Spread evenly, {fmt(p.flexibleAllowance)} a month is about <b className="font-semibold">{fmt(s.weekly)} a week</b>. It’s a pace to help the month last, not extra money. A new week starts each Monday.
            </p>
            {capped && <p className="mt-2">This week shows {fmt(s.leftThisWeek)} because that’s all that’s left for the month.</p>}
          </Breakdown>
          <Link to="/budget" className="inline-flex min-h-11 items-center text-[15px] font-semibold">
            See my month
          </Link>
        </Card>
        )}

        {!noIncome && (st.month === 'over' || st.month === 'spent') && <WhatHappened view={view} compact />}

        <SupportCard data={data} today={today} />

        <CheckinCard view={view} />

        <BigSumCard data={view.data} today={view.today} where="home" />

        {/* One question at a time: the payment changes what she can spend, so it comes first. */}
        {debtsWithoutPayment(h.debts).length > 0 ? <CheckDebts data={data} /> : <CheckDays data={data} where="home" />}

        <ProgressCard view={view} done={checklist.loaded ? checklist.done : null} />

        {notes.length > 0 && (
          <section aria-labelledby="good-to-know" className="grid gap-3.5">
            <h2 id="good-to-know" className="mt-1">
              Good to know
            </h2>
            {notes.slice(0, 3)}
          </section>
        )}

        <div className="mt-0.5 grid grid-cols-2 gap-2.5">
          <button type="button" className={btn('solid', 'md', 'px-2')} onClick={() => openAddSpending()}>
            I spent something
          </button>
          <Link to="/afford" className={btn('plain', 'md', 'px-2')}>
            Can I afford it?
          </Link>
        </div>
      </Stack>
      <Disclaimer />
    </div>
  )
}

/** Bolds the first sentence of the plan-short message, as the prototype does. */
function ShortfallText({ text }: { text: string }) {
  const i = text.indexOf('. ')
  return (
    <p>
      <b>{text.slice(0, i + 1)}</b>
      {text.slice(i + 1)}
    </p>
  )
}

/** Home's progress card: her stage, its steps as segments, and one line about her lead goal. */
function ProgressCard({ view, done }: { view: NonNullable<ReturnType<typeof useMoney>['view']>; done: ReadonlySet<string> | null }) {
  const { data, today } = view
  const { change } = useChange()
  const path = done ? pathFor(data, today, done) : null
  const goals = goalsSummary(data, today)
  if (!path) return <div className="h-[104px] rounded-[22px] bg-sage-bg" aria-busy="true" data-testid="progress-card" />
  const j = path.journey
  const steps = j.stage === 'steady' ? j.steady : j.growing
  const n = steps.filter((x) => x.done).length
  const lead = goals.goals
    .filter((g) => !g.isCushion && !g.outlook.reached && g.outlook.target > 0)
    .sort((a, b) => b.outlook.progress - a.outlook.progress)[0]
  const streak = goals.streak.weeks >= 2 ? ` ${goals.streak.weeks} weeks in a row.` : ''
  // One thing to do next, in plain words. Goal progress only once there's no step left.
  const line = j.next ? STEP_TODO[j.next.key] : lead ? `${lead.title} is ${Math.floor(lead.outlook.progress * 100)}% there.${streak}` : `You built that.${streak}`
  return (
    <>
      <Link to="/path" className="block rounded-[22px] bg-sage-bg px-[18px] py-3.5 text-ink no-underline" data-testid="progress-card">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold tracking-[0.03em] text-sage-dark uppercase">{j.next ? 'Your next step' : 'Your goals'}</p>
            <div className="my-2 flex gap-[5px]" aria-hidden="true">
              {steps.map((x) => (
                <span key={x.key} className={`h-1.5 flex-1 rounded-[9px] ${x.done ? 'bg-sage' : 'bg-card'}`} />
              ))}
            </div>
            <p className="text-base font-semibold text-sage-dark">{line}</p>
            <p className="mt-0.5 text-sm text-sage-dark">
              {n} of {steps.length} steps done
            </p>
          </div>
          <span className="text-sage-dark">
            <Icon name="chevron" size={16} strokeWidth={2} />
          </span>
        </div>
      </Link>
      {j.steadyDone && !data.profile.steady_seen_at && <SteadyScreen onSeen={() => change([{ kind: 'profile', patch: { steady_seen_at: new Date().toISOString() } }])} />}
    </>
  )
}

/** This device remembers the day it first showed the check-in card for a week (no money details). */
const CHECKIN_SEEN_KEY = 'mona:checkin-seen'
const noSubscribe = () => () => {}
function readSeen(): string | null {
  try {
    return localStorage.getItem(CHECKIN_SEEN_KEY)
  } catch {
    return null // storage blocked: show it as a first visit
  }
}
function writeSeen(v: string) {
  try {
    localStorage.setItem(CHECKIN_SEEN_KEY, v)
  } catch {
    // storage blocked: nothing to remember
  }
}

/** The Sunday check-in card: on Sunday, or the day she first opens Monelle in a new week (DESIGN.md 4.4). */
function CheckinCard({ view }: { view: NonNullable<ReturnType<typeof useMoney>['view']> }) {
  const { data, today } = view
  const w = weekView(data, today)
  const due = !!w && !w.done
  const weekStart = w?.checkin.weekStart ?? ''
  // Read on the device only (the server can't know what this device has shown).
  const show = useSyncExternalStore(
    noSubscribe,
    () => {
      const r = showCheckinCard(today, weekStart, due, readSeen())
      if (r.remember) writeSeen(r.remember)
      return r.show
    },
    () => false,
  )
  if (!w || !show) return null
  return (
    <Link to="/week" className="flex items-center gap-3.5 rounded-[22px] bg-peach px-4 py-3.5 text-ink no-underline" data-testid="checkin-card">
      <span className="grid size-11 flex-none place-items-center rounded-full bg-card text-amber" aria-hidden="true">
        <Icon name="sun" size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-[light-dark(#4a3326,var(--ink))]">{w.thisWeek ? 'Your Sunday check-in is ready' : 'Your check-in for last week is ready'}</span>
        <span className="block text-[15px] text-amber">{w.hasLeftover ? `You have ${fmt(w.checkin.leftover)} left over. It takes a minute.` : 'See how your week went. It takes a minute.'}</span>
      </span>
      <span className="text-amber">
        <Icon name="chevron" size={16} strokeWidth={2} />
      </span>
    </Link>
  )
}
