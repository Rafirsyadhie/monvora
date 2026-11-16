# Monvora

**Clarity for every financial decision.** A personal finance platform for young professionals:
accounts, transactions, budgets, goals, debts, net worth and reports in one workspace.
Default currency IDR; English UI.

> Status: Phase 2 (core money features) complete on `main`, awaiting review. Production at
> <https://monvora-web.vercel.app> still runs Phase 1 until Phase 2 is approved and deployed.
> See [docs/progress.md](docs/progress.md).

## What works today

- **Onboarding and settings:** profile, base currency (IDR by default), number format, time zone,
  week start, light/dark theme.
- **Accounts:** cash, bank, savings, e-wallets, cards, paylater and loans, with balances computed
  from transactions, net worth, archive and restore.
- **Categories:** income and expense categories one level deep; archiving keeps history intact.
- **Transactions:** income, expenses and transfers between your accounts (never counted as income
  or spending); filters, search, sorting, duplicate, delete with undo.
- **Budgets:** weekly, monthly, yearly or one-off limits over categories, with a pace marker,
  near-limit and over-limit alerts, period history and versioned limits.
- **Overview:** money in, money out and left over for any period, a comparison with the period
  before, where the money went, budget alerts, net worth and recent transactions.

## Stack

| Layer | Choice                                                              |
| ----- | ------------------------------------------------------------------- |
| Web   | React 19, TypeScript, Vite, Tailwind CSS v4, React Aria Components  |
| API   | Node.js, Express 5 on Vercel Functions                              |
| Data  | Supabase Postgres (Free plan), Drizzle ORM, row-level security      |
| Auth  | Supabase Auth: email + password, anonymous "Try the demo" sessions  |
| Tests | Vitest; API tests on PGlite (real Postgres, in-process); Playwright |

## Repository

```text
apps/web          React app (landing + workspace)
apps/api          Express API, Drizzle schema and migrations
packages/shared   API contracts (zod), enums, currencies; used by web and API
packages/finance  Pure financial calculations (balances, totals); no I/O
packages/config   TypeScript presets
e2e/              Playwright browser tests (real web app + API on PGlite, mocked Auth)
docs/             Architecture, API reference, decisions and progress
```

## Getting started

Requires Node 22.22+ (Node 24 recommended).

```sh
npm install
npm test            # all packages
npm run dev:web     # http://localhost:5173 (interface review sheet at /dev/ui)
npm run dev:api     # http://localhost:4000, needs apps/api/.env
```

Configure Supabase first: [docs/supabase-setup.md](docs/supabase-setup.md). Then copy
`apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env.local`,
and fill in the values. Never commit `.env` files. Without the web values, the auth pages explain
what's missing instead of failing.

The API is documented in [docs/api.md](docs/api.md).

### Deployment

One Vercel project serves the web app and the API (`npm run vercel-build`). Setup, environment
variables and checks: [docs/deployment.md](docs/deployment.md).

### Database

```sh
npm run db:generate   # create a migration from schema changes (offline)
npm run db:migrate    # apply migrations (uses DATABASE_MIGRATION_URL)
```

## Scripts

| Command             | What it does                                  |
| ------------------- | --------------------------------------------- |
| `npm test`          | Unit and integration tests in every workspace |
| `npm run e2e`       | Browser tests (Playwright, Microsoft Edge)    |
| `npm run typecheck` | TypeScript across the monorepo                |
| `npm run lint`      | ESLint                                        |
| `npm run format`    | Prettier                                      |
| `npm run build`     | Build shared packages, API and web            |
