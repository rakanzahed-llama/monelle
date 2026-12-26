/**
 * Plan ahead, "What if something changes?": the answer in one plain sentence or two.
 * The figures come from finance.ts; this only chooses the words.
 */
import { noIncomeCover, applyWhatIf, sumMoney, whatIf, type Household, type Outlook, type WhatIfChanges } from './finance'
import { shortDate } from './dates'
import { formatMoney as fmt } from './format'

export interface WhatIfAnswer {
  tone: 'good' | 'careful' | 'hard'
  title: string
  body: string
  /** Spending money a week, now and if this happens. Left out when it isn't about her monthly plan. */
  weekly?: { now: number; then: number }
  /** Money put aside, now and if this happens. */
  savings?: { now: number; then: number }
}

/** "About" figures are easier to take in without cents. */
const about = (n: number) => fmt(Math.round(n))
const months = (n: number) => (n < 1 ? 'less than a month' : n === 1 ? 'about 1 month' : `about ${n} months`)

/** `after` is the look-ahead with the change made. */
export function whatIfAnswer(h: Household, c: WhatIfChanges, after: Outlook): WhatIfAnswer {
  const r = whatIf(h, c)

  if (c.oneOff) {
    const now = r.before.emergency.current
    const then = r.after.emergency.current
    if (c.oneOff > 0) return { tone: 'good', title: 'You’d have more put aside.', body: `Your savings would go from ${fmt(now)} to ${fmt(then)}. There’s no rush to decide what it’s for.`, savings: { now, then } }
    if (then >= 0) return { tone: then === 0 ? 'careful' : 'good', title: 'Your savings would cover it.', body: `You’d have ${fmt(then)} left in savings.`, savings: { now, then } }
    return { tone: 'hard', title: now > 0 ? 'Your savings wouldn’t cover all of it.' : 'You don’t have savings to cover it yet.', body: `You’d need ${fmt(-then)} more. You could ask if you can pay a little each month instead.` }
  }

  // Nothing coming in: how long her own money lasts, never a shortfall (rule 16).
  const cover = noIncomeCover(applyWhatIf(h, c))
  if (r.after.plan.income <= 0) {
    return { tone: 'careful', title: 'There’d be no money coming in for now.', body: cover ? `The money you have would cover ${months(cover.months)} of bills, groceries and transport.` : 'Add your bills in My month to see how long the money you have would last.' }
  }

  const weekly = { now: r.before.weekly, then: r.after.weekly }
  const shortNow = r.before.plan.shortfall
  const short = r.after.plan.shortfall
  if (short > 0) {
    const out = after.shortOn ? ` The money in your everyday account could run out around ${shortDate(after.shortOn)}.` : ''
    if (shortNow > short) return { tone: 'careful', title: 'This would help, but not all the way.', body: `You’d still be ${fmt(short)} short each month. Now it’s ${fmt(shortNow)}.`, weekly }
    return { tone: 'hard', title: 'Your money wouldn’t stretch to this yet.', body: `You’d be ${fmt(short)} short each month.${out}`, weekly }
  }
  if (shortNow > 0) return { tone: 'good', title: 'This would make your plan add up.', body: `You’d have about ${about(weekly.then)} a week of spending money.`, weekly }
  const diff = sumMoney([weekly.then, -weekly.now])
  if (diff === 0) return { tone: 'good', title: 'Nothing much would change.', body: `You’d still have about ${about(weekly.now)} a week of spending money.`, weekly }
  if (diff > 0) return { tone: 'good', title: 'You’d have more room.', body: `About ${about(diff)} more spending money each week.`, weekly }
  const tight = after.tight[0]
  if (tight) return { tone: 'careful', title: 'You could manage this, with care.', body: `You’d have about ${about(-diff)} less spending money each week, and money would be tight around ${shortDate(tight.lowestOn)}.`, weekly }
  return { tone: weekly.then < weekly.now / 2 ? 'careful' : 'good', title: weekly.then < weekly.now / 2 ? 'You could manage this, with care.' : 'You could manage this.', body: `You’d have about ${about(-diff)} less spending money each week.`, weekly }
}
