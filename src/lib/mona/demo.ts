/**
 * Ask Monelle in demo mode: no API call. Answers common questions from the example
 * household using the same tools as the real Monelle (so every figure still comes
 * from finance.ts), and makes the same confirmation cards. Ported from the prototype.
 */
import { verdictText } from '../afford-text'
import { guessCategory } from '../bank'
import { affordCheck, daysLeftInMonth, type IsoDate } from '../finance'
import { formatMoney as fmt } from '../format'
import { duration, inDays, monthName, ordinal, shortDate } from '../dates'
import { toHousehold, type HouseholdData } from '../household-data'
import { runTool, type Proposal } from './tools'

export interface DemoReply {
  text: string
  proposal?: Proposal
}

const MEALS = /dinner|lunch|breakfast|eat|restaurant|takeaway|coffee|meal/

export function demoReply(question: string, d: HouseholdData, today: IsoDate, newId: () => string): DemoReply {
  const s = question.toLowerCase()
  const m = /\$?\s?(\d+(?:\.\d{1,2})?)/.exec(s)
  const amount = m ? parseFloat(m[1]!) : 0
  const spendable = d.categories.filter((c) => c.bucket !== 'fixed')
  const tool = <T,>(name: string, input: unknown = {}) => runTool(name, input, d, today, newId).result as T

  const categoryIn = (): string | null => {
    const named = d.categories.find((c) => {
      const n = c.name.toLowerCase()
      return s.includes(n) || s.includes(n.split(/[ &']/)[0]!)
    })
    if (named) return named.id
    if (MEALS.test(s)) return spendable.find((c) => c.name === 'Dining out')?.id ?? null
    return guessCategory(s, { categories: spendable.map((c) => ({ id: c.id, name: c.name, bucket: c.bucket })), rules: [] })
  }
  const nameOf = (id: string) => d.categories.find((c) => c.id === id)?.name ?? ''

  // Change a budget
  if (/\b(set|change|raise|lower|increase|reduce|make)\b/.test(s) && /budget|limit/.test(s) && amount) {
    const c = categoryIn()
    if (!c) return { text: 'What should it be for? Try “Set my groceries budget to $500”.' }
    const { proposal } = runTool('set_budget', { category_id: c, new_limit: amount }, d, today, newId)
    return { text: `Here’s the change for **${nameOf(c)}**. Check the card and tap Confirm if it looks right.`, proposal }
  }

  // Log spending
  if (/\b(spent|paid|bought|log|add)\b/.test(s) && amount && !/afford|can i|should i/.test(s)) {
    const c = categoryIn()
    if (!c || !spendable.some((x) => x.id === c)) return { text: 'First add what you spend money on. Open My month and tap Add a type of spending. Then I can add this.' }
    const { proposal } = runTool('add_spending', { amount, category_id: c }, d, today, newId)
    return { text: `Here’s what I’d add: **${fmt(amount)}** for ${nameOf(c)}. Tap Confirm if it’s right. If it was for something else, tell me what.`, proposal }
  }

  // Can I afford it?
  // "How much can I spend" and "What should I do?" aren't afford questions, so those phrasings need an amount.
  if (/afford|is that wise|thinking of/.test(s) || (amount && /can i (buy|spend|get|go)|should i/.test(s))) {
    const a = amount || (/dinner|meal|eat|restaurant/.test(s) ? 45 : 0)
    if (!a) return { text: 'How much is it? Try “Can I afford $60 on clothes?”' }
    const c = categoryIn()
    const cat = spendable.find((x) => x.id === c)
    if (!cat) return { text: 'First add what you spend money on. Open My month and tap Add a type of spending.' }
    const v = verdictText(affordCheck(toHousehold(d), today, a, cat.id), cat.name, cat.monthly_limit, cat.bucket === 'variable')
    return { text: `**${v.title}.** ${v.body}${!amount ? ` (I assumed about ${fmt(a)}.)` : ''}` }
  }

  const overview = tool<{
    left_to_spend_this_month: number
    left_this_week: number
    net_position_hers: number
    joint_assets_not_counted: number
    joint_debts_not_counted: number
    emergency_fund: { target: number; current: number; monthly: number; months_to_target: number | null }
    support_payments: { name: string; amount: number; usual_day: number; status: 'received' | 'expected' | 'late' }[]
  }>('get_money_overview')

  // Support payments
  if (/support|alimony|arriv|received/.test(s)) {
    const sup = overview.support_payments[0]
    if (!sup) return { text: 'You don’t have a support payment set up. You can add one under Money coming in on What’s mine.' }
    if (sup.status === 'received') return { text: `Your ${sup.name.toLowerCase()} of **${fmt(sup.amount)}** has arrived this month.` }
    const day = Number(today.slice(8, 10))
    if (sup.status === 'expected') return { text: `Your ${sup.name.toLowerCase()} of **${fmt(sup.amount)}** is due on the ${ordinal(sup.usual_day)}, ${inDays(sup.usual_day - day).toLowerCase()}.` }
    const left = overview.left_to_spend_this_month
    return {
      text:
        `I’m sorry, that’s stressful. Your **${fmt(sup.amount)}** was due on the ${ordinal(sup.usual_day)} and isn’t marked as received. Some calm next steps:\n\n` +
        `- Check your bank in case it arrived late\n- Send a short, polite written reminder and keep a copy\n- Keep a record of the date. Monelle tracks this for you\n- If it keeps happening, a family lawyer or legal aid can explain your options\n\n` +
        (left - sup.amount >= 0
          ? `If it doesn’t come this month, you’d have ${fmt(left - sup.amount)} of spending money left instead of ${fmt(left)}.`
          : `If it doesn’t come this month, you’d be ${fmt(sup.amount - left)} short, so it’s worth holding off on anything you don’t need until it arrives.`),
    }
  }

  // Bills
  if (/bill|due|rent|upcoming/.test(s)) {
    const bills = tool<{ kind: string; name: string; amount: number; date: string; days_away: number }[]>('list_bills').filter((b) => b.kind === 'bill')
    const week = bills.filter((b) => b.days_away <= 7)
    if (!bills.length) return { text: 'You have no bills set up yet. Add them on My month.' }
    if (!week.length) return { text: `Nothing is due in the next 7 days. Next up is **${bills[0]!.name}, ${fmt(bills[0]!.amount)}**, on ${shortDate(bills[0]!.date)}.` }
    return {
      text: `Due in the next 7 days:\n\n${week.map((b) => `- ${b.name}: **${fmt(b.amount)}**, ${shortDate(b.date)} (${inDays(b.days_away).toLowerCase()})`).join('\n')}\n\nThese are already set aside in your budget, so they don’t reduce your spending money.`,
    }
  }

  // Groceries
  if (/grocer/.test(s)) {
    const g = tool<{ name: string; spent: number; left: number; monthly_limit: number }[]>('list_budgets').find((c) => c.name === 'Groceries')
    if (!g) return { text: 'Groceries aren’t in your plan yet. Open My month and tap Add a grocery or transport cost.' }
    return { text: `You’ve spent **${fmt(g.spent)}** of ${fmt(g.monthly_limit)} on groceries this month, with ${fmt(Math.max(0, g.left))} left.${g.left < 0 ? ' You’re over plan, so the extra comes out of your spending money.' : ''}` }
  }

  // Joint and net position
  if (/joint|net worth|net position/.test(s))
    return {
      text: `What you own minus what you owe is **${fmt(overview.net_position_hers)}**, counting only what’s in your name. Shared accounts (${fmt(overview.joint_assets_not_counted)}) and shared debts (${fmt(overview.joint_debts_not_counted)}) are kept apart, because how they’re divided isn’t settled yet. Counting them in full would make things look better or worse than they really are.`,
    }

  // Goals
  if (/goal|emergency|cushion|saving/.test(s)) {
    const ef = overview.emergency_fund
    const list = tool<{ weeks_in_a_row_adding_to_goals: number; goals: { title: string; safety_cushion?: boolean; saved: number; target: number }[] }>('list_goals')
    const goals = list.goals.filter((g) => !g.safety_cushion)
    const when = ef.months_to_target === 0 ? 'You have reached it.' : ef.months_to_target ? `At ${fmt(ef.monthly)} a month you’ll get there in about ${duration(ef.months_to_target)}.` : ''
    const streak = list.weeks_in_a_row_adding_to_goals > 1 ? `\n\nYou’ve added to your goals ${list.weeks_in_a_row_adding_to_goals} weeks in a row.` : ''
    return { text: `Your safety cushion is at **${fmt(ef.current)}** of ${fmt(ef.target)}. ${when}${goals.length ? `\n\n${goals.map((g) => `- ${g.title}: ${fmt(g.saved)} of ${fmt(g.target)}`).join('\n')}` : ''}${streak}` }
  }

  // Bank inbox
  if (/bank|review|import|transaction/.test(s)) {
    const n = tool<unknown[]>('list_bank_inbox').length
    return { text: n ? `You have **${n}** bank payment${n > 1 ? 's' : ''} waiting on Bank payments (More, then Payments from your bank). Nothing counts until you include it.` : 'Nothing is waiting on Bank payments.' }
  }

  // How am I doing?
  if (/left|spend|budget|week|month|how am i|doing|overview|money/.test(s)) {
    const left = overview.left_to_spend_this_month
    return {
      text:
        left < 0
          ? `You’re **${fmt(-left)}** over your spending money this month. Bills, groceries and transport are still covered, but this comes out of savings unless you spend less for the rest of ${monthName(today)}.`
          : `You have **${fmt(left)}** of spending money left this month and **${fmt(Math.max(0, overview.left_this_week))}** left this week, with ${daysLeftInMonth(today)} days to go. Bills, groceries, transport and saving are already set aside.`,
    }
  }

  return {
    text: 'In the example, I can help with a few things: how much spending money you have left, whether you can afford something, bills due, groceries, goals, support payments, and adding what you spent, like “I spent $20 on lunch”.\n\nCreate an account to ask me anything about your own money.',
  }
}
