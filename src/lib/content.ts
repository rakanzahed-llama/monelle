/**
 * Copy for the Action checklist, from the prototype. Learn articles are in lessons.ts.
 * To be reviewed by a family lawyer and a financial counselor before launch.
 */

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
    'Move your pay to your own account',
    'Change passwords and PINs your former partner might know',
    'Ask the bank or company about taking your name off shared loans and cards',
    'Agree in writing who pays which shared bills for now',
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

export const CHECKLIST_KEYS = new Set(CHECKLIST.flatMap((p) => p.tasks.map((t) => t.key)))

/** A gentle pointer based on how involved she was in household money before. */
export function checklistTip(involvement: string | null): string | null {
  if (involvement === 'partner' || involvement === 'new') return 'Since someone else mostly looked after the money, start with See where things stand. It makes everything after it easier.'
  if (involvement === 'me') return 'You know your numbers well. Separate your money is likely where the work is.'
  return null
}
