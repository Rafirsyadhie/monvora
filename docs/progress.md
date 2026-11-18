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

## Phase 3: Planning features — complete and deployed (2026-11-16)

Built on `main`, one commit per slice, each pushed to GitHub after tests, browser checks, a
security and data-integrity review and a secret scan. Production deploys were paused while the
phase was built (`b43eae9`), approved by the owner, and resumed in `746d3e8`, which deployed
Phase 3 to production about two minutes after the database migration.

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

**Release (2026-11-16).** `0003` is not additive (it removes the manual-rate column), so the
database and the code went out together, in this order:

1. **Backup** of every `app` table, the migration history and the schema catalogue, outside the
   repo, with row counts and checksums.
2. **Restore test:** the backup restored row for row into a local Postgres built from 0000–0002,
   which also proved production was built from those exact files; then 0003–0007 rehearsed on the
   restored copy (44/44 checks).
3. **Dry run on production** in a rolled-back transaction (34 checks, held for about 2 s), and
   proof afterwards that nothing changed.
4. **Migration** with `npm run db:migrate` through the session pooler, then verification: every
   pre-existing row identical to the backup, RLS and owner policies on all new tables (the rate
   cache is server-only), no `anon` access, and isolation tested with the real account in a
   rolled-back transaction (23/23).
5. **Deploy:** `746d3e8` pushed 28 s after the migration; Phase 3 was live about 2 minutes later.

**Production checks after the deploy (59/59):** the 14 Phase 1 checks and 13 Phase 2 checks, plus
32 for Phase 3: the new endpoints are live in `sin1` and refuse missing or forged tokens; the daily
job refuses callers without `CRON_SECRET` (so the secret is configured); the new pages are served
with the CSP and send signed-out visitors to sign in, on desktop and mobile; no CSP violations or
console errors. The database verification was repeated after the deploy.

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

## Phase 4: Analytics, reports and data — complete and deployed (2026-11-16)

Built on `main`, one commit per slice, each pushed after its tests, a full regression run,
browser checks and a secret scan. Production deploys were paused while the phase was built
(`d311835`), approved by the owner, and resumed in `30c0630`, which deployed Phase 4 about two
and a half minutes after the database migration.

Decisions approved for this phase: deterministic, rule-based insights only (no AI); general CSV
column mapping with reusable profiles per bank; printable reports saved as PDF through the
browser; show/hide and reorder widgets (no free drag-and-drop); exports as transactions CSV and a
complete, versioned JSON backup.

| Slice                    | Commit    | What it adds                                                                                                                                                                                                      |
| ------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Deployment freeze     | `d311835` | `git.deploymentEnabled.main: false` in `vercel.json`, documented in deployment.md.                                                                                                                                |
| 1. Analytics             | `252e068` | 6/12/24 months of income vs spending and cash flow (charts with keyboard readout, or a table), month-over-month with category changes, top categories, performance over complete months. Shared chart components. |
| 2. Calendar              | `ae7fef0` | Month grid of transactions, recurring dates (scheduled, waiting, failed), debt due dates and goal deadlines, with icons and words per kind; a day panel; the next 30 days.                                        |
| 3. Reports               | `271959a` | Monthly and yearly statements: summary against the previous period, categories, months of the year, account balances, net worth, budgets, goals, debts, largest expenses. A4 print layout, PDF via the browser.   |
| 4. CSV import and export | `849a1b1` | Mapping (guessed from headers and values), profiles per bank, server-checked preview with duplicates and an error report, all-or-nothing import, undo; transactions CSV and the full JSON export.                 |
| 5. Insights              | `ace8853` | Seven fixed rules (`INSIGHT_RULES`) with every figure, the basis and a link behind each finding; an Insights page and the top three on the Overview. (`b115e63` fixed a test type.)                               |
| 6. Customizable overview | `1efc45b` | Show, hide and reorder the Overview's eight sections with buttons; saved per user; reset to default; two columns on wide screens, the exact order on phones.                                                      |
| Review                   | `21d23e8` | A test that every API route, Phase 4 included, refuses a missing or forged token.                                                                                                                                 |

**Migrations.** `0008_imports` (`import_profiles`, `import_batches`, and `transactions.import_batch_id`
with a composite (batch, owner) foreign key and a partial index) and `0009_dashboard_layout`
(`user_preferences.dashboard`). Both are additive, with owner RLS on the new tables and explicit
grants; every API test runs all migrations from scratch.

**Release (2026-11-16).** Same order as Phase 3: a backup of all 18 `app` tables, the migration
history and the schema catalogue (outside the repo, with checksums); a restore test into a local
Postgres built from 0000–0007, which also proved production matched those files, plus a
rehearsal of 0008–0009 on the restored copy (81/81); a dry run on production in a rolled-back
transaction (32/32, about 1 s); `npm run db:migrate`, then verification (every pre-existing row
identical to the backup, owner policies on the new tables, isolation tested with the real account
in a rolled-back transaction: 27/27), repeated after the deploy; then `30c0630` pushed 4 s after
the migration. Being additive, the migrations didn't affect the Phase 3 code still serving in
between.

**Production checks after the deploy (94/94):** the 14 Phase 1, 13 Phase 2 and 32 Phase 3 checks,
plus 35 for Phase 4: analytics, calendar, reports, insights, imports, profiles, both exports and
`PATCH /me` live in `sin1` and refusing missing or forged tokens; imports accepting large bodies;
the new pages served with the CSP and sending signed-out visitors to sign in on desktop and
mobile; the live bundle is Phase 4; no CSP violations or console errors.

**Security and data integrity.** Every new endpoint sits behind the token check (tested route by
route) and filters by the signed-in user under RLS; each feature has a test that another user sees
nothing. Imports re-validate everything on the server and write in one transaction (a forced
database failure mid-import leaves nothing behind); duplicate and double-submit protection;
request bodies stay at 100 KB except imports (3 MB, at most 2,000 rows and 60 columns). Exports
are no-store attachments, CSV text is formula-safe, and the JSON export contains no user ids,
credentials or tokens (tested). Money stays exact: decimal strings everywhere, the browser never
does money arithmetic (a float sum in the reports page was caught and moved to the API), and
charts use numbers only for pixel positions.

**Tests at the end of the phase.**

| Suite                                                         | Tests                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| `packages/shared` (+ CSV, import parsing, dashboard layout)   | 48                                                     |
| `packages/finance` (+ analytics, insight rules)               | 58                                                     |
| `apps/api` on PGlite (endpoints, RLS, schema, access)         | 209                                                    |
| `apps/web` (+ chart scales, mapping guesses, insight wording) | 96                                                     |
| Playwright (`e2e/`)                                           | 81, desktop and mobile, light and dark, 63 screenshots |

## Phase 5: Launch readiness — complete and deployed (2026-11-17)

Built on `main`, one commit per slice, each pushed after its tests, a full regression run,
browser checks and a secret scan. Production deploys were paused while the phase was built
(`7374fad`), approved by the owner, and resumed in `9dbc9f2`, which deployed Phase 5 about two
minutes after the database migration. The one migration, `0010_rate_limits`, is additive.

| Slice                | Commit    | What it adds                                                                                                                                                                                                                                                                                    |
| -------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Deployment freeze | `7374fad` | `git.deploymentEnabled.main: false` in `vercel.json`, documented in deployment.md.                                                                                                                                                                                                              |
| 1. Landing page      | `1ec1e0e` | A public page at `/`: what Monvora keeps track of (the app's own Money, Plan and Insight groups), the rules behind its numbers, how records stay private and exportable. Product views drawn with the app's components and labelled "Example figures"; a unit test keeps the figures adding up. |
| 2. Demo mode         | `4acadc8` | "Try the demo": an anonymous session filled with about six months of example data through the app's own services in one transaction; a banner with "Create your account" and "Leave demo" (both delete the demo at once); daily deletion after 24 hours; at most 200 demos at a time.           |
| 3. Accessibility     | `9e13781` | axe (WCAG 2.2 A and AA) on every page in both themes, on desktop and a phone, plus the dialogs; rows that open as a whole became stretched links (Label in Name); page titles; a skip link; a 320 px reflow test.                                                                               |
| 4. Performance       | `ee2c2ef` | Code loads with its route; the auth client is `@supabase/auth-js`; zod is out of the first download; React Aria keeps en-US strings only; route loaders start the profile and Overview requests early; the transaction form loads on demand. `npm run perf` and `npm run perf:api`.             |
| 5. Security          | `53b9df2` | Dependency audit, CSP and header check on the Vercel build, a per-network demo limit kept in Postgres (`0010_rate_limits`), a per-user request ceiling, an access-control audit (`npm run db:audit`, also run by the tests), a secret scan of the whole history.                                |

**Load times** (`npm run perf`: the production build, gzip, Lighthouse's mobile profile of
150 ms round trips, 1.6 Mbps and a CPU 4× slower, against the e2e API with the demo's data;
medians of five runs; lab numbers, not field data):

| Page         | Before                        | After                         |
| ------------ | ----------------------------- | ----------------------------- |
| Landing      | first paint 2.78 s, JS 352 KB | first paint 1.83 s, JS 176 KB |
| Sign in      | ready 2.76 s, JS 352 KB       | ready 2.43 s, JS 209 KB       |
| Overview     | ready 4.44 s, JS 375 KB       | ready 3.58 s, JS 309 KB       |
| Transactions | ready 4.55 s, JS 365 KB       | ready 3.72 s, JS 300 KB       |

**API speed** (`npm run perf:api`, demo data on PGlite, so a ranking rather than production
latency): insights about 80 ms, overview and reports about 45 ms, the JSON export 42 ms for 440 KB,
everything else about 15 ms. Production from Jakarta: about 0.1 s per request when warm and 0.9 s
for the first request after the function has been idle (Vercel cold start).

**Security pass.**

- `npm audit`: no known vulnerabilities in runtime dependencies. Twelve moderate findings in
  development tools trace to two advisories: the esbuild bundled by drizzle-kit (its dev server,
  which drizzle-kit never starts) and minimatch in ESLint (patterns come from our own config).
  The fixed versions are days old; upgrade after 2026-11-30.
- The Vercel build served with its real headers: CSP, HSTS and `X-Frame-Options` on every page,
  no CSP violations or console errors on desktop and phone, and the auth client sends the
  publishable key exactly as supabase-js did.
- Demo abuse: one demo per anonymous session, at most 200 at a time, 5 new ones per network an
  hour (counted in Postgres under an HMAC of the network, never the address), on top of Supabase's
  own limit on anonymous sign-ins. Every signed-in user also has a ceiling of 600 requests a minute
  per server instance.
- Access control: the tests now run an audit (RLS on every table, an owner-only policy on every
  user table, no policies on server-only tables, read-only reference data, nothing for `anon`, no
  `SECURITY DEFINER` functions) against a database built from the migrations, and it fails on a
  table without an owner policy. `npm run db:audit -w @monvora/api` runs the same checks plus
  Supabase's (Data API schemas, `public` tables, public buckets) read-only; against production at
  the release, all passed (see below).
- Git history: all 42 commits scanned for keys, tokens, JWTs, database URLs with passwords,
  private keys and `.env` files. Nothing found; the only match is the placeholder in
  `apps/api/.env.example`.

**Release (2026-11-17).** Same order as Phase 4: a backup of all 20 `app` tables, the migration
history and the schema catalogue (outside the repo, with checksums); a restore test into a local
Postgres built from 0000–0009, which also proved production matched those files, plus a
rehearsal of 0010 with the access audit (96/96); a dry run on production in a rolled-back
transaction, including a counter written by the server and a read refused for a signed-in user
(31/31); `npm run db:migrate`, then verification (every backed-up row unchanged, `rate_limits`
server-only, the full access audit on Supabase: 35/35), repeated after the deploy; then `9dbc9f2`
pushed 15 s after the migration. The owner turned on anonymous sign-ins in Supabase first.

**Production checks after the deploy (117/117):** the 14 Phase 1, 13 Phase 2, 32 Phase 3 and 35
Phase 4 checks, plus 23 for Phase 5: the landing page with its CSP, headers and title on desktop
and phone in under 200 KB of JavaScript; the demo endpoints refusing missing and forged tokens;
no database or realtime client in the first download; one real demo round trip (5.5 s from the
click to the app with example data, insights found, Leave demo back to the landing page) that left
no auth user, profile or record behind. The first run found that a signed-out visit to the app
made one `/api/me` request (refused with 401) from the new route loaders; `ce3e9d3` checks for a
stored session first, with a browser test, and every check was rerun on that build.

**Tests at the end of the phase.**

| Suite                                                        | Tests                                 |
| ------------------------------------------------------------ | ------------------------------------- |
| `packages/shared`                                            | 48                                    |
| `packages/finance`                                           | 58                                    |
| `apps/api` on PGlite (+ demo, rate limits, access audit)     | 228                                   |
| `apps/web` (+ landing figures)                               | 100                                   |
| Playwright (`e2e/`) (+ landing, demo, axe, keyboard, reflow) | 96, desktop and phone, light and dark |

## Overview redesign — complete and deployed (2026-11-17)

Requested after the Phase 5 release (option A of three proposals). Built on the branch
`feat/overview-statement` and reviewed by the owner on its Vercel preview, then merged into
`main` (fast-forward to `1a84447`) and live about two minutes later; no database migration.
Production checks afterwards: Phases 1–4 (14 + 13 + 32 + 35) all passed, and in a real demo
session the four key figures (each a link, with an amount due), the pace chart's headline and
keyboard readout, one-line insights, the phone layout in dark mode and the console were all
clean.

- **Key figures** across the top: left over (or overspent) with money in and out, spent against
  the same point of the previous period, net worth with a sparkline of the last year's month ends
  and the change since last month's end, and the total due in the next 7 days (recurring
  expenses and minimum debt payments; a payment without an amount is counted, never shown as
  Rp 0). Each figure opens its details.
- **Spending pace:** spending added up day by day for the period so far against the period
  before, with the headline in words, a crosshair readout on hover and the arrow keys, and the
  previous period dashed in a neutral validated against the spending color (light and dark).
- **Insights** on one line each; the working stays on the Insights page.
- The API adds `pace`, `dueSoon` and `netWorth.trend` to `GET /overview` (decimal maths on the
  server, transfers excluded). The `cash_flow` section id is kept for the key figures, so saved
  layouts and exports stay valid; the new `pace` section joins saved layouts after the others.
- The demo's credit card has a minimum payment, so its due date shows an amount.

## Design elevation — released (2026-11-18)

Requested on 2026-11-18: a full visual and interaction pass over the existing product, with
no change to business logic, APIs, the database or calculations. Built on the branch
`feat/design-elevation`, reviewed on the Vercel preview and merged to `main` (deployed) on
2026-11-18 at the owner's request.

**Audit.** The "Ledger Ink" base was sound (tokens, validated chart colours, tabular figures,
axe-clean pages, honest labels) and was kept. What it lacked: every page had the same rhythm
(small title, a three-figure strip, rule-line lists), so Goals, Accounts and Budgets looked
interchangeable; one typeface for everything; no motion besides dialogs; a navigation with no
identity; and phones reached the menu only from a corner of the top bar.

- **Type.** Hanken Grotesk only (a serif display face was tried and dropped at the owner's
  request): titles, section headings and headline figures use a `display` utility (semibold,
  tight, tabular). A small uppercase eyebrow names each page's section. Large figures size to
  their space so long amounts never clip.
- **Navigation.** A deep petrol rail with an accent bar on the active page, the new mark (an M
  whose right stroke climbs); the sign-in side panel uses the same
  rail. Phones get a bottom bar: Overview, Transactions, a new-transaction button, Budgets and
  Menu (the drawer now slides in). Toasts sit above the bar.
- **Motion,** only for arrival and data: the page header and body rise in once, budget and
  category bars fill to their value, progress rings sweep, chart lines draw and columns grow
  from the baseline, phone forms rise as sheets. Nothing loops; reduced motion turns it off.
- **Overview as a dashboard.** Every section is a card (`Panel`). Key figures: what's left over
  on its own card, with two bars for money in against money out; spent, net worth and what's
  due share a second card, each with a change badge or count by its label and one line of
  context at its foot (the dates spending is compared with, e.g. "1 – 18 Oct"; net worth's
  change since the trend began; the next payment). Trend lines and a date leaf there were tried
  and dropped at the owner's request. Wide screens: the key
  figures across the top, then analysis (pace, insights, spending, recent) in the wide column and
  status (budgets, coming up, goals, accounts with kind icons) in the narrow one; saved order and
  hidden sections still apply, and phones follow the order exactly.
- **Default order by importance:** key figures, budgets, coming up, spending pace, where the
  money went, insights, recent transactions, goals, accounts. Layouts nobody customized are
  stored as null and follow it; customized layouts keep their own order.
- **Modules.** Overview key figures on a raised panel; spending bars in the spending colour
  used by the pace chart. Accounts: kind icons, net as the lead figure, each account's share of
  the total. Transactions: an in/out/transfer glyph per row (the calendar's vocabulary) and
  day headers that stay in view while scrolling. Goals and debts: progress rings, with a hero
  ring on a goal's page. Recurring and Coming up: calendar-leaf dates, tinted when 3 days away
  or fewer. Budgets: a bar for this month's budgets used against the month gone. Insights: a
  tone rail on each card, counts by tone and an animated disclosure. Import:
  a drop zone (drag a CSV or choose it) and a connected stepper.
- **Demo sign-in** gives up with a clear message (connection, VPN or filter) instead of
  spinning forever when a request stalls: 15 s for sign-in, 45 s for the example data.
- **Tests.** Axe checks now run after entrance animations finish (bounded at 2 s); two
  assertions find figures by label instead of position; chart hovers centre the chart first.
  `e2e/design-tour.spec.ts` (run with `TOUR=1`) captures every page desktop-light and
  phone-dark, plus a worst-case run on a 320 px phone (long names, a balance of tens of
  billions) that asserts no sideways scroll.

## Later phases

None planned yet; see the follow-ups below.

## Known limitations (Phase 5)

- **The demo is shared capacity:** 200 at a time. The daily job deletes demos older than 24 hours,
  so one that isn't left can last up to about two days. There is no CAPTCHA on anonymous sign-ins
  yet (Supabase supports Turnstile; it needs a widget on the page). Demo data is in rupiah only.
- **The per-user request ceiling is per server instance**; limits that must hold everywhere (the
  demo) are in Postgres. Vercel's firewall rules aren't configured.
- **No privacy policy or terms page yet.** Their content is for the owner to decide; worth adding
  before promoting the site.
- **Accessibility is checked by axe and keyboard tests**, which find about a third of real-world
  issues; no screen reader session has been recorded. One axe rule (experimental Label in Name)
  is excused for calendar day cells, with the reason in the test.
- **Performance figures are lab measurements** on a throttled connection with a local API;
  production adds a cold start after idle time.

## Known limitations (Phase 4)

- **Read-time computation.** Analytics, reports, insights and the calendar recompute from the
  ledger on every request; fine at personal scale, worth caching for very large ledgers.
- **CSV import** handles one account per file, income and expenses only (no transfers), up to
  2,000 rows; a file whose amounts are in another currency than the account is refused row by
  row. Duplicates are detected by date, type and amount (and description within the file), so two
  genuine identical payments on one day need ticking.
- **The JSON export can't be imported yet**; it is versioned and validated so a future importer
  can rely on it.
- **Insight thresholds are fixed** (documented in `INSIGHT_RULES`); they aren't adjustable per user.
- **Reports** cover one month or one calendar year (no custom ranges); PDF comes from the browser's
  print dialog, so margins follow its settings.

## Known limitations (Phase 3)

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

- **Signed-in check on the live site** after the Phase 5 deploy (the demo was checked
  automatically; signing in with the owner's account can't be), done by the owner.
- Upgrade ESLint and typescript-eslint once their fixed releases are two weeks old (after
  2026-11-30).
- Add a privacy policy and terms page (content from the owner).
- **Signed-in check on the live site** for the Phase 4 pages (analytics, insights, calendar,
  reports, import & export, customizing the overview), done by the owner.

- **Signed-in check on the live site** for the Phase 3 pages (net worth, goals, debts, recurring),
  done by the owner: automated production checks can't sign in.
- Watch the first scheduled run of the daily job (17:00 UTC) in the Vercel logs.
- Some networks block the Postgres protocol entirely (TCP connects, no reply). Run migrations from
  a network that allows it.
- Add the Vercel preview URL pattern to Supabase Redirect URLs when preview deployments are used for review.
- Measure `/api/me` and `/api/overview` durations in production (Vercel logs) after the Phase 2 deploy.
