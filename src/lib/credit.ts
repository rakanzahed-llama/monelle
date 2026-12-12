/**
 * The guided credit report checklist. Progress is saved in checklist_progress with
 * keys cr1...cr12. General information only; to be reviewed before launch.
 */

export interface CreditStep {
  key: string
  title: string
  /** Plain-language detail, shown under the step. */
  detail: string
}

export interface CreditGroup {
  title: string
  sub: string
  steps: CreditStep[]
}

let n = 0
const step = (title: string, detail: string): CreditStep => ({ key: `cr${++n}`, title, detail })

export const CREDIT_GROUPS: CreditGroup[] = [
  {
    title: 'Get your reports',
    sub: 'It’s free, and looking at your own report never harms it.',
    steps: [
      step(
        'Get your free credit report',
        'Go to AnnualCreditReport.com. It’s the official free website, and it gives you a report from each of the three companies that keep these lists. Outside the US, search for “free credit report” and your country’s name. Use a phone and email your former partner can’t get into.',
      ),
      step('Save a copy somewhere private', 'Download the reports or take screenshots. Keep them somewhere only you can open. Your lawyer may want them later.'),
    ],
  },
  {
    title: 'Check every line',
    sub: 'Go slowly. A cup of tea helps.',
    steps: [
      step('Check your name and addresses', 'Your name, the places you’ve lived and where you’ve worked. Write down anything you don’t recognize.'),
      step('Look for your former partner’s name', 'Some reports show people you share money with, often from a shared account or loan. Once you share nothing, you can ask for the link to be removed.'),
      step('Go through every card and loan', 'For each one, write down whether it’s only yours, shared, or someone else’s card that you can use. Add any that Monelle doesn’t have yet on What’s mine.'),
      step('Look for anything you didn’t open', 'A card, loan or phone contract you don’t recognize could be a mistake, someone pretending to be you, or financial abuse. Write down the company, the date and the amount.'),
      step('Look at who has checked your report', 'Reports list companies that looked at it when someone asked to borrow. If you didn’t ask to borrow, someone may be using your details.'),
      step('Check for late payments on shared cards and loans', 'A late payment on something shared counts against you too, even if your former partner agreed to pay it.'),
    ],
  },
  {
    title: 'Fix and protect',
    sub: 'Small steps that make a big difference.',
    steps: [
      step('Ask for mistakes to be fixed', 'Contact the company whose report shows the mistake, and the bank or shop involved. Most let you do this online. Keep a copy of what you send and the date.'),
      step('Think about locking your credit', 'A lock (often called a credit freeze) stops anyone borrowing in your name until you unlock it. It’s free in the US. Ask for it on each of the three companies’ websites.'),
      step('Change passwords and PINs', 'Especially for your bank, email and anything your former partner might know or guess. Turn on two-step sign-in where you can.'),
      step('Talk to your lawyer about shared debts', 'Ask how to close, split or move shared cards and loans into one name, and how to take your former partner off your cards. Check your report again in three or four months.'),
    ],
  },
]

export const CREDIT_KEYS = new Set(CREDIT_GROUPS.flatMap((g) => g.steps.map((s) => s.key)))

/** The same steps, worded for someone whose partner has died. */
const WIDOWED_STEPS: Record<string, Pick<CreditStep, 'title' | 'detail'>> = {
  cr1: {
    title: 'Get your free credit report',
    detail:
      'Go to AnnualCreditReport.com. It’s the official free website, and it gives you a report from each of the three companies that keep these lists. Outside the US, search for “free credit report” and your country’s name.',
  },
  cr4: { title: 'Look for your partner’s name', detail: 'Some reports show people you shared money with, often from a shared account or loan. Write down each one, so you can ask the bank or company what happens to it now.' },
  cr8: { title: 'Check for late payments on shared cards and loans', detail: 'A late payment on something you shared counts against you too. Call the company, tell them what happened, and ask what you need to do next. If you can, keep paying the smallest amount due until you know.' },
  cr11: { title: 'Change passwords and PINs', detail: 'Especially for your bank, email and anything you shared. Turn on two-step sign-in where you can.' },
  cr12: {
    title: 'Ask about debts you shared',
    detail: 'Ask a lawyer or legal aid what happens now to shared cards and loans, and to any debt that was only in your partner’s name. Check your report again in three or four months.',
  },
}

/** The same steps when there is no former partner to think about. */
const ON_HER_OWN_STEPS: typeof WIDOWED_STEPS = {
  cr1: WIDOWED_STEPS.cr1!,
  cr4: { title: 'Look for names you share money with', detail: 'Some reports show people you share money with, often from a shared account or loan. If you share nothing with someone now, you can ask for the link to be removed.' },
  cr8: { title: 'Check for late payments on shared cards and loans', detail: 'If a card or loan has someone else’s name on it too, a late payment counts against you as well.' },
  cr11: { title: 'Change passwords and PINs', detail: 'Especially for your bank, email and anything someone else might know or guess. Turn on two-step sign-in where you can.' },
  cr12: { title: 'Ask about any shared debts', detail: 'If a card or loan has someone else’s name on it too, ask the bank how to close it or move it into one name. Check your report again in three or four months.' },
}

export const creditGroupsFor = (widowed: boolean, partner = !widowed): CreditGroup[] => {
  const words = widowed ? WIDOWED_STEPS : partner ? null : ON_HER_OWN_STEPS
  return words ? CREDIT_GROUPS.map((g) => ({ ...g, steps: g.steps.map((s) => ({ ...s, ...words[s.key] })) })) : CREDIT_GROUPS
}
