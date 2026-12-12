/**
 * Learn: 21 short articles in 5 groups. General information, written to work in
 * any country, not legal, tax or financial advice. To be reviewed by a family
 * lawyer and a financial counselor before launch.
 *
 * Articles use a small Markdown subset: paragraphs, "- " lists and **bold**.
 */

export interface Lesson {
  slug: string
  title: string
  /** One or two sentences, shown in the list. */
  summary: string
  article: string
}

import type { FitsHer } from './kids'

export interface LessonGroup {
  group: string
  lessons: Lesson[]
}

export const LESSON_GROUPS: LessonGroup[] = [
  {
    group: 'Budgeting on one income',
    lessons: [
      {
        slug: 'your-first-solo-budget',
        title: 'Your first budget on your own',
        summary: 'Start with the money you get paid. Take away bills, groceries, transport and saving. What’s left is yours to spend. That one number is all you need.',
        article: `A budget doesn’t need dozens of headings. It needs one honest answer: **how much can I spend this month without falling behind?**

Here is the whole method, in four steps:

- **Money in.** Your take-home pay, after tax, plus any support you reliably receive.
- **Bills, groceries and transport.** Bills that don’t change (rent, insurance, phone, the least you must pay on cards and loans) and things you need every month that move a little (groceries, transport).
- **Savings.** A set amount you put aside first, even if it’s small.
- **What’s left** is your spending money. Eating out, clothes, gifts, treats.

An example: $3,000 coming in, $2,050 of bills, groceries and transport, and $250 of savings leaves **$700** of spending money for the month.

That last number is the one to watch. If you stay inside it, your bills and savings are already looked after, so you don’t have to track every dollar of everything else.

If the number comes out below zero, that isn’t a failure. It tells you something has to give: savings can pause, a bill can be lowered, or you can spend a little less on groceries or transport. Knowing is the first step.

**In Monelle:** My month does this sum for you, and Home shows the spending money you have left.`,
      },
      {
        slug: 'fixed-versus-variable-costs',
        title: 'Bills that stay the same, and costs that change',
        summary: 'Some costs are the same every month, like rent. Others change, like groceries. Knowing which is which shows where you can cut back.',
        article: `The costs you need to live fall into two groups.

**Bills** are the same amount every month, usually on the same day. Rent or mortgage, insurance, phone plans, subscriptions, loan payments. You can’t spend less on them this week, but you can sometimes change them over time: switch providers, cancel a subscription, or ask for a better rate.

**Groceries and transport** are needed too, but the amount changes. Groceries, fuel, transit, household basics. These are where small, everyday choices add up: a planned shop instead of top-up trips, batching errands to save fuel.

Why the difference matters:

- Bills tell you what life costs before you’ve made a single choice.
- Groceries and transport are where most people can **cut back** quickly.
- If groceries or transport cost more than you planned, the extra has to come from somewhere. In Monelle it comes out of your spending money, so it’s counted once and never hidden.

A useful habit: once a year, look at each bill and ask, “Is there a cheaper way to get the same thing?” One phone call can save more than a month of careful grocery shopping.

**In Monelle:** open My month. Bills, and Groceries and transport, each have their own section there.`,
      },
      {
        slug: 'why-savings-come-before-spending',
        title: 'Why savings come before spending',
        summary: 'Put your savings aside on payday. Then you don’t have to hope for money left over at the end of the month.',
        article: `Most people plan to save “whatever is left” at the end of the month. Most months, nothing is left. That isn’t a willpower problem. Spending simply expands to fill the money that’s visible.

The fix is to flip the order: **save first, then spend what remains.** This is sometimes called paying yourself first.

How to do it:

- Pick an amount you can manage. **$25 a month counts.** You can raise it later.
- Set up an automatic transfer from your everyday account to a separate savings account on payday, or the day after.
- Treat that transfer like a bill. Your budget then shows your spending money *after* savings, so there’s no temptation to “borrow” from it.

A separate savings account matters. Money sitting in your everyday account looks spendable. Money in another account, ideally one without a card attached, feels set aside.

If a tight month means you need to pause, pause on purpose: lower the amount for a month rather than dipping in quietly. Then restart.

**In Monelle:** your monthly savings are taken out before your spending money is worked out, so it’s always after saving.`,
      },
      {
        slug: 'the-weekly-budget-trick',
        title: 'The weekly budget trick',
        summary: 'Split your spending money into weeks. It’s easier to see what’s left, and harder to spend too much early in the month.',
        article: `A month is a long time. Spend freely in the first week and the last week gets tight, even if the monthly plan was fine.

Breaking your spending money into weeks fixes that. Each week has its own amount, and a fresh start every Monday.

The sum: take your monthly spending money, multiply by 12 months, and divide by 52 weeks. With **$700** a month, that’s about **$161.54 a week**.

How it helps:

- A weekly number is small enough to keep in your head.
- You see an overspend after a few days, not after three weeks.
- A heavy week is easy to balance: make the next one lighter.

A few practical tips:

- Big, planned costs (a birthday gift, school shoes) can come from the month rather than the week. The weekly number is a guide, not a rule.
- If the month started midweek, the first “week” is just those few days.
- Don’t carry guilt forward. Each Monday is a clean slate.

**In Monelle:** Home shows your weekly budget and how much is left this week, and Can I afford it? tells you whether something fits this week’s share.`,
      },
      {
        slug: 'when-income-is-irregular',
        title: 'When your pay changes each month',
        summary: 'Plan with your lowest normal month. In a better month, put the extra into savings or paying off what you owe.',
        article: `Shift work, commission, freelance jobs, or support payments that don’t always arrive on time all make budgeting harder. The trick is to plan for a quiet month, not an average one.

**Find your usual low month.** Look back over the last six to twelve months and pick your lowest *normal* month. Leave out one-off disasters, but don’t pick your best month either. Build your budget on that figure.

**When a month comes in higher,** decide in advance where the extra goes, so it doesn’t vanish:

- First, top up a buffer in your everyday account to cover the next quiet month.
- Then, extra savings or paying down a high-interest debt.

**If support payments are unreliable,** consider planning without them, or with a lower amount, and treating whatever arrives as a top-up. It’s calmer than planning on money that may not come. Keep a record of what was due and what arrived. That record can matter later.

**Watch timing as well as amounts.** If rent is due on the 1st but pay lands on the 15th, the problem is the gap, not the total. Slowly putting aside one month of bills, groceries and transport closes that gap.

**In Monelle:** you can mark support as received each month, and Home warns you if a payment your plan counts on hasn’t arrived.`,
      },
    ],
  },
  {
    group: 'Joint money',
    lessons: [
      {
        slug: 'mine-joint-and-theirs',
        title: 'Mine, shared and theirs',
        summary: 'Mark each account and debt with whose name it’s in. Only what’s in your name alone counts as yours.',
        article: `After a separation, it’s easy to lose track of what belongs to whom. Sorting everything into three groups makes the picture clear.

- **Mine:** accounts and debts in your name only.
- **Joint:** anything in both names, like a shared savings account, a joint credit card or a mortgage you both signed.
- **Theirs:** accounts and debts in your former partner’s name alone.

Go by **whose name is on the account**, not who uses it or who has been paying. A card in both names is joint even if only one of you uses it.

Why this matters: when you add up what you own minus what you owe, only what is yours should count. Counting joint accounts in full makes things look better than they are; counting joint debts in full can make them look worse. Until joint items are divided, they’re best kept separate.

Note anything you’re unsure about. You can check the name on an account by looking at a statement or calling the provider. Your credit report also lists debts in your name, including joint ones.

How joint property and debts are finally divided depends on your separation agreement and local law, which is where a lawyer or legal aid can help.

**In Monelle:** tag each item Mine, Joint or Former partner on What’s mine. Only Mine counts as yours.`,
      },
      {
        slug: 'handling-joint-debt',
        title: 'Shared debts',
        summary: 'If both your names are on a debt, either of you can usually be asked to pay all of it. Call the lender early to ask what you can do.',
        article: `A joint debt is a loan or credit card in both your names. In many places, **each person can be asked to repay the whole amount**, not just half. A separation agreement may say who pays, but the lender usually isn’t bound by it. If your former partner stops paying, the lender can still come to you, and missed payments can show on your credit report.

Practical steps:

- **List every joint debt**: lender, how much is owed, the least that must be paid each month, and who is currently paying.
- **Keep paying at least the smallest amount due** while things are being sorted, if you can. Missed payments are hard to undo.
- **Contact each lender** and ask what options exist: closing a card to new spending, converting the debt to one name, or refinancing. Ask them to confirm anything important in writing.
- **Stop new borrowing** on joint cards. Some lenders can freeze or close an account if one holder asks.
- **Keep records** of who paid what and when.

If your former partner is meant to pay a joint debt, keep an eye on it. Checking your credit report every few months will show if payments are being missed.

A lawyer or legal aid service can explain how joint debts are usually handled where you live.

**In Monelle:** joint debts sit in their own section on What’s mine and never count as yours.`,
      },
      {
        slug: 'joint-accounts-during-separation',
        title: 'Shared bank accounts when you separate',
        summary: 'Either person can usually take money out of a shared account. Many people agree in writing how it’s used until things are settled.',
        article: `With most joint bank accounts, **either holder can withdraw money**, sometimes all of it, without the other’s permission. During a separation, that can feel risky.

Some steps people often take:

- **Open an account in your name only,** and have your pay go there. This gives you a safe base.
- **Agree in writing** how the joint account will be used for now: which bills come out of it, and that neither person takes large sums.
- **Ask the bank** what it can offer. Some banks can require both signatures for withdrawals, or freeze an account while things are worked out.
- **Download or print statements** for the joint account now, so you have a record of the balance and recent activity.

Be careful about moving large amounts out of a joint account yourself, even if it feels fair. In some places that can affect how things are divided later. Get advice first.

**If you feel unsafe,** your safety comes before money. Domestic violence services can help you plan, including how to set up finances your partner can’t see. Use a device and accounts they can’t access.

A lawyer or legal aid can explain your rights where you live.

**In Monelle:** joint accounts are tracked separately, and your own savings count toward your safety cushion.`,
      },
      {
        slug: 'tracking-support-payments',
        title: 'Tracking support payments',
        summary: 'Keep a simple record of every payment’s date and amount. A clear history helps if a payment is late or missed.',
        article: `Child support or spousal support is often a big part of the monthly budget, so it helps to keep a clear record from the start.

For every payment, note:

- **The date it was due** and **the date it arrived.**
- **The amount due** and **the amount received.**
- **How it was paid**: bank transfer, check, through an agency.

Keep a copy of the order or agreement that sets the amount and due date.

If a payment is late:

- Check your bank first. Transfers can take a few days.
- Send a short, polite written reminder by email or text, and keep a copy.
- Write down the date and what happened.

If payments are regularly late or missed, many places have a **support enforcement agency** or a court process that can help collect them. Legal aid or a family lawyer can tell you what’s available where you live. A clear record makes that process much easier.

While you’re waiting, keep bills, groceries and transport covered first. If your plan counts on support that hasn’t arrived, hold off on spending money until it does.

**In Monelle:** mark support as received each month. Home reminds you when it’s due and warns you if it hasn’t arrived.`,
      },
      {
        slug: 'splitting-child-costs-fairly',
        title: 'Splitting child costs fairly',
        summary: 'Agree which costs you share and how you split them, then keep the receipts. Monelle keeps track of who paid and who owes.',
        article: `Beyond regular support, there are often extra costs for children: school trips, uniforms, sports, music lessons, medical bills, childcare. Arguments about these are common. A simple system keeps things calmer.

**Agree what’s shared.** Your order or agreement may already list which extras are split. If not, try to agree in writing, for example: school costs, activities, medical costs not covered by insurance.

**Agree the proportion.** Often it’s 50/50, but it may follow your incomes, such as 60/40.

**Keep receipts** for everything you pay. A photo on your phone is enough.

**Settle up regularly.** Every month or quarter, add up who paid what and who owes whom. Small, regular amounts are easier than one big bill months later.

An example: you pay $85 for swim lessons and the split is 50/50, so your former partner owes you $42.50. If they paid $40 for school supplies, you owe them $20. Net: they owe you $22.50.

Keep messages about money short, factual and in writing. If you can’t agree, a mediator can help, and they often cost less than lawyers.

**In Monelle:** open More, then Costs shared with your former partner, and add each cost. Monelle works out who owes whom and keeps a running total.`,
      },
    ],
  },
  {
    group: 'Separation paperwork',
    lessons: [
      {
        slug: 'documents-to-gather',
        title: 'Documents to gather',
        summary: 'Tax returns, statements, pay slips, loan papers and insurance policies. Copies kept somewhere only you can reach.',
        article: `Whatever comes next, whether a lawyer, mediation, a new budget or a loan application, you’ll be asked for paperwork. Gathering it early saves stress later.

A starting list:

- **Income:** recent pay slips and the last two or three years of tax returns.
- **Bank accounts:** statements for every account, yours and joint, for at least the last three to six months.
- **Debts:** credit card statements, loan and mortgage papers, car finance.
- **Property and savings:** house documents, retirement and pension statements, investments.
- **Insurance:** life, health, home and car policies.
- **Family:** marriage certificate, children’s birth certificates, any existing agreements or court orders.
- **Bills:** a recent bill for each regular cost.

**Where to keep copies:** somewhere only you can reach. That might be a cloud account with a password only you know and two-factor sign-in turned on, or a USB drive kept with someone you trust. Avoid shared computers, shared email or a family cloud account.

Don’t worry about getting everything at once. Start with what you can reach easily, and note what’s missing so you can request it.

**In Monelle:** open More, then Your details and downloads. You can download your spending and a summary for your lawyer to add to your folder.`,
      },
      {
        slug: 'talking-to-a-lawyer-or-legal-aid',
        title: 'Talking to a lawyer or legal aid',
        summary: 'Rules are different in each place. Bring a list of your accounts and debts, and you’ll get more out of the meeting.',
        article: `Family law is different in every country, and often in every state or province. A short conversation with someone who knows the local rules can save a lot of money and worry.

**Where to start:**

- **Legal aid** may be free or low-cost if your income is below a certain level. Search for legal aid in your area.
- Many lawyers offer a **short first meeting** at a fixed price or free.
- **Domestic violence services** often have legal advocates who can help, free.
- **Mediators** can help you and your former partner agree without going to court.

**Before the meeting, prepare:**

- A list of accounts and debts, marked mine, joint or theirs, with rough balances.
- Your monthly income, and what you pay for bills, groceries and transport.
- Key dates: when you married or moved in together, when you separated.
- Any existing agreements or court orders.
- Your questions, written down.

**Good questions to ask:**

- What should I do now, and what should I avoid doing?
- How are joint debts and accounts usually handled here?
- How is child or spousal support worked out?
- What will this cost, and how can I keep the cost down?

Take notes, or bring someone you trust.

**In Monelle:** What’s mine, and the downloads under More, then Your details and downloads, give you most of the list above.`,
      },
      {
        slug: 'updating-beneficiaries',
        title: 'Who gets your retirement money and insurance',
        summary: 'Retirement accounts and life insurance often pay whoever is named on the form, whatever a will says. Check each one.',
        article: `When you open a retirement account or take out life insurance, you usually name a **beneficiary**, the person who receives the money if you die. In many places, that form decides who gets the money, **even if your will says something different.**

That means a former partner may still be named on accounts you set up years ago.

Where to check:

- Retirement and pension accounts, including ones from past jobs.
- Life insurance, including any through your employer.
- Bank and investment accounts that have a “payable on death” or “transfer on death” name.

**Before you change anything during a separation, check with a lawyer.** In some places, there are rules that stop either person from changing beneficiaries, insurance or retirement accounts until the separation or divorce is finalised. Changing them too early can cause problems.

Once you’re free to update them:

- Ask each provider for their beneficiary form, or update it online.
- If your children are young, ask how a gift to a minor works where you live. Often a trust or guardian is needed.
- Keep a copy of each confirmation.

Set a reminder to check again after any big change, like a new job, a new partner or a new child.

**In Monelle:** this is on your to-do list. Open More, then Your next steps and to-do list, and tap Protect yourself.`,
      },
      {
        slug: 'changing-names-and-addresses',
        title: 'Changing names and addresses',
        summary: 'Banks, employer, insurers, government agencies. A checklist and one afternoon covers most of it.',
        article: `If you’ve moved, changed your name, or simply want mail to come to you instead of a shared address, a list makes it manageable.

**If you’re changing your name,** start with official identity documents. Most other organizations will ask to see them.

**Then work through:**

- **Banks and card providers**, including joint accounts, so statements reach you.
- **Your employer**, for payroll and benefits.
- **Tax office and government agencies.**
- **Insurers**: health, car, home, life.
- **Retirement and pension providers.**
- **Utilities, phone and internet.**
- **Doctors, dentists, and your children’s school.**
- **Subscriptions and online accounts** that send bills or receipts.

**A few tips:**

- Set up **mail forwarding** with your postal service if it’s available. It catches anything you miss.
- Use an email address that only you can access, and change the email on important accounts to it.
- **Change passwords and PINs** on any account a former partner may know, and turn on two-factor sign-in where you can.
- Tick each one off as you go. Most can be done online or with one phone call.

**If you need your new address kept private** for safety reasons, ask about address confidentiality programmes where you live.

**In Monelle:** getting your letters sent to your own address is on your to-do list. Open More, then Your next steps and to-do list.`,
      },
    ],
  },
  {
    group: 'Credit and rebuilding',
    lessons: [
      {
        slug: 'reading-your-credit-report',
        title: 'Reading your credit report',
        summary: 'Look for accounts you don’t recognize, joint accounts and late payments. You can dispute errors for free.',
        article: `Your credit report lists your loans, cards and payment history. Lenders and landlords use it to decide whether to work with you. After a separation it’s worth checking, because joint debts and missed payments by someone else can affect you.

**Getting it:** in many countries you can get your report free. In the US, the official free source is annualcreditreport.com, which covers all three bureaus. Elsewhere, look for your national credit bureau. Be wary of sites that ask for card details for a “free” report.

**What to look for:**

- **Accounts you don’t recognize.** This can be a sign of fraud or identity misuse.
- **Joint accounts** you’d forgotten, or thought were closed.
- **Late or missed payments,** especially on joint debts.
- **Wrong personal details**: old addresses, misspelled names.
- **Recent searches** (credit checks) you didn’t agree to.

**If something is wrong,** you can usually dispute it with the bureau for free. Explain the error clearly and include copies of any proof. Keep a record of what you sent and when.

If you’re worried someone may open credit in your name, ask about a **credit freeze**. It stops new credit being opened until you lift it.

**In Monelle:** checking your report is in the Understand part of the Action checklist.`,
      },
      {
        slug: 'building-credit-in-your-own-name',
        title: 'Building a good credit record in your name',
        summary: 'A card in your name, kept at a low balance and paid on time, is the steadiest way to build a record.',
        article: `If most credit was in a partner’s name, or joint, you may have little credit history of your own. That can make renting, borrowing or even some phone contracts harder. The good news: it builds steadily with a few simple habits.

**Start with one account in your name.** A basic credit card is the usual first step. If you’re turned down, a **secured card** (backed by a small deposit you pay) is easier to get and builds history the same way.

**Use it lightly and pay it on time:**

- Put one small, regular bill on it, like your phone.
- Set up an automatic payment so you **never miss the due date.** On-time payments matter most.
- Keep the balance low compared with the limit. Many people aim to use less than about 30% of it.

**Avoid applying for lots of credit at once.** Each application can show up on your report.

**If you were an additional user** on a former partner’s card, ask to be removed. Their future payments could otherwise affect you.

**Give it time.** Most people see a real difference within six to twelve months of steady on-time payments.

**In Monelle:** add the card on What’s mine, and the least you must pay each month is added to your bills.`,
      },
      {
        slug: 'paying-down-high-interest-debt',
        title: 'Paying off cards and loans that cost the most',
        summary: 'Pay the smallest amount due on everything. Put anything extra on the one with the highest interest first. That costs you least.',
        article: `When you have several debts, it can be hard to know where to start. A simple order helps.

**1. Pay the minimum on every debt, every month.** Missed payments bring fees and damage your credit.

**2. Put any extra on one debt at a time.** There are two common ways to choose which:

- **Highest interest rate first** (sometimes called the avalanche). This costs the least in total.
- **Smallest balance first** (the snowball). This clears a debt sooner, which some people find motivating.

Either works. The best method is the one you’ll stick with.

An example: a credit card at 22.9% with $1,500 owing, and a car loan at 6.4% with $2,000 owing. An extra $100 a month on the credit card saves more interest than the same $100 on the car loan.

**3. When one debt is cleared,** roll its payment onto the next one.

**If you can’t pay even the smallest amount due,** call the lender before you miss a payment and ask what help they offer, like a lower interest rate or a payment pause. Free, non-profit credit counseling services can also help you plan. Be cautious of companies that charge large fees to “fix” debt.

**In Monelle:** your debts, and the least you must pay on each, are on What’s mine.`,
      },
      {
        slug: 'your-emergency-fund-explained',
        title: 'Your safety cushion, explained',
        summary: 'Money for 3 months of bills, groceries and transport, so a surprise bill doesn’t mean borrowing.',
        article: `A safety cushion (some people call it an emergency fund) is money set aside for the unexpected: a car repair, a dental bill, a gap between jobs, or a support payment that doesn’t arrive. Without one, surprises often land on a credit card.

**How much?** A common guide is **three months of bills, groceries and transport**. If those come to $2,050 a month, that’s **$6,150**. Some people want more, especially with irregular income or children. Others start with a smaller first target, like one month, and build from there.

**Where to keep it:** in a separate savings account in your name, easy to reach in a day or two, but not linked to your everyday card. Out of sight helps it grow.

**How to build it:**

- Choose a monthly amount you can keep up, even $25.
- Move it automatically on payday.
- Put windfalls toward it, like a tax refund or a gift.

**What counts as an emergency?** Something necessary, urgent and unexpected. A holiday or a sale isn’t one. Plan for those as separate goals.

**If you use it, that’s what it’s for.** Then rebuild it, without guilt.

**In Monelle:** Goals tracks your safety cushion using savings accounts marked Mine. The target is three months of bills, groceries and transport, unless you set your own.`,
      },
    ],
  },
  {
    group: 'A big sum',
    lessons: [
      {
        slug: 'before-you-decide',
        title: 'Before you decide anything',
        summary: 'A settlement, insurance money or an inheritance often arrives at a hard time. The safest first step is to keep it safe and give yourself a few weeks.',
        article: `A big sum often arrives when you’re grieving, exhausted or still sorting out a separation. That’s the hardest time to make big choices, and the time people most often regret them.

**Keep it safe first.** Put it in a savings account in your name only, at a bank you know. Not a joint account, and not with anyone who contacted you about it. It doesn’t need to earn much in the first weeks.

**Give yourself time.** Most decisions can wait a few weeks: paying off a mortgage, buying a home, lending to family, investing. Waiting rarely costs much. Rushing can.

**Expect to be asked.** Friends and relatives may ask to borrow. Salespeople may call with an investment. You can say: “I’m not deciding anything yet.” A good adviser never pressures you or asks you to move money quickly.

**Then go in a safe order:**

- Keep aside any tax that may be due.
- Fill your safety cushion: about three months of bills, groceries and transport.
- Pay off your own debts with high interest, like credit cards.
- Keep a few extra months ready for a job change or a move.
- Then your goals, and decide on the rest with a professional.

Joint debts are different. Ask a lawyer or legal aid before you pay one off. After a separation, paying it can help your former partner too.

**In Monelle:** More, then A big sum, turns this order into steps with your own numbers. Monelle never moves money: each step says what to do in your bank.`,
      },
      {
        slug: 'is-a-big-sum-taxed',
        title: 'Is it taxed?',
        summary: 'It depends on what the money is and where you live. Some kinds are rarely taxed, others often are. Find out before you spend it.',
        article: `Whether you owe tax on a big sum depends on what it is and the country you live in. This is general information, so check your own case with a tax professional or a free tax help service before you spend the money.

**A divorce or separation settlement.** Money or property divided between you is often not taxed when you receive it. Regular support payments can be treated differently, and selling property you received later can be taxed.

**Life insurance.** Money paid because someone died is usually not taxed, though any interest added to it can be.

**An inheritance.** Some countries tax inheritances or estates. Often the estate pays any tax before you receive your share, but not always.

**Selling a home.** You may owe tax on the gain, depending on how long it was your home and where you live.

**A share of retirement savings.** Moving it into a retirement account in your name usually avoids tax. Taking it out as cash can mean tax and early-withdrawal charges. Ask before you move it.

**What to ask:**

- Is any of this taxable for me?
- Should I keep some aside, and how much?
- When would it be due?

If someone gives you an amount to keep for tax, set it aside first and leave it in savings until it’s paid.

**In Monelle:** on A big sum, “Find out if tax is due” lets you enter an amount to keep for tax. It then comes first in your plan.`,
      },
      {
        slug: 'choosing-an-adviser',
        title: 'Choosing an adviser',
        summary: 'Look for someone who must act in your best interest and who you pay directly. Ask how they are paid, in dollars, before anything else.',
        article: `Once your cushion is full and high-interest debts are paid, a financial adviser can help you decide what to do with the rest. Choosing well matters more than choosing fast.

**Look for two things:**

- **They must act in your best interest.** In some countries this is called a fiduciary. Ask: “Are you legally required to put my interests first, all the time?”
- **You pay them directly.** A “fee-only” adviser charges a flat fee, by the hour or a small yearly percentage. They don’t earn commission from selling you products, so their advice isn’t tied to what they sell.

**Ask how they are paid, in dollars.** “What will I pay in total each year, including fund and account fees?” A clear answer is a good sign.

**Warning signs:**

- Pressure to decide today, or to move money quickly.
- Promises of high returns with little risk.
- Asking you to put money in their name, or in an account you can’t see.
- Not wanting you to talk to anyone else first.

**Bring your numbers.** What you received, what you owe, your monthly bills and your goals. It makes the first meeting shorter and cheaper.

Free help exists too. Many places have non-profit credit counselors, legal aid or free tax help that can point you in the right direction.

**In Monelle:** A big sum has a “Questions to ask an adviser” PDF with your plan so far. It’s made on your phone and never uploaded.`,
      },
    ],
  },
]

export const ALL_LESSONS: Lesson[] = LESSON_GROUPS.flatMap((g) => g.lessons)

/** Lessons only for people with children. */
const KIDS_ONLY = new Set(['splitting-child-costs-fairly'])
/** Lessons about separating from someone. Left out when there is no former partner. */
const SEPARATING = new Set(['mine-joint-and-theirs', 'handling-joint-debt', 'joint-accounts-during-separation', 'splitting-child-costs-fairly', 'talking-to-a-lawyer-or-legal-aid'])

/** The lesson groups for her: only lessons that fit her life. Every lesson still opens by link. */
export function lessonGroupsFor(her: FitsHer): LessonGroup[] {
  const fits = (slug: string) =>
    (her.kids || !KIDS_ONLY.has(slug)) && (her.partner || !SEPARATING.has(slug)) && (slug !== 'tracking-support-payments' || her.partner || her.support)
  return LESSON_GROUPS.map((g) => ({
    ...g,
    group: !her.partner && g.group === 'Separation paperwork' ? 'Paperwork' : g.group,
    lessons: g.lessons.filter((l) => fits(l.slug)),
  })).filter((g) => g.lessons.length > 0)
}

/** The group name and the next lesson to read, from the lessons that fit her. */
export function lessonPlace(slug: string, her: FitsHer): { group: string; next: Lesson | null } | null {
  const groups = lessonGroupsFor(her)
  const list = groups.flatMap((g) => g.lessons)
  const i = list.findIndex((l) => l.slug === slug)
  return i < 0 ? null : { group: groups.find((g) => g.lessons.includes(list[i]!))!.group, next: list[i + 1] ?? null }
}

/** Reading time from the article's length, at about 200 words a minute. */
export function readingMinutes(article: string): number {
  return Math.max(1, Math.round(article.split(/\s+/).filter(Boolean).length / 200))
}

export function findLesson(slug: string): { lesson: Lesson; group: string; next: Lesson | null } | null {
  const i = ALL_LESSONS.findIndex((l) => l.slug === slug)
  if (i < 0) return null
  const group = LESSON_GROUPS.find((g) => g.lessons.includes(ALL_LESSONS[i]!))!.group
  return { lesson: ALL_LESSONS[i]!, group, next: ALL_LESSONS[i + 1] ?? null }
}
