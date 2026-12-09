/**
 * Money words, explained: a plain-language glossary for Learn.
 * General information, written to work in any country, not legal, tax or financial
 * advice. Examples use round numbers and are worked out exactly. To be reviewed by a
 * family lawyer and a financial counselor before launch.
 */

export interface GlossaryTerm {
  /** Anchor on the page, e.g. /learn/glossary#compound-interest */
  id: string
  term: string
  /** Other names people use, found by search. */
  aka?: string[]
  /** What it means, in one or two plain sentences. */
  meaning: string
  /** A small worked example. */
  example?: string
  /** Where it shows up in Monelle. */
  inMona?: string
  /** A Learn article that goes further. */
  lesson?: string
}

const t = (term: string, meaning: string, more: Omit<GlossaryTerm, 'id' | 'term' | 'meaning'> = {}): GlossaryTerm => ({
  id: term
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, ''),
  term,
  meaning,
  ...more,
})

const TERMS: GlossaryTerm[] = [
  t('Amortization', 'Paying off a loan in regular, equal payments over a set time. Early payments are mostly interest; later ones are mostly the loan itself.', {
    aka: ['amortisation', 'repayment schedule'],
    example: 'On a car loan, your payment stays the same each month, but over time more of it goes to what you borrowed and less to interest.',
  }),
  t('APR (annual percentage rate)', 'The yearly cost of borrowing, shown as a percentage. It includes interest and most fees, so it’s the fairest way to compare loans and cards.', {
    aka: ['annual percentage rate', 'interest rate'],
    example: 'A card with a 22.9% APR costs much more to carry a balance on than one with 9.9%.',
    inMona: 'You can enter the rate on each debt on What’s mine.',
    lesson: 'paying-down-high-interest-debt',
  }),
  t('APY (annual percentage yield)', 'What savings really earn in a year once interest earns interest too. Some countries call it AER.', {
    aka: ['AER', 'annual equivalent rate', 'yield', 'savings rate'],
    example: '12% a year, added monthly, works out to an APY of about 12.68%, because each month’s interest earns interest after that.',
  }),
  t('Arrears', 'Money that should have been paid by now but hasn’t been. You might hear it about rent, a mortgage, or support payments.', {
    aka: ['in arrears', 'past due', 'behind on payments'],
    example: 'If $600 of support is due each month and only $350 arrived in September, there is $250 in arrears.',
    inMona: 'Your support payment record shows “Unpaid to date” from the months you’ve recorded.',
    lesson: 'tracking-support-payments',
  }),
  t('Asset', 'Something you own that has money value: cash in the bank, savings, a retirement account, a car, a home.', {
    aka: ['assets'],
    example: '$2,200 in checking plus $4,500 in savings is $6,700 of assets.',
    inMona: '“What you own” on What’s mine.',
  }),
  t('Authorized user', 'Someone allowed to use another person’s credit card. The card owner is responsible for the debt, but it can still show on the authorized user’s credit report.', {
    aka: ['authorized user', 'additional cardholder'],
    lesson: 'reading-your-credit-report',
  }),
  t('Balance', 'How much is in an account, or how much is still owed on a debt, at a moment in time.', {
    aka: ['account balance', 'outstanding balance'],
  }),
  t('Balance transfer', 'Moving debt from one card to another, usually to get a lower interest rate for a while. There is often a fee, and the low rate ends after a set time.', {
    example: 'A 3% fee on moving $1,000 is $30.',
  }),
  t('Beneficiary', 'The person named to receive money from an account, pension or insurance policy if you die.', {
    example: 'After a separation, a former partner may still be listed as beneficiary until you change it.',
    lesson: 'updating-beneficiaries',
  }),
  t('Bond', 'A loan you make to a government or company. They pay you interest and return your money at a set date. Usually steadier than shares, and usually earns less.', {
    aka: ['bonds', 'fixed income'],
  }),
  t('Budget', 'A plan for your money each month: what comes in, what must go out, what you save, and what’s left to choose how to spend.', {
    inMona: 'Your budget is on My month. The big number on Home is the spending money you have left.',
    lesson: 'your-first-solo-budget',
  }),
  t('Child support', 'Regular money one parent pays toward the costs of raising their children. The amount is usually set by agreement or by a court or agency.', {
    aka: ['child maintenance'],
    inMona: 'Add it as income on What’s mine, marked as support, and record each payment.',
    lesson: 'tracking-support-payments',
  }),
  t('Collateral', 'Something you promise a lender they can take if you don’t repay, such as the car for a car loan or the home for a mortgage.', {
    aka: ['security'],
  }),
  t('Compound interest', 'Interest on the interest. Each period, interest is added to the balance, and the next interest is worked out on that bigger amount. It helps savings grow and makes unpaid debt grow faster.', {
    aka: ['compounding', 'interest on interest'],
    example: '$1,000 earning 5% a year is $1,050 after one year and $1,102.50 after two, not $1,100, because the second year earns interest on the $50 too.',
    lesson: 'paying-down-high-interest-debt',
  }),
  t('Credit freeze', 'A free block on your credit report so no one can open new credit in your name until you lift it. It doesn’t affect your score or your existing cards.', {
    aka: ['security freeze', 'credit lock'],
    inMona: 'The Credit report check covers it under Fix and protect.',
  }),
  t('Credit limit', 'The most you are allowed to owe on a credit card or line of credit.', {
    aka: ['credit line'],
  }),
  t('Credit report', 'A record of your borrowing: accounts in your name, balances, and whether you paid on time. Lenders and sometimes landlords look at it.', {
    aka: ['credit file', 'credit history'],
    inMona: 'The Credit report check walks you through reading yours.',
    lesson: 'reading-your-credit-report',
  }),
  t('Credit score', 'A number worked out from your credit report that tells lenders how likely you are to repay. Paying on time and owing less of your limits raise it over time.', {
    aka: ['credit rating', 'FICO'],
    lesson: 'building-credit-in-your-own-name',
  }),
  t('Credit utilization', 'How much of your available credit you’re using, as a percentage. Lower is better for your score.', {
    aka: ['utilisation', 'credit usage'],
    example: 'Owing $1,500 on a card with a $5,000 limit is 30% utilization.',
  }),
  t('Debt', 'Money you owe and have to pay back: credit cards, loans, a mortgage, money borrowed from family.', {
    inMona: '“What you owe” on What’s mine. Minimum payments on your own debts are part of your fixed bills.',
  }),
  t('Debt-to-income ratio', 'How much of your monthly income goes to debt payments. Lenders use it to decide whether you can afford more borrowing.', {
    aka: ['DTI'],
    example: '$900 of debt payments on $3,000 a month of income is 30%.',
  }),
  t('Default', 'Failing to repay a loan as agreed, usually after several missed payments. It can lead to collection and seriously harm a credit score.', {
    aka: ['defaulted'],
  }),
  t('Direct debit', 'Permission for a company to take a bill from your account automatically each time it’s due.', {
    aka: ['autopay', 'automatic payment', 'standing order'],
    example: 'Worth checking after a separation: some may still come out of a joint account.',
  }),
  t('Diversification', 'Spreading money across different kinds of investments so one going down doesn’t sink everything. “Not all your eggs in one basket.”', {
    aka: ['diversify'],
  }),
  t('Safety cushion', 'Savings kept for surprises (sometimes called an emergency fund), like a car repair or a gap in income, so you don’t need a credit card when something goes wrong.', {
    aka: ['rainy day fund', 'safety net'],
    inMona: 'Goals tracks it. Monelle suggests 3 months of your bills, groceries and transport, and you can set your own target.',
    lesson: 'your-emergency-fund-explained',
  }),
  t('Equity', 'The part of something you truly own: what it’s worth minus what you still owe on it. Also used for owning shares in a company.', {
    aka: ['home equity'],
    example: 'A home worth $300,000 with $220,000 left on the mortgage has $80,000 of equity.',
  }),
  t('Essentials', 'What you need to live and must pay each month: housing, power and water, insurance, groceries, transport, and the least you must pay on debts. Monelle calls these bills, groceries and transport.', {
    inMona: 'Essentials are your fixed bills plus groceries and transport on My month.',
    lesson: 'fixed-versus-variable-costs',
  }),
  t('Financial disclosure', 'In a separation or divorce, each person listing their income, what they own and what they owe so a fair settlement can be worked out.', {
    aka: ['disclosure', 'financial statement', 'Form E'],
    inMona: 'The lawyer summary PDF on What’s mine gathers most of it.',
    lesson: 'documents-to-gather',
  }),
  t('Fixed costs', 'Bills that are the same, or nearly, every month, like rent, insurance or a loan payment.', {
    aka: ['fixed bills', 'fixed expenses'],
    lesson: 'fixed-versus-variable-costs',
  }),
  t('Fixed rate', 'An interest rate that stays the same for a set time, so the payment doesn’t change. A variable rate can go up or down.', {
    aka: ['fixed interest rate'],
  }),
  t('Fraud alert', 'A note on your credit report asking lenders to check it’s really you before opening new credit.', {
    inMona: 'The Credit report check covers it under Fix and protect.',
  }),
  t('Grace period', 'Time after a due date when you can still pay without a penalty, or on a credit card, time to pay the full statement without interest.', {}),
  t('Gross income', 'What you earn before tax and anything else is taken off.', {
    aka: ['gross pay', 'before tax'],
    example: 'A $3,800 salary might be $3,000 take-home once tax and deductions come out.',
  }),
  t('Hard inquiry', 'A check of your credit report when you apply for credit. Too many in a short time can lower your score. Checking your own report never does.', {
    aka: ['hard check', 'hard pull', 'credit check'],
    lesson: 'reading-your-credit-report',
  }),
  t('Index fund', 'An investment that buys a little of many companies at once, following a whole market. Usually low cost, and spread across many companies.', {
    aka: ['tracker fund', 'ETF'],
  }),
  t('Inflation', 'Prices slowly rising over time, so the same money buys a little less each year.', {
    example: 'With 3% inflation, groceries that cost $100 this year cost about $103 next year.',
  }),
  t('Interest', 'The price of borrowing money, or what you earn for saving it, usually shown as a yearly percentage.', {
    aka: ['interest rate'],
  }),
  t('Joint account', 'An account two people both own. Either can usually take money out, and both may be responsible for any overdraft.', {
    inMona: 'Mark it Joint on What’s mine. Joint items are shown separately and never counted as yours.',
    lesson: 'joint-accounts-during-separation',
  }),
  t('Joint and several liability', 'When two people borrow together, the lender can ask either one for the whole amount, not just “their half”, whatever was agreed between them.', {
    aka: ['jointly liable', 'joint liability'],
    example: 'If a former partner stops paying a joint card, the lender can come to you for all of it.',
    lesson: 'handling-joint-debt',
  }),
  t('Liability', 'Something you owe: a debt or a bill you’re responsible for. The opposite of an asset.', {
    aka: ['liabilities'],
    example: 'A $1,500 credit card balance and a $2,000 car loan are $3,500 of liabilities.',
    inMona: '“What you owe” on What’s mine.',
  }),
  t('Lien', 'A lender’s legal claim on something you own until a debt is paid, such as a car loan lien on the car.', {}),
  t('Liquid', 'How quickly something can become cash without losing value. A savings account is liquid; a house is not.', {
    aka: ['liquidity', 'liquid assets'],
  }),
  t('Minimum payment', 'The smallest amount you must pay on a debt each month to avoid fees and late marks. Paying only this keeps the debt around much longer.', {
    aka: ['minimum due'],
    inMona: 'Minimums on your own debts are added to your fixed bills automatically.',
    lesson: 'paying-down-high-interest-debt',
  }),
  t('Mortgage', 'A loan to buy a home, paid back over many years. If it isn’t paid, the lender can take the home.', {
    aka: ['home loan'],
  }),
  t('Net income', 'What you actually receive after tax and anything else is taken off. Budgets work best from this number.', {
    aka: ['take-home pay', 'net pay', 'after tax'],
    lesson: 'your-first-solo-budget',
  }),
  t('Net worth', 'Everything you own minus everything you owe. It can be negative for a while, and that’s common after a big life change.', {
    aka: ['net position'],
    example: '$10,700 of assets minus $3,500 of debts is a net worth of $7,200.',
    inMona: 'Monelle calls it your net position, and counts only what’s yours, not joint items.',
    lesson: 'mine-joint-and-theirs',
  }),
  t('Overdraft', 'Taking out more than is in your account. Banks may allow it for a fee, or decline the payment.', {
    aka: ['overdrawn'],
  }),
  t('Pension', 'Money saved for retirement, often through work, that you usually can’t take out until a certain age. In a divorce, pensions are often part of what’s divided.', {
    aka: ['retirement account', '401(k)', 'IRA', 'superannuation'],
    lesson: 'documents-to-gather',
  }),
  t('Principal', 'The amount you borrowed, not counting interest. Paying extra “toward principal” shrinks the debt faster.', {
    aka: ['principle'],
  }),
  t('Refinance', 'Replacing a loan with a new one, often for a lower rate, or to take a former partner’s name off a joint mortgage or loan.', {
    aka: ['refinancing', 'remortgage'],
  }),
  t('Secured debt', 'Debt the lender can take something back for if it isn’t paid, like a home with a mortgage or a car with a car loan. Unsecured debt, like most credit cards, isn’t, and usually costs more in interest.', {
    aka: ['unsecured debt', 'secured loan'],
  }),
  t('Shares', 'Small pieces of ownership in a company. Their value goes up and down, and over long periods they have usually grown more than savings.', {
    aka: ['stocks', 'equities'],
  }),
  t('Simple interest', 'Interest worked out on the original amount only, not on interest already added.', {
    example: '$1,000 at 5% simple interest earns $50 a year: $100 over two years.',
  }),
  t('Spousal support', 'Regular money one former partner pays the other after separating, set by agreement or a court.', {
    aka: ['alimony', 'maintenance', 'spousal maintenance'],
    inMona: 'Add it as income marked as support, and record each payment.',
    lesson: 'tracking-support-payments',
  }),
  t('Statement balance', 'What you owed on a credit card when the monthly statement was made. Paying it in full by the due date usually means no interest.', {
    aka: ['statement'],
  }),
  t('Variable costs', 'Costs you need that change month to month, like groceries, fuel or bus fares.', {
    aka: ['variable expenses', 'variable essentials'],
    inMona: 'Groceries and transport on My month. Spending past their limit comes out of your spending money.',
    lesson: 'fixed-versus-variable-costs',
  }),
]

/** A to Z. */
export const GLOSSARY: GlossaryTerm[] = [...TERMS].sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }))

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()

/** Terms matching her search, best first: name, then other names, then the explanation. */
export function searchGlossary(query: string): GlossaryTerm[] {
  const q = norm(query)
  if (!q) return GLOSSARY
  const score = (x: GlossaryTerm) => {
    const name = norm(x.term)
    if (name === q || name.startsWith(q)) return 0
    if (name.includes(q)) return 1
    if (x.aka?.some((a) => norm(a).includes(q))) return 2
    if (norm(x.meaning).includes(q)) return 3
    return -1
  }
  return GLOSSARY.map((x) => [x, score(x)] as const)
    .filter(([, s]) => s >= 0)
    .sort((a, b) => a[1] - b[1])
    .map(([x]) => x)
}
