# Build plan: prompts to paste into Claude Code

Paste one phase at a time. Check the result in your browser before moving on. Each phase ends with a commit.

## Phase 0: Setup (you, about 30 minutes)
1. Create a free Supabase project at supabase.com. Copy the project URL and anon key. Keep the service-role key secret.
2. Get an Anthropic API key at console.anthropic.com and set a monthly spend limit.
3. Create an empty GitHub repository called `mona`.
4. Put this kit's files in a folder, open that folder in Claude Code, and paste Phase 1.

## Phase 1: Scaffold and finance engine
> Read CLAUDE.md, docs/SPEC.md and open prototype/index.html. Scaffold a TanStack Start app with TypeScript strict, Tailwind v4, the fonts and colour tokens from the prototype, Vitest and Playwright. Then build src/lib/finance.ts as pure functions implementing every rule in CLAUDE.md "Financial model", including the afford check and the emergency-fund timeline. Write Vitest tests using the Sarah acceptance numbers plus edge cases (negative allowance, zero savings, variable overspend spilling into flexible, joint items excluded). Do not build pages yet. Show me the test results.

## Phase 2: Database and sign-in
> Apply supabase/migrations/0001_init.sql to my Supabase project (I'll give you the keys in .env.local). Generate TypeScript types. Add email/password sign-in plus Google, with a profile row created on sign-up. Write a test proving user A cannot read user B's rows in every table. Add the quick-exit button and a sign-out that clears all cached data.

## Phase 3: Onboarding and core pages
> Build the landing page, /onboarding (9 steps exactly as in the spec, with the live flexible-money preview and the clear emergency-fund wording), then /home, /budget, /goals, /money and /afford, matching the prototype's layout and copy. Use TanStack Query with optimistic updates. Every money figure must come from finance.ts. Add the "Add spending" sheet on every page listed in CLAUDE.md. Mobile first: check every page at 390px wide.

## Phase 4: Bank inbox
> Build /bank with CSV import (auto-detect date, description, amount or debit/credit columns; only the current month), the review inbox, suggestions with reasons, Include / Skip / Always skip this vendor, rules (learned and manual), the auto-include toggle, Accept all and undo. Follow the "Bank and imports" rules in CLAUDE.md exactly. Put live connections behind a BankProvider interface with only a CSV implementation for now.

## Phase 5: Ask Monelle
> Build /mona with a streaming chat via a server route that calls the Anthropic API with the system prompt from docs/SPEC.md and the tools in CLAUDE.md. Read tools query the signed-in user's data through finance.ts. Write tools return pending proposals; render confirmation cards; apply changes only on Confirm and tell the model what happened on the next turn. Store threads in chat_threads. Add per-user rate limits and a monthly cost cap. Suggested prompts sit above the input box.

## Phase 6: Demo mode, checklist, learn, profile
> Add demo mode (Sarah, in memory, banner, simulated Monelle tools), /checklist (22 tasks saved per user), /learn (18 lessons), /profile (edit details, export CSV and JSON, delete my data that really deletes). Copy text from the prototype.

## Phase 7: Hardening and launch
> Add two-factor sign-in, notifications that hide amounts, a discreet-name option, error monitoring, a privacy policy and terms page (placeholders for my lawyer to review), PWA install support, and Playwright tests for the main flows. Then deploy to Vercel with environment variables and walk me through it.

## Before inviting real users
- An independent security review of the RLS policies and server routes
- A lawyer reviews the privacy policy, terms and the Learn content
- Apply to a bank-data provider early (approval can take weeks)
