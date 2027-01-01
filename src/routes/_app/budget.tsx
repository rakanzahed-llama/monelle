import { useState, type ReactNode } from 'react'
import { SplitSpending } from '~/components/SplitSpending'
import { hasChildren, hasFormerPartner } from '~/lib/kids'
import { BILL_EVERY, DAY_OPTIONS, dateWithYear, dayValue, dueDayOf, everyWords, isDate, readDay, readEvery } from '~/lib/days'
import { CheckDebts } from '~/components/CheckDebts'
import { CheckDays } from '~/components/CheckDays'
import { Link, createFileRoute, useLocation } from '@tanstack/react-router'
import { useSheets, type FormValues } from '~/components/Sheets'
import { Icon } from '~/components/Icon'
import { PageLoading, useMoney } from '~/components/useMoney'
import { Alert, Bar, Card, Disclaimer, GroupLabel, Head, OwnerPill, Pill, Row, Stack, btn } from '~/components/ui'
import { billDueIn, billPayment, daysLeftInMonth, fullBillAmount, monthStart, monthlyFromBill, nextBillDate, noAmountSet, paceStatus, planShortfallMessage, roundMoney, shortfallWarning, spendStatus, sumMoney, type Bucket } from '~/lib/finance'
import { nextMonthStart } from '~/lib/spend-words'
import { WhatHappened } from '~/components/WhatHappened'
import { formatMoney as fmt } from '~/lib/format'
import { HELP } from '~/lib/field-help'
import { monthName, ordinal, shortDate } from '~/lib/dates'
import { useChange, type Row as DbRow } from '~/lib/household'
import { KIDS_COSTS_NAME, OTHER_COSTS, SUPPORT_PAID_NAME } from '~/lib/onboarding'

export const Route = createFileRoute('/_app/budget')({
  head: () => ({ meta: [{ title: 'My month · Monelle' }] }),
  component: Budget,
})

type Cat = DbRow<'budget_categories'>
const NOUN: Record<Bucket, string> = { fixed: 'bill', variable: 'grocery or transport cost', flexible: 'type of spending' }
/** Common costs for children, for a quick "Add" on My month. */
const KIDS_COSTS: [string, Bucket][] = [
  ['Childcare', 'fixed'],
  [KIDS_COSTS_NAME, 'variable'],
]
/** Other common costs she may not have in her plan yet. */
const MORE_COSTS: [string, Bucket][] = [
  ...OTHER_COSTS.map(([, name]): [string, Bucket] => [name, 'variable']),
  ['Streaming and apps', 'fixed'],
  ['Fun and hobbies', 'flexible'],
]

function Budget() {
  const { view, error } = useMoney()
  const { openForm, openAddSpending } = useSheets()
  const { change } = useChange()
  // The full plan is folded away until she wants to change something.
  const [opened, setPlanOpen] = useState<boolean | null>(null)
  const [splitting, setSplitting] = useState(false)
  // A link straight to part of the plan (#plan-fixed) opens it.
  const hash = useLocation({ select: (l) => l.hash })
  const planOpen = opened ?? hash.startsWith('plan')
  if (!view) return <PageLoading error={error} />
  const { data, h, today, spending: s } = view
  const bill = (id: string) => h.categories.find((c) => c.id === id)!
  const p = s.plan
  const spentOf = (id: string) => s.categories.find((c) => c.categoryId === id)
  // Child costs she may not have in her plan yet, offered only when she has children.
  const names = new Set(data.categories.map((c) => c.name.toLowerCase()))
  const hasKids = hasChildren(data)
  const kidsToAdd = hasKids ? KIDS_COSTS.filter(([label]) => !names.has(label.toLowerCase())) : []
  // "Child support I pay" is the name setup used before.
  const paysSupport = names.has(SUPPORT_PAID_NAME.toLowerCase()) || names.has('child support i pay')
  const moreToAdd = [...MORE_COSTS, ...(hasFormerPartner(data) && !paysSupport ? [[SUPPORT_PAID_NAME, 'fixed'] as [string, Bucket]] : [])].filter(([label]) => !names.has(label.toLowerCase()))


  function edit(c: Cat | null, bucket: Bucket, preset?: string) {
    const b = c?.bucket ?? bucket
    const auto = c?.system_key === 'debt_minimums'
    const name = { key: 'name', label: 'Name', value: c?.name ?? preset, placeholder: b === 'fixed' ? 'e.g. Childcare' : b === 'variable' ? 'e.g. Pet food' : 'e.g. Hobbies' }
    const limit = {
      key: 'limit',
      label: b === 'fixed' ? 'Amount each month' : b === 'flexible' ? 'Your budget each month (optional)' : 'Your budget each month',
      type: 'number' as const,
      value: c && noAmountSet(b, c.monthly_limit) ? undefined : c?.monthly_limit,
      hint: b === 'flexible' ? 'Leave it empty if you don’t want an amount just for this.' : undefined,
      info: b === 'fixed' ? HELP.fixedAmount : HELP.monthlyLimit,
    }
    // A bill can also come every few months: then she types the whole bill, and the date it's next due.
    const monthly = (v: FormValues) => b !== 'fixed' || auto || v.every === '1'
    const amounts = b === 'fixed'
      ? [
          { key: 'every', label: 'How often does it come?', type: 'select' as const, value: String(c?.every_months ?? 1), options: BILL_EVERY },
          { ...limit, when: monthly },
          { key: 'each', label: 'How much is it each time?', type: 'number' as const, value: c?.bill_amount, hint: 'Monelle works out what to put aside each month.', info: HELP.billEach, when: (v: FormValues) => !monthly(v) },
        ]
      : [limit]
    // Changing a budget: the amount comes first. Adding one: the name first.
    const fields = [
      ...(auto ? [name] : c ? [...amounts, name] : [name, ...amounts]),
      ...(b === 'fixed' ? [
            { key: 'due', label: 'Which day is it due?', type: 'select' as const, value: dayValue(c?.due_day, !!c && c.day_checked !== false), options: DAY_OPTIONS, info: HELP.dueDay, when: monthly },
            { key: 'next', label: 'When is it next due?', type: 'date' as const, value: c?.next_due_on, hint: 'Leave it empty if you’re not sure.', when: (v: FormValues) => !monthly(v) },
          ]
        : []),
    ]
    openForm({
      title: c ? (b === 'fixed' || auto || noAmountSet(b, c.monthly_limit) ? `Edit ${c.name}` : `Budget for ${c.name}`) : `Add a ${NOUN[b]}`,
      sub: auto
        ? 'This is the total of the minimum payments on your own debts. To change it, open What’s mine and tap the debt.'
        : b === 'flexible'
          ? 'These share your spending money. Adding one doesn’t create new money.'
          : b === 'fixed'
            ? 'Bills are set aside before your spending money.'
            : 'Groceries and transport are set aside before your spending money.',
      fields,
      onSave: (v: FormValues) => {
        const name = String(v.name).slice(0, 60)
        if (!name) return 'Add a name.'
        const patch: Partial<Cat> = { name }
        const every = b === 'fixed' && !auto ? readEvery(v.every) : 1
        if (every > 1) {
          const each = Math.max(0, roundMoney(Number(v.each)))
          if (!(each > 0)) return 'Type how much the bill is each time.'
          const next = isDate(v.next) ? v.next : null
          Object.assign(patch, { every_months: every, bill_amount: each, monthly_limit: monthlyFromBill(each, every), next_due_on: next, due_day: next ? dueDayOf(next) : (c?.due_day ?? 1), day_checked: next !== null })
        } else if (!auto) patch.monthly_limit = Math.max(0, roundMoney(Number(v.limit)))
        if (b === 'fixed' && every === 1) {
          Object.assign(patch, { every_months: 1, bill_amount: null, next_due_on: null })
          const day = readDay(v.due)
          patch.due_day = day ?? c?.due_day ?? 1
          patch.day_checked = day !== null
        }
        if (c) change([{ kind: 'update', list: 'categories', id: c.id, patch }], { message: b !== 'fixed' && !auto && patch.monthly_limit !== c.monthly_limit ? (noAmountSet(b, patch.monthly_limit ?? 0) ? `${name} has no amount of its own now` : `${name} budget set to ${fmt(patch.monthly_limit ?? 0)}`) : 'Saved' })
        else {
          const order = Math.max(0, ...data.categories.filter((x) => x.bucket === b).map((x) => x.sort_order)) + 1
          change([{ kind: 'insert', list: 'categories', row: { id: crypto.randomUUID(), bucket: b, owner: 'mine', sort_order: order, ...patch } }], { message: 'Added' })
        }
      },
      onDelete:
        c && !auto
          ? () => {
              if (c.bucket !== 'fixed' && (spentOf(c.id)?.spent ?? 0) > 0) return 'You’ve already spent money on this this month, so it can’t be removed yet. Try again next month.'
              if (c.bucket !== 'fixed' && data.categories.filter((x) => x.bucket !== 'fixed').length < 2) return 'Keep at least one type of spending, so you have somewhere to put what you spend.'
              change([{ kind: 'delete', list: 'categories', id: c.id }], { message: 'Removed' })
            }
          : undefined,
    })
  }

  function group(b: Bucket, title: string, sub: string) {
    const cs = data.categories.filter((c) => c.bucket === b)
    // Spending money is one total, however much of it she has split.
    const total = b === 'flexible' ? allowance : sumMoney(cs.map((c) => c.monthly_limit))
    const spent = b === 'flexible' ? s.flexibleSpent : sumMoney(cs.map((c) => spentOf(c.id)?.spent ?? 0))
    const spilled = b === 'flexible' ? sumMoney([spent, ...cs.map((c) => -(spentOf(c.id)?.spent ?? 0))]) : 0
    return (
      <Card id={`plan-${b}`} className="scroll-mt-20">
        <Row>
          <h3>{title}</h3>
          <span className="text-sm text-soft">
            {b === 'flexible' && total === 0 ? `${fmt(spent)} spent` : `${fmt(spent)} of ${fmt(total)}`}
          </span>
        </Row>
        <p className="mt-1 mb-1.5 text-sm text-soft">{sub}</p>
        {spilled > 0 && <p className="mb-1.5 text-sm text-soft">{fmt(spilled)} of this is groceries or transport that went past their amount.</p>}
        {cs.map((c) => {
          const cs2 = spentOf(c.id)
          const sp = cs2?.spent ?? 0
          const st = paceStatus(sp, c.monthly_limit, today)
          const often = c.every_months > 1
          const nextDue = often ? nextBillDate(bill(c.id), today) : null
          const paid = c.monthly_limit > 0 && sp >= billPayment(bill(c.id))
          const auto = c.system_key === 'debt_minimums'
          // No amount of its own: just what she has spent, with nothing to be on track with or over.
          if (noAmountSet(b, c.monthly_limit))
            return (
              <div key={c.id} className="flex items-center gap-3 border-t border-line py-1.5 first-of-type:border-t-0">
                <span className="min-w-0 flex-1">{c.name}</span>
                <span className="text-sm whitespace-nowrap text-soft">{fmt(sp)} spent</span>
                <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-end text-[15px] font-semibold text-sage" onClick={() => edit(c, b)} aria-label={`Edit ${c.name}`}>
                  Edit
                </button>
              </div>
            )
          return (
            <div key={c.id} className="border-t border-line py-3.5 first-of-type:border-t-0">
              <Row>
                <span>
                  {c.name} {c.owner !== 'mine' && <OwnerPill owner={c.owner} />}
                </span>
                {b === 'fixed' ? (
                  <Pill tone={paid ? 'ok' : often && !billDueIn(bill(c.id), today) ? 'quiet' : 'warn'}>{paid ? 'Paid' : c.day_checked === false ? (often ? 'Date not checked' : 'Day not checked') : often ? (nextDue ? `Due ${dateWithYear(billDueIn(bill(c.id), today) ?? nextDue, today)}` : 'Date not checked') : `Due ${ordinal(c.due_day ?? 1)}`}</Pill>
                ) : (
                  <Pill tone={st === 'ahead' ? 'warn' : st}>{st === 'ok' ? 'On track' : st === 'ahead' ? 'Going fast' : 'Over'}</Pill>
                )}
              </Row>
              {b !== 'fixed' && <Bar spent={sp} limit={c.monthly_limit} today={today} pace />}
              <div className="text-sm text-soft">
                {b === 'fixed'
                  ? often
                    ? `Put ${fmt(c.monthly_limit)} aside each month. The bill is ${fmt(c.bill_amount ?? 0)} ${everyWords(c.every_months)}${c.split_pct ? ' (your share)' : ''}.`
                  : c.split_pct
                    ? `${fmt(c.monthly_limit)} a month, your ${c.split_pct}% share of ${fmt(fullBillAmount(c.monthly_limit, c.split_pct))}`
                    : auto
                      ? `${fmt(c.monthly_limit)} a month. Updates from the minimums on your debts.`
                      : c.day_checked === false
                        ? `${fmt(c.monthly_limit)} a month`
                        : `${fmt(c.monthly_limit)} a month, due on the ${ordinal(c.due_day ?? 1)}`
                  : (
                      <>
                        {fmt(sp)} spent of your <b className="font-semibold text-ink">{fmt(c.monthly_limit)}</b> budget · {(cs2?.left ?? 0) < 0 ? `${fmt(-(cs2?.left ?? 0))} over` : `${fmt(cs2?.left ?? c.monthly_limit)} left`}
                      </>
                    )}
              </div>
              <button type="button" className="mt-0.5 inline-flex min-h-11 items-center text-[15px] font-semibold text-sage" onClick={() => edit(c, b)} aria-label={b === 'fixed' || auto ? `Edit ${c.name}` : `Edit budget for ${c.name}`}>
                {b === 'fixed' || auto ? 'Edit' : 'Edit budget'}
              </button>
            </div>
          )
        })}
        {cs.length === 0 && <p className="py-2.5 text-sm text-soft">None yet.</p>}
        {b === 'flexible' && cs.length > 0 && allowance > 0 && (
          <div className="mt-2 rounded-[20px] bg-sage-bg px-4 py-3.5 text-sage-dark" data-testid="split-note">
            <p className="font-semibold">{anySplit ? 'Your split' : 'Want to split it up?'}</p>
            <p className="mt-0.5 text-[15px]">
              {!anySplit ? 'Choose how much goes to each. You can skip this.' : gap < 0 ? `${fmt(-gap)} isn’t split. It’s still yours to spend.` : gap === 0 ? 'All of your spending money is split.' : `The amounts come to ${fmt(gap)} more than you have.`}
            </p>
            <button type="button" className={btn('solid', 'sm', 'mt-2.5')} onClick={() => setSplitting(true)}>
              {anySplit ? 'Change my split' : 'Split my spending money'}
            </button>
          </div>
        )}
        <button type="button" className={btn('ghost', 'sm', 'mt-2.5')} onClick={() => edit(null, b)}>
          {b === 'fixed' ? 'Add a bill' : b === 'variable' ? 'Add a grocery or transport cost' : 'Add a type of spending'}
        </button>
      </Card>
    )
  }

  const gap = p.flexibleOverAssigned
  const daysLeft = daysLeftInMonth(today)
  const pace = paceStatus(s.flexibleSpent, p.flexibleAllowance, today)
  const month = spendStatus(s).month
  const allowance = Math.max(0, p.flexibleAllowance)
  const types = data.categories.filter((c) => c.bucket === 'flexible')
  const anySplit = types.some((c) => !noAmountSet(c.bucket, c.monthly_limit))
  const paceLine =
    p.income === 0
      ? 'Spending money shows here once you add money coming in, on What’s mine.'
      : p.flexibleAllowance < 0
      ? 'Your plan needs a change before there’s any spending money.'
      : month === 'over'
        ? `You’ve spent ${fmt(s.flexibleSpent)} of ${fmt(allowance)}. What happened is just below.`
        : month === 'spent'
          ? `It’s all used. Spending money starts again on ${nextMonthStart(today)}.`
          : month === 'close'
            ? `Almost used. Only ${fmt(s.leftThisMonth)} is left, so going gently will help it last.`
            : pace === 'ok'
              ? 'Right on pace. Nicely done.'
              : 'You’re spending a little faster than the month. Going gently for a few days will help it last.'
  // Bills that come this month. One that's due in another month isn't something to pay now.
  const bills = data.categories.filter((c) => c.bucket === 'fixed' && c.monthly_limit > 0 && (c.every_months === 1 || billDueIn(bill(c.id), today)))
  const billsPaid = bills.filter((c) => (spentOf(c.id)?.spent ?? 0) >= billPayment(bill(c.id))).length
  const variable = s.categories.filter((c) => c.bucket === 'variable')
  const varSpent = sumMoney(variable.map((c) => c.spent))
  const varLimit = sumMoney(variable.map((c) => c.limit))
  const varLeft = sumMoney(variable.map((c) => Math.max(0, c.left)))
  const goals = data.goals.filter((g) => g.monthly_contribution > 0)
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? 'Spending'
  const recent = data.transactions.filter((t) => t.spent_on >= monthStart(today)).slice(0, 8)

  const openPlan = (to: string) => {
    setPlanOpen(true)
    requestAnimationFrame(() => document.getElementById(to.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const summaryRow = (to: string, title: string, sub: ReactNode, amount: string) => (
    <a
      href={to}
      onClick={(e) => {
        e.preventDefault()
        openPlan(to)
      }}
      className="flex min-h-[56px] items-center gap-3 py-3 text-ink no-underline"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base">{title}</span>
        <span className="block text-sm text-soft">{sub}</span>
      </span>
      <span className="text-base font-semibold whitespace-nowrap">{amount}</span>
      <span className="text-dashed">
        <Icon name="chevron" size={16} strokeWidth={2} />
      </span>
    </a>
  )

  return (
    <>
      <Head title="My month" sub={`${monthName(today)} · ${daysLeft} day${daysLeft === 1 ? '' : 's'} to go`} back={{ to: '/home' }} />
      <Stack className="max-w-[640px]">
        <Card className="rounded-[28px] px-[22px]" data-testid="month-hero">
          {month === 'over' ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <p className="text-base text-soft">This month ran over by</p>
                <Pill tone="over">Over this month</Pill>
              </div>
              <p className="soft text-[48px] leading-[1.1] text-rose" data-testid="month-left">
                {fmt(-s.leftThisMonth)}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <p className="text-base text-soft">Spending money left</p>
                {month !== 'ok' && p.flexibleAllowance >= 0 && <Pill tone="warn">{month === 'spent' ? 'All used' : 'Almost used'}</Pill>}
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <p className="soft text-[48px] leading-[1.1]" data-testid="month-left">
                  {fmt(Math.max(0, s.leftThisMonth))}
                </p>
                <p className="text-base text-soft">of {fmt(allowance)}</p>
              </div>
            </>
          )}
          <Bar spent={s.flexibleSpent} limit={p.flexibleAllowance} today={today} pace={month === 'ok'} tone={month === 'over' ? 'over' : month === 'ok' ? undefined : 'ahead'} />
          <p className={`text-[15px] ${month === 'ok' ? 'text-sage-dark' : 'text-ink'}`}>{paceLine}</p>
        </Card>

        <WhatHappened view={view} />

        <CheckDebts data={data} />
        <CheckDays data={data} where="budget" />

        {p.income === 0 ? (
          <Alert tone="ok">
            <p>
              A month of bills, groceries and transport comes to <b>{fmt(p.essentials)}</b>. When money starts coming in, open What’s mine and tap Add income.
            </p>
          </Alert>
        ) : (
          shortfallWarning(p) && (
          <Alert tone="over">
            <p>{planShortfallMessage(shortfallWarning(p)!, fmt)}</p>
          </Alert>
          )
        )}
        {gap > 0 && p.flexibleAllowance >= 0 && (
          <Alert>
            <p>
              Your spending money budgets add up to {fmt(p.flexiblePlanned)}, {fmt(gap)} more than the {fmt(p.flexibleAllowance)} available. Lower one of them so the plan balances.
            </p>
          </Alert>
        )}

        <div className="rounded-[26px] bg-card px-5 py-1.5 shadow-card [&>*+*]:border-t [&>*+*]:border-line">
          {summaryRow('#plan-fixed', 'Bills', `${billsPaid} of ${bills.length} paid so far`, fmt(p.fixed))}
          {summaryRow(
            '#plan-variable',
            'Groceries and transport',
            <>
              <span className="mt-1.5 mb-1 block max-w-[180px]">
                <span className="relative block h-2 rounded-full bg-track">
                  <i className="absolute inset-y-0 left-0 rounded-full bg-peach-bar" style={{ width: `${Math.min(100, varLimit > 0 ? (varSpent / varLimit) * 100 : 0)}%` }} />
                </span>
              </span>
              {fmt(varSpent)} of {fmt(varLimit)}
            </>,
            `${fmt(varLeft)} left`,
          )}
          {summaryRow('#plan-flexible', 'Spending money', `${fmt(s.flexibleSpent)} of ${fmt(allowance)} spent`, s.leftThisMonth < 0 ? `${fmt(-s.leftThisMonth)} over` : `${fmt(s.leftThisMonth)} left`)}
          <Link to="/goals" className="flex min-h-[56px] items-center gap-3 py-3 text-ink no-underline">
            <span className="min-w-0 flex-1">
              <span className="block text-base">Saving for your goals</span>
              <span className="block text-sm text-soft">{goals.length ? goals.map((g) => `${g.is_emergency_fund ? 'Cushion' : g.title} ${fmt(g.monthly_contribution)}`).join(' · ') : 'Nothing set aside each month yet'}</span>
            </span>
            <span className="text-base font-semibold">{fmt(p.savings)}</span>
            <span className="text-dashed">
              <Icon name="chevron" size={16} strokeWidth={2} />
            </span>
          </Link>
        </div>

        <p className="px-1 text-[15px] text-soft">
          Money in, minus bills, groceries and transport, minus saving, is your spending money: {fmt(p.income)} − {fmt(p.essentials)} − {fmt(p.savings)} = <b className="text-ink">{fmt(p.flexibleAllowance)}</b>. Each thing you buy only comes out of its own part of the plan.
        </p>

        <h2 className="mt-2">Recent spending</h2>
        <div className="rounded-[26px] bg-card px-5 py-1 shadow-card [&>*+*]:border-t [&>*+*]:border-line" data-testid="recent-spending">
          {recent.map((t) => (
            <div key={t.id} className="flex min-h-[52px] items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-base">{t.note || catName(t.category_id)}</span>
                <span className="block text-sm text-soft">
                  {catName(t.category_id)} · {t.spent_on === today ? 'Today' : shortDate(t.spent_on)}
                  {t.source === 'bank' || t.source === 'csv' ? ' · from bank' : ''}
                </span>
              </span>
              <span className="text-base whitespace-nowrap">{fmt(t.amount)}</span>
            </div>
          ))}
          {recent.length === 0 && <p className="py-3.5 text-[15px] text-soft">Nothing yet this month. When you buy something, tap I spent something.</p>}
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" className={btn('solid', 'md', 'px-2')} onClick={() => openAddSpending()}>
            I spent something
          </button>
          <Link to="/afford" search={{ from: 'budget' }} className={btn('plain', 'md', 'px-2')}>
            Can I afford it?
          </Link>
        </div>

        <GroupLabel className="mt-4">Your plan for {monthName(today)}</GroupLabel>
        {!planOpen ? (
          <button type="button" className={btn('plain', 'md', 'w-full text-[17px]')} onClick={() => setPlanOpen(true)} aria-expanded="false" aria-controls="plan">
            See or change my plan
          </button>
        ) : (
          <div id="plan" className="grid gap-3.5">
            <div className="flex items-start justify-between gap-3 px-1">
              <p className="text-[15px] text-soft">These are your amounts for the month. To change one, tap its Edit button.</p>
              <button type="button" className={btn('ghost', 'sm', 'flex-none')} onClick={() => setPlanOpen(false)} aria-expanded="true" aria-controls="plan">
                Hide my plan
              </button>
            </div>
            {group('fixed', 'Bills', 'Rent, power, insurance, phone, and the least you must pay each month on cards and loans. Set aside first.')}
            {group('variable', 'Groceries and transport', 'Needed every month, but the amount changes a little.')}
            {group('flexible', 'Spending money', 'Eating out, clothes, gifts and fun. It’s one amount, to use how you like.')}
            {kidsToAdd.length > 0 && (
              <Card data-testid="kids-costs">
                <h3>Costs for your children</h3>
                <p className="mt-1 text-sm text-soft">If you pay for any of these, add them so they’re in your plan. Tap one, then type what you pay each month.</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {kidsToAdd.map(([label, b]) => (
                    <button key={label} type="button" className={btn('ghost', 'sm')} onClick={() => edit(null, b, label)}>
                      Add {label.charAt(0).toLowerCase() + label.slice(1)}
                    </button>
                  ))}
                </div>
              </Card>
            )}
            {moreToAdd.length > 0 && (
              <Card data-testid="more-costs">
                <h3>Other things you might pay for</h3>
                <p className="mt-1 text-sm text-soft">If you pay for any of these, add them so they’re in your plan. Tap one, then type what you pay each month.</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {moreToAdd.map(([label, b]) => (
                    <button key={label} type="button" className={btn('ghost', 'sm')} onClick={() => edit(null, b, label)}>
                      Add {label.charAt(0).toLowerCase() + label.slice(1)}
                    </button>
                  ))}
                </div>
              </Card>
            )}
            <button type="button" className={btn('ghost', 'sm', 'justify-self-start')} onClick={() => setPlanOpen(false)} aria-expanded="true" aria-controls="plan">
              Hide my plan
            </button>
          </div>
        )}
      </Stack>
      <SplitSpending open={splitting} onClose={() => setSplitting(false)} types={types} allowance={allowance} />
      <Disclaimer />
    </>
  )
}
