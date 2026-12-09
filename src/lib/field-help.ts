/**
 * Short explanations for form fields, shown behind the circled "i" next to a label.
 * One or two plain sentences each. Longer definitions live in glossary.ts.
 */
export const HELP = {
  // Who owns it (CLAUDE.md rule 8).
  owner: 'Mine: only in your name. Joint: shared with your former partner, shown separately and not counted in your net position. Former partner: theirs, kept for your records only.',

  // Income
  incomeAmount: 'What actually lands in your account each month, after tax and other deductions. This is sometimes called net or take-home pay.',
  payDay: 'The day of the month it usually arrives. Monelle uses it to show what’s coming and to notice if a support payment is late. Use 28 for the end of the month.',
  incomeType: 'Choose support for child or spousal support paid by your former partner. Monelle then keeps a month-by-month record of each payment, which can help if payments are late or missed.',

  // Accounts
  institution: 'The bank or company that holds it. Optional, but it makes the account easy to recognise later.',
  accountType: 'Checking is for everyday spending. Savings marked Mine count toward your safety cushion. Retirement is a pension or similar. Property is a home or land you own.',
  accountBalance: 'How much is in the account today. For a home, car or property, what it’s roughly worth now. A rough figure is fine; you can update it anytime.',

  // Debts
  lender: 'The bank or company you owe the money to, such as a card provider or car finance company.',
  debtBalance: 'How much you still owe today, not what you first borrowed. Your latest statement or online banking shows it.',
  interestRate: 'The yearly cost of borrowing, as a percentage. On a statement it’s often called the APR. Higher rates cost more, so they’re usually worth paying down first.',
  minimumPayment: 'The smallest amount you must pay each month to stay in good standing. For debts marked Mine, Monelle adds it to your fixed bills automatically.',

  // Budget
  fixedAmount: 'What this bill costs each month. For a joint bill, enter only your share.',
  monthlyLimit: 'The most you plan to spend in this category each month. You can change it anytime.',
  dueDay: 'The day of the month the bill is usually taken or due. Monelle uses it to show what’s coming up.',

  // Goals
  efTarget: 'How much you want set aside for emergencies. Monelle suggests three months of essentials, enough to cover bills, groceries and transport if your income stopped for a while.',
  efMonthly: 'How much you’ll move into savings each month. It’s set aside before your flexible money.',
  goalTarget: 'The total you want to have saved when you reach this goal.',
  goalCurrent: 'How much you’ve already saved toward it.',
  goalMonthly: 'How much you’ll put toward it each month. It’s set aside before your flexible money.',

  // Shared child costs
  childShare: 'The part of this cost that is yours to pay. If you split 50/50, it’s 50. Monelle works out what the other parent owes, or what you owe them.',
  childPaid: 'Who handed over the money. If you paid all of it, your former partner owes you their share, and the other way round.',
  childSettled: 'Choose yes once you’ve squared up for this item. Settled items stay on your record but no longer count in the balance.',
  childPayment: 'Money one of you paid the other to settle up shared costs. It moves the running balance by the full amount.',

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
  spendCategory: 'The budget category this comes out of. It only reduces that category. Groceries or transport past their limit come out of your flexible money.',
} as const

export type HelpKey = keyof typeof HELP
