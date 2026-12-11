# Monelle design: "Morning light, made simple"

This folder is the reference for the redesign. `index.html` shows all 30 screens; `screens/M-*.html` open on their own at 390px wide and link to each other.

The screens are **static mockups**: the numbers are the Sarah demo household and the copy is the target wording. Every real number must still come from `src/lib/finance.ts`. Where a screen and CLAUDE.md disagree on a rule, CLAUDE.md wins; on look, layout and wording, the screens win.

## 1. Product direction

- **First steady, then growing.** Stage 1 "Steady" is about feeling safe. Stage 2 "Growing" opens once she's steady and is about goals she chooses.
- **More goal setting, less tracking.** Tracking stays, but the app leads with progress and next steps, not lists of transactions.
- **Home stays money-first.** The headline is still what she can spend. Goals and the journey appear on Home only as one slim progress card. Everything else about goals lives in the Goals tab.
- **Encouraging, never cheerleading.** Notice effort and progress ("You're doing well this week", "4 weeks in a row", "Almost there", "You built that"). No exclamation marks. No judgement when things go badly: say what happened and the next step.
- **Monelle never moves money.** Anything like "add $30 to Summer camp" records what she did or plans to do. It does not transfer money. Where she needs to act in her bank, say so plainly ("Move $30 to your savings account in your bank app, then tap I've moved it").
- **"Former partner"**, never "he", "she" or "ex".

## 2. Look

### Colours (light)
| Token | Hex | Use |
|---|---|---|
| bg | `#FBF5EF` | page background |
| card | `#FFFFFF` | cards, inputs, tab bar |
| ink | `#3A2E2B` | text |
| soft | `#75655E` | secondary text |
| nav-idle | `#8A7A72` | inactive tab |
| sage | `#4E7A62` | primary buttons, links, active tab, ticks |
| sage-dark | `#3F6450` | text on sage-bg |
| sage-bg | `#E6F0E8` | "on track" panels, secondary buttons |
| sage-bar | `#8DB39A` | progress bars (money, cushion) |
| peach | `#FCE9DA` | warm highlight panels (nudges, check-ins) |
| peach-2 | `#F9D3B5` | goal header, Monelle avatar |
| peach-bar | `#F0B98E` | progress bars (goals), open milestone rings |
| amber-ink | `#8C5230` | text on peach, Plus badge background |
| warm | `#F7EFE8` | icon circles, quiet rows |
| track | `#F1E6DC` | progress-bar track |
| line | `#F3EAE2` | dividers inside cards |
| dashed | `#E4D8CC` | dashed "add" cards, empty checkboxes |
| slate / slate-bg | `#4B5E6E` / `#E5EBEF` | joint items only |
| rose / rose-bg | `#A3473A` / `#F5DFD9` | status only (e.g. a missed payment) |

Dark mode: keep the existing light-dark() setup. Derive dark values in the same spirit as today's tokens (warm near-black background, lighter sage and peach). Check contrast is at least 4.5:1 for text.

Shadows: cards use `0 10px 30px -20px rgba(120, 80, 50, 0.4)`; the tab bar uses `0 12px 30px -14px rgba(120, 80, 50, 0.4)`. Tinted panels (sage-bg, peach) have no shadow.

### Type
- Headings and big numbers: **Fraunces**, weight 400, `font-variation-settings: "SOFT" 100` (the `.soft` class in the mockups).
- Everything else: **Figtree** 400/500/600/700, replacing Plus Jakarta Sans. Tabular figures for numbers.
- Sizes: page title 32 (27 next to a back button); hero number 48–60; card title 17/600; body 16–17; secondary 14–15; labels 13/700 uppercase with 0.03em tracking. Never below 12.

### Shape and spacing
- Cards: radius 26 (big), 22 (rows), 18–20 (small panels). Padding 18–20.
- Buttons: pill (radius 99). Primary 56 tall, smaller 44–54. Minimum tap target 44.
- Page padding 20 left/right; 14px gap between blocks.
- Soft "sun" circles (`#FCE3CF`, `#F9D3B5`) in the top-right of Home and the starting point. Hills-and-sun illustration on Welcome and the stage-complete screen.

### App shell
- **Floating tab bar** (phones): white pill, 16px from the sides, 18px from the bottom, 68 tall. Tabs: **Home, My month, [Monelle], Goals, More**. Monelle is a raised 56px sage circle in the middle. Desktop keeps a sidebar with the same order plus the More items.
- **Quick exit**: a small "Exit" chip at the top right of every signed-in screen (keep `QuickExit.tsx` behaviour, new look). Page titles leave room for it.
- **Plus badge**: small amber-ink pill "PLUS" beside a title or row. Only on Plus features (section 5).

## 3. Screen map

| Mockup | Route | Notes |
|---|---|---|
| M-Welcome | `/` | Landing. "See an example first" = demo mode |
| M-Signup | `/signup` (and `/login` in the same style) | |
| M-Change, M-Income, M-Cushion, M-Start | `/onboarding` | Restyle all 9 steps in this style: step bar, one question per screen, live preview pinned above Continue. Start screen shows Stage 1 progress |
| M-Home | `/home` | See section 4.1 |
| M-Month | `/budget` | Tab label "My month". Keep the URL or redirect |
| M-Spend | "Add spending" sheet | Bottom sheet, category chips, shows the effect before saving |
| M-Afford | `/afford` | Not a tab: opened from Home, My month, More and Monelle; Back returns where she came from |
| M-Mona | `/ask` | Confirmation card style; questions-left line (section 5) |
| M-Week | `/week` (new) | Sunday check-in, section 4.4 |
| M-Goals | `/goals` | Goals tab, section 4.2 |
| M-Goal | `/goals/$id` (new) | Goal page |
| M-NewGoal, M-GoalPlan | `/goals/new` (new) | Two steps |
| M-Path | `/path` (new) | Replaces `/checklist` as the entry point; the 22 tasks live here as "Things to sort" |
| M-Steady | shown once | Stage-complete screen, section 4.3 |
| M-Review | `/bank` | Title "New payments" |
| M-Mine | `/money` | Title "What's mine" |
| M-Support | `/child-support` (new) | Support record, moved out of `/money` |
| M-Shared | `/agreements` | "Who pays for what" (every agreement, plus common children's costs to add) and, with children, the shared child costs balance. Titled "Agreements" without children |
| M-Ahead | `/plan` | Free now |
| M-Docs | `/documents` | Plus |
| M-More | More sheet/page | Three groups: Your money, Help, You |
| M-Learn | `/learn` (and glossary) | |
| M-Credit | `/credit` | |
| M-Safety | part of `/profile` or `/safety` | Quick exit, discreet mode, app lock, two-step, reminders, export, delete |
| M-Helpers | helpers section | Free now |
| M-Plus | Monelle Plus section | Section 5 |

Screens that exist in the app but aren't drawn (profile details, glossary, shared helper view, verify, legal pages): restyle them with the same parts.

## 4. New behaviour

### 4.1 Home
1. Greeting + one encouraging headline chosen from her week. Suggested set: on track → "You're doing well this week."; tight (under 20% of the week left) → "A careful week. You've got this."; over → "This week ran over. Here's how the month still works."
2. Hero: "You can still spend **$X** until Sunday", progress bar, link to My month.
3. Progress card (sage-bg): current stage, "4 of 5", five segments, one line about her lead goal and streak. Opens Your path.
4. "Good to know": at most 3 short items (bill ready, support not arrived, payments to check).
5. Two buttons: "I spent something" and "Can I afford it?".

### 4.2 Goals
- The safety cushion (the existing emergency fund, renamed "Safety cushion" in all copy) is always first, under "Feeling safe". It shows a ring, "N months of bills covered" and the date it will be full.
- Other goals are grouped by what they're for: Feeling safe, A home of my own, For my kids, Freedom & fun, Future me, Something else. Each card: progress bar, "$X of $Y", "Ready by <month>", and a streak or "Just started" badge.
- **Milestones** on every goal: first $100, a quarter, halfway, done. Show the next one ("First stop: $100, in about 3 weeks").
- **Get there sooner**: ideas worked out in `finance.ts` (no AI): add Sunday leftovers, add $10 more a month. Each shows the new ready-by month.
- **New goal**: step 1 picks the kind and a name in her words; step 2 picks the amount (chips + Other) and how to get there (Sunday leftovers / a fixed amount each week or month / both), each option with its ready-by month. Weekly amounts are plans she follows herself; Monelle cannot move money automatically.
- Unlimited goals for everyone.
- **Streak**: weeks in a row (Monday to Sunday) with at least one amount added to any goal.

### 4.3 Your path (stages)
Stage 1 **Steady**, worked out from her data (no manual ticking unless stated):
1. All your bills are covered: flexible allowance ≥ 0.
2. A bank account in your own name: at least one current/checking account owned "mine".
3. One month of bills put aside: cushion progress ≥ 1 × essentials.
4. You know what you own and owe: at least one account added, and debts added or "I don't have any debts" ticked.
5. If she has support income: support recorded for 3 months. Otherwise: credit report check done.

Show "Almost there" detail on the next open step. When all five are done, show M-Steady once (store that she's seen it), then Stage 2 **Growing** opens: full cushion (3 months), first goal reached, 3 months in a row inside her plan.
"Things to sort": the existing 22 checklist tasks, with the count and the next suggested task.

### 4.4 Sunday check-in
- On Sunday (or her first visit of a new week), Home shows a check-in card; the page is `/week`.
- Shows the week's spending vs the weekly budget with an encouraging line, any leftover, and "Put it toward <goal>?" with the effect on the ready-by date.
- Tapping the button records a goal contribution (and tells her to move the money in her bank app if it sits in her current account). "Pick another goal" and "Keep it this week" are equal options.
- Also shows payments waiting in New payments, and the streak.
- Optional push reminder on Sunday using `notifications.ts` wording (no amounts).

## 5. Monelle Plus (agreed)
Rule: **Plus only includes things that cost us money to run.** Everything needed to get steady and reach goals is free.

| Free | Plus ($4.99 a month or $49 a year) |
|---|---|
| 30 Ask Monelle questions a month | 100 Ask Monelle questions a month |
| Unlimited goals, goal plans, Sunday check-in, streaks | Documents, and asking Monelle about them |
| Plan ahead and What if | Live bank connection (coming soon) |
| Trusted helpers | Monelle on WhatsApp (coming soon) |
| Bank file import, support record, shared costs, PDFs, Learn, credit check, all safety features | |

- Ask Monelle limits are **per calendar month**, counting only questions she sends (not Confirm/Cancel taps). Show "27 of 30 free questions left this month" under the Ask Monelle input.
- Payment isn't built yet: show the prices and keep Plus codes working. Store payments come with the app-store build.
- Keep the existing rule: when Plus ends she keeps seeing, downloading and deleting what she made.
