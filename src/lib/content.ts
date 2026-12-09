/**
 * Copy for the Action checklist, from the prototype. Learn articles are in lessons.ts.
 * To be reviewed by a family lawyer and a financial counsellor before launch.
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
  phase('u', 'Understand', 'Get a clear picture of where things stand.', [
    'List every account in your name and any joint ones',
    'Find your last 3 months of bank statements',
    'Write down every bill and its due date',
    'Check your credit report (free from each bureau)',
    'Work out your monthly take-home income',
    'Note any money owed to you or by you',
  ]),
  phase('t', 'Untangle', 'Separate what is yours from what is shared.', [
    'Open a bank account in your name only',
    'Move your pay to your own account',
    'Change passwords and PINs on shared logins',
    'Ask lenders about removing your name from joint debts',
    'Agree in writing who pays which joint bills for now',
    'Redirect mail and statements to your address',
  ]),
  phase('s', 'Stability', 'Build a plan you can live on.', [
    'Set a monthly budget in Monelle',
    'Automate essential bills from your own account',
    'Start a safety cushion, even $25 a month',
    'Set up a record of support payments received',
    'Make a plan for any debts with high interest',
  ]),
  phase('p', 'Protect', 'Look after future you and your children.', [
    'Update beneficiaries on retirement and insurance',
    'Review or write your will',
    'Check your health, life and home insurance',
    'Freeze your credit if you are worried about misuse',
    'Book a session with a financial counselor or legal aid',
  ]),
]

export const CHECKLIST_KEYS = new Set(CHECKLIST.flatMap((p) => p.tasks.map((t) => t.key)))

/** A gentle pointer based on how involved she was in household money before. */
export function checklistTip(involvement: string | null): string | null {
  if (involvement === 'partner' || involvement === 'new') return 'Since money was mostly handled by someone else, start with Understand. It makes everything after it easier.'
  if (involvement === 'me') return 'You know your numbers well. Untangle is likely where the work is.'
  return null
}
