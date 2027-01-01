import { describe, expect, it } from 'vitest'
import { buildTestHousehold } from './fixtures/demo'
import { formatMoney as fmt } from './format'
import type { GoalView } from './goals'
import { checkinDue, effectWords, leftoverEffect, moodDetail, moodLine, partOfMonth, showCheckinCard, streakWords, suggestGoal, weekView } from './week'

const TODAY = '2026-12-03' // a Thursday: the check-in looks at 23 to 29 November
const demo = () => buildTestHousehold(TODAY)

describe('the check-in from her data', () => {
  it('looks at last week and suggests the goal her Sunday leftovers go to', () => {
    const v = weekView(demo(), TODAY)!
    expect(v.checkin.weekStart).toBe('2026-11-23')
    expect(v.thisWeek).toBe(false)
    expect(v.done).toBe(false)
    expect(v.goals[0]!.isCushion).toBe(true)
    expect(v.suggested?.title).toBe('Weekend by the sea')
    expect(checkinDue(demo(), TODAY)).toBe(true)
  })

  it('is done once she puts the leftover aside or keeps it', () => {
    const d = demo()
    d.profile.checkin_week = '2026-11-23'
    expect(weekView(d, TODAY)!.done).toBe(true)
    expect(checkinDue(d, TODAY)).toBe(false)
    // A new week brings a new check-in.
    expect(checkinDue(d, '2026-12-06')).toBe(true)
  })

  it('finds what she put toward a goal from that week', () => {
    const d = demo()
    const goal = d.goals.find((g) => g.title === 'Summer camp')!
    d.contributions.push({ id: 'x', user_id: d.profile.user_id, goal_id: goal.id, amount: 30, contributed_on: '2026-11-29', source: 'sunday_leftover', created_at: '2026-11-29T18:00:00Z' })
    expect(weekView(d, TODAY)!.put).toMatchObject({ goal: { title: 'Summer camp' }, amount: 30 })
  })

  it('nothing to check in on before her first full week', () => {
    const d = demo()
    d.profile.onboarded_at = '2026-11-26T09:00:00.000Z'
    d.profile.created_at = '2026-11-26T09:00:00.000Z'
    expect(weekView(d, TODAY)).toBeNull()
    expect(checkinDue(d, TODAY)).toBe(false)
  })
})

describe('suggested goal', () => {
  const g = (title: string, isCushion: boolean, sundayLeftovers: boolean) => ({ title, isCushion, sundayLeftovers }) as GoalView
  it('her leftovers goal first, then her first goal, then the cushion', () => {
    expect(suggestGoal([g('Cushion', true, false), g('Camp', false, false), g('Sea', false, true)])?.title).toBe('Sea')
    expect(suggestGoal([g('Cushion', true, true), g('Camp', false, false)])?.title).toBe('Cushion')
    expect(suggestGoal([g('Cushion', true, false), g('Camp', false, false)])?.title).toBe('Camp')
    expect(suggestGoal([g('Cushion', true, false)])?.title).toBe('Cushion')
    expect(suggestGoal([])).toBeNull()
  })
})

describe('when Home shows the card', () => {
  const MON = '2026-11-23'
  it('on her first visit of the new week, all that day', () => {
    expect(showCheckinCard('2026-12-01', MON, true, null)).toEqual({ show: true, remember: `${MON}:2026-12-01` })
    expect(showCheckinCard('2026-12-01', MON, true, `${MON}:2026-12-01`)).toEqual({ show: true, remember: null })
    expect(showCheckinCard('2026-12-02', MON, true, `${MON}:2026-12-01`)).toEqual({ show: false, remember: null })
  })

  it('always on Sunday, and never once it is done', () => {
    expect(showCheckinCard('2026-12-06', '2026-11-30', true, '2026-11-30:2026-12-06')).toEqual({ show: true, remember: null })
    expect(showCheckinCard('2026-12-06', '2026-11-30', true, '2026-11-23:2026-12-01')).toEqual({ show: true, remember: '2026-11-30:2026-12-06' })
    expect(showCheckinCard('2026-12-01', MON, false, null)).toEqual({ show: false, remember: null })
  })
})

describe('words', () => {
  const week = { weekStart: '2026-11-23', weekEnd: '2026-11-29', budget: 161.54, spent: 132, overBy: 0, leftover: 29.54 }

  it('an encouraging line, and no judgement when it ran over', () => {
    expect(moodLine({ checkin: week, thisWeek: true }, fmt)).toBe('Nicely done. You stayed inside your week.')
    expect(moodLine({ checkin: { ...week, spent: 200, overBy: 38.46, leftover: 0 }, thisWeek: false }, fmt)).toBe('Last week ran over by $38.46. That’s alright.')
    expect(moodDetail({ checkin: { ...week, spent: 200, overBy: 38.46, leftover: 0 } }, 'November', fmt)).toBe('It comes out of the rest of your month, and next week starts fresh.')
    expect(moodLine({ checkin: { ...week, spent: 161.54, leftover: 0 }, thisWeek: true }, fmt)).toBe('You used your week just as planned.')
    expect(moodDetail({ checkin: { ...week, leftover: 10 } }, 'November', fmt)).toBe('Only $10 of it is spare, so the rest of November stays covered.')
    expect(moodDetail({ checkin: week }, 'November', fmt)).toBeNull()
  })

  it('part of the month', () => {
    expect(partOfMonth('2027-08-03', TODAY)).toBe('early August')
    expect(partOfMonth('2027-08-15', TODAY)).toBe('mid August')
    expect(partOfMonth('2027-08-28', TODAY)).toBe('late August')
    expect(partOfMonth('2028-02-28', TODAY)).toBe('late Feb 2028')
  })

  it('the effect on the ready-by date', () => {
    const v = weekView(demo(), TODAY)!
    const camp = v.goals.find((g) => g.title === 'Summer camp')!
    const e = leftoverEffect(camp, 30, v.weeklyLeftover, TODAY)
    expect(e.after).toBe(330)
    expect(e.sooner).toBe('a week sooner')
    expect(effectWords(camp, e, TODAY, fmt)).toEqual({ lead: 'Summer camp would be ready ', bold: 'a week sooner', tail: `, by ${partOfMonth(e.readyBy!, TODAY)}.` })
    const done = leftoverEffect(camp, 900, v.weeklyLeftover, TODAY)
    expect(effectWords(camp, done, TODAY, fmt)).toEqual({ lead: 'That ', bold: 'finishes', tail: ' Summer camp.' })
  })

  it('the streak, only when there is one', () => {
    expect(streakWords({ weeks: 4, thisWeek: false })).toBe('You’ve added to a goal 4 weeks in a row.')
    expect(streakWords({ weeks: 1, thisWeek: true })).toBe('You added to a goal this week.')
    expect(streakWords({ weeks: 0, thisWeek: false })).toBeNull()
  })
})
