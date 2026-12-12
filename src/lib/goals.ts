/**
 * Her goals, ready to show: the Goals pages and Ask Monelle's list_goals tool both use
 * this, so they always agree. Every number comes from finance.ts.
 */
import type { IconName } from '~/components/Icon'
import {
  emergencyFund,
  getThereSooner,
  goalOutlook,
  goalStreak,
  monthlyToWeekly,
  monthsCovered,
  plan,
  recentWeeks,
  typicalLeftover,
  type Contribution,
  type GoalKind,
  type GoalOutlook,
  type GoalPlanInput,
  type IsoDate,
  type MilestoneKey,
  type SoonerIdea,
  type Streak,
} from './finance'
import { goalKind, startedOn, toContributions, toHousehold, toHouseholdWithRecent, type HouseholdData, type Row } from './household-data'

export const GOAL_KINDS: { kind: GoalKind; label: string; section: string; icon: IconName }[] = [
  { kind: 'feeling_safe', label: 'Safety money', section: 'Safety money', icon: 'safety' },
  { kind: 'home', label: 'A home of my own', section: 'A home of my own', icon: 'home' },
  { kind: 'kids', label: 'For my kids', section: 'For you and the kids', icon: 'heart' },
  { kind: 'freedom', label: 'Something fun', section: 'Something fun', icon: 'sun' },
  { kind: 'future', label: 'Later in life', section: 'Later in life', icon: 'sprout' },
  { kind: 'other', label: 'Something else', section: 'Something else', icon: 'plusSign' },
]

/** The kinds to choose from: "For my kids" only with children, or when the goal already is one. */
export const goalKindsFor = (hasKids: boolean, current?: GoalKind | null) => GOAL_KINDS.filter((k) => k.kind !== 'kids' || hasKids || current === 'kids')

export const kindInfo = (k: GoalKind) => GOAL_KINDS.find((x) => x.kind === k) ?? GOAL_KINDS[GOAL_KINDS.length - 1]!

export const MILESTONE_LABEL: Record<MilestoneKey, string> = {
  first_100: 'First $100',
  quarter: 'A quarter',
  half: 'Halfway',
  done: 'There',
}

export interface GoalView {
  id: string
  title: string
  kind: GoalKind
  isCushion: boolean
  cadence: 'month' | 'week'
  sundayLeftovers: boolean
  /** Fixed monthly amount (a weekly plan is stored as its monthly amount). */
  monthly: number
  plan: GoalPlanInput
  outlook: GoalOutlook
  streak: Streak
  /** This goal's contributions, newest first. */
  contributions: Contribution[]
  ideas: SoonerIdea[]
  /** The cushion only: whole months of bills covered. */
  monthsCovered: number | null
  row: Row<'savings_goals'>
}

export interface GoalsSummary {
  /** The safety cushion first, then the others in the order she added them. */
  goals: GoalView[]
  /** Weeks in a row with something added to any goal. */
  streak: Streak
  /** A typical Sunday leftover from recent finished weeks (0 if none yet). */
  weeklyLeftover: number
  essentials: number
}

export function goalsSummary(d: HouseholdData, today: IsoDate): GoalsSummary {
  const h = toHousehold(d)
  const weeklyLeftover = typicalLeftover(recentWeeks(toHouseholdWithRecent(d), today, startedOn(d)))
  const ef = emergencyFund(h)
  const { essentials } = plan(h)
  const all = toContributions(d)
  const views = d.goals.map((g): GoalView => {
    const isCushion = g.is_emergency_fund
    const p: GoalPlanInput = isCushion
      ? { current: ef.current, target: ef.target, monthly: ef.monthly, sundayLeftovers: g.sunday_leftovers }
      : { current: g.current_amount, target: g.target_amount ?? 0, monthly: g.monthly_contribution, sundayLeftovers: g.sunday_leftovers }
    const mine = all.filter((c) => c.goalId === g.id).sort((a, b) => b.date.localeCompare(a.date))
    return {
      id: g.id,
      title: g.title,
      kind: goalKind(g),
      isCushion,
      cadence: g.cadence === 'week' ? 'week' : 'month',
      sundayLeftovers: g.sunday_leftovers,
      monthly: g.monthly_contribution,
      plan: p,
      outlook: goalOutlook(p, weeklyLeftover, today),
      streak: goalStreak(mine, today),
      contributions: mine,
      ideas: getThereSooner(p, weeklyLeftover, today),
      monthsCovered: isCushion ? monthsCovered(ef.current, essentials) : null,
      row: g,
    }
  })
  views.sort((a, b) => Number(b.isCushion) - Number(a.isCushion))
  return { goals: views, streak: goalStreak(all, today), weeklyLeftover, essentials }
}

const asUtc = (iso: IsoDate) => new Date(`${iso}T12:00:00Z`)

/** "September" for the next 9 months, otherwise "Nov 2027" (so a month name never reads as one just gone). */
export function monthLabel(iso: IsoDate, today: IsoDate): string {
  const d = asUtc(iso)
  const soon = (d.getUTCFullYear() - asUtc(today).getUTCFullYear()) * 12 + d.getUTCMonth() - asUtc(today).getUTCMonth() < 10
  return soon ? d.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' }) : d.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/** "about 3 weeks", from today to `iso`. */
export function roughly(iso: IsoDate, today: IsoDate): string {
  const days = Math.max(0, Math.round((asUtc(iso).getTime() - asUtc(today).getTime()) / 86_400_000))
  if (days <= 1) return 'about a day'
  if (days < 7) return `about ${days} days`
  if (days < 11) return 'about a week'
  if (days < 60) return `about ${Math.round(days / 7)} weeks`
  if (days < 730) return `about ${Math.round(days / 30.4)} months`
  return `about ${Math.round(days / 365)} years`
}

/** The amount and how often, in words: "$100 a month", "$25 a week". */
export function planWords(v: Pick<GoalView, 'cadence' | 'monthly'>, fmt: (n: number) => string): string | null {
  if (v.monthly <= 0) return null
  return v.cadence === 'week' ? `${fmt(monthlyToWeekly(v.monthly))} a week` : `${fmt(v.monthly)} a month`
}
