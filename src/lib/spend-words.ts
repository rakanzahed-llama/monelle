import type { IsoDate, SpendStatus } from './finance'

/** "January 1": the day spending money starts again. */
export function nextMonthStart(today: IsoDate): string {
  const [y = 0, m = 0] = today.split('-').map(Number)
  return new Date(y, m, 1).toLocaleString('en-US', { month: 'long', day: 'numeric' })
}

/** One line of text, with the part to bold marked as `strong`. */
export interface Said {
  before: string
  strong?: string
  after?: string
}

export interface SpendWords {
  /** A short status chip, or null when all is well. */
  chip: string | null
  label: string
  /** The big number. Never negative: when she's over, it's how much over. */
  amount: string
  over: boolean
  /** Under the big number ("until Sunday"), or null. */
  under: string | null
  note: Said
}

/**
 * Words for Home's spending card, for each state: fine, almost used up, used up and over,
 * this week or this month. Never "You can still spend" a negative number.
 */
export function spendWords(st: SpendStatus, o: { until: string; monthLeft: number; month: string; today: IsoDate }, fmt: (n: number) => string): SpendWords {
  const left = fmt(Math.max(0, o.monthLeft))
  const again = nextMonthStart(o.today)
  if (st.scope === 'month' && st.state === 'over')
    return {
      chip: 'Over this month',
      label: `${o.month}’s spending money ran over by`,
      amount: fmt(st.overBy),
      over: true,
      under: null,
      note: { before: 'Spending past your plan comes from somewhere else, like savings or a card. Below is what happened and what to do next.' },
    }
  if (st.scope === 'month')
    return {
      chip: 'All used',
      label: `${o.month}’s spending money is all used`,
      amount: fmt(0),
      over: false,
      under: `until ${again}`,
      note: { before: `Your bills, groceries and saving are still in your plan. Spending money starts again on ${again}.` },
    }
  if (st.state === 'over')
    return {
      chip: 'Over this week',
      label: 'This week ran over by',
      amount: fmt(st.overBy),
      over: true,
      under: null,
      note: { before: 'That comes out of the rest of the month. You still have ', strong: left, after: ` for the rest of ${o.month}. A new week starts on Monday.` },
    }
  if (st.state === 'spent')
    return {
      chip: 'All used',
      label: 'This week’s spending money is all used',
      amount: fmt(0),
      over: false,
      under: o.until,
      note: { before: 'You still have ', strong: left, after: ` for the rest of ${o.month}. A new week starts on Monday.` },
    }
  if (st.state === 'close')
    return {
      chip: 'Almost used',
      label: 'You can still spend',
      amount: fmt(st.left),
      over: false,
      under: o.until,
      note:
        st.month === 'close'
          ? { before: 'Only ', strong: left, after: ` is left for the rest of ${o.month}. Going gently will help it last.` }
          : { before: 'Most of this week’s money is used. Going gently until Monday will help. You have ', strong: left, after: ` left for ${o.month}.` },
    }
  return {
    chip: null,
    label: 'You can still spend',
    amount: fmt(st.left),
    over: false,
    under: o.until,
    note: { before: 'That’s part of the ', strong: left, after: ` you have left to spend in ${o.month}.` },
  }
}

/** Home's headline, from the same status. */
export function spendHeadline(st: SpendStatus): string {
  if (st.scope === 'month') return st.state === 'over' ? 'This month ran over. Here’s what happened.' : 'This month’s spending money is all used.'
  if (st.state === 'over') return 'This week ran over. Here’s how the month still works.'
  if (st.state === 'spent') return 'This week’s money is used. Monday starts fresh.'
  if (st.state === 'close') return 'A careful week. You’ve got this.'
  return 'You’re doing well this week.'
}
