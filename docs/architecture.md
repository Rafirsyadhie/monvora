# Architecture and decisions

## Request path

```
Browser (React SPA)
  ├─ supabase-js → Supabase Auth (sign-up, sign-in, sessions, token refresh)
  └─ fetch /api/... + Authorization: Bearer <access token> → Express API (one Vercel Function, same domain, sin1)
        ├─ verify the token locally against the project's JWKS (jose, cached keys)
        ├─ routes → controllers → services → repositories
        └─ Drizzle → Supavisor transaction pooler (:6543, no prepared statements) → Postgres
Vercel Cron (daily) → /api/cron/* (shared secret)            [Phase 3]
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
  (rate, source, date). Missing rates are flagged and excluded from converted totals, never
  guessed.

## Decisions log

| Date       | Decision                                                                                                                                                                                                                                                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-15 | Portfolio showcase built to production standards; free tiers (Vercel Hobby, Supabase Free).                                                                                                                                                                                                                                   |
| 2026-11-15 | **No Google OAuth.** Email + password only, plus anonymous demo sessions.                                                                                                                                                                                                                                                     |
| 2026-11-15 | **No custom domain.** Auth emails need a custom SMTP sender that works without one (see below).                                                                                                                                                                                                                               |
| 2026-11-15 | Public "Try the demo": Supabase anonymous sign-in, seeded sandbox, flagged `is_demo`, auto-deleted.                                                                                                                                                                                                                           |
| 2026-11-15 | Debts: liability accounts (credit card, paylater, loan) + debt terms. Principal payments are transfers; interest is an expense. No separate `liabilities` table.                                                                                                                                                              |
| 2026-11-15 | Exchange rates: ECB reference rates via Frankfurter, plus manual rates.                                                                                                                                                                                                                                                       |
| 2026-11-15 | npm workspaces (no Turborepo); TypeScript 6.0 (typescript-eslint does not support 7 yet); postgres.js 3.                                                                                                                                                                                                                      |
| 2026-11-15 | Design direction “Ledger Ink” approved: statement-style summary, expenses ink with −, income green with +, red only for problems, budget pace tick. Hanken Grotesk is the only typeface.                                                                                                                                      |
| 2026-11-15 | Auth email via Gmail SMTP with an App Password for development; provider kept swappable in Supabase settings.                                                                                                                                                                                                                 |
| 2026-11-16 | **One Vercel project** instead of two: web + API function at `/api` on the same domain, assembled by `scripts/build-vercel.mjs` in Build Output API format. No production CORS, tighter CSP, previews get their own API, and Vercel never resolves workspace packages. See [deployment.md](deployment.md).                    |
| 2026-11-16 | Strict CSP with no inline styles or eval: Zod runs jitless in the browser, fonts are never inlined, React Aria's tap rule ships in app.css.                                                                                                                                                                                   |
| 2026-11-15 | Money inputs are text fields validated as decimal strings; React Aria `NumberField` is not used for money because it parses to floats.                                                                                                                                                                                        |
| 2026-11-16 | **Vercel Git deployments paused during Phase 2** (`vercel.json`), so each slice can be pushed to GitHub without reaching production. Phase 2 migrations stay additive so the deployed Phase 1 code keeps working against the shared database.                                                                                 |
| 2026-11-16 | Browser tests live in `e2e/` (Playwright, Edge): the real web app and API code on PGlite, with a mocked Supabase Auth that signs ES256 tokens. Real Supabase is verified separately by migrations and a rolled-back RLS script.                                                                                               |
| 2026-11-16 | Transactions page through **keyset cursors** (date, created_at, id or amount, id), not offsets, so rows never repeat or vanish between pages while data changes. Totals are computed over the whole filter, not the page.                                                                                                     |
| 2026-11-16 | Transaction edits are a **full replacement** (`PUT`), so changing type (expense ↔ transfer) clears fields that no longer apply. Edits that keep an archived account or category are allowed; switching to one is not.                                                                                                         |
| 2026-11-16 | **Versioned budget limits instead of period snapshots.** A limit change takes effect from the current period; earlier periods use the limit in effect on their first day. This replaces the planned cron that saved closed periods: history stays stable without a background job, and spending always comes from the ledger. |
| 2026-11-16 | Weekly budgets store the weekday they started on (in `start_date`), so later week-start preference changes don't shift their periods. The repeat period can't change after creation.                                                                                                                                          |
| 2026-11-16 | Overview compares a running period with **the same point** in the previous one (1–16 Nov against 1–16 Oct), and finished periods in full. Money differences are computed by the API; the browser has no decimal library and never subtracts amounts.                                                                          |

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
- **Session storage:** supabase-js keeps the session in localStorage (`monvora.auth`). The main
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
