import { useMemo, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Icon } from '~/components/Icon'
import { Card, Disclaimer, Head, Muted, Stack, btn } from '~/components/ui'
import { formatMoney as fmt } from '~/lib/format'
import { monthName } from '~/lib/dates'
import { useChange } from '~/lib/household'
import { putAsideOps } from '~/lib/goal-actions'
import { effectWords, leftoverEffect, moodDetail, moodLine, partOfMonth, streakWords, weekView, type WeekView } from '~/lib/week'

export const Route = createFileRoute('/_app/week')({
  head: () => ({ meta: [{ title: 'Your week · Monelle' }] }),
  component: Week,
})

/** Where she moves the money herself. Monelle never moves money. */
const BANK_STEP = 'Then move it to your savings in your bank app.'

function Week() {
  const { view, error } = useMoney()
  const w = useMemo(() => (view ? weekView(view.data, view.today) : null), [view])
  if (!view) return <PageLoading error={error} />

  return (
    <>
      <Head title="Your week" sub={w && !w.thisWeek ? 'A quick look back at last week. It takes a minute.' : 'A quick look back at your week. It takes a minute.'} back={{ to: '/home' }} />
      <Stack>
        {w ? (
          <>
            <WeekCard w={w} />
            {w.done ? <Done w={w} /> : <Leftover w={w} today={view.today} />}
            {w.reviewCount > 0 && (
              <Link to="/bank" className="flex min-h-11 items-center gap-3.5 rounded-[22px] bg-card px-4 py-3.5 text-ink no-underline shadow-card">
                <span className="grid size-11 flex-none place-items-center rounded-full bg-warm text-soft" aria-hidden="true">
                  <Icon name="payments" size={20} />
                </span>
                <span className="min-w-0 flex-1 text-base font-semibold">
                  {w.reviewCount} payment{w.reviewCount > 1 ? 's' : ''} to check
                </span>
                <span className="text-[15px] font-semibold text-sage">Check now</span>
              </Link>
            )}
            {streakWords(w.streak) && <p className="text-center text-[13px] text-soft">{streakWords(w.streak)}</p>}
          </>
        ) : (
          <Card>
            <p className="soft text-[24px]">Your first check-in is on Sunday.</p>
            <Muted className="mt-2">Once you’ve had a full week with Monelle, this page shows how it went and any money left over.</Muted>
            <Link to="/home" className={btn('ghost', 'sm', 'mt-4')}>
              Back to Home
            </Link>
          </Card>
        )}
        <Disclaimer />
      </Stack>
    </>
  )
}

function WeekCard({ w }: { w: WeekView }) {
  const c = w.checkin
  const pct = c.budget > 0 ? Math.min(100, (c.spent / c.budget) * 100) : 0
  const detail = moodDetail(w, monthName(c.weekEnd), fmt)
  return (
    <Card data-testid="week-card">
      <p className="soft text-[24px] leading-tight">{moodLine(w, fmt)}</p>
      {c.budget > 0 && (
        <>
          <div className="relative mt-4 mb-2 h-3 rounded-full bg-track" aria-hidden="true">
            <i className={`absolute inset-y-0 left-0 rounded-full ${c.overBy > 0 ? 'bg-peach-bar' : 'bg-sage-bar'}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[15px] text-soft tabular-nums">
            {fmt(c.spent)} spent of {fmt(c.budget)}
          </p>
        </>
      )}
      {detail && <p className="mt-2 text-[15px] text-soft">{detail}</p>}
      {c.budget <= 0 && (
        <Link to="/budget" className="mt-2 inline-flex min-h-11 items-center text-[15px] font-semibold">
          Open My month
        </Link>
      )}
    </Card>
  )
}

function Leftover({ w, today }: { w: WeekView; today: string }) {
  const { change } = useChange()
  const { data } = useMoney().view!
  const [goalId, setGoalId] = useState(w.suggested?.id ?? null)
  const [picking, setPicking] = useState(false)
  const amount = w.checkin.leftover
  const goal = w.goals.find((g) => g.id === goalId) ?? w.suggested
  const finish = { kind: 'profile' as const, patch: { checkin_week: w.checkin.weekStart } }

  function keep() {
    change([finish], { message: 'Kept for this week' })
  }

  if (!w.hasLeftover)
    return (
      <div className="grid gap-2.5 rounded-[28px] bg-warm px-[22px] py-5">
        <p className="text-base">That’s your week looked at. Next Sunday’s check-in will be ready when the week ends.</p>
        <button type="button" onClick={keep} className={btn('ghost', 'md', 'w-full')}>
          Done for this week
        </button>
      </div>
    )

  function put() {
    if (!goal) return
    const ops = putAsideOps(data, { goalId: goal.id, isCushion: goal.isCushion, amount, date: w.checkin.weekEnd, source: 'sunday_leftover' })
    change([...ops, finish], { message: `Added ${fmt(amount)} to ${goal.title}` })
  }

  const effect = goal ? leftoverEffect(goal, amount, w.weeklyLeftover, today) : null
  const words = goal && effect ? effectWords(goal, effect, today, fmt) : null
  const choice = 'inline-flex min-h-11 flex-1 items-center justify-center rounded-full text-[15px] font-semibold text-amber'

  return (
    <section aria-labelledby="leftover-title" className="grid gap-2.5 rounded-[28px] bg-peach px-[22px] py-5" data-testid="leftover">
      <p className="text-[15px] font-semibold text-amber">You have {fmt(amount)} left over</p>
      {goal ? (
        <>
          <h2 id="leftover-title" className="soft text-[26px] leading-tight">
            Put it toward {goal.title}?
          </h2>
          {words && (
            <p className="rounded-[18px] bg-card px-3.5 py-3 text-[15px] shadow-card">
              {words.lead}
              {words.bold && <b>{words.bold}</b>}
              {words.tail}
            </p>
          )}
          {picking && (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-[15px] font-semibold">Which goal?</legend>
              {w.goals.map((g) => (
                <label key={g.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-[18px] bg-card px-3.5 py-2.5">
                  <input
                    type="radio"
                    name="goal"
                    className="size-5 accent-sage"
                    checked={g.id === goal.id}
                    onChange={() => {
                      setGoalId(g.id)
                      setPicking(false)
                    }}
                  />
                  <span className="min-w-0 flex-1">{g.title}</span>
                  <span className="text-sm text-soft tabular-nums">
                    {fmt(g.plan.current)} of {fmt(g.plan.target)}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <button type="button" onClick={put} className={btn('solid', 'md', 'mt-1 min-h-14 w-full py-2 text-center text-[17px] leading-snug !whitespace-normal')}>
            Put {fmt(amount)} toward {goal.title}
          </button>
          <p className="text-center text-sm text-[light-dark(#5a3a26,var(--ink))]">{BANK_STEP}</p>
          <div className="flex gap-2">
            {w.goals.length > 1 && (
              <button type="button" onClick={() => setPicking((p) => !p)} aria-expanded={picking} className={choice}>
                Pick another goal
              </button>
            )}
            <button type="button" onClick={keep} className={choice}>
              Keep it this week
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id="leftover-title" className="soft text-[26px] leading-tight">
            Start a goal with it?
          </h2>
          <p className="text-[15px]">A goal can be anything: a cushion for hard months, something for the kids, a trip.</p>
          <div className="flex gap-2">
            <Link to="/goals/new" className={choice}>
              Start a goal
            </Link>
            <button type="button" onClick={keep} className={choice}>
              Keep it this week
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Done({ w }: { w: WeekView }) {
  const { view } = useMoney()
  const put = w.put
  const g = put ? w.goals.find((x) => x.id === put.goal.id) ?? put.goal : null
  const readyBy = g && !g.outlook.reached ? g.outlook.readyBy : null
  return (
    <section className="grid gap-1.5 rounded-[28px] bg-sage-bg px-[22px] py-5 text-sage-dark" data-testid="checkin-done" aria-live="polite">
      <p className="text-[13px] font-bold tracking-[0.03em]">CHECK-IN DONE</p>
      {put && g ? (
        <>
          <p className="soft text-[24px] leading-tight text-ink">
            You put {fmt(put.amount)} toward {g.title}.
          </p>
          <p className="text-[15px]">
            {g.outlook.reached ? 'That finishes it. You built that.' : readyBy && view ? `It’s on track to be ready by ${partOfMonth(readyBy, view.today)}.` : `${fmt(g.plan.current)} of ${fmt(g.plan.target)} so far.`}
          </p>
          <p className="text-[15px]">If it’s still in your everyday account, move it to your savings in your bank app.</p>
        </>
      ) : (
        <p className="soft text-[24px] leading-tight text-ink">{w.hasLeftover ? 'You kept it this week. That’s fine too.' : 'That’s this week looked at.'}</p>
      )}
    </section>
  )
}
