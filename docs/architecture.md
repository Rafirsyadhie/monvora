# Architecture and decisions

## Request path

```
Browser (React SPA)
  ├─ @supabase/auth-js → Supabase Auth (sign-up, sign-in, sessions, token refresh)
  └─ fetch /api/... + Authorization: Bearer <access token> → Express API (one Vercel Function, same domain, sin1)
        ├─ verify the token locally against the project's JWKS (jose, cached keys)
        ├─ routes → controllers → services → repositories
        └─ Drizzle → Supavisor transaction pooler (:6543, no prepared statements) → Postgres
Vercel Cron (daily) → /api/cron/daily (shared secret)
API → Frankfurter (ECB reference rates), cached in Postgres
```

The browser uses Supabase only for authentication. All data goes through the API.

## Data isolation (three layers)

1. **Explicit ownership.** Every repository function takes the user id and filters on it.
2. **Private schema.** Tables live in the `app` schema, which is not exposed through Supabase's
   Data API, so the public key cannot reach them.
3. **Row-level security.** Every user table has an owner policy. Request queries run inside
   `withUser()` (`apps/api/src/db/rls.ts`), which switches to the `authenticated` role with the
   user's claims, so a missing filter still returns nothing.

Measured on the live project (2026-11-16): a request transaction is about 5 database round trips
(BEGIN, claims, query, COMMIT) versus 1 for a plain query. From a laptop in Indonesia that is
95 ms vs 19 ms; with the API in Vercel's Singapore region next to the database, each round trip is
about 1–2 ms, so the security layer costs roughly 5–10 ms per request. **The API must be deployed
in Vercel's Singapore region (sin1)**; the default US region would add about a second per request.

The schema also enforces integrity with composite foreign keys: a transaction's account and
category must belong to the same user, the transaction currency must match its account, and an
income can only use an income category. Budgets can only cover their owner's expense categories,
and a category in use by a budget can't be deleted. A schema test fails if any table in `app`
lacks row-level security.

## Money

- Stored as `NUMERIC(19,4)`; rates as `NUMERIC(20,10)`.
- Serialized as decimal strings end to end. Arithmetic uses `decimal.js` (`packages/finance`);
  totals are computed with SQL `SUM`. The UI formats strings with `Intl.NumberFormat`, which is
  exact for string input. Floats are used only to position chart pixels.
- Account balances are derived, never stored:
  `opening + income − expenses − transfers out + transfers in`.
- Transfers never count as income or spending.
- Each transaction keeps its original amount and currency plus the exact conversion snapshot
  (rate, source, ECB publication date), resolved when it's saved and never recalculated. Missing
  rates are flagged and excluded from converted totals, never guessed.
- Cross rates go through the euro to 10 decimal places; converted amounts are rounded to 4. Rates
  from Frankfurter are read from the JSON source text, so they never pass through a float.
- Rates are fetched outside database transactions (a slow API never holds a connection), then the
  result is written in a second short transaction.
- **Net worth = accounts + estimated assets − what's owed.** Savings goals are earmarks inside
  the account balances and are never added. Estimated assets (a house, a car) are stored apart
  from accounts, with a value history, and are labelled as estimates wherever they appear.

## Decisions log

| Date       | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-11-15 | Portfolio showcase built to production standards; free tiers (Vercel Hobby, Supabase Free).                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-11-15 | **No Google OAuth.** Email + password only, plus anonymous demo sessions.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-15 | **No custom domain.** Auth emails need a custom SMTP sender that works without one (see below).                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-15 | Public "Try the demo": Supabase anonymous sign-in, seeded sandbox, flagged `is_demo`, auto-deleted.                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-15 | Debts: liability accounts (credit card, paylater, loan) + debt terms. Principal payments are transfers; interest is an expense. No separate `liabilities` table.                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-15 | Exchange rates: ECB reference rates via Frankfurter, plus manual rates. _Superseded on 2026-11-16: automatic rates only._                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-15 | npm workspaces (no Turborepo); TypeScript 6.0 (typescript-eslint does not support 7 yet); postgres.js 3.                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-15 | Design direction “Ledger Ink” approved: statement-style summary, expenses ink with −, income green with +, red only for problems, budget pace tick. Hanken Grotesk is the only typeface.                                                                                                                                                                                                                                                                                                               |
| 2026-11-15 | Auth email via Gmail SMTP with an App Password for development; provider kept swappable in Supabase settings.                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-11-16 | **One Vercel project** instead of two: web + API function at `/api` on the same domain, assembled by `scripts/build-vercel.mjs` in Build Output API format. No production CORS, tighter CSP, previews get their own API, and Vercel never resolves workspace packages. See [deployment.md](deployment.md).                                                                                                                                                                                             |
| 2026-11-16 | Strict CSP with no inline styles or eval: Zod runs jitless in the browser, fonts are never inlined, React Aria's tap rule ships in app.css.                                                                                                                                                                                                                                                                                                                                                            |
| 2026-11-15 | Money inputs are text fields validated as decimal strings; React Aria `NumberField` is not used for money because it parses to floats.                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-11-16 | **Vercel Git deployments paused during Phase 2** (`vercel.json`), so each slice can be pushed to GitHub without reaching production. Phase 2 migrations stay additive so the deployed Phase 1 code keeps working against the shared database.                                                                                                                                                                                                                                                          |
| 2026-11-16 | Browser tests live in `e2e/` (Playwright, Edge): the real web app and API code on PGlite, with a mocked Supabase Auth that signs ES256 tokens. Real Supabase is verified separately by migrations and a rolled-back RLS script.                                                                                                                                                                                                                                                                        |
| 2026-11-16 | Transactions page through **keyset cursors** (date, created_at, id or amount, id), not offsets, so rows never repeat or vanish between pages while data changes. Totals are computed over the whole filter, not the page.                                                                                                                                                                                                                                                                              |
| 2026-11-16 | Transaction edits are a **full replacement** (`PUT`), so changing type (expense ↔ transfer) clears fields that no longer apply. Edits that keep an archived account or category are allowed; switching to one is not.                                                                                                                                                                                                                                                                                  |
| 2026-11-16 | **Versioned budget limits instead of period snapshots.** A limit change takes effect from the current period; earlier periods use the limit in effect on their first day. This replaces the planned cron that saved closed periods: history stays stable without a background job, and spending always comes from the ledger.                                                                                                                                                                          |
| 2026-11-16 | Weekly budgets store the weekday they started on (in `start_date`), so later week-start preference changes don't shift their periods. The repeat period can't change after creation.                                                                                                                                                                                                                                                                                                                   |
| 2026-11-16 | Overview compares a running period with **the same point** in the previous one (1–16 Nov against 1–16 Oct), and finished periods in full. Money differences are computed by the API; the browser has no decimal library and never subtracts amounts.                                                                                                                                                                                                                                                   |
| 2026-11-16 | **Vercel Git deployments paused during Phase 3** (`b43eae9`). Unlike Phase 2, Phase 3 migrations are not all additive: `0003` removes the manual-rate columns and policies the deployed Phase 2 code uses. The database migration and the deploy must happen together, after review.                                                                                                                                                                                                                   |
| 2026-11-16 | **Automatic exchange rates only.** Frankfurter (ECB) is the single source; manual entry and overrides were removed. `exchange_rates` caches EUR-based rates with their publication date and source; `exchange_rate_days` maps each calendar day to the publication that applies (weekends and holidays use the latest earlier one). A past day is fetched once; today is refreshed at most hourly. If no rate can be obtained the value is left unconverted and flagged.                               |
| 2026-11-16 | The base currency stays **locked once an account exists** (unchanged from Phase 2): every stored conversion is relative to it.                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-16 | **Recurring transactions post automatically by default**, with an optional “Confirm first”. Each scheduled date is a row unique per rule and date, so repeated or overlapping runs can never post twice. Each date is posted in its own savepoint, so one failure (an archived account) is recorded with its reason without blocking the rest. A daily Vercel Cron run plus a catch-up when the app opens cover Hobby's once-a-day limit. Dates that pass while a rule is paused are not posted later. |
| 2026-11-16 | Debt terms are keyed by the liability account, with a foreign key that includes the account kind, so terms can't end up on a non-debt account. A payment is one transfer of the total plus expense entries for interest and fees on the debt.                                                                                                                                                                                                                                                          |
| 2026-11-16 | **Savings goals are earmarks.** Setting money aside records a contribution only; balances, totals and net worth never change. Goals show what's set aside against what the accounts hold and warn when it's more.                                                                                                                                                                                                                                                                                      |
| 2026-11-16 | **Manual assets count toward net worth as estimates**: separate tables (`manual_assets`, `asset_valuations`), never mixed with account balances. Net worth history is computed from the ledger at each month end with that date's latest estimate and ECB rate, not stored as snapshots. Archived accounts and sold assets count until the day they were archived, so past months never change; entries dated after today count from today so today's figure matches the account balances.             |
| 2026-11-16 | **Double counting is refused by name**: an estimated asset can't share its name with an active account and vice versa (create, rename and restore). A heuristic, not a guarantee; the asset form also says that accounts already count.                                                                                                                                                                                                                                                                |
| 2026-11-16 | **Vercel Git deployments paused during Phase 4** (`d311835`). Phase 4's migrations (`0008`, `0009`) are additive, so they can be applied before or with the deploy.                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-16 | **Analytics, reports and the calendar compute at read time** from the base-currency amounts stored with each transaction (never re-converted), the ledger and the schedules. Comparisons of a running period cut the previous one to the same day, as on the Overview.                                                                                                                                                                                                                                 |
| 2026-11-16 | **Insights are deterministic rules** (`INSIGHT_RULES` in `packages/shared`, pure functions in `packages/finance`), never AI. The API returns structured findings with their figures, basis and a link to the transactions; the web words them, so text follows the user's number and date formats. Month-to-month rules use only complete months since recording started.                                                                                                                              |
| 2026-11-16 | **CSV import: parse in the browser, decide on the server.** The browser reads the file and guesses the mapping; the server re-validates every row against the database for the preview and again inside the write, which is all or nothing. Each import is a batch its transactions point to (composite foreign key), so it can be undone; a double submit is caught as new duplicates (`409`).                                                                                                        |
| 2026-11-16 | **Exports:** transactions CSV for spreadsheets (BOM, CRLF, formula-safe text, signed amounts) and a versioned JSON backup (`monvora.export` v1) validated by a shared schema with referential checks, for a future import. Downloads go through the authorized API client; `Content-Disposition` is exposed by CORS.                                                                                                                                                                                   |
| 2026-11-16 | **Reports print through the browser** (A4, light palette even in dark mode, repeated table headers, rows kept together) instead of server-side PDFs: no heavy dependency on Vercel Hobby, and "Save as PDF" is built into every browser.                                                                                                                                                                                                                                                               |
| 2026-11-16 | **The Overview layout is a user preference** (`user_preferences.dashboard`), edited with show/hide and move buttons rather than drag-and-drop. Stored layouts are normalised on read, so adding or retiring a section never breaks saved ones.                                                                                                                                                                                                                                                         |
| 2026-11-17 | **The demo is a real, temporary account.** "Try the demo" signs in anonymously (Supabase) and `POST /api/demo` fills the profile (flagged `is_demo`) in one transaction through the same services as real use, nested as savepoints, from a deterministic plan relative to today. Leaving deletes it at once; the daily job deletes anonymous users older than 24 hours, which cascades through every record. At most 200 demos at a time and 5 new ones per network an hour.                          |
| 2026-11-17 | **Limits that must hold across serverless instances live in Postgres** (`app.rate_limits`, fixed windows, one atomic upsert per hit), keyed by an HMAC of the client's network (IPv6 by /64), never the address; rows go after a day. The client address comes from Vercel's `x-real-ip` only when running on Vercel. A per-user request ceiling stays in memory: it stops runaway loops, not attackers.                                                                                               |
| 2026-11-17 | **The browser talks to Supabase through `@supabase/auth-js` only**, built with the same settings supabase-js used; the database, storage and realtime clients were never used and were a third of the first download.                                                                                                                                                                                                                                                                                  |
| 2026-11-17 | **The first download is kept small:** the app frame, auth pages and forms load with their routes; the shared package is side-effect free and zod stays out of modules used at startup; React Aria keeps its own strings for en-US only. Route loaders start the profile and Overview requests while the code downloads. Measured with `npm run perf` (Lighthouse's mobile profile).                                                                                                                    |
| 2026-11-17 | **Rows that open as a whole use a stretched link** (`CardLink`): the title is the link, its click area covers the row, so the link's name is what's on screen (WCAG 2.5.3) and the details read as text. Pages set their own titles; a skip link leads past the sidebar. An axe suite covers every page, both themes, desktop and phone.                                                                                                                                                               |

## Authentication flows

- **Sign up / sign in:** email + password through Supabase Auth (PKCE). Sign-up always shows
  “check your inbox”, whether or not the address already had an account, so it can’t be used to
  probe which emails are registered. Forgot-password behaves the same way.
- **Email links** land on `/auth/confirm`, which verifies a `token_hash` once (works on any
  device) and replaces history so Back never reuses a spent link. Templates and allowed redirect
  URLs are in [supabase-setup.md](supabase-setup.md).
- **Routing:** nothing renders until the stored session is read, so a signed-in visitor never sees
  the sign-in page flash. Protected pages send signed-out visitors to `/sign-in?next=…`; `next` is
  sanitized to same-site paths only (open-redirect protection, unit-tested).
- **Session storage:** the auth client (`@supabase/auth-js`) keeps the session in localStorage
  (`monvora.auth`). The main
  risk is XSS, so the app never injects HTML and a strict Content-Security-Policy ships with the
  deploy. Server data cached for one user is discarded when the signed-in user changes.

### Auth email

Development and testing send through a **dedicated Gmail account (SMTP + App Password)**,
configured only in Supabase’s dashboard. The credentials never enter this repository, any `.env`
file or the web app. Moving to a transactional provider (Resend, Postmark, SES) once Monvora has a
domain is a dashboard change; no code depends on the provider.

## Platform limits to remember

- Supabase Free pauses after 7 days without activity and has no backups (documented `pg_dump`
  routine to follow); the daily cron should keep it active (to verify).
- Vercel Hobby cron runs at most once a day, within the scheduled hour. Recurring transactions
  also materialize on load, idempotently.
- Run migrations through the session pooler (port 5432). The direct connection is IPv6-only.
