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

## Later phases

- **Phase 2:** onboarding, accounts, categories, transactions, budgets, Overview.
- **Phase 3:** savings goals, recurring transactions, debts, net worth, multi-currency.
- **Phase 4:** analytics, insights, reports, calendar, CSV import/export, dashboard widgets.
- **Phase 5:** landing page, demo mode, accessibility/performance/security passes, production
  deploy.

## Known follow-ups

- Add the Vercel preview URL pattern to Supabase Redirect URLs when preview deployments are used for review.
- Measure `/api/me` duration in production (Vercel logs) once Phase 2 adds more database-backed endpoints.

- Dev-tool audit warnings (drizzle-kit's bundled esbuild, minimatch in ESLint) are not in runtime
  dependencies; revisit when upstream releases fixes.
- Browser auth checks run from a local script against mocked Supabase; move them into the repo as Playwright tests in Phase 5.
- Content-Security-Policy headers for the web app are part of the deployment step.
- Main web bundle is 728 KB (213 KB gzipped) after adding auth: Supabase client, React Aria
  forms, TanStack Query, Zod. Above Vite's 500 KB chunk warning; split routes and vendor chunks
  in the Phase 5 performance pass.
