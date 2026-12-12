/**
 * Copy for the Action checklist, from the prototype. Learn articles are in lessons.ts.
 * To be reviewed by a family lawyer and a financial counselor before launch.
 */

import type { FitsHer } from './kids'

export interface ChecklistPhase {
  key: string
  title: string
  sub: string
  tasks: { key: string; text: string }[]
}

const phase = (key: string, title: string, sub: string, tasks: string[]): ChecklistPhase => ({
  key,
  title,
  sub,
  tasks: tasks.map((text, i) => ({ key: `${key}${i + 1}`, text })),
})

/** 22 tasks in 4 phases. Task keys (u1...p5) are what checklist_progress stores. */
export const CHECKLIST: ChecklistPhase[] = [
  phase('u', 'See where things stand', 'Find out what you have, what you owe and what’s due.', [
    'Write down every bank account and card in your name, and any shared ones',
    'Find your last 3 months of bank statements (the monthly list of payments from your bank)',
    'Write down every bill and its due date',
    'Check your credit report (a free list of the loans and cards in your name)',
    'Work out how much money comes in each month, after tax',
    'Write down any money people owe you, and any you owe',
  ]),
  phase('t', 'Separate your money', 'Make what’s yours only yours.', [
    'Open a bank account in your name only',
    'Have your pay or benefits go to your own account',
    'Change passwords and PINs your former partner might know',
    'Ask the bank or company about taking your name off shared loans and cards',
    'Agree in writing who pays which shared bills',
    'Get your post and bank letters sent to your own address',
  ]),
  phase('s', 'Make a plan', 'A plan you can live on.', [
    'Set a monthly budget in Monelle',
    'Set your main bills to pay by themselves from your own account',
    'Start a safety cushion, even $25 a month',
    'Start a record of the support payments you get',
    'Make a plan for cards or loans that cost a lot in interest',
  ]),
  phase('p', 'Protect yourself', 'Look after future you and your children.', [
    'Change who gets your retirement money and life insurance if something happens to you',
    'Check your will, or make one',
    'Check you still have health, life and home insurance in your name',
    'Freeze your credit report (it’s free) if you worry someone could borrow in your name',
    'Talk to a free money adviser or legal aid',
  ]),
]

/** First for someone whose partner has died. Shown only to her (situation "widowed"). */
export const WIDOWED_PHASE: ChecklistPhase = phase('w', 'First calls to make', 'Money and help you may be due. One call at a time is enough.', [
  'Ask for several official copies of the death certificate. Banks and insurers ask to see one',
  'Ask your partner’s employer about unpaid wages, life insurance and any pension',
  'Look for life insurance papers, then call the insurer and ask how to claim',
  'Ask the government benefits office if you can get survivor benefits (monthly money after a partner dies)',
  'Tell the bank, and ask what happens to your partner’s accounts and any you shared',
  'Before you pay a debt that was only in your partner’s name, ask a lawyer or legal aid if you have to',
])

/** To-dos that only fit some people, and the same to-dos worded for someone widowed. */
const SUPPORT_TASK = 's4'
const SHARED_BILLS_TASK = 't5'
const WIDOWED_TEXT: Record<string, string> = {
  t2: 'Have your pay, pension or benefits go to your own account',
  t3: 'Change passwords and PINs on accounts you shared',
  t4: 'Ask the bank or company what happens now to loans and cards you shared',
}
/** For someone with no former partner to think about (starting fresh after something else). */
const ON_HER_OWN_TEXT: Record<string, string> = {
  t3: 'Change passwords and PINs anyone else might know',
  t4: 'If a loan or card has someone else’s name on it too, ask the bank what your choices are',
}

/** Her to-do list: only what fits her life. Ticks are kept by key, so nothing she did is lost. */
export function checklistFor(h: FitsHer): ChecklistPhase[] {
  const words = h.widowed ? WIDOWED_TEXT : h.partner ? {} : ON_HER_OWN_TEXT
  const phases = CHECKLIST.map((p) => ({
    ...p,
    title: !h.partner && p.key === 't' ? 'Put things in your name' : p.title,
    sub: p.key === 'p' && !h.kids ? 'Look after future you.' : !h.partner && p.key === 't' ? 'Accounts, bills and letters, one at a time.' : p.sub,
    tasks: p.tasks
      .filter((t) => (t.key !== SUPPORT_TASK || h.support) && (t.key !== SHARED_BILLS_TASK || h.partner))
      .map((t) => (words[t.key] ? { ...t, text: words[t.key]! } : t)),
  }))
  return h.widowed ? [WIDOWED_PHASE, ...phases] : phases
}

/** Every key that can be saved, whoever she is. */
export const CHECKLIST_KEYS = new Set([...CHECKLIST, WIDOWED_PHASE].flatMap((p) => p.tasks.map((t) => t.key)))

/** A gentle pointer based on how involved she was in household money before. */
export function checklistTip(involvement: string | null, widowed = false, partner = !widowed): string | null {
  if (widowed) return 'Start with First calls to make. Some of that money can take weeks to arrive, so it helps to ask early. There’s no rush on the rest.'
  if (involvement === 'partner' || involvement === 'new') return 'Since someone else mostly looked after the money, start with See where things stand. It makes everything after it easier.'
  if (involvement === 'me') return `You know your numbers well. ${partner ? 'Separate your money' : 'Put things in your name'} is likely where the work is.`
  return null
}
