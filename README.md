# Monelle

A calm money app for women managing household money on their own after a separation, a divorce, the loss of a partner or another big change. A simple dashboard, a monthly plan, goals, child support and shared costs, and an AI companion, Ask Monelle. Live at monelle.app.

## Where things are

- `CLAUDE.md`: the rules for building Monelle (money logic, safety and privacy, voice and design). Start here.
- `docs/SPEC.md`: what each screen does, and Ask Monelle's system prompt.
- `docs/DEPLOY.md`: putting Monelle online, the settings it needs, and what to do before inviting real users.
- `docs/design/`: the design reference and mockups.
- `src/lib/finance.ts`: every money figure comes from here, nowhere else.
- `src/lib/mona/`: Ask Monelle (prompt, tools, confirmation cards, limits).
- `supabase/migrations/`: the database, with privacy rules on every table.

Built with TanStack Start (React), Tailwind CSS, Supabase and the Anthropic API.

## Run it on your computer

1. Install Node.js 22.
2. Copy `.env.example` to `.env.local` and fill it in (each line says where the value comes from). Never commit `.env.local`.
3. `npm install`
4. `npm run dev`, then open http://localhost:3000. "See an example first" shows a sample household without an account.

## Checks

| Command | What it checks | When |
|---|---|---|
| `npm run typecheck` | TypeScript types | before every commit |
| `npm run lint` | code style and common mistakes | before every commit |
| `npm test` | unit tests, including the money numbers for the example household | before every commit |
| `npm run test:e2e` | browser tests on phone and desktop sizes, including the accessibility check (`e2e/a11y.spec.ts`) | before a release |
| `npm run test:rls` | one person can never see another's data | after any database change |
| `npm run eval:mona` | Ask Monelle's saved test questions against the real model (a few cents a run) | after changing her prompt, tools or model |

GitHub runs the type check, lint, unit tests, a production build and a security check of the packages on every push (`.github/workflows/ci.yml`).

The browser, data-isolation and Ask Monelle checks still use the live Supabase project. A separate test project is on the to-do list in `docs/DEPLOY.md`.

## Database changes

Add a new file in `supabase/migrations/`, then `npm run db:push` and `npm run db:types`. Every new table needs the privacy rules listed in `CLAUDE.md`.
