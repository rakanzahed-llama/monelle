import { Link } from '@tanstack/react-router'
import { btn } from './ui'
import { formatMoney as fmt } from '~/lib/format'
import type { Plan } from '~/lib/finance'

/** Plain first steps when nothing is coming in. General information, never advice about her case. */
export const NO_INCOME_STEPS = [
  'Ask your government benefits office what help you can get now. You can call, or look on your government’s website.',
  'Call each company you pay before a bill is late. Say you have no money coming in, and ask to pay less or pay later.',
  'Pay for your home, food, power and water first.',
]

/** How long her own money lasts at this month's costs, in words. Null when she hasn't added any. */
export function coverText(covered: { money: number; months: number } | null): string | null {
  if (!covered || covered.money <= 0) return null
  const { money, months } = covered
  return `You have ${fmt(money)} in your own accounts. That covers ${months < 1 ? 'part of one month' : months === 1 ? 'about 1 month' : `about ${months} months`}.`
}

export function NoIncomeSteps() {
  return (
    <ol className="m-0 mt-2 grid list-none gap-2.5 p-0">
      {NO_INCOME_STEPS.map((t, i) => (
        <li key={t} className="flex gap-3 text-base">
          <span className="grid size-7 flex-none place-items-center rounded-full bg-card text-sm font-bold text-sage-dark" aria-hidden="true">
            {i + 1}
          </span>
          <span className="pt-0.5">{t}</span>
        </li>
      ))}
    </ol>
  )
}

/** Home's main card while no money is coming in: what a month costs, how long her money lasts, and what to do first. */
export function NoIncomeHome({ plan: p, covered }: { plan: Plan; covered: { money: number; months: number } | null }) {
  const cover = coverText(covered)
  return (
    <>
      <div className="rounded-[28px] bg-card px-[22px] py-5 shadow-card" data-testid="no-income">
        <p className="text-[17px] text-soft">A month of bills, groceries and transport</p>
        <p className="soft text-[52px] leading-[1.05]">{fmt(p.essentials)}</p>
        {cover && <p className="mt-1 text-base">{cover}</p>}
        <p className="mt-3 text-[15px] text-soft">When money starts coming in, open What’s mine and tap Add income. Monelle then shows what you can spend each week.</p>
        <Link to="/money" hash="income" className={btn('ghost', 'sm', 'mt-3')}>
          Open What’s mine
        </Link>
      </div>
      <div className="rounded-[26px] bg-sage-bg px-5 py-[18px] text-sage-dark">
        <h2 className="text-[19px]">What to do first</h2>
        <NoIncomeSteps />
      </div>
    </>
  )
}
