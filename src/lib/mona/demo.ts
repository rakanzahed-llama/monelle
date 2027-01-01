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
import { GLOSSARY } from '../glossary'
import { supportLabel } from '../kids'
import { runTool, type Proposal } from './tools'

export interface DemoReply {
  text: string
  proposal?: Proposal
}

const MEALS = /dinner|lunch|breakfast|eat|restaurant|takeaway|coffee|meal/

export function demoReply(question: string, d: HouseholdData, today: IsoDate, newId: () => string): DemoReply {
  const s = question.toLowerCase()
  const m = /\$?\s?(\d+(?:\.\d{1,2})?)/.exec(s.replace(/(\d),(?=\d{3}\b)/g, '$1'))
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

  const asking = /\?|^(has|have|did|does|do|is|was|were|when|which|what|how|will|can)\b/.test(s.trim())
  const fp = /former partner|\bhe\b|\bshe\b|\bthey\b|\bex\b|kids'? (dad|mom|father|mother)/.test(s)

  // A money word
  if (/money word|explain|what does .+ mean|what.s an? .+\?|meaning of/.test(s)) {
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
    const q = norm(s)
    const names = (g: (typeof GLOSSARY)[number]) => [g.term, g.term.replace(/\s*\(.*\)/, ''), ...(g.aka ?? [])].map(norm).filter(Boolean)
    // The longest name that appears, so "compound interest" wins over "interest".
    const term = GLOSSARY.flatMap((g) => names(g).filter((w) => new RegExp(`\\b${w}\\b`).test(q)).map((w) => ({ g, w })))
      .sort((a, b) => b.w.length - a.w.length)[0]?.g
    if (term) return { text: `**${term.term}**: ${term.meaning}${term.example ? `\n\nFor example: ${term.example}` : ''}\n\nYou can find more words under More, then Learn, then Words explained.` }
    if (/money word|explain/.test(s))
      return { text: 'Of course. Which word? For example arrears, interest rate or net worth. Type it and I’ll explain it in plain words.\n\nYou can also open More, then Learn, then Words explained.' }
  }

  // Thinking through a change from What if
  if (/thinking through a change/.test(s)) {
    const fromTo = /from \$?([\d,.]+) to (-?)\$?([\d,.]+)/.exec(s)
    const num = (x: string) => parseFloat(x.replace(/,/g, ''))
    if (fromTo) {
      const before = num(fromTo[1]!)
      const after = (fromTo[2] ? -1 : 1) * num(fromTo[3]!)
      const diff = Math.round((after - before) * 100) / 100
      const biggest = tool<{ name: string; bucket: string; spent: number }[]>('list_budgets')
        .filter((c) => c.bucket === 'flexible')
        .sort((a, b) => b.spent - a.spent)[0]
      if (after < 0)
        return {
          text: `That’s a big change, and it’s good to look at it before it happens. Your plan would be **${fmt(-after)}** short each month.\n\nSome things to think about:\n\n- Which bills could go down, even for a while\n- Pausing what you add to your goals until things settle\n- Whether you can get help with costs, such as benefits or a payment plan\n\nGeneral information, not financial advice.`,
        }
      if (diff < 0)
        return {
          text: `Your spending money would go down by **${fmt(-diff)}** a month, about ${fmt((-diff * 12) / 52)} a week. Bills, groceries, transport and saving would still be covered.\n\nSome things to think about:\n\n${biggest && biggest.spent > 0 ? `- ${biggest.name} is where most of your spending money goes now (${fmt(biggest.spent)} so far this month)\n` : ''}- If it’s only for a while, you could add less to one goal until it passes\n- Try it for a week and see how it feels\n\nGeneral information, not financial advice.`,
        }
      return { text: `Your spending money would go up by **${fmt(diff)}** a month. If you can, putting some of it toward your safety cushion makes the next surprise easier.\n\nGeneral information, not financial advice.` }
    }
  }

  // Why spending money ran low (this month, or a month she names)
  if (/ran low|run low|ran out|running low|see why|where did .*money go|overspent/.test(s)) {
    const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
    const named = MONTHS.findIndex((m) => s.includes(m))
    const [ty, tm] = today.split('-').map(Number) as [number, number]
    const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`
    const month = /last month/.test(s) ? (tm === 1 ? ym(ty - 1, 12) : ym(ty, tm - 1)) : named >= 0 ? (named + 1 > tm ? ym(ty - 1, named + 1) : ym(ty, named + 1)) : ym(ty, tm)
    type M = { finished: boolean; spending_money: number; counted_against_spending_money: number; by_type: { name: string; kind: string; limit: number | null; spent: number }[]; went_over: { name: string; kind: string; over_by: number }[] }
    let m: M
    try {
      m = tool<M>('get_month_spending', { month })
    } catch {
      return { text: 'I can look back three months. Which month do you mean?' }
    }
    const label = monthName(`${month}-01`)
    const top = m.by_type.filter((c) => c.kind === 'flexible' && c.spent > 0).slice(0, 3)
    const over = m.went_over.filter((c) => c.kind === 'variable')
    const used = m.counted_against_spending_money
    return {
      text:
        `That happens, and looking at it is the hard part. Your spending money for ${label} ${m.finished ? 'was' : 'is'} **${fmt(Math.max(0, m.spending_money))}**, and ${fmt(used)} ${m.finished ? 'counted' : 'has counted'} against it.\n\n` +
        (top.length ? `Where it went:\n\n${top.map((c) => `- ${c.name}: ${fmt(c.spent)}${c.limit === null ? '' : ` of ${fmt(c.limit)}`}`).join('\n')}` : 'Not much was recorded that month.') +
        (over.length ? `\n\n${over.map((c) => `${c.name} went ${fmt(c.over_by)} over`).join(', ')}, and that came out of spending money too.` : '') +
        (top[0] ? `\n\nOne small step: keep an eye on ${top[0].name.toLowerCase()} for the next week. You can see each week on My month.` : ''),
    }
  }

  // What if
  if (/what if|what happens if|what would happen/.test(s)) {
    const bills = d.categories.filter((c) => c.bucket === 'fixed' && c.system_key !== 'debt_minimums')
    const bill = bills.find((c) => s.includes(c.name.toLowerCase().split(' ')[0]!))
    const up = /up|more|rise|increase|goes to|becomes/.test(s)
    const input = /support/.test(s) && /stop|end|don.t|doesn.t|never/.test(s)
      ? { support_stops: true }
      : bill && amount
        ? { bill_id: bill.id, bill_new_amount: /goes to|becomes|is now/.test(s) ? amount : up ? bill.monthly_limit + amount : Math.max(0, bill.monthly_limit - amount) }
        : null
    if (!input) return { text: 'Tell me the change, like “What if my rent goes up $150?” or “What if the support stops?” You can also try it under More, then Plan ahead, then What if.' }
    const r = tool<{ now: { spending_money_each_month: number }; with_the_change: { spending_money_each_month: number; spending_money_each_week: number }; plan_short_each_month: number | null }>('what_if', input)
    return {
      text: r.plan_short_each_month
        ? `That’s a big change, and it’s good to look at it now. Your plan would be **${fmt(r.plan_short_each_month)}** short each month. To see what you could change, open More, then Plan ahead, then What if.`
        : `Your spending money would go from ${fmt(r.now.spending_money_each_month)} to **${fmt(r.with_the_change.spending_money_each_month)}** a month, about ${fmt(r.with_the_change.spending_money_each_week)} a week. Nothing has changed: this is only a look ahead.`,
    }
  }

  // A new balance for an account or debt
  const balanceOf = [...d.accounts.map((a) => ({ kind: 'account' as const, row: a })), ...d.debts.map((x) => ({ kind: 'debt' as const, row: x }))].find(({ row }) => {
    const words = row.name.toLowerCase().split(/[ ()]+/).filter((w) => w.length > 3)
    return words.length > 0 && words.every((w) => s.includes(w))
  })
  if (balanceOf && amount && /down to|now|is at|has|update|balance|owe/.test(s) && !asking) {
    const { proposal } = runTool('update_balance', { kind: balanceOf.kind, id: balanceOf.row.id, new_balance: amount }, d, today, newId)
    return { text: `Here’s the new balance for **${balanceOf.row.name}**. Tap Confirm to save it.`, proposal }
  }

  // A new bill
  const billName = /(?:new|add (?:a|my)?)\s*([a-z ]{3,30}?) bill/.exec(s)?.[1]?.trim() ?? /my ([a-z ]{3,30}?) (?:bill )?is \$/.exec(s)?.[1]?.trim()
  if (billName && amount && /bill/.test(s) && !asking && !d.categories.some((c) => c.name.toLowerCase() === billName)) {
    const day = /\b(?:on the |day )(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s)?.[1]
    const { proposal } = runTool('add_bill', { name: billName[0]!.toUpperCase() + billName.slice(1), amount, due_day: day ? Number(day) : undefined }, d, today, newId)
    return { text: 'Here’s the new bill. Check the amount and the day it’s due, then tap Confirm.', proposal }
  }

  // A new goal
  const goalFor = /(?:save|saving) (?:up )?(?:\$?\d+(?:\.\d+)? )?for (?:a |an |the |my )?([a-z ]{3,30})/.exec(s)?.[1]?.trim()
  if (goalFor && amount && /want to save|start saving|new goal|save up|saving for/.test(s) && !d.goals.some((g) => g.title.toLowerCase().includes(goalFor))) {
    const { proposal } = runTool('add_goal', { title: goalFor[0]!.toUpperCase() + goalFor.slice(1), target: amount }, d, today, newId)
    return { text: 'That’s a good thing to plan for. Here’s a new goal. For now it uses your Sunday leftovers. You can add a weekly amount on Goals after.', proposal }
  }

  // Something her former partner agreed to pay
  const agreed = d.arrangements.filter((a) => a.payer === 'former_partner').find((a) => s.includes(a.title.toLowerCase().split(/[ ’']/)[0]!))
  if (agreed && fp && /\bpa(id|y)\b/.test(s)) {
    if (!asking) {
      try {
        const { proposal } = runTool('mark_arrangement_paid', { arrangement_id: agreed.id }, d, today, newId)
        return { text: `Thank you for telling me. Check the card and tap Confirm to mark **${agreed.title}** as paid for ${monthName(today)}.`, proposal }
      } catch {
        return { text: `**${agreed.title}** is already marked as paid for ${monthName(today)}.` }
      }
    }
    const a = tool<{ id: string; what: string; this_month: string | null; due_date: string | null }[]>('list_arrangements').find((x) => x.id === agreed.id)!
    const state = a.this_month
    return {
      text:
        state === 'Payment shows'
          ? `Yes, a payment shows for **${a.what}** this month.`
          : state === 'Not due yet'
            ? `**${a.what}** isn’t due until ${shortDate(a.due_date!)}, so nothing shows yet. Monelle only sees what’s recorded here. If it’s been paid, tell me “My former partner paid the ${a.what.toLowerCase()}” and I’ll mark it.`
            : `No payment shows for **${a.what}** this month. Monelle only sees what’s recorded here, so first check your bank app or the company’s website.\n\n- If it has been paid, tell me “My former partner paid it” and I’ll mark it.\n- If it hasn’t, send your former partner a short, polite written reminder and keep a copy.\n- If it keeps happening, a family lawyer or legal aid can explain your options.\n\nGeneral information, not legal advice.`,
    }
  }

  // Shared costs for the children
  if (/kid|child|school|swim|split|paid me back|pay me back|owe/.test(s) && !/support|loan|credit|card|debt/.test(s)) {
    const back = /paid me( back)?|pay me back|gave me|sent me/.test(s) && fp
    const split = /split|half|share|50\/50/.test(s)
    if (amount && !asking && (back || split || /i paid/.test(s))) {
      const what = /\bfor (?:the |her |his |their |my )?([a-z' ]{3,40}?)(?:,|\.|$| and | we | so )/.exec(s)?.[1]?.trim()
      const input = back
        ? { kind: 'payment', amount, paid_by: 'former_partner' }
        : { kind: 'cost', amount, paid_by: fp && !/\bi paid\b/.test(s) ? 'former_partner' : 'her', what: what ? what[0]!.toUpperCase() + what.slice(1) : 'Kids’ costs' }
      const { proposal } = runTool('add_child_cost', input, d, today, newId)
      return { text: back ? `Here’s the payment from your former partner. Tap Confirm if it’s right.` : `Here’s the shared cost. Check who paid and your share, then tap Confirm.`, proposal }
    }
    if (/owe|balance|even|square|shared cost/.test(s)) {
      const c = tool<{ former_partner_owes_her: number; she_owes_former_partner: number; items: { what: string; settled: boolean }[] }>('get_child_costs')
      const open = c.items.filter((i) => !i.settled && !i.what.startsWith('Payment')).map((i) => i.what)
      return {
        text:
          c.former_partner_owes_her > 0
            ? `Your former partner owes you **${fmt(c.former_partner_owes_her)}** for the children’s costs${open.length ? `, from ${open.join(', ').toLowerCase()}` : ''}. To see each one, open More, then Costs shared with your former partner.`
            : c.she_owes_former_partner > 0
              ? `You owe your former partner **${fmt(c.she_owes_former_partner)}** for the children’s costs. To see each one, open More, then Costs shared with your former partner.`
              : 'You and your former partner are even on the children’s costs.',
      }
    }
  }

  // Support: record what arrived
  if (/support/.test(s) && /\b(came|arrived|got|received|didn.t come|never came|missed)\b/.test(s) && !/hasn.t|has not|not yet|isn.t|still/.test(s) && !asking) {
    const hist = tool<{ expected_each_month: number }[]>('get_support_history')[0]
    if (hist) {
      const none = /didn.t come|never came|missed|nothing/.test(s)
      const { proposal } = runTool('record_support_payment', { amount_arrived: none ? 0 : amount || hist.expected_each_month }, d, today, newId)
      return { text: none ? 'I’m sorry. Here’s the record for this month. Tap Confirm and it’s saved, so you have it if you need it later.' : 'Thank you. Here’s this month’s payment. Tap Confirm if it’s right.', proposal }
    }
  }

  // Support is behind: what she can do
  if (/support/.test(s) && /option|what can i do|what should i do|what do i do|help/.test(s) && /behind|late|short|owe|unpaid|missed|not paying|stopped/.test(s)) {
    const hist = tool<{ unpaid_to_date: number; months_not_recorded: number }[]>('get_support_history')[0]
    if (hist) {
      const unrecorded = hist.months_not_recorded ? ` ${hist.months_not_recorded === 1 ? 'One past month isn’t' : `${hist.months_not_recorded} past months aren’t`} recorded yet, so it isn’t counted.` : ''
      return {
        text:
          `I’m sorry, that’s a lot to carry. Your record shows **${fmt(hist.unpaid_to_date)}** unpaid so far.${unrecorded}\n\nSome options, one step at a time:\n\n` +
          `- Keep recording each month. Open More, then ${supportLabel(d)}, and tap a month to record it. Tap Payment history (PDF) to get a copy you can share.\n` +
          `- Send your former partner a short, polite written reminder, and keep a copy.\n` +
          `- If there’s a court order or written agreement, a child support agency can often help collect it, usually for free. In the US, that’s your state’s child support office.\n` +
          `- A family lawyer or legal aid service can explain your options.\n\n` +
          `General information, not legal advice.`,
      }
    }
  }

  // Support: which months were late or short
  if (/support/.test(s) && /late|short|partial|missed|history|which months|owe|behind|unpaid/.test(s)) {
    const hist = tool<{ name: string; months: { month: string; arrived: number; expected: number; status: string }[]; unpaid_to_date: number }[]>('get_support_history')[0]
    if (hist) {
      const off = hist.months.filter((x) => ['Late', 'Partial', 'Missed'].includes(x.status))
      const name = (ym: string) => monthName(`${ym}-01`)
      return {
        text: off.length
          ? `Here’s your record:\n\n${off.map((x) => `- ${name(x.month)}: ${x.status === 'Partial' ? `short, ${fmt(x.arrived)} of ${fmt(x.expected)} arrived` : x.status.toLowerCase()}`).join('\n')}\n\nUnpaid so far: **${fmt(hist.unpaid_to_date)}**. To see every month, open More, then Child support.`
          : 'Every month you’ve recorded arrived in full and on time.',
      }
    }
  }

  // Money put aside for a goal
  const goal = /cushion|emergency|safety/.test(s) ? d.goals.find((g) => g.is_emergency_fund) : d.goals.find((g) => !g.is_emergency_fund && s.includes(g.title.toLowerCase().split(' ')[0]!))
  if (goal && amount && /\b(put|saved|save|set|moved|added|add)\b/.test(s) && !asking) {
    const { proposal } = runTool('add_to_goal', { goal_id: goal.id, amount }, d, today, newId)
    return { text: `Well done. Here’s **${fmt(amount)}** for ${goal.title}. Monelle doesn’t move money, so if it’s still in your everyday account, move it in your bank app. Then tap Confirm.`, proposal }
  }

  // Debts and accounts
  if (/\bowe\b|debt|loan|credit card|pay off/.test(s)) {
    const a = tool<{ debts: { name: string; whose: string; owed: number; interest_rate_pct: number | null; least_to_pay_each_month: number }[]; hers: { owes: number } }>('list_accounts_and_debts')
    const mine = a.debts.filter((x) => x.whose === 'Hers')
    const named = mine.find((x) => s.includes(x.name.toLowerCase().split(' ')[0]!) && s.includes(x.name.toLowerCase().split(' ').at(-1)!))
    if (named) return { text: `You owe **${fmt(named.owed)}** on your ${named.name.toLowerCase()}${named.interest_rate_pct ? `, at ${named.interest_rate_pct}% interest` : ''}. The least to pay each month is ${fmt(named.least_to_pay_each_month)}.` }
    if (!mine.length) return { text: 'You don’t have any debts in your name on What’s mine.' }
    const first = [...mine].sort((x, y) => (y.interest_rate_pct ?? 0) - (x.interest_rate_pct ?? 0))[0]!
    return {
      text: `In your name you owe **${fmt(a.hers.owes)}**:\n\n${mine.map((x) => `- ${x.name}: ${fmt(x.owed)}${x.interest_rate_pct ? ` at ${x.interest_rate_pct}%` : ''}`).join('\n')}\n\nMany people pay the highest interest first (here, the ${first.name.toLowerCase()}) and the least on the rest. Joint debts are kept apart until they’re divided. General information, not financial advice.`,
    }
  }

  // Plan ahead
  if (/enough|run out|plan ahead|next month|coming months|january|february|march|april|may|june|july|august|september|october|november|december/.test(s) && !/support|bill|due|afford/.test(s)) {
    const pa = tool<{ first_day_money_could_run_out: string | null; lowest_point: number }>('get_plan_ahead')
    return {
      text: pa.first_day_money_could_run_out
        ? `If things go as planned, your money could run short around **${shortDate(pa.first_day_money_could_run_out)}**. To see it week by week, open More, then Plan ahead.`
        : `If things go as planned, your money doesn’t run out in the next three months. The lowest it gets is about **${fmt(pa.lowest_point)}**. This is a guess, not a promise. To see it week by week, open More, then Plan ahead.`,
    }
  }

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
    return { text: `**${v.title.replace(/\.$/, '')}.** ${v.body}${!amount ? ` (I assumed about ${fmt(a)}.)` : ''}` }
  }

  const overview = tool<{
    /** Left out when no money is coming in. */
    left_to_spend_this_month?: number
    left_this_week?: number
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
    const left = overview.left_to_spend_this_month ?? 0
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
    if (overview.left_to_spend_this_month === undefined) return { text: 'No money is coming in, so there’s no spending money to work out yet. Open More, then What’s mine, and tap Add income when some starts.' }
    const left = overview.left_to_spend_this_month
    return {
      text:
        left < 0
          ? `You’re **${fmt(-left)}** over your spending money this month. Bills, groceries and transport are still covered, but this comes out of savings unless you spend less for the rest of ${monthName(today)}.`
          : `You have **${fmt(left)}** of spending money left this month and **${fmt(Math.max(0, overview.left_this_week ?? 0))}** left this week, with ${daysLeftInMonth(today)} days to go. Bills, groceries, transport and saving are already set aside.`,
    }
  }

  return {
    text: 'In the example, I can help with a few things: how much spending money you have left, whether you can afford something, bills, goals, debts, the next few months, “what if” questions, child support, costs shared with your former partner, and recording things, like “I spent $20 on lunch” or “The child support came today”.\n\nCreate an account to ask me anything about your own money.',
  }
}
