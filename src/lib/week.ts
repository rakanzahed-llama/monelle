/**
 * The Sunday check-in (DESIGN.md 4.4), from her saved data: used by Home, /week and
 * the Sunday reminder, so they agree. Every number comes from finance.ts.
 */
import { daysBetween, goalOutlook, noIncomeCover, plan, sumMoney, weekCheckin, type IsoDate, type Streak, type WeekCheckin } from './finance'
import { goalsSummary, monthLabel, type GoalView } from './goals'
import { startedOn, toHousehold, toHouseholdWithRecent, type HouseholdData } from './household-data'

/** Under a dollar isn't worth putting aside. */
const MIN_LEFTOVER = 1

const isSunday = (iso: IsoDate) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 0

export interface WeekView {
  checkin: WeekCheckin
  /** On Sunday the check-in is about this week; on other days, last week. */
  thisWeek: boolean
  /** She finished this check-in: put the leftover toward a goal (on any device), or kept it. */
  done: boolean
  /** A leftover worth putting aside. */
  hasLeftover: boolean
  /** Goals not reached yet, that the leftover could go toward. The cushion first. */
  goals: GoalView[]
  /** The goal to suggest first. */
  suggested: GoalView | null
  /** What she put toward a goal from this week's leftover, if anything. */
  put: { goal: GoalView; amount: number } | null
  streak: Streak
  /** A typical Sunday leftover, for ready-by dates. */
  weeklyLeftover: number
  reviewCount: number
  /** Nothing is coming in, so there's no weekly amount: how far her own money goes instead (null when she has no costs yet). */
  noIncome?: { covered: { money: number; months: number } | null } | null
}

/**
 * The goal to suggest: one she said Sunday leftovers go to (her other goals before
 * the cushion), then her first other goal, then the cushion.
 */
export function suggestGoal(goals: readonly GoalView[]): GoalView | null {
  const others = goals.filter((g) => !g.isCushion)
  const cushion = goals.find((g) => g.isCushion)
  return others.find((g) => g.sundayLeftovers) ?? (cushion?.sundayLeftovers ? cushion : null) ?? others[0] ?? cushion ?? null
}

export function weekView(d: HouseholdData, today: IsoDate): WeekView | null {
  const checkin = weekCheckin(toHouseholdWithRecent(d), today, startedOn(d))
  if (!checkin) return null
  const h = toHousehold(d)
  const summary = goalsSummary(d, today)
  const goals = summary.goals.filter((g) => !g.outlook.reached)
  const leftovers = summary.goals.flatMap((g) => g.contributions.filter((c) => c.source === 'sunday_leftover' && c.date >= checkin.weekStart && c.date <= checkin.weekEnd).map((c) => ({ goal: g, amount: c.amount })))
  return {
    checkin,
    thisWeek: isSunday(today),
    done: d.profile.checkin_week === checkin.weekStart || leftovers.length > 0,
    hasLeftover: checkin.leftover >= MIN_LEFTOVER,
    goals,
    suggested: suggestGoal(goals),
    put: leftovers.length ? { goal: leftovers[0]!.goal, amount: sumMoney(leftovers.map((x) => x.amount)) } : null,
    streak: summary.streak,
    weeklyLeftover: summary.weeklyLeftover,
    reviewCount: d.reviewCount,
    noIncome: plan(h).income <= 0 ? { covered: noIncomeCover(h) } : null,
  }
}

/** The check-in is waiting for her: there's a week to look at and she hasn't finished it. */
export function checkinDue(d: HouseholdData, today: IsoDate): boolean {
  const v = weekView(d, today)
  return !!v && !v.done
}

/**
 * Home shows the check-in card on Sunday, or on the day she first opens Monelle in a new
 * week, never every day. `firstSeen` is what this device remembers: "<week's Monday>:<day she
 * first saw the card>". Returns whether to show it, and what to remember now.
 */
export function showCheckinCard(today: IsoDate, weekStart: IsoDate, due: boolean, firstSeen: string | null): { show: boolean; remember: string | null } {
  if (!due) return { show: false, remember: null }
  const [week, day] = (firstSeen ?? '').split(':')
  if (week !== weekStart) return { show: true, remember: `${weekStart}:${today}` }
  return { show: isSunday(today) || day === today, remember: null }
}

/** "early August", "mid August", "late August" (with the year when it's 10 months or more away). */
export function partOfMonth(iso: IsoDate, today: IsoDate): string {
  const day = Number(iso.slice(8, 10))
  return `${day <= 10 ? 'early' : day <= 20 ? 'mid' : 'late'} ${monthLabel(iso, today)}`
}

/** How much sooner, in words: "a few days sooner", "a week sooner", "3 weeks sooner", "about 2 months sooner". */
function soonerBy(days: number): string | null {
  if (days < 1) return null
  if (days <= 4) return 'a few days sooner'
  if (days <= 10) return 'a week sooner'
  if (days < 45) return `${Math.round(days / 7)} weeks sooner`
  const months = Math.round(days / 30.4)
  return months === 1 ? 'about a month sooner' : `about ${months} months sooner`
}

export interface LeftoverEffect {
  /** Reaching the goal with this amount. */
  finishes: boolean
  /** "a week sooner", or null when there's no ready-by date to compare with (or no change). */
  sooner: string | null
  /** The new ready-by date, or null without a plan. */
  readyBy: IsoDate | null
  /** Saved so far after this amount. */
  after: number
}

/** What putting `amount` toward a goal does to its ready-by date. */
export function leftoverEffect(g: GoalView, amount: number, weeklyLeftover: number, today: IsoDate): LeftoverEffect {
  const after = sumMoney([g.plan.current, amount])
  const o = goalOutlook({ ...g.plan, current: after }, weeklyLeftover, today)
  const before = g.outlook.readyBy
  return {
    finishes: o.reached,
    sooner: before && o.readyBy ? soonerBy(daysBetween(o.readyBy, before)) : null,
    readyBy: o.reached ? null : o.readyBy,
    after,
  }
}

/** The line about the effect, e.g. "Kids summer camp would be ready a week sooner, by late August." */
export function effectWords(g: GoalView, e: LeftoverEffect, today: IsoDate, fmt: (n: number) => string): { lead: string; bold: string | null; tail: string } {
  if (e.finishes) return { lead: 'That ', bold: 'finishes', tail: ` ${g.title}.` }
  if (e.sooner && e.readyBy) return { lead: `${g.title} would be ready `, bold: e.sooner, tail: `, by ${partOfMonth(e.readyBy, today)}.` }
  if (e.readyBy) return { lead: `${g.title} would be ready by `, bold: partOfMonth(e.readyBy, today), tail: '.' }
  return { lead: 'That takes it to ', bold: fmt(e.after), tail: ` of ${fmt(g.plan.target)}.` }
}

/** "about 2 months", "part of one month" */
export const coverMonths = (months: number) => (months < 1 ? 'part of one month' : months === 1 ? 'about 1 month' : `about ${months} months`)

/** One calm line about how the week went. */
export function moodLine(v: Pick<WeekView, 'checkin' | 'thisWeek' | 'noIncome'>, fmt: (n: number) => string): string {
  const c = v.checkin
  const week = v.thisWeek ? 'This week' : 'Last week'
  if (v.noIncome) return c.spent > 0 ? `${week} you spent ${fmt(c.spent)} on extras.` : `${week} you spent nothing on extras.`
  if (c.budget <= 0) return 'Your plan has no weekly spending money yet.'
  if (c.overBy > 0) return `${week} ran over by ${fmt(c.overBy)}. That’s alright.`
  if (c.spent < c.budget) return 'Nicely done. You stayed inside your week.'
  return 'You used your week just as planned.'
}

/** A second line, when it helps. */
export function moodDetail(v: Pick<WeekView, 'checkin' | 'noIncome'>, monthName: string, fmt: (n: number) => string): string | null {
  const c = v.checkin
  if (v.noIncome) {
    const { covered } = v.noIncome
    return `Extras are things beyond your bills, groceries and transport.${covered && covered.money > 0 ? ` You have ${fmt(covered.money)} in your own accounts. That covers ${coverMonths(covered.months)} of costs.` : ''}`
  }
  if (c.budget <= 0) return 'Once your money coming in covers your bills, groceries, transport and saving, you’ll have an amount to spend each week. My month shows how.'
  if (c.overBy > 0) return 'It comes out of the rest of your month, and next week starts fresh.'
  const left = sumMoney([c.budget, -c.spent])
  if (c.leftover < left && c.leftover >= MIN_LEFTOVER) return `Only ${fmt(c.leftover)} of it is spare, so the rest of ${monthName} stays covered.`
  if (c.leftover < MIN_LEFTOVER && left >= MIN_LEFTOVER) return `Your spending money for ${monthName} is already used, so there’s nothing spare to put aside.`
  return null
}

/** The streak line, only when there is one. Never a warning about losing it. */
export function streakWords(s: Streak): string | null {
  if (s.weeks >= 2) return `You’ve added to a goal ${s.weeks} weeks in a row.`
  if (s.weeks === 1) return s.thisWeek ? 'You added to a goal this week.' : 'You added to a goal last week.'
  return null
}
