import { Fragment, useMemo } from 'react'
import { hasChildren } from '~/lib/kids'
import { Link, createFileRoute } from '@tanstack/react-router'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Disclaimer, GroupLabel, Head, Pill, Ring, Stack, btn } from '~/components/ui'
import { formatMoney as fmt } from '~/lib/format'
import { GOAL_KINDS, goalsSummary, monthLabel, roughly, type GoalView } from '~/lib/goals'

export const Route = createFileRoute('/_app/goals/')({
  head: () => ({ meta: [{ title: 'Goals · Monelle' }] }),
  component: Goals,
})

function Goals() {
  const { view, error } = useMoney()
  const summary = useMemo(() => (view ? goalsSummary(view.data, view.today) : null), [view])
  if (!view || !summary) return <PageLoading error={error} />
  const { today } = view
  const cushion = summary.goals.find((g) => g.isCushion)
  const others = summary.goals.filter((g) => !g.isCushion)

  return (
    <>
      <Head title="Your goals" sub="What you’re saving for, and when each one will be ready." back={{ to: '/home' }} />
      <Stack>
        <GroupLabel>Safety money</GroupLabel>
        <CushionCard v={cushion} today={today} />
        {others.filter((g) => g.kind === 'feeling_safe').map((g) => <GoalCard key={g.id} v={g} today={today} />)}

        {GOAL_KINDS.filter((k) => k.kind !== 'feeling_safe').map((k) => {
          const list = others.filter((g) => g.kind === k.kind)
          if (!list.length) return null
          return (
            <Fragment key={k.kind}>
              <GroupLabel>{k.section}</GroupLabel>
              {list.map((g) => (
                <GoalCard key={g.id} v={g} today={today} />
              ))}
            </Fragment>
          )
        })}

        <div className="grid justify-items-center gap-3 rounded-[26px] border-2 border-dashed border-sand p-5 text-center">
          <p className="soft text-[19px]">Saving up for something? A trip, a car{hasChildren(view.data) ? ', school costs' : ', a new home'}. Add it, and Monelle works out how much to put aside.</p>
          <Link to="/goals/new" className={btn('solid', 'sm', 'min-h-[46px] px-5 text-base')}>
            Add a goal
          </Link>
        </div>
      </Stack>
      <Disclaimer />
    </>
  )
}

function CushionCard({ v, today }: { v: GoalView | undefined; today: string }) {
  const o = v?.outlook
  const months = v?.monthsCovered ?? 0
  return (
    <Link to="/goals/$id" params={{ id: 'cushion' }} className="flex items-center gap-4 rounded-[26px] bg-card px-[18px] py-4 text-ink no-underline shadow-card">
      <Ring progress={o?.progress ?? 0} />
      <div className="min-w-0">
        <p className="text-[17px] font-semibold">Safety cushion</p>
        <p className="text-[15px] text-soft">
          {fmt(o?.current ?? 0)} · {months === 1 ? '1 month' : `${months} months`} of bills
        </p>
        <p className="text-sm font-semibold text-sage-dark">
          {!o ? 'Tap to set it up' : o.reached ? 'Full. You built that.' : o.readyBy ? `Full ${v?.row.target_amount ? '' : '3 months '}by ${monthLabel(o.readyBy, today)}` : 'Add a monthly amount to see when it’s full'}
        </p>
      </div>
    </Link>
  )
}

function Badge({ v }: { v: GoalView }) {
  if (v.outlook.reached) return <Pill tone="ok">Done</Pill>
  if (v.streak.weeks >= 2) return <Pill tone="warn">{v.streak.weeks} weeks in a row</Pill>
  if (!v.outlook.milestones.some((m) => m.reached)) return <Pill tone="ok">Just started</Pill>
  return null
}

function GoalCard({ v, today }: { v: GoalView; today: string }) {
  const o = v.outlook
  const started = o.milestones.some((m) => m.reached)
  const pct = Math.round(o.progress * 100)
  return (
    <Link to="/goals/$id" params={{ id: v.id }} className="block rounded-[26px] bg-card px-5 py-[18px] text-ink no-underline shadow-card">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-[17px] font-semibold">{v.title}</p>
        <Badge v={v} />
      </div>
      <div className="relative mt-3 mb-2.5 h-3 rounded-full bg-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${v.title}: ${pct}%`}>
        <i className={`absolute inset-y-0 left-0 rounded-full ${started ? 'bg-peach-bar' : 'bg-sage-bar'}`} style={{ width: `${Math.max(pct, o.current > 0 ? 3 : 0)}%` }} />
      </div>
      <div className="flex justify-between gap-3 text-[15px] text-soft">
        {o.reached ? (
          <>
            <span>{fmt(o.current)} saved</span>
            <span>You built that.</span>
          </>
        ) : !started && o.next ? (
          <>
            <span>First stop: {fmt(o.next.amount)}</span>
            <span>{o.nextBy ? cap(roughly(o.nextBy, today)) : 'Add a plan'}</span>
          </>
        ) : (
          <>
            <span>
              {fmt(o.current)} of {fmt(o.target)}
            </span>
            <span>{o.readyBy ? `Ready by ${monthLabel(o.readyBy, today)}` : 'Add a plan'}</span>
          </>
        )}
      </div>
    </Link>
  )
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
