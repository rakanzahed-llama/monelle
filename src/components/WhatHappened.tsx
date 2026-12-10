import { Link } from '@tanstack/react-router'
import { overspendCauses, spendStatus } from '~/lib/finance'
import { formatMoney as fmt } from '~/lib/format'
import { monthName, shortDate } from '~/lib/dates'
import { nextMonthStart } from '~/lib/spend-words'
import type { MoneyView } from './useMoney'
import { Card } from './ui'

/**
 * Why the month's spending money ran low or over: which budgets went past their limit,
 * the biggest payments, and what to do next. Shown on My month when the month is almost
 * used, all used or over; Home shows the short version with a link here.
 */
export function WhatHappened({ view, compact }: { view: MoneyView; compact?: boolean }) {
  const { data, h, today, spending: s } = view
  const st = spendStatus(s)
  if (st.month === 'ok') return null
  const c = overspendCauses(h, today)
  const name = (id: string) => data.categories.find((x) => x.id === id)?.name ?? 'Spending'
  const month = monthName(today)
  const allowance = Math.max(0, s.plan.flexibleAllowance)
  const causes = compact ? c.categories.slice(0, 2) : c.categories

  return (
    <Card id="what-happened" className="scroll-mt-20" data-testid="what-happened">
      <h2 className="text-[17px] font-semibold">What happened</h2>
      <p className="mt-1.5 text-[15px] text-soft">
        Your spending money for {month} is <b className="font-semibold text-ink">{fmt(allowance)}</b>. So far <b className="font-semibold text-ink">{fmt(s.flexibleSpent)}</b> has counted against it.
      </p>

      {causes.length > 0 && (
        <ul className="mt-3 grid [&>*+*]:border-t [&>*+*]:border-line">
          {causes.map((x) => (
            <li key={x.categoryId} className="flex items-start gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-base">{name(x.categoryId)}</span>
                <span className="block text-sm text-soft">
                  {x.bucket === 'variable'
                    ? `${fmt(x.spent)} of ${fmt(x.limit)}. The extra came out of spending money.`
                    : x.limit > 0
                      ? `${fmt(x.spent)} spent, budget ${fmt(x.limit)}`
                      : `${fmt(x.spent)} spent, with no budget set`}
                </span>
              </span>
              <span className="text-base font-semibold whitespace-nowrap text-rose">{fmt(x.overBy)} over</span>
            </li>
          ))}
        </ul>
      )}

      {c.planOverBy > 0 && !compact && (
        <p className="mt-3 text-[15px]">
          Your everyday budgets add up to {fmt(c.planOverBy)} more than the spending money there is, so the month could run over even when each one stays on budget.
        </p>
      )}

      {!compact && c.biggest.length > 0 && (
        <>
          <h3 className="mt-4 text-[13px] font-bold tracking-[0.03em] text-soft uppercase">Biggest payments this month</h3>
          <ul className="mt-1 grid [&>*+*]:border-t [&>*+*]:border-line">
            {c.biggest.map((t) => {
              const row = data.transactions.find((x) => x.id === t.id)
              return (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-base">{row?.note || name(t.categoryId)}</span>
                    <span className="block text-sm text-soft">
                      {name(t.categoryId)} · {shortDate(t.spentOn)}
                    </span>
                  </span>
                  <span className="text-base whitespace-nowrap">{fmt(t.amount)}</span>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <h3 className="mt-4 text-[13px] font-bold tracking-[0.03em] text-soft uppercase">What you can do</h3>
      <ul className="mt-1.5 grid list-disc gap-1.5 pl-5 text-[15px]">
        {st.month === 'close' ? (
          <li>Only {fmt(Math.max(0, s.leftThisMonth))} is left until {nextMonthStart(today)}. Before you buy something, tap{' '}
            <Link to="/afford" search={{ from: 'budget' }} className="font-semibold text-sage">
              Can I afford it?
            </Link>
          </li>
        ) : (
          <li>Until {nextMonthStart(today)}, try to pay only for bills, groceries and transport.</li>
        )}
        {st.month === 'over' && <li>The extra {fmt(st.overBy)} came from somewhere, like savings or a card. If it went on a card, add it to What’s mine so your plan can include paying it back.</li>}
        {c.planOverBy > 0 && <li>Lower one of your spending budgets so next month balances. On My month, tap See or change my plan, then Edit budget.</li>}
        {!compact && <li>Something here that doesn’t look right, like a bill or a move to your savings? Ask Monelle to help you check it.</li>}
      </ul>

      <div className="mt-2 flex flex-wrap gap-x-5">
        {compact ? (
          <Link to="/budget" hash="what-happened" className="inline-flex min-h-11 items-center text-[15px] font-semibold">
            See what happened
          </Link>
        ) : (
          <Link to="/ask" state={{ ask: `My spending money for ${month} ran low. Can you help me see why?` }} className="inline-flex min-h-11 items-center text-[15px] font-semibold">
            Ask Monelle about it
          </Link>
        )}
      </div>
    </Card>
  )
}
