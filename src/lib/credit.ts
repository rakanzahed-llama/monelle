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
    sub: 'Free, and checking your own report never lowers your score.',
    steps: [
      step(
        'Request your credit report from each bureau',
        'In the US, AnnualCreditReport.com is the official free site for all three bureaus (Equifax, Experian and TransUnion). In the UK, each of the three agencies gives you a free statutory report. In the UAE, the Al Etihad Credit Bureau provides reports. Elsewhere, search for your country’s official credit bureau. Use a device and email address your former partner can’t get into.',
      ),
      step('Save a copy somewhere private', 'Download the PDFs or take screenshots. Keep them somewhere only you can open. You may want them for your lawyer later.'),
    ],
  },
  {
    title: 'Check every line',
    sub: 'Go slowly. A cup of tea helps.',
    steps: [
      step('Check your personal details', 'Your name, past addresses and employers. Anything you don’t recognise is worth writing down.'),
      step(
        'Look for links to your former partner',
        'Some reports list people you’re financially linked to, often from a joint account or loan. In the UK you can ask the agencies for a “notice of disassociation” once you no longer share any accounts.',
      ),
      step('List every account, and whose it is', 'For each card, loan or account, note whether it’s yours, joint, or one where you’re an authorised user on someone else’s card. Add any you don’t have in Monelle yet on My financial life.'),
      step(
        'Look for anything you didn’t open',
        'An account, loan or phone contract you don’t recognise can be a mistake, identity theft or financial abuse. Write down the lender, date and amount.',
      ),
      step('Check recent credit checks (“hard inquiries”)', 'Applications for credit you didn’t make can be a sign someone is using your details.'),
      step('Check payment history on joint accounts', 'Late payments on a joint account affect both of you, even if your former partner agreed to pay it.'),
    ],
  },
  {
    title: 'Fix and protect',
    sub: 'Small steps that make a big difference.',
    steps: [
      step('Dispute anything that’s wrong', 'Contact the bureau that shows the mistake, and the lender. Most let you dispute online. Keep copies of what you send and the dates.'),
      step(
        'Consider a credit freeze or fraud alert',
        'A freeze stops new credit being opened in your name until you lift it. In the US, freezes and fraud alerts are free at each bureau. Other countries have similar protections, such as protective registration in the UK.',
      ),
      step('Change passwords and PINs', 'Especially for banks, email and anything your former partner might know or guess. Turn on two-step sign-in where you can.'),
      step('Talk to your lawyer about joint debts', 'Ask about closing, refinancing or splitting joint cards and loans, and removing authorised users. Set a reminder to check your report again in three or four months.'),
    ],
  },
]

export const CREDIT_KEYS = new Set(CREDIT_GROUPS.flatMap((g) => g.steps.map((s) => s.key)))
