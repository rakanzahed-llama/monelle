# Monelle: project instructions for Claude Code

Monelle is a personal finance web app for women managing household money on their own after separation, divorce, widowhood or another big life change. It pairs a calm dashboard with an AI companion, "Ask Monelle".

- Full spec: `docs/SPEC.md`
- Build order and phase prompts: `docs/BUILD_PLAN.md`
- Working UX prototype: `prototype/index.html`. Open it in a browser. It is the reference for screens, copy, tone and the financial logic. It is a single HTML file with in-memory state; do NOT copy its architecture. Ignore its `claude.use(...)` calls (they only work inside claude.ai).
- Database: `supabase/migrations/0001_init.sql`

## Stack
- TanStack Start (React 19, Vite, file-based routing), TypeScript strict
- Tailwind CSS v4. Fonts: Fraunces with `"SOFT" 100`, weight 400 (headings and big numbers), Figtree 400/500/600/700 (everything else, tabular figures for numbers). Served by Monelle itself (`@fontsource-variable`), never from Google or another outside server.
- Supabase: Postgres, Auth (email/password + Google/Apple), Row-Level Security on every table
- TanStack Query for data fetching, with optimistic updates
- Ask Monelle: Anthropic API, called only from the server. Never expose the API key to the browser.
- Vitest for unit tests, Playwright for end-to-end tests
- Deploy target: Vercel or Cloudflare. Installable as a PWA.

## Financial model: the single source of truth
All numbers come from one pure TypeScript module (`src/lib/finance.ts`). The UI, Ask Monelle's tools and exports all call it. Never compute money figures anywhere else.

1. Buckets. Every budget category has a bucket: `fixed` (bills with a due day, including minimum debt payments), `variable` (essentials such as groceries and transport) or `flexible`.
2. `essentials = sum(fixed limits) + sum(variable limits)`
3. `savings = sum(monthly contribution of all savings goals)`
4. `flexibleAllowance = income - essentials - savings`
5. "Spending money left" = `flexibleAllowance - flexible spending this month`. This is the headline number. On screen, `flexibleAllowance` is always called **spending money**: never "flexible money", "free to spend", "everyday choices" or "left to spend".
6. Weekly flexible budget = `max(0, flexibleAllowance) * 12 / 52`. Weeks start Monday. "Left this week" = weekly budget minus flexible spending since Monday (or since the 1st, whichever is later), never more than the month's remainder.
7. A transaction reduces only its own category. Variable spending past its category limit spills into spending money. It is never double counted.
8. Ownership. Every account, debt and income has an owner: `mine`, `joint` or `former_partner`. The user's net position = assets owned `mine` minus debts owned `mine`. Joint items are shown in their own section and are NEVER counted in her net position. Former-partner items are recorded for reference only.
9. Emergency fund target = `3 x essentials` by default. She can set her own target on Goals (stored in the emergency fund goal's `target_amount`); blank goes back to automatic. Progress = sum of balances of `savings` accounts owned `mine`.
10. A joint bill is entered as her share. `split_pct` is kept for display only.
11. If flexibleAllowance is negative, show a plain-language warning: "Your plan is $X short each month. Money in, bills and essentials, saving..."
12. Support payment record. Each support income source expects one payment a month from `support_since` (default: the month it was added) to this month. She marks each month received, late (in full, more than 3 days after the due date), partial or missed. Arrears = expected minus received across the months she has recorded, never below 0; a catch-up payment counts against earlier shortfalls. Past-due months she hasn't recorded are listed as "Not recorded" and never counted as arrears. Each record keeps the amount expected at the time.
13. Support deposit matching. A deposit (bank item with money in) within 10% of the expected amount and within 7 days of the due date, for a month with nothing recorded, is suggested as that month's payment. Each deposit and month is suggested once, closest amount first. Recording it links the bank item and moves it out of the review inbox.
14. Shared child costs. For a cost, the other parent owes the share that isn't hers; a "payment between you" (`kind = repayment`) moves the balance by its full amount. Settled items don't count. The running balance is in date order: positive is owed to her.
15. Arrangements. Temporary agreements (who pays: me, former partner or split %), optionally linked to a fixed bill or a debt. A bill or debt her former partner agreed to pay is flagged "No payment shows" when nothing is recorded this month: no spending in the linked bill and no "It's paid" mark. Before the bill's due day it is "Not due yet"; without a due day it is flagged straight away.
16. Days and pay. A pay day or bill day she hasn't given is a guess (`day_checked = false`): show it as "day not checked", list it under "Check the days" (`src/lib/days.ts`, `CheckDays.tsx`), and never use it for a phone reminder. Weekly and two-weekly pay keeps `amount` as the monthly figure (`monthlyFromPay`: 52 or 26 pays a year); `pay_amount` and `next_pay_on` say what lands when (`payOn`). Support is always monthly. With no income, Home shows what a month costs and how long her own money covers (`noIncomeCover`), not a shortfall. The same goes everywhere: "Can I afford it?" (verdict `no_income`), the weekly check-in, the first step of her path and Ask Monelle's tools never show a minus figure or a shortfall when nothing is coming in. A guessed support or agreement day never makes a payment late, never sets off a reminder and is never printed as fact: the month only counts as past once it's over, and deposits match on any day of it.
17. Bills that don't come every month. `every_months` is 1, 3, 6 or 12. `monthly_limit` stays the monthly amount (`monthlyFromBill`), `bill_amount` is the whole bill and `next_due_on` is one due date to count from (`billDueIn`, `nextBillDate`). The plan puts the monthly amount aside; Plan ahead, upcoming bills and "paid" use the whole bill in the month it's due. No date yet: the monthly amount, and "Date not checked".
18. Debt payments. A monthly payment she left empty is unknown (`debts.payment_checked = false`), not $0: say "not checked", and that spending money may look higher than it is (`debtsWithoutPayment`, `CheckDebts.tsx`). 0 is a real answer.
19. Old balances. `updated_at` on accounts and debts is when she last typed or confirmed the amount. Rows say "Checked 3 months ago" after a month, and `CheckBalances.tsx` asks about checking, savings and debts after 5 weeks and anything else after 6 months (`src/lib/balances.ts`). Automatic changes (goals, big sum) don't refresh it.

20. Plan ahead answers one question first: which weeks look tight (`outlook`). A week is "Not enough" when the money in her everyday account goes below 0, "A bit tight" when less than a usual week of everyday spending (variable plus spending money, x 12 / 52) is left, otherwise "Enough". Without an everyday account she's asked for the amount first; with no income the page shows `noIncomeCover` instead. "What if something changes?" takes one change at a time, asks one question and gives one plain answer (`src/lib/what-if-answer.ts`). Never ask her to type a minus sign: phone number pads don't have one. Tests: `src/lib/plan-ahead.test.ts`, `e2e/plus.spec.ts`.
21. Spending money is one total until she splits it. Setup never chooses amounts for her (`startingSpendingTypes`). A `flexible` category with `monthly_limit` 0 has no amount of its own (`noAmountSet`): show only what she spent, never a bar, "On track", "over" or "$0 budget", and Ask Monelle's tools give `null`. She can split all or part of it on My month (`SplitSpending.tsx`, dollars, never more than she has) or clear it again. The split never changes what's left this week or month. Tests: `src/lib/split.test.ts`, `e2e/core.spec.ts`.

Rules 12-15 are `supportSummary`, `matchSupportDeposits`, `childCostLedger` and `arrangementChecks`, tested in `src/lib/separation.test.ts`. Rules 16-19 are tested in `src/lib/unknowns.test.ts` and `e2e/unknowns.spec.ts`.

Acceptance numbers (the "Sarah" demo household, must pass in unit tests): income 3,000; fixed 1,400; variable 650; essentials 2,050; savings 250; flexible allowance 700; weekly 161.54; individual assets 10,700; debts 3,500; net position 7,200; joint assets 4,000 and joint debts 1,200 (excluded); emergency target 6,150.

## Bank and imports
- Every imported transaction lands in a review inbox (`bank_items`, status `review`). Nothing counts in the budget until she taps Include, which creates a `transactions` row.
- Suggestions: money in, transfers between her accounts, bills already in the budget and likely duplicates are suggested as Skip, each with a reason shown. Spending gets a suggested category.
- Rules (`bank_rules`): "Always skip this vendor" creates a skip rule. Later matches go straight to Skipped with the text "Transactions from this vendor are skipped." and an "Include this one" button. Including a vendor creates or updates a category rule. Users can add rules manually ("If the description contains X, then skip / put in category Y"). Show vendor names in Title Case.
- Optional toggle: auto-include vendors she has included before. Everything else still waits for review. Every action is undoable.
- Phase 1 is CSV upload. Live bank connections (Plaid in the US, Lean or Tarabut in the GCC) come later behind a provider interface.

## Ask Monelle
- Read tools: `get_money_overview`, `list_budgets`, `list_recent_spending`, `get_month_spending`, `list_bills`, `list_arrangements`, `check_afford`, `list_accounts_and_debts`, `get_support_history`, `get_child_costs`, `get_plan_ahead`, `what_if`, `list_goals`, `list_bank_inbox`, `get_big_sum_plan`
- Document tools (`src/lib/mona/documents.server.ts`): `list_documents`, and `ask_document` (Monelle Plus), which reads one file in a separate request and returns only a short quoted answer, so files never enter the saved conversation.
- Write tools: `add_spending`, `set_budget`, `record_support_payment`, `add_to_goal`, `add_child_cost`, `mark_arrangement_paid`, `include_bank_payment`, `skip_bank_payment`, `update_balance`, `add_bill`, `add_goal`. These NEVER write directly. They return a pending proposal, and the UI renders a confirmation card (`src/lib/mona/cards.ts`: what will be saved and its effect) with Confirm and Cancel. Data changes only when she taps Confirm, through the same helpers the screens use. The change and the card's status are saved together by `save_changes()` (`change(ops, { card })`), so "Confirmed" always means saved. The toast after Confirm offers Undo, which marks the card `undone` the same way, so Monelle is told. Tests in `src/lib/mona/cards.test.ts`.
- Tone: calm, warm, plain words, no jargon, no judgement, short answers (about 110 words). Bold the key number. Acknowledge stress before numbers. For legal, tax or investment decisions, give general information and suggest a professional or legal aid.
- Rate-limit per user and cap monthly AI cost per user. A hard stop for everyone together (`appOverLimit`, `ai_cost_since()`, `MONA_APP_DAILY_CAP_USD` and `MONA_APP_MONTHLY_CAP_USD`) catches many free accounts; the alert email only tells. The stop's message never blames her or offers Plus. Tests in `tests/rls/mona.test.ts`.
- The system prompt is in `docs/SPEC.md`. Keep it in one file so it can be reviewed.

## Safety and privacy (non-negotiable)
- RLS on every table. Each user can only read and write rows where `user_id = auth.uid()`. Write tests that prove one user cannot read another's data.
- Every new table needs, in its migration: RLS with the "own rows" policy `to authenticated`, the restrictive "two-step sign-in" policy (`as restrictive for all to authenticated using ((select public.mfa_ok())) with check ((select public.mfa_ok()))`, see `0008_phase7.sql`), explicit grants to `authenticated` and `service_role` (this project does not auto-expose new tables; see `0003_grants.sql`), and composite `(id, user_id)` foreign keys for references to other user-owned tables (see `0002_harden.sql`). Add it to `tests/rls/isolation.test.ts`. Apply with `npm run db:push`, then `npm run db:types`. Deliberate exceptions: `ai_usage` (Ask Monelle limits) is read-only for users and written only by the server with the service role, so she can't reset her own limits; its tests are in `tests/rls/mona.test.ts`. Monelle Plus codes: users can't read `plus_codes` or `plus_code_attempts` at all, can only read their own `plus_redemptions`, and redeem only through the `redeem_plus_code()` function (checks expiry, uses left, repeat use, 10 tries an hour). Admins create codes with `npm run plus:code`. Tests in `tests/rls/plus.test.ts`. Live bank access tokens are in `bank_connection_secrets`, which users can't read or write at all; only the server reads it with the service role after `verifiedUserId()`. Tests in `tests/rls/bank-secrets.test.ts`.
- Design for financial abuse: a quick-exit button that leaves the app instantly, an optional discreet app name and icon, notifications that never show amounts or details, two-factor sign-in, and a "Delete my data" that really deletes.
  - Quick exit (`QuickExit.tsx`) blanks the page, signs her out on this device (removes the sign-in cookies, no network wait) and replaces it with a weather search; it works before React loads. In the home-screen app the weather page opens on top with an X; if the app is shown again after a quick exit it goes to sign-in, never back to Monelle.
  - Discreet mode (`discreet.ts`) shows "Notes" and a plain icon; saved on the profile and in a cookie so the sign-in page is neutral too. Inside the app every "Monelle" on screen (text, aria-label, placeholder, title, alt) is swapped by `RENAMES` ("Assistant", "Plus", "Notes"), and the page stays hidden, all but Exit, until that's done. Tests: `discreet.test.ts`, `e2e/separation.spec.ts`.
  - App lock (`app-lock.ts`) uses the device's Face ID, fingerprint or passcode (WebAuthn, user verification required). It is a per-device privacy screen; "Can't unlock" always signs her out.
  - All notification wording comes from `notifications.ts` and is tested to contain no amounts or details.
- PDFs (lawyer summary, support history) are built on her device with pdf-lib and never uploaded. Footer: "Prepared from her own records. Not legal or financial advice." On phones they open the native share sheet.
- No secrets in client code. Validate every server input with Zod.
- Two-step sign-in (TOTP) is optional. Once she has a verified factor, the database refuses her data until the session is `aal2` (`public.mfa_ok()`), and server code that uses the service role must call `verifiedUserId()` from `src/lib/mfa.server.ts` first. `fetchHousehold` names `user_id` in every query so it is safe with the service role.
- Password boxes use `PasswordField.tsx`: an eye button shows what she typed, and it hides again when she sends the form or leaves the page. In tests, find the box with `getByLabel(/^Password/)`.
- Every response gets security headers (CSP, HSTS, no framing, no caching of pages) and server functions refuse cross-site calls: `src/start.ts`.
- Stuck requests (`src/lib/time-limit.ts`): reading her data gives up after 10 seconds and asks once more, a whole page after 25 seconds; then `LoadFailed` (`PageLoading.tsx`) shows a Try again button. Use `LoadingText` and `LoadFailed` on every screen that loads something, never "please refresh". Saves are never stopped or sent twice. Signing in gets two tries of 10 seconds; sign-up, codes and password changes one of 15. When no answer comes (`noAnswer`), say we couldn't reach Monelle, never that her password or code is wrong. Signing out never waits more than a few seconds. Tests: `time-limit.test.ts`, `e2e/stuck.spec.ts`.
- A page that crashes while opening (`data-ready` never set on `<html>`) reloads itself once (`src/lib/start-guard.ts`), never again in a row and never after quick exit, and the reload is logged. Tests: `e2e/start-guard.spec.ts`.
- Errors go to the private `error_reports` table through `logError` / `logServerError` (scrubbed by `src/lib/scrub.ts`). Never log her messages, amounts or names. There is no third-party error service. A daily job (`/api/cron/alerts`, `src/lib/ops-alert.ts`) emails whoever runs Monelle only when something needs them: a server failure, a crashed page (`report(error, true)`), a small problem that keeps happening, or high AI cost. Plain words, what to do, counts only: never an error's text or an address a browser sent. Small one-offs stay in the log. A new `logServerError` route needs a plain name in `serverKind`.
- When something she asked for fails (`src/lib/failures.ts`): show `whatNow(error, button)`, which blames her connection only when nothing answered and otherwise says "The problem is on our side, not yours", and call `reportFailure(what, error)` (`report-failure.ts`), which logs what failed and a code, never the database's message. Queries and mutations are reported by themselves (`router.tsx`). Never swallow an error silently, and never say nothing changed or nothing was deleted unless we know. A new kind goes in `FAILURES` and `ops-alert.ts`. Tests: `failures.test.ts`, `e2e/failures.spec.ts`.
- Say something worked only after checking it did (Supabase calls return `error`, they don't throw). A list that couldn't load must never look empty, and a failed check is never "signed out", "needs a code" or "not Plus": `mfa.server.ts` throws `CantCheckSignIn`. A bank stays connected, with its token, until Plaid confirms. Links that don't sign her in say why (`link-problem.ts`). The database returns at most 1,000 rows per request without saying so: read lists that can grow with `allRows` (`all-rows.ts`), ordered so no rows tie.
- Saving (`useChange` in `household.ts`, `save-ops.ts`): the screen changes at once, but "Saved" shows only after the database answers, and a slow save says "Still saving. Please keep Monelle open." A new change takes the last pop-up away, so its Undo is never mistaken for the new one's. A change with several parts goes through `save_changes()` (`0021_save_changes.sql`): every part or none. A new table the screens change must be added to its list. With no signal nothing is sent and she's told it didn't save; when no answer came, say we don't know (`saveProblem`). Tests: `save-ops.test.ts`, `tests/rls/save-changes.test.ts`, `e2e/failures.spec.ts`.
- Ending a session on a device always finishes with `endSession()` (`sign-out.ts`), which removes the sign-in cookies even when nothing answers.
- "Delete my data" disconnects her banks first. If one can't be, nothing is deleted yet, and she can try again or tap Delete now anyway.
- The daily alert first checks the error log can be written to, and emails by itself if not (`logBrokenAlert`).
- `/api/health` is for an uptime monitor and says only ok or not.
- Monelle Plus (`src/lib/plus.ts`, `public.is_plus()`), $4.99 a month or $49 a year. Rule: **Plus only includes things that cost us money to run.** Everything she needs to get steady and reach her goals is free.
  - Free: 30 Ask Monelle questions a month; unlimited goals, goal plans, Sunday check-in and streaks; Plan ahead and What if; trusted helpers; bank file import, support record, shared costs, PDFs, Learn, credit check and every safety feature.
  - Plus: 100 Ask Monelle questions a month; documents and asking Monelle about them; live bank connection (Plaid in the US, `plaid.server.ts`, sandbox until Plaid approves production; Lean or Tarabut later); Monelle on WhatsApp (coming soon).
  - Ask Monelle limits are per calendar month (UTC) and count only questions she sends (not Confirm or Cancel taps, nor questions that failed on our side); `src/lib/mona/limits.ts`. Show "27 of 30 free questions left this month" under the Ask Monelle input.
  - Payment isn't built yet: show the prices and keep Plus codes working. Store payments come with the app-store build.
  - Plus only gates adding new things; when it ends she keeps seeing, downloading and deleting what she made, Never gate safety features or her core picture.
- Early access (`/early-access`, `0024_early_access.sql`): Instagram and other posts send people here. `early_access` keeps only an email and dates, is server-only (no user can read it, like `plus_codes`), and never says whether an email was already on it. Her row goes when she makes an account. `signup_settings.open = false` closes sign-up: the database refuses a new account without a live invitation (`check_signup_allowed`), so no other route gets round it; example.com is allowed for tests. Invitations, and opening or closing sign-up, are done with `npm run early-access` (nothing happens without `--yes`): always ask first. The email's subject stays neutral (`scripts/invite-email.mjs`). Tests: `early-access.test.ts`, `tests/rls/early-access.test.ts`, `e2e/early-access.spec.ts`.
- Trusted helpers (`0009_plus.sql`, free since `0010_free_helpers.sql`): read-only, by section, via `helper_can_read(owner, section)` select policies; helpers need aal2. Because of these policies, any query for her own data must filter `.eq('user_id', her id)`, never rely on RLS alone. A new user table that should be shareable needs its own "helper reads" policy.
- Documents live in the private `documents` storage bucket under `<user id>/`. "Delete my data" deletes her files before deleting the user (storage isn't cascaded).
- Push reminders: at most one a day, wording only from `notifications.ts`, chosen by `pickReminder` in `src/lib/reminders.ts`, sent by the `/api/cron/reminders` job (Vercel Cron, `CRON_SECRET`), only from the live site (`isHosted()`): tests and local runs share the real database and must never reach real people. Apple refuses some `topic` lengths (`push.test.ts`). Deploy steps: `docs/DEPLOY.md`.
- A bar that stays at the top while she scrolls uses `top-[var(--top-band,0px)]`, never `top-0`: in the home-screen app the strip under the clock covers the top of the page. iPhone Safari gets a thin strip too (`data-top-strip`, `app.css`), so the page never shows behind the clock; it can't be tested without an iPhone.
- Every screen with advice carries "General information, not financial or legal advice" where relevant.

## Voice and design
Design reference: `docs/design/DESIGN.md` and the mockups in `docs/design/screens` ("Morning light, made simple"). Where a mockup and this file disagree on a rule, this file wins; on look, layout and wording, the mockups win.

- **Encouraging, never cheerleading.** Notice effort and progress ("You're doing well this week", "4 weeks in a row", "Almost there", "You built that"). Calm, warm, non-judgemental. No exclamation marks, no Wall Street jargon. When things go badly, no judgement: say what happened and the next step.
- **First steady, then growing.** Lead with progress and next steps, not lists of transactions. Home stays money-first: the headline is what she can spend.
- **Monelle never moves money.** Anything like "add $30 to Summer camp" records what she did or plans to do; it does not transfer money. Where she needs to act in her bank, say so plainly ("Move $30 to your savings account in your bank app, then tap I've moved it").
- **"Former partner"**, never "he", "she" or "ex".
- Write for someone who has never done this before and is stressed. Plain everyday words, short sentences, one step at a time, and say exactly what to tap and where ("open the code app, tap +"), never "in the app". Name the app or button she'll actually see. Apply this to every screen, message and email, not just new ones.

### Colours (tokens in `src/styles/app.css`, each with a dark-mode value via `light-dark()`)
| Token | Light | Use |
|---|---|---|
| bg | `#FBF5EF` | page background |
| card | `#FFFFFF` | cards, inputs, tab bar |
| ink | `#3A2E2B` | text |
| soft | `#75655E` | secondary text |
| nav-idle | `#7A6A63` | inactive tab (design's `#8A7A72`, darkened for 4.5:1 contrast) |
| sage | `#4E7A62` | primary buttons, links, active tab, ticks |
| sage-dark | `#3F6450` | text on sage-bg |
| sage-bg | `#E6F0E8` | "on track" panels, secondary buttons |
| sage-bar | `#8DB39A` | progress bars (money, cushion) |
| peach (`amber-bg`) | `#FCE9DA` | warm highlight panels (nudges, check-ins) |
| peach-2 | `#F9D3B5` | goal header, Monelle avatar |
| peach-bar | `#F0B98E` | progress bars (goals), open milestone rings |
| amber (amber-ink) | `#8C5230` | text on peach, Plus badge background |
| warm | `#F7EFE8` | icon circles, quiet rows |
| track | `#F1E6DC` | progress-bar track |
| line | `#F3EAE2` | dividers inside cards |
| dashed | `#E4D8CC` | dashed "add" cards, empty checkboxes |
| slate / slate-bg | `#4B5E6E` / `#E5EBEF` | joint items only |
| rose / rose-bg | `#A3473A` / `#F5DFD9` | status only (e.g. a missed payment) |

Text contrast is at least 4.5:1 in both modes. Cards use the shadow `0 10px 30px -20px rgba(120,80,50,.4)`, the tab bar `0 12px 30px -14px rgba(120,80,50,.4)`; tinted panels (sage-bg, peach) have no shadow.

### Type, shape and spacing
- Page title 32 (27 next to a back button); hero number 48-60; card title 17/600; body 16-17; secondary 14-15; labels 13/700 uppercase with 0.03em tracking. Never below 12.
- Cards: radius 26 (big), 22 (rows), 18-20 (small panels), padding 18-20. Buttons are pills (radius 99): primary 56 tall, smaller 44-54. Minimum tap target 44. Page padding 20 left and right; 14px between blocks.

### App shell
- Phones: a **floating tab bar** (white pill, 16px from the sides, 18px from the bottom, 68 tall): **Home, My month (`/budget`), Monelle (a raised 56px sage circle in the middle), Goals, More**. More is a page (`/more`) grouped as **Your money, Help, You**. "Can I afford it?" is not a tab: it opens from Home, My month (next to I spent something), the top of More (Your money) and Monelle, and its Back button returns where she came from.
- Desktop: a sidebar in the same order, with the More items listed under the same groups.
- **Quick exit**: a small "Exit" chip at the top right of every screen (`QuickExit.tsx`). Page titles leave room for it.
- **Back**: every page but Home has the round Back arrow (`BackButton.tsx`, through `Head`'s `back`). It returns to the page she was just on (`src/lib/back.ts`, kept only in memory); the `to` it's given is only for when there isn't one. A page that finishes something (a goal made or deleted) navigates with `replace`, so Back never reopens it. Tests: `back.test.ts`, `e2e/back.spec.ts`.
- **Every tap answers at once.** Buttons and links dim and shrink under her finger (`app.css`), pages open from what's already on the phone, and a moving line shows at the top if a page takes longer than a moment (`OpeningBar`). Never make a page wait for the server before it shows: who is signed in is remembered in memory and checked behind the page (`src/lib/viewer.ts`), and the other pages' code is fetched once the first is open. A second tap on Back within 0.4 seconds is ignored. Tests: `viewer.test.ts`, `e2e/taps.spec.ts`.
- **Pop-ups never fill the screen.** `Sheet` is at most three quarters of it, with the title and an X always at the top; put the buttons (and any error) in `SheetActions`, which stays at the bottom. Every form has Cancel and Save; Remove sits apart, at the end of the form. Never size one with `vh`: phones ignore the browser's bars. Tests: `e2e/popups.spec.ts`.
- **The keyboard waits for her.** On phones a pop-up never opens the keyboard by itself; it appears when she taps a box (`openSheet` in `ui.tsx`). Don't use `autoFocus` in a pop-up. Tests: `e2e/keyboard.spec.ts`.
- **Plus badge**: a small amber-ink "PLUS" pill beside a title or row, only on Plus features.
- "Add spending" is available from Home, My month, Can I afford it?, What's mine and Bank payments.
- **Children.** Show children's costs, child-only Learn lessons and "Child support" only when `hasChildren` (`src/lib/kids.ts`: her answer in `profiles.has_children`, which means children she looks after or pays for: grown-up children count as no, so never say "you have no children", set in setup and on Your details; worked out from what she entered when blank). Support can be spousal, so the support record follows `getsSupport` and is called "Support payments" without children; the agreements page is "Agreements with your former partner". Agreements (including children's costs) are one list, "Who pays for what". Never hide what she already entered.
- **No former partner.** "Starting fresh" and "Prefer not to say" don't tell us, so setup asks (`profiles.has_former_partner`; also on Your details). `hasFormerPartner` in `src/lib/kids.ts` is false when she is widowed or said no: use it, not `isWidowed`, to hide former-partner parts. Never asked counts as yes. Use `isWidowed` only for wording about someone who has died. Never assume she has a job or any income: say "pay, pension or benefits". Tests: `src/lib/days.test.ts`, `e2e/fresh-start.spec.ts`.
- **Widowed.** When her situation is "widowed" there may be no former partner. `src/lib/kids.ts` decides what fits (`isWidowed`, `showsAgreements`, `showsFormerPartnerItems`, `fitsHer`): no former-partner questions in setup, no agreements or former-partner sections unless she entered some, and her own to-dos (`checklistFor`, "First calls to make"), credit steps (`creditGroupsFor`), lessons (`lessonGroupsFor`) and Ask Monelle note (`aboutHer`). Say "your partner" for someone who has died. New to-dos, lessons and menu rows must go through these, and wait for her data before showing. Tests: `src/lib/widowed.test.ts`, `e2e/widowed.spec.ts`.

## Working rules
- Work in the phases in `docs/BUILD_PLAN.md`. Finish, test and commit each phase before starting the next.
- Write unit tests for `finance.ts` before building UI on it.
- Run typecheck, lint and tests before every commit. GitHub runs them too on every push (`.github/workflows/ci.yml`).
- Ask before adding a new paid service or dependency with a cost.
