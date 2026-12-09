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
        body: `It fits this month, leaving ${fmt(r.month.after)} for the remaining ${r.daysLeftInMonth} day${r.daysLeftInMonth === 1 ? '' : 's'}. Next week’s flexible spending would need to be lighter.`,
      }
    case 'over_category':
      return {
        tone: 'warn',
        title: 'It fits, but goes past your plan',
        body: `${name} would be ${fmt(-r.category.after)} over its ${fmt(limit)} limit${variable ? ', so the extra comes out of your spending money' : ''}. Your spending money still covers it.`,
      }
    case 'fits':
      return { tone: 'ok', title: 'Yes, you can.', body: `You’d still have ${fmt(r.week.after)} to spend this week, and ${fmt(r.month.after)} for the rest of the month.` }
  }
}

