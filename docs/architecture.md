# Architecture and decisions

## Request path

```
Browser (React SPA)
  ├─ supabase-js → Supabase Auth (sign-up, sign-in, sessions, token refresh)
  └─ fetch + Authorization: Bearer <access token> → Express API (one Vercel Function)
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

The schema also enforces integrity with composite foreign keys: a transaction's account and
category must belong to the same user, the transaction currency must match its account, and an
income can only use an income category.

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

| Date       | Decision                                                                                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-15 | Portfolio showcase built to production standards; free tiers (Vercel Hobby, Supabase Free).                                                                      |
| 2026-11-15 | **No Google OAuth.** Email + password only, plus anonymous demo sessions.                                                                                        |
| 2026-11-15 | **No custom domain.** Auth emails need a custom SMTP sender that works without one (see below).                                                                  |
| 2026-11-15 | Public "Try the demo": Supabase anonymous sign-in, seeded sandbox, flagged `is_demo`, auto-deleted.                                                              |
| 2026-11-15 | Debts: liability accounts (credit card, paylater, loan) + debt terms. Principal payments are transfers; interest is an expense. No separate `liabilities` table. |
| 2026-11-15 | Exchange rates: ECB reference rates via Frankfurter, plus manual rates.                                                                                          |
| 2026-11-15 | npm workspaces (no Turborepo); TypeScript 6.0 (typescript-eslint does not support 7 yet); postgres.js 3.                                                         |
| 2026-11-15 | Money inputs are text fields validated as decimal strings; React Aria `NumberField` is not used for money because it parses to floats.                           |

### Auth email without a domain (open: decide at Supabase setup)

Supabase's built-in sender only delivers to project team members (~2/hour). Options:

1. **Recommended:** Gmail SMTP with a dedicated Gmail account and an app password
   (`smtp.gmail.com:587`). Free, no domain, verification and reset emails reach anyone
   (Gmail caps around 500/day).
2. Turn off "Confirm email" in Supabase. Sign-up works instantly, but password reset still needs
   working email.

## Platform limits to remember

- Supabase Free pauses after 7 days without activity and has no backups (documented `pg_dump`
  routine to follow); the daily cron should keep it active (to verify).
- Vercel Hobby cron runs at most once a day, within the scheduled hour. Recurring transactions
  also materialize on load, idempotently.
- Run migrations through the session pooler (port 5432). The direct connection is IPv6-only.
