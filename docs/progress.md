# Progress

## Phase 1: Foundation and walking skeleton

| Item                                                                                                   | Status                      |
| ------------------------------------------------------------------------------------------------------ | --------------------------- |
| Own git repository, npm workspaces, TypeScript, ESLint, Prettier, Vitest                               | Done                        |
| `packages/shared`: enums, currencies, decimal-string validation, API envelope                          | Done (24 tests)             |
| `packages/finance`: decimal helpers, balance rule, period totals                                       | Done (11 tests)             |
| Drizzle schema: profiles, preferences, accounts, categories, transactions, exchange rates              | Done                        |
| Migrations: private `app` schema, RLS policies, composite integrity keys, role grants                  | Done                        |
| Express app: env validation, request ids, security headers, CORS, error envelope, JWKS auth            | Done                        |
| `GET /api/health`, `GET /api/me` (creates profile defaults; anonymous sessions marked demo)            | Done                        |
| API tests on PGlite: auth rejection cases, idempotent bootstrap, RLS isolation, integrity, SQL vs rule | Done (31 tests)             |
| Design tokens (light/dark), core components, `/dev/ui` review sheet                                    | Done, **awaiting approval** |
| Auth screens: sign up, verify email, sign in, forgot/reset password, protected routes, sign out        | Next, after design approval |
| Supabase project (Singapore), SMTP sender, apply migrations                                            | Needs owner setup           |
| Deploy web + API to Vercel; verify sign-in → API → pooled DB round trip; measure RLS latency           | After Supabase setup        |

## Later phases

- **Phase 2:** onboarding, accounts, categories, transactions, budgets, Overview.
- **Phase 3:** savings goals, recurring transactions, debts, net worth, multi-currency.
- **Phase 4:** analytics, insights, reports, calendar, CSV import/export, dashboard widgets.
- **Phase 5:** landing page, demo mode, accessibility/performance/security passes, production
  deploy.

## Known follow-ups

- Dev-tool audit warnings (drizzle-kit's bundled esbuild, minimatch in ESLint) are not in runtime
  dependencies; revisit when upstream releases fixes.
- After the typeface decision, remove the two unused font packages.
