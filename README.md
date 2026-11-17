# Monvora

**Clarity for every financial decision.** A personal finance platform for young professionals:
accounts, transactions, budgets, goals, debts, net worth and reports in one workspace.
Default currency IDR; English UI.

> Status: Phase 4 (analytics, calendar, reports, CSV import and export, insights, a customizable
> overview) is live at <https://monvora-web.vercel.app>. Phase 5 (a landing page with a demo,
> accessibility, performance and security work) is built on `main` and awaiting review before it
> is deployed. See [docs/progress.md](docs/progress.md).

## What works today

- **Landing page and demo:** a public page that shows what Monvora does with the app's own views
  and labelled example figures. "Try the demo" opens a private sandbox with six months of example
  data, no sign-up; it is deleted when you leave or after 24 hours.
- **Onboarding and settings:** profile, base currency (IDR by default), number format, time zone,
  week start, light/dark theme.
- **Accounts:** cash, bank, savings, e-wallets, cards, paylater and loans in 17 currencies, with
  balances computed from transactions, totals in your base currency, archive and restore.
- **Exchange rates:** ECB reference rates fetched automatically (Frankfurter) and cached; each
  transaction keeps the rate it was recorded with. No manual rates, and none are ever guessed.
- **Categories:** income and expense categories one level deep; archiving keeps history intact.
- **Transactions:** income, expenses and transfers between your accounts (never counted as income
  or spending); filters, search, sorting, duplicate, delete with undo.
- **Budgets:** weekly, monthly, yearly or one-off limits over categories, with a pace marker,
  near-limit and over-limit alerts, period history and versioned limits.
- **Recurring transactions:** salaries, bills and transfers that post themselves on schedule, or
  wait for "Confirm first"; pause, resume, end, and a history of every date.
- **Debts:** interest rate, minimum payment and due day for cards and loans; payments split into
  principal and interest; payoff estimate with a what-if payment.
- **Savings goals:** set aside part of what you have for a target, with the monthly amount needed;
  nothing moves between accounts.
- **Net worth:** accounts plus estimated assets (a house, a car, valuables) minus what's owed, a
  12-month history, and estimates always marked as such.
- **Analytics:** income against spending and cash flow over 6, 12 or 24 months, any month
  against the one before, spending by category with changes, top categories and averages.
- **Insights:** what stands out in your records, found by fixed rules (no AI): spending and
  income changes, unusually large expenses, payments that look like subscriptions, months of
  overspending and upcoming shortfalls, each with the figures behind it.
- **Calendar:** a month of transactions, recurring dates, debt due dates and goal deadlines, plus
  what's coming up in the next 30 days.
- **Reports:** monthly and yearly statements laid out for printing or saving as PDF.
- **Import and export:** bank CSV import with column mapping, saved profiles per bank, a preview
  with duplicate detection and all-or-nothing confirmation (and undo); transactions as CSV and
  everything as a versioned JSON backup.
- **Overview:** money in, money out and left over for any period, a comparison with the period
  before, insights, where the money went, budget alerts, what's coming up, goals, net worth and
  recent transactions; sections can be hidden and reordered.
- **Accessible and light:** every page passes automated WCAG 2.2 AA checks (axe) in light and
  dark, on desktop and phones, works with the keyboard alone and reflows at 320 px. The landing
  page downloads about 176 KB of JavaScript (gzipped).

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
packages/finance  Pure financial calculations (balances, FX, schedules, debts, net worth); no I/O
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

| Command                            | What it does                                  |
| ---------------------------------- | --------------------------------------------- |
| `npm test`                         | Unit and integration tests in every workspace |
| `npm run e2e`                      | Browser tests (Playwright, Microsoft Edge)    |
| `npm run typecheck`                | TypeScript across the monorepo                |
| `npm run lint`                     | ESLint                                        |
| `npm run format`                   | Prettier                                      |
| `npm run build`                    | Build shared packages, API and web            |
| `npm run perf`                     | Load times of the production build, throttled |
| `npm run perf:api`                 | Server time of the main API endpoints         |
| `npm run db:audit -w @monvora/api` | Read-only access audit of the database        |
