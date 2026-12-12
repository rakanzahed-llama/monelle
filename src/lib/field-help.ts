/**
 * Short explanations for form fields, shown behind the circled "i" next to a label.
 * One or two plain sentences each. Longer definitions live in glossary.ts.
 */
export const HELP = {
  // Who owns it (CLAUDE.md rule 8).
  owner: 'Mine: only in your name. Joint: shared with your former partner, shown separately and not counted as yours. Former partner: theirs, kept for your records only.',
  ownerWidowed: 'Mine: only in your name. Joint: still in both names, shown separately and not counted as yours until it’s in your name only.',

  // Income
  incomeAmount: 'What actually lands in your account each month, after tax and anything else taken off. This is sometimes called take-home pay.',
  payDay: 'The day of the month it usually arrives. Monelle uses it to show what’s coming and to notice if a support payment is late. Use 28 for the end of the month.',
  incomeType: 'Choose support for child or spousal support paid by your former partner. Monelle then keeps a month-by-month record of each payment, which can help if payments are late or missed.',

  // Accounts
  institution: 'The bank or company that holds it. Optional, but it makes the account easy to recognize later.',
  accountType: 'Checking is for everyday spending. Savings marked Mine count toward your safety cushion. Retirement is money saved for when you stop working, like a pension or 401(k). Property is a home or land you own.',
  accountBalance: 'How much is in the account today. For a home, car or property, what it’s roughly worth now. A rough figure is fine; you can update it anytime.',

  // Debts
  lender: 'The bank or company you owe the money to, such as a card provider or car finance company.',
  debtBalance: 'How much you still owe today, not what you first borrowed. Your latest statement or online banking shows it.',
  interestRate: 'The yearly cost of borrowing, as a percentage. On a statement it’s often called the APR. Higher rates cost more, so they’re usually worth paying down first.',
  billEach: 'The whole bill each time it comes. For a joint bill, enter only your share. Monelle works out how much to put aside each month, so the money is there when it’s due.',
  minimumPayment: 'The smallest amount you must pay each month to avoid fees and late marks. For debts marked Mine, Monelle adds it to your bills by itself. Put 0 if you don’t pay anything on it.',

  // Budget
  fixedAmount: 'What this bill costs each month. For a joint bill, enter only your share.',
  monthlyLimit: 'The most you plan to spend on this each month. You can change it anytime.',
  dueDay: 'The day of the month the bill is usually taken or due. Monelle uses it to show what’s coming up.',

  // Goals
  efTarget: 'How much you want set aside for emergencies. Monelle suggests enough to cover 3 months of bills, groceries and transport, in case your income stops.',
  efMonthly: 'How much you’ll move into savings each month. It’s set aside before your spending money.',
  goalTarget: 'The total you want to have saved when you reach this goal.',
  goalCurrent: 'How much you’ve already saved toward it.',
  goalMonthly: 'How much you’ll put toward it each month. It’s set aside before your spending money.',

  // Shared child costs
  childShare: 'The part of this cost that is yours to pay. If you split 50/50, it’s 50. Monelle works out what the other parent owes, or what you owe them.',
  childPaid: 'Who handed over the money. If you paid all of it, your former partner owes you their share, and the other way round.',
  childSettled: 'Choose yes once you’ve paid each other back for this. It stays on your record but no longer counts in what’s owed.',
  childPayment: 'Money one of you paid the other to pay back shared costs. It counts in full against what’s owed.',

  // Arrangements
  arrangementPayer: 'Who agreed to pay this for now. If your former partner pays, Monelle tells you when no payment shows that month.',
  arrangementShare: 'If you split it, the percentage that is yours. Leave it as is if one of you pays all of it.',
  arrangementLink: 'Link the bill or debt this is about. Monelle then checks each month whether a payment shows.',
  arrangementStart: 'When the arrangement began. Useful for your records and for a lawyer.',

  // Support record
  supportWhat: 'Received: all of it, on time. Late: all of it, more than three days after the due date. Partial: only part arrived. Missed: nothing arrived.',
  supportAmount: 'How much actually arrived for this month. Monelle compares it with what was expected to work out anything unpaid.',
  supportSince: 'The first month a payment was due. Monelle lists one expected payment for every month from then.',

  // Spending
  spendCategory: 'Pick what you bought. It only counts against that part of your plan. If groceries or transport go over, the extra comes out of your spending money.',
} as const

export type HelpKey = keyof typeof HELP
