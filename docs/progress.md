# Progress

## Phase 1: Foundation and walking skeleton — complete (2026-11-16)

Live at <https://monvora-web.vercel.app>.

| Item                                                                                                                                                                                 | Status                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Own git repository, npm workspaces, TypeScript, ESLint, Prettier, Vitest                                                                                                             | Done                                                       |
| `packages/shared`: enums, currencies, decimal-string validation, API envelope                                                                                                        | Done (24 tests)                                            |
| `packages/finance`: decimal helpers, balance rule, period totals                                                                                                                     | Done (11 tests)                                            |
| Drizzle schema: profiles, preferences, accounts, categories, transactions, exchange rates                                                                                            | Done                                                       |
| Migrations: private `app` schema, RLS policies, composite integrity keys, role grants                                                                                                | Done                                                       |
| Express app: env validation, request ids, security headers, CORS, error envelope, JWKS auth                                                                                          | Done                                                       |
| `GET /api/health`, `GET /api/me` (creates profile defaults; anonymous sessions marked demo)                                                                                          | Done                                                       |
| API tests on PGlite: auth rejection cases, idempotent bootstrap, RLS isolation, integrity, SQL vs rule                                                                               | Done (31 tests)                                            |
| Design tokens (light/dark), core components, `/dev/ui` review sheet                                                                                                                  | Done, approved 2026-11-15                                  |
| Commits `76fd91c` (initial), `cb71fde` (auth); pushed to private GitHub repo                                                                                                         | Done                                                       |
| Auth screens: sign in, sign up, check inbox, forgot/reset password, email-link confirm, sign out                                                                                     | Done (verified against mocked Supabase; 31 browser checks) |
| Auth logic tests: open-redirect guard, error mapping, link parsing, form rules                                                                                                       | Done (39 tests)                                            |
| Protected routes, session-aware routing, signed-in landing calling `/api/me`                                                                                                         | Done                                                       |
| Supabase project (Singapore) created; migrations applied (6 tables, RLS on all, `app` not exposed by the Data API)                                                                   | Done 2026-11-16                                            |
| Live checks: API verifies tokens against the project JWKS; RLS role switch works through the transaction pooler with no leakage between requests; web app reaches real Supabase Auth | Done 2026-11-16                                            |
| Gmail SMTP, email templates, redirect URLs ([guide](supabase-setup.md))                                                                                                              | Done by owner                                              |
| Real sign-up → email → confirm → /app round trip on the live project (profile created under RLS)                                                                                     | Done 2026-11-16                                            |
| Vercel build: one project, API bundled into a single function (sin1), security headers; verified locally under production headers (14 checks, 0 CSP violations)                      | Done 2026-11-16                                            |
| First Vercel deployment: function in sin1 (`X-Vercel-Id: sin1::sin1`), 14/14 production checks, 0 CSP violations                                                                     | Done 2026-11-16                                            |
| Production round trip: sign in on the live site → `/app` → profile from the API and database                                                                                         | Done 2026-11-16                                            |

## Phase 2: Core money features — complete and deployed (2026-11-16)

Built on `main`, one commit per slice, each pushed to GitHub after tests, browser checks and a
secret scan. Vercel Git deployments were paused while the phase was built (`b2bdb82`), approved
by the owner, and resumed in `f0d1de8`, which deployed Phase 2 to production in about 90 seconds.

**Production checks after the deploy (27/27):** the 14 Phase 1 checks (security headers, CSP,
real Supabase Auth, routing, caching, no console errors) plus 13 for Phase 2: the function runs in
`sin1`; `/api/transactions`, `/api/budgets`, `/api/overview`, `/api/accounts` and
`/api/categories` are live and refuse requests without a valid token; the new pages are served
with the CSP and send signed-out visitors to sign in; no CSP violations. The owner then signed in
on the live site, completed onboarding, and the Overview loaded from the production API and
database.

| Slice                  | Commit    | What it adds                                                                                                                                 |
| ---------------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| App shell + onboarding | `19edbb7` | Grouped sidebar and mobile drawer, onboarding wizard (profile, preferences, first account, default categories), settings.                    |
| Accounts               | `ef3fd5a` | Accounts with computed balances, assets/liabilities/net, money owed shown as "owed", archive with undo, delete only when unused.             |
| Categories             | `3ba27ed` | Income/expense categories one level deep, rename/move, archive with subcategories, move transactions, delete only when unused.               |
| Transactions           | `901a03e` | Income, expenses, transfers; filters in the URL, search, four sort orders, keyset pages, statement totals, day nets, duplicate, undo delete. |
| Budgets                | `1cff19f` | Weekly/monthly/yearly/one-off budgets over categories, versioned limits, pace tick, statuses and alerts, period browsing, history.           |
| Overview               | `a275f45` | Statement with comparison, spending by category, budget alerts and pace, net worth, recent transactions, first-run guidance, periods.        |

**Migrations.** `0002_budgets` (additive: `budget_period` enum, `budgets`, `budget_categories`,
`budget_limits`, owner RLS policies, composite foreign keys, grants). Applied to Supabase through
the session pooler on 2026-11-16 and checked there (12/12, in a rolled-back transaction): RLS on
all 9 `app` tables, owner policies, `authenticated` grants, no `anon` access, another user can't
read, change, delete or plant budget rows. Slices 1–4 needed no schema change.

**Tests at the end of the phase.**

| Suite                                          | Tests                                                  |
| ---------------------------------------------- | ------------------------------------------------------ |
| `packages/shared`                              | 36                                                     |
| `packages/finance` (balances, totals, budgets) | 22                                                     |
| `apps/api` on PGlite (endpoints, RLS, schema)  | 103                                                    |
| `apps/web` (parsing, formatting, filters)      | 83                                                     |
| Playwright (`e2e/`)                            | 38, desktop and mobile, light and dark, 22 screenshots |

The browser suite now lives in the repo (`npm run e2e`): the real web app and the real API
code run against an in-process Postgres (PGlite) with a mocked Supabase Auth that signs real
ES256 tokens. Financial checks compare the API with `@monvora/finance` reference functions:
balances, income/expense totals with transfers excluded, budget limits, spending, pace and status.

## Phase 3: Planning features — built, awaiting review (2026-11-16)

Built on `main`, one commit per slice, each pushed to GitHub after tests, browser checks, a
security and data-integrity review and a secret scan. **Not deployed:** automatic production
deploys were paused first (`b43eae9`), so production still runs Phase 2.

Business rules approved for this phase: automatic exchange rates only; the base currency stays
locked once accounts exist; recurring transactions post automatically unless "Confirm first" is
on; savings goals are earmarks; manually estimated assets count toward net worth.

| Slice                     | Commit    | What it adds                                                                                                                                                                                                 |
| ------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0. Deployment freeze      | `b43eae9` | `git.deploymentEnabled.main: false` in `vercel.json`, documented in deployment.md.                                                                                                                           |
| 1. Multi-currency         | `15334d3` | Accounts in 17 currencies, ECB rates via Frankfurter with a database cache, a rate snapshot kept on each transaction, cross-currency transfers, converted totals, manual rates removed, failures flagged.    |
| 2. Recurring transactions | `9a350e1` | Daily/weekly/monthly/yearly rules, automatic or "Confirm first", idempotent occurrences, execution history, pause/resume/end, failures with reasons, daily cron plus catch-up on load, Overview "Coming up". |
| 3. Debts                  | `fd2188e` | Terms on cards, paylater and loans; payments split into principal (transfer) and interest/fees (expenses); progress, next due date, payoff estimate with a what-if payment.                                  |
| 4. Savings goals          | `068f397` | Goals as earmarks: target, date, monthly amount needed, set aside / take out / undo, reached state, over-allocation warning; balances never change.                                                          |
| 5. Net worth              | `7949fe8` | Estimated assets (property, vehicles, valuables) with value history; net worth page with breakdown, 12-month history chart and table, changes; Overview net worth includes estimates.                        |

**Migrations.** `0003_exchange_rates_automatic` (rate cache and day map; removes manual rates),
`0004_recurring`, `0005_debts`, `0006_goals`, `0007_manual_assets`. Each new table has owner RLS
policies, `authenticated` grants and composite (row, owner) foreign keys; the schema test checks
that every `app` table has RLS. All migrations run from scratch in every API test (PGlite).
**They are not applied to Supabase yet:** `0003` removes columns the live Phase 2 code still
uses, so applying it before the deploy would break production. Apply them in the same window as
the Phase 3 deploy, then run the rolled-back RLS check on the new tables.

**Tests at the end of the phase.**

| Suite                                                         | Tests                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| `packages/shared`                                             | 36                                                     |
| `packages/finance` (+ fx, recurrence, debt, goals, net worth) | 45                                                     |
| `apps/api` on PGlite (endpoints, RLS, schema)                 | 152                                                    |
| `apps/web` (parsing, formatting, filters, chart ticks)        | 88                                                     |
| Playwright (`e2e/`)                                           | 59, desktop and mobile, light and dark, 46 screenshots |

Exchange rates in tests come from a fake ECB source with round numbers (1 USD = Rp 16,000) that,
like the ECB, publishes on weekdays only and can be switched off to test failures.

## Later phases

- **Phase 4:** analytics, insights, reports, calendar, CSV import/export, dashboard widgets.
- **Phase 5:** landing page, demo mode, accessibility/performance/security passes, production
  deploy.

## Known limitations (Phase 3)

- **Not live yet.** Production runs Phase 2; migrations `0003`–`0007` and `CRON_SECRET` are
  applied and set with the Phase 3 deploy.
- **ECB currencies only.** Conversions use ECB reference rates (published on working days around
  16:00 CET). Until today's publication, today uses the previous one; the date is always shown.
- **Recurring timing.** Vercel Hobby runs the daily job once, within the scheduled hour, best
  effort. Opening the app catches up, so nothing is missed, but a date may post a few hours late.
- **Net worth history is computed on each request** (13 month ends over the whole ledger). Fine at
  personal scale; cache it if ledgers grow large.
- **Double counting is checked by name** between accounts and estimated assets; differently named
  duplicates can't be detected.
- **Estimated values are typed in**; there are no property or vehicle price feeds. Deleting an
  asset removes it from past months (archiving keeps them).
- **Payoff estimates** assume today's interest rate and a constant monthly payment.

## Known limitations (Phase 2)

- ~~One currency~~: resolved in Phase 3.
- **Live UI on real Supabase isn't automated.** There are no test credentials or inbox, so the
  browser suite uses PGlite and mocked Auth. The real database is checked by migrations and the
  RLS script above, and Phase 1's live round trip (sign-up → confirm → `/app`) still applies.
- **Budget history.** Limits are versioned, but spending is always recomputed from the ledger with
  the budget's current categories: editing old transactions or a budget's categories changes past
  spending figures (by design; the ledger is the source of truth).
- **Weekly budgets** keep the weekday they started on, even if the week-start preference changes.
- **Repeat period** of a budget can't change after creation (create a new budget instead).
- The budget list and Overview compute each budget with its own query; fine at personal scale.

## Known follow-ups

- **Phase 3 deploy (after review):** apply migrations `0003`–`0007` through the session pooler
  (port 5432 timed out from this machine during Phase 3; 6543 works but is the transaction
  pooler), set `CRON_SECRET` in Vercel, resume Git deployments, then run the RLS check on
  `exchange_rate_days`, `recurring_rules`, `recurring_occurrences`, `debt_terms`, `debt_payments`,
  `savings_goals`, `savings_contributions`, `manual_assets` and `asset_valuations`.

- Add the Vercel preview URL pattern to Supabase Redirect URLs when preview deployments are used for review.
- Measure `/api/me` and `/api/overview` durations in production (Vercel logs) after the Phase 2 deploy.
- Dev-tool audit warnings (drizzle-kit's bundled esbuild, minimatch in ESLint) are not in runtime
  dependencies; revisit when upstream releases fixes.
- Bundle size: the main entry is 332 KB (101 KB gzipped) and the shared vendor chunk (React Aria,
  Supabase client) is about 800 KB raw, above Vite's 500 KB warning. Split vendor chunks in the
  Phase 5 performance pass.
