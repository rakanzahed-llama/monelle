/** Wording for "Can I afford it?" results, shared by the Afford page and demo Monelle. Numbers come from finance.ts. */
import type { AffordResult } from './finance'
import { formatMoney as fmt } from './format'

/** Plain-words verdict for an afford check. Copy from the prototype; numbers from finance.ts. */
export function verdictText(r: AffordResult, name: string, limit: number, variable: boolean): { tone: 'ok' | 'warn' | 'over'; title: string; body: string } {
  switch (r.verdict) {
    case 'enter_amount':
      return { tone: 'ok', title: 'Enter an amount', body: 'Type what you are thinking of spending.' }
    case 'dips_into_savings': {
      const d = r.emergencyDelayWeeks
      return {
        tone: 'over',
        title: 'This would dip into savings',
        body: `Your spending money only covers ${fmt(Math.max(r.month.before, 0))} of it. The other ${fmt(r.fromSavings)} would come from savings${d ? `, which pushes your safety cushion back about ${d} week${d > 1 ? 's' : ''}` : ''}.`,
      }
    }
    case 'over_week':
      return {
        tone: 'warn',
        title: 'You can, but it’s more than this week’s share',
        body: `It fits this month, leaving ${fmt(r.month.after)} for the remaining ${r.daysLeftInMonth} day${r.daysLeftInMonth === 1 ? '' : 's'}. You’d need to spend a little less next week.`,
      }
    case 'over_category':
      return {
        tone: 'warn',
        title: 'It fits, but goes past your plan',
        body: variable
          ? `${fmt(Math.max(0, r.category.before))} of it comes from your ${name.toLowerCase()} money, which is all that’s left this month. The other ${fmt(r.flexibleHit)} comes out of your spending money, and it still covers it.`
          : `${name} would be ${fmt(-r.category.after)} over its ${fmt(limit)} limit. Your spending money still covers it.`,
      }
    case 'fits':
      return variable
        ? {
            tone: 'ok',
            title: 'Yes, you can.',
            body: `It comes from your ${name.toLowerCase()} money, which has ${fmt(r.category.before)} left this month. Your spending money doesn’t change: still ${fmt(r.week.after)} this week and ${fmt(r.month.after)} for the month.`,
          }
        : { tone: 'ok', title: 'Yes, you can.', body: `It comes out of your spending money. You’d still have ${fmt(r.week.after)} to spend this week, and ${fmt(r.month.after)} for the rest of the month.` }
  }
}

