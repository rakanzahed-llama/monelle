import { useMemo } from 'react'
import { hasChildren } from '~/lib/kids'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useSheets, type FormValues } from '~/components/Sheets'
import { PageLoading, useMoney, type MoneyView } from '~/components/useMoney'
import { Icon } from '~/components/Icon'
import { Card, Disclaimer, Muted, Pill, Ring, Stack, btn } from '~/components/ui'
import { monthlyToWeekly, monthsCovered, roundMoney, sumMoney, weeklyToMonthly } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { shortDate } from '~/lib/dates'
import { HELP } from '~/lib/field-help'
import { GOAL_KINDS, goalKindsFor, MILESTONE_LABEL, goalsSummary, kindInfo, monthLabel, planWords, roughly, type GoalView } from '~/lib/goals'
import { useChange, type Op } from '~/lib/household'
import { putAsideOps } from '~/lib/goal-actions'

export const Route = createFileRoute('/_app/goals/$id')({
  head: () => ({ meta: [{ title: 'Goal · Monelle' }] }),
  component: GoalPage,
})

const money = (v: unknown) => Math.max(0, roundMoney(Number(v) || 0))
const MAX = 1_000_000
const NO_MONEY_MOVED = 'Monelle doesn’t move money. If it’s still in your everyday account, move it to your savings in your bank app.'

function GoalPage() {
  const { id } = Route.useParams()
  const { view, error } = useMoney()
  const summary = useMemo(() => (view ? goalsSummary(view.data, view.today) : null), [view])
  if (!view || !summary) return <PageLoading error={error} />
  const isCushion = id === 'cushion'
  const v = isCushion ? summary.goals.find((g) => g.isCushion) : summary.goals.find((g) => g.id === id && !g.isCushion)
  if (!v && !isCushion)
    return (
      <Card>
        <h1 className="text-[27px]">We couldn’t find that goal</h1>
        <Muted className="mt-2">It may have been deleted.</Muted>
        <Link to="/goals" className={btn('ghost', 'sm', 'mt-4')}>
          Back to your goals
        </Link>
      </Card>
    )
  return <GoalDetail v={v} isCushion={isCushion} view={view} weeklyLeftover={summary.weeklyLeftover} />
}

function GoalDetail({ v, isCushion, view, weeklyLeftover }: { v: GoalView | undefined; isCushion: boolean; view: MoneyView; weeklyLeftover: number }) {
  const { openForm } = useSheets()
  const { change } = useChange()
  const navigate = useNavigate()
  const { today, ef, spending, data } = view
  const title = v?.title ?? 'Safety cushion'
  const o = v?.outlook
  const kind = kindInfo(v?.kind ?? 'feeling_safe')
  const covered = monthsCovered(ef.current, spending.plan.essentials)

  /** Ops that make sure the cushion has its goal row, and its id. */
  function cushionRow(): { id: string; ops: Op[] } {
    if (v) return { id: v.id, ops: [] }
    const id = crypto.randomUUID()
    return { id, ops: [{ kind: 'insert', list: 'goals', row: { id, title: 'Safety cushion', is_emergency_fund: true, kind: 'feeling_safe' } }] }
  }

  function addMoney() {
    const savings = data.accounts.filter((a) => a.owner === 'mine' && a.account_type === 'savings')
    openForm({
      title: 'I put money aside',
      sub: isCushion
        ? `This adds it to your savings account in Monelle. ${NO_MONEY_MOVED}`
        : `This records money you’ve put aside for ${title}. ${NO_MONEY_MOVED}`,
      fields: [
        { key: 'amount', label: 'How much?', type: 'number' },
        { key: 'date', label: 'When?', type: 'date', value: today },
        ...(isCushion
          ? [
              {
                key: 'account',
                label: 'Which savings account?',
                type: 'select' as const,
                value: savings[0]?.id ?? 'new',
                options: [...savings.map((a): [string, string] => [a.id, a.name]), ['new', 'A new savings account'] as [string, string]],
              },
            ]
          : []),
      ],
      onSave: (f: FormValues) => {
        const amount = money(f.amount)
        if (!(amount > 0)) return 'Enter how much you put aside.'
        if (amount > MAX) return 'That amount looks too large.'
        const date = typeof f.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.date <= today ? f.date : today
        const c = isCushion ? cushionRow() : null
        const goalId = c?.id ?? v?.id ?? ''
        const ops: Op[] = [...(c?.ops ?? []), ...putAsideOps(data, { goalId, isCushion, amount, date, source: 'manual', accountId: isCushion ? String(f.account ?? 'new') : undefined })]
        change(ops, { message: `Added ${fmt(amount)} to ${title}` })
      },
    })
  }

  function changePlan() {
    if (isCushion) {
      openForm({
        title: 'Safety cushion',
        sub: 'It counts savings accounts marked Mine, so keep their balances up to date on What’s mine.',
        fields: [
          {
            key: 'target',
            label: 'Your target',
            type: 'number',
            value: ef.customTarget ? ef.target : '',
            placeholder: fmt(ef.automaticTarget),
            info: HELP.efTarget,
            hint: `Leave blank to use 3 months of your bills, groceries and transport (${fmt(ef.automaticTarget)}), which updates when your essentials change.`,
          },
          { key: 'monthly', label: 'How much to put in each month', type: 'number', value: ef.monthly, hint: 'A monthly amount, not the total.', info: HELP.efMonthly },
          leftoversField(v?.sundayLeftovers ?? false),
        ],
        onSave: (f) => {
          const target = money(f.target) > 0 ? Math.min(MAX, money(f.target)) : null
          const patch = { monthly_contribution: Math.min(MAX, money(f.monthly)), target_amount: target, sunday_leftovers: f.leftovers === 'yes' }
          const c = cushionRow()
          change(c.ops.length ? [{ kind: 'insert', list: 'goals', row: { ...(c.ops[0] as { row: { id: string } }).row, ...patch } }] : [{ kind: 'update', list: 'goals', id: c.id, patch }], { message: 'Saved' })
        },
      })
      return
    }
    if (!v) return
    const g = v.row
    openForm({
      title: 'Change this goal',
      fields: [
        { key: 'title', label: 'Name', value: g.title, maxLength: 60 },
        { key: 'kind', label: 'What it’s for', type: 'select', value: v.kind, options: goalKindsFor(hasChildren(data), v.kind).map((k) => [k.kind, k.label]) },
        { key: 'target', label: 'Total you want to reach', type: 'number', value: g.target_amount, info: HELP.goalTarget },
        { key: 'current', label: 'Saved so far', type: 'number', value: g.current_amount, info: HELP.goalCurrent },
        { key: 'amount', label: 'Fixed amount', type: 'number', value: v.cadence === 'week' ? monthlyToWeekly(v.monthly) : v.monthly, hint: 'Leave at 0 to use only your Sunday leftovers.', info: HELP.goalMonthly },
        { key: 'cadence', label: 'How often', type: 'select', value: v.cadence, options: [['month', 'Each month'], ['week', 'Each week']] },
        leftoversField(v.sundayLeftovers),
      ],
      onSave: (f) => {
        const t = String(f.title).slice(0, 60)
        if (!t) return 'Add a name for this goal.'
        if (!(money(f.target) > 0)) return 'Enter the total you want to reach.'
        const cadence = f.cadence === 'week' ? 'week' : 'month'
        const amount = Math.min(MAX, money(f.amount))
        change(
          [
            {
              kind: 'update',
              list: 'goals',
              id: g.id,
              patch: {
                title: t,
                kind: GOAL_KINDS.find((k) => k.kind === f.kind)?.kind ?? 'other',
                target_amount: Math.min(MAX, money(f.target)),
                current_amount: Math.min(MAX, money(f.current)),
                monthly_contribution: cadence === 'week' ? weeklyToMonthly(amount) : amount,
                cadence,
                sunday_leftovers: f.leftovers === 'yes',
              },
            },
          ],
          { message: 'Saved' },
        )
      },
      onDelete: () => {
        const ids = data.contributions.filter((c) => c.goal_id === g.id).map((c) => c.id)
        change([...(ids.length ? [{ kind: 'remove', list: 'contributions', ids } as Op] : []), { kind: 'delete', list: 'goals', id: g.id }], { message: 'Goal deleted' })
        void navigate({ to: '/goals' })
      },
      deleteLabel: 'Delete goal',
    })
  }

  function tryIdea(key: 'leftovers' | 'plus_10') {
    const c = isCushion ? cushionRow() : { id: v!.id, ops: [] as Op[] }
    const patch = key === 'leftovers' ? { sunday_leftovers: true } : { monthly_contribution: sumMoney([v?.monthly ?? ef.monthly, 10]) }
    const message = key === 'leftovers' ? `Your Sunday leftovers now go to ${title}` : `${title}: $10 more a month`
    if (c.ops.length) change([{ kind: 'insert', list: 'goals', row: { ...(c.ops[0] as { row: { id: string } }).row, ...patch } }], { message })
    else change([{ kind: 'update', list: 'goals', id: c.id, patch }], { message })
  }

  const plan = v ? planWords(v, fmt) : ef.monthly > 0 ? `${fmt(ef.monthly)} a month` : null
  const leftovers = v?.sundayLeftovers ?? false
  const readyText = o?.reached ? 'reached' : o?.readyBy ? `${isCushion ? 'full' : 'ready'} by ${monthLabel(o.readyBy, today)}` : null

  return (
    <>
      <div className="mb-3.5 rounded-[26px] bg-peach-2 px-5 py-5 text-ink">
        <div className="flex items-center justify-between pr-[64px] md:pr-0">
          <Link to="/goals" aria-label="Back to goals" className="grid size-11 place-items-center rounded-full bg-card text-ink shadow-card">
            <Icon name="back" size={20} strokeWidth={2} />
          </Link>
          <span className="grid size-11 place-items-center rounded-full bg-peach text-amber" aria-hidden="true">
            <Icon name={kind.icon} size={22} />
          </span>
        </div>
        <h1 className="mt-4 text-[32px]">{title}</h1>
        <p className="mt-1 text-base text-amber">
          {kind.label}
          {readyText && ` · ${readyText}`}
        </p>
      </div>

      <Stack>
        <Card>
          <div className="flex items-start justify-between gap-3">
            {isCushion ? (
              <div className="flex items-center gap-4">
                <Ring progress={o?.progress ?? ef.progress} />
                <div>
                  <p className="soft text-[36px] leading-none">{fmt(ef.current)}</p>
                  <p className="mt-1 text-base text-soft">of {fmt(ef.target)}</p>
                </div>
              </div>
            ) : (
              <p className="soft text-[36px] leading-tight">
                {fmt(o?.current ?? 0)} <span className="font-sans text-base text-soft">of {fmt(o?.target ?? 0)}</span>
              </p>
            )}
            {v && v.streak.weeks >= 2 && <Pill tone="warn">{v.streak.weeks} weeks in a row</Pill>}
          </div>
          {o && o.milestones.length > 0 && <Milestones v={v!} />}
          {isCushion && (
            <Muted className="mt-3">
              That’s <b className="text-ink">{covered === 1 ? '1 month' : `${covered} months`}</b> of bills covered.{' '}
              {ef.customTarget
                ? `You set this target yourself. The usual guide is 3 months of your bills, groceries and transport (${fmt(ef.automaticTarget)}).`
                : `The target is 3 months of your bills, groceries and transport (3 × ${fmt(spending.plan.essentials)}), and it updates when those change.`}{' '}
              It counts your own savings accounts.
            </Muted>
          )}
          {o?.next && !o.reached && (
            <p className="mt-3 rounded-[18px] bg-peach px-4 py-3 text-[15px] text-amber">
              Next stop: <b>{fmt(o.next.amount)}</b>
              {o.nextBy ? `, in ${roughly(o.nextBy, today)}.` : '. Add a plan to see when.'}
            </p>
          )}
          {o?.reached && <p className="mt-3 rounded-[18px] bg-sage-bg px-4 py-3 text-[15px] text-sage-dark">You reached it. You built that.</p>}
          <button type="button" className={btn('solid', 'md', 'mt-4 w-full')} onClick={addMoney}>
            I put money aside
          </button>
        </Card>

        <div className="flex items-center gap-3.5 rounded-[22px] bg-card px-[18px] py-3.5 shadow-card">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold">{plan ? `${plan}${leftovers ? ' + Sunday leftovers' : ''}` : leftovers ? 'Your Sunday leftovers' : 'No plan yet'}</p>
            <p className="text-sm text-soft">Your plan{isCushion && ef.customTarget ? ` · target ${fmt(ef.target)}` : ''}</p>
          </div>
          <button type="button" className="min-h-11 px-1 text-[15px] font-semibold text-sage" onClick={changePlan}>
            Change
          </button>
        </div>

        {v && v.ideas.length > 0 && (
          <div className="rounded-[24px] bg-sage-bg px-[18px] py-4">
            <h2 className="text-[20px] text-sage-dark">Get there sooner</h2>
            <p className="text-sm text-sage-dark">Monelle’s ideas</p>
            <div className="mt-3 grid gap-2.5">
              {v.ideas.map((idea, i) => (
                <div key={idea.key} className="flex items-center gap-2.5 rounded-[18px] bg-card px-3.5 py-3 shadow-card">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold">{idea.key === 'leftovers' ? 'Add your Sunday leftovers' : 'Add $10 more a month'}</p>
                    <p className="text-sm text-soft">
                      {idea.readyBy && (
                        <>
                          Ready by <b className="text-ink">{monthLabel(idea.readyBy, today)}</b>
                          {idea.monthsSooner && idea.monthsSooner > 0 ? `, ${idea.monthsSooner} month${idea.monthsSooner === 1 ? '' : 's'} sooner` : ''}
                        </>
                      )}
                      {idea.key === 'leftovers' ? ` · about ${fmt(weeklyLeftover)} a week, no change to your budget` : ' · $10 less to spend each month'}
                    </p>
                  </div>
                  <button type="button" className={btn(i === 0 ? 'solid' : 'ghost', 'sm', 'px-5 text-sm')} onClick={() => tryIdea(idea.key)} aria-label={`Try it: ${idea.key === 'leftovers' ? 'add your Sunday leftovers' : 'add $10 more a month'}`}>
                    Try it
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {v && v.contributions.length > 0 && (
          <p className="text-center text-[13px] text-soft">
            {v.contributions
              .slice(0, 4)
              .map((c) => `+${fmt(c.amount)} ${shortDate(c.date)}`)
              .join(' · ')}
          </p>
        )}
      </Stack>
      <Disclaimer />
    </>
  )
}

function leftoversField(on: boolean) {
  return {
    key: 'leftovers',
    label: 'Add my Sunday leftovers',
    type: 'select' as const,
    value: on ? 'yes' : 'no',
    options: [
      ['yes', 'Yes, offer them each Sunday'],
      ['no', 'No'],
    ] as [string, string][],
    hint: 'What’s left of your weekly spending money on Sunday. It doesn’t change your budget.',
  }
}

function Milestones({ v }: { v: GoalView }) {
  const o = v.outlook
  const pct = (amount: number) => (o.target > 0 ? Math.min(100, (amount / o.target) * 100) : 0)
  return (
    <>
      <div className="relative mx-2.5 mt-5 h-3 rounded-full bg-track">
        <i className={`absolute inset-y-0 left-0 rounded-full ${v.isCushion ? 'bg-sage-bar' : 'bg-peach-bar'}`} style={{ width: `${o.progress * 100}%` }} />
        {o.milestones.map((m) => (
          <span
            key={m.key}
            aria-hidden="true"
            className={`absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] ${m.reached ? 'border-card bg-sage' : 'border-sand bg-card'}`}
            style={{ left: `${pct(m.amount)}%` }}
          />
        ))}
      </div>
      <ul className="mt-3 grid gap-1 text-center text-xs text-soft" style={{ gridTemplateColumns: `repeat(${o.milestones.length}, minmax(0, 1fr))` }} aria-label="Milestones">
        {o.milestones.map((m) => (
          <li key={m.key} className={m.reached ? 'font-semibold text-sage-dark' : undefined}>
            {m.key === 'done' ? 'There' : MILESTONE_LABEL[m.key]}
            {m.reached ? ' ✓' : ''}
            <span className="sr-only">{m.reached ? ', reached' : `, ${fmt(m.amount)}`}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
