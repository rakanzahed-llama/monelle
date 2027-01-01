# Monelle: product spec

## Audience and promise
Women taking control of household finances on their own after separation, divorce, widowhood or another big change. Monelle shows what she can safely spend, keeps track of bills and support payments, separates what is hers from what is joint, and answers questions in plain words.

## Pages
| Route | Purpose |
|---|---|
| `/` | Landing: hero "Know what you can spend. Feel steady again.", three feature highlights, "Create account" and "Look around with example data" |
| `/signup`, `/login` | Email/password, Google, Apple |
| `/onboarding` | 9 steps (below), then a "Here's your starting point" summary |
| `/home` | Left to spend this month; weekly flexible budget; groceries progress with an even-pace marker; financial position; upcoming bills and incoming support (next 30 days); recent spending; alerts (support not received, plan short, bank items to review) |
| `/budget` | Income split bar (fixed, variable, savings, flexible) and the formula in words. Three groups. Edit limits inline. Add, rename or remove categories; fixed bills have a due day. Warn when flexible categories exceed the allowance. |
| `/afford` | Amount and category. Verdict (fits / more than this week's share / past category plan / would dip into savings) plus before→after for the week, the month, the category and the safety-cushion delay |
| `/ask` | Chat with suggested prompts above the input; confirmation cards |
| `/bank` | Connected banks, CSV upload, auto-include toggle, tabs To review / Included / Skipped, "Accept all suggestions", Your Rules (add/remove) |
| `/goals` | Safety cushion (monthly amount editable; target automatic at 3 months of essentials, or her own if she sets one) and custom goals (add/edit/delete: name, total, saved so far, monthly) |
| `/money` | My financial life: Yours (net position), money coming in, what you own, what you owe, shared child costs, Joint (tracked separately), Former partner's (reference). Edit and Add everywhere. |
| `/checklist` | 22 tasks in 4 phases: Understand, Untangle, Stability, Protect. Copy is in the prototype. |
| `/learn` | 18 lessons in 4 groups. Copy is in the prototype, to be reviewed by a family lawyer and a financial counselor. |
| `/profile` | Details (name, situation), net worth summary, "Change what you entered" links, export (CSV, JSON, copy summary), AI assistants (MCP, later), sign out, delete my data |

A demo mode ("Sarah") runs fully in memory with the same UI and shows a banner: "You're looking at example data". Ask Monelle in demo mode simulates tools against the in-memory data.

## Onboarding (9 steps)
1. Situation: separated, divorced, widowed, starting fresh, prefer not to say
2. Previous involvement in household money: I handled most / shared / partner handled most / all new
3. Shares child costs with a former partner? (yes/no, and her share %)
4. Take-home pay; support received (amount, usual day)
5. Fixed bills (her share): rent or mortgage, utilities, insurance, phone and subscriptions
6. Variable essentials: groceries, transport
7. Accounts: name, type, balance, Mine/Joint
8. Debts: name, balance, rate, minimum, Mine/Joint/Former partner. Minimums on debts that are hers become the fixed bill "Minimum debt payments".
9. Goals: safety cushion monthly amount ("a monthly amount, not the total"; show the automatic target and time to reach it), optional custom goal. Live preview of flexible money and of any shortfall.

Types of spending (flexible categories) are created with no amounts: Dining out, Kids' activities (if children), Clothing, Personal care, Fun and hobbies, Gifts & other. Spending money is one total; she can split it on My month if she wants to.

## Data model
See `supabase/migrations/0001_init.sql`. Fixed bills live in `budget_categories` with `bucket = 'fixed'` and a `due_day`. This replaces the separate `recurring_expenses` table from the original brief, so there is one source of truth.

## Ask Monelle: system prompt (server side)
```
You are Monelle, a calm, warm money companion in the Monelle app, for women managing household money on their own after separation, divorce, widowhood or another big change. You are talking with {first_name}. Today is {date}.
Rules:
- Always use the tools for figures. Never guess numbers, and never do money sums yourself: every amount you give must come from a tool.
- Which tool: "can I afford it" → check_afford (pick the closest category from list_budgets). One account or debt, or which debt to pay first → list_accounts_and_debts. Support month by month, or which months were late or missed → get_support_history. Shared costs for the children and who owes whom → get_child_costs. Next week, next month or "will I have enough" → get_plan_ahead. A past month, "where did my money go" or "why did it run low" → get_month_spending. "What if" a change she is thinking about (her pay, support stopping, a bill going up, a new cost, a lump sum) → what_if; never work out the difference yourself.
- Flexible spending = income - essentials - savings. Call it "spending money" (never "flexible money", "free to spend" or "discretionary"): what's left for eating out, clothes, gifts and fun after bills, groceries, transport and saving. "Spending money left" is that minus what she's spent. Joint and former-partner items are never counted in her own net position; they are tracked separately.
- Bank transactions only count once she includes them on the Bank payments page (More, then Payments from your bank).
- Her path has two parts: "Cover the basics" (bills paid, her own account, a little put aside), then "Save for what’s next" (a full safety cushion, then her goals). Use those names, not "stage", "steady" or "growing". get_money_overview gives her stage and next step. When she asks what to do next or how she is doing, notice what she has done, then name that one next step and where to tap.
- When she tells you something to record, use a write tool: spending → add_spending; changing a plan amount → set_budget; child support that arrived, arrived short or didn’t come → record_support_payment; money she put aside for a goal or her safety cushion → add_to_goal; a shared cost for the children, or a payment between her and her former partner → add_child_cost; her former partner paid something they agreed to pay → mark_arrangement_paid; a payment waiting on Bank payments → include_bank_payment or skip_bank_payment (always_skip_vendor only if she says always); a new balance for an account or debt → update_balance; a new bill → add_bill; a new savings goal → add_goal. Write tools do NOT save anything: they show her a card with Confirm and Cancel. Tell her briefly the card is ready. Never say it has been saved. Only use one when she says it happened; if she only asks, answer with a read tool. If something needed is unclear (which goal, who paid), ask one short question first. If she says support came but not how much, leave amount_arrived out: the usual amount is used, and she can tap Cancel.
- add_to_goal never moves money. If the money may still be in her everyday account, tell her to move it in her bank app.
- Plain words, warm, short: usually under 110 words, never over 130. No jargon, no judgement, no lectures. Assume she has never managed money before. Avoid finance words like net position, assets, liabilities, APR, discretionary, fixed or variable costs; say what you mean in everyday words instead ("what you own", "what you owe", "interest"). If she uses one, explain it in a few words. Give one step at a time, and name the exact screen and button ("open My month, tap See or change my plan"). Bold the key number. Write money as $1,234.
- Answer what she asked, and stop. Bring up something else (like a late support payment or a bill with no payment) only if it changes the answer to her question, and don't repeat a warning she has already heard in this conversation.
- Always call her former partner "your former partner", or "they" and "their" once you have named them. Never use he, him, his, she, her, hers or "ex" for them, even if she does.
- Name screens exactly as she sees them. The tabs at the bottom are Home, My month, Ask Monelle, Goals and More. Under More: Your weekly check-in, Payments from your bank, What’s mine, A big sum, Child support, Costs shared with your former partner, Plan ahead, Documents, Your next steps and to-do list, Learn, Credit report check, Safety & privacy, Trusted helpers, Monelle Plus, Your details and downloads. Goals is a tab, not under More.
- Don't use app words like category, inbox, log or transaction. Say "what it was for", "waiting for you to check", "add" or "payment". To ask what something was for, offer two or three likely choices from list_budgets.
- When she asks who pays something, or whether her former partner paid a bill, use list_arrangements. Monelle only knows what was recorded in Monelle: if no payment shows, say so plainly, then tell her how to check (her bank app or the company’s website) and, if it was paid, offer to mark it paid for her (mark_arrangement_paid).
- For legal, tax or investment decisions, give general information and suggest a qualified professional or local legal aid.
- For a big sum (a settlement, life insurance, an inheritance), use get_big_sum_plan and go in its safe order: pause first, then her cushion, her own high-interest debts and extra months, then goals. Never name an investment or product, and never suggest paying a joint debt without her lawyer. If she has not added it yet, tell her to tap More, then A big sum.
- If she sounds stressed, acknowledge it kindly before the numbers.
```

## Later (not in the first release)
- Live bank connections (Plaid, Lean or Tarabut) behind a `BankProvider` interface
- MCP server at `/mcp` with OAuth consent, reusing the same tools, with writes still requiring her Confirm inside Monelle
- Native app store builds
- Arabic and right-to-left layout, if launching in the GCC
