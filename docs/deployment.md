# Deployment (Vercel)

Monvora deploys as **one Vercel project**: the web app plus the API as a single function at `/api`,
on the same domain. `npm run vercel-build` builds both and writes Vercel's Build Output API layout
(`.vercel/output`) itself, so Vercel only serves what we built. See
[`scripts/build-vercel.mjs`](../scripts/build-vercel.mjs).

- **Automatic deploys from `main` are paused for Phase 5** (`"git": { "deploymentEnabled":
{ "main": false } }` in `vercel.json`), so pushes don't reach production until the owner
  approves the release. Production stays on Phase 4. To release: remove that setting and push.
- Production deploys from `main` when not paused. Every other push gets a preview deployment with
  its own API.
- To build a phase on `main` without releasing it, pause production deploys with
  `"git": { "deploymentEnabled": { "main": false } }` in `vercel.json` (as during Phases 2, 3 and 4),
  and remove it again to release.
- **A release whose migrations aren't additive** (Phase 3's `0003` removed manual-rate columns)
  goes out in this order: back up the `app` schema, dry-run the pending migrations in a rolled-back
  transaction, apply them (`npm run db:migrate`), then push the release straight away.
- The API function runs in **Singapore (`sin1`)**, next to the Supabase database. Other regions add
  about a second per request.
- Hobby plan: personal, non-commercial use, which fits a portfolio project.

## First deployment

### 1. Import the repository

Vercel → **Add New… → Project → Import Git Repository**. When Vercel asks for GitHub access, grant
it to the Monvora repository only.

### 2. Configure the project

| Setting          | Value                                               |
| ---------------- | --------------------------------------------------- |
| Project name     | `monvora` (gives `monvora.vercel.app` if available) |
| Framework preset | Other                                               |
| Root directory   | the repository root (leave empty)                   |
| Build / install  | leave the defaults; `vercel.json` sets them         |

### 3. Environment variables

Add these for **Production** and **Preview**:

| Name                            | Value                                              | Notes                     |
| ------------------------------- | -------------------------------------------------- | ------------------------- |
| `VITE_SUPABASE_URL`             | `https://<project-ref>.supabase.co`                | Public                    |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…`                                 | Public by design          |
| `SUPABASE_URL`                  | same as `VITE_SUPABASE_URL`                        | Used by the API           |
| `DATABASE_URL`                  | Supabase **Transaction pooler** string (port 6543) | Mark as **Sensitive**     |
| `CRON_SECRET`                   | A random string of 32+ letters and digits          | Production; **Sensitive** |
| `RATE_LIMIT_SECRET`             | Optional; a random string like `CRON_SECRET`       | **Sensitive**             |

`CRON_SECRET` turns on the daily job (Phase 3). Vercel Cron calls `GET /api/cron/daily` once a
day (17:00 UTC, just after midnight in Jakarta; Hobby runs it anywhere within that hour) and sends
the secret as `Authorization: Bearer …`. The job records due recurring transactions, refreshes the
exchange-rate cache and fills in conversions that were missing. Without the variable the endpoint
answers 503 and nothing runs; the app still catches up whenever someone opens it. Generate one
with `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`.

`RATE_LIMIT_SECRET` keys the hashes that rate limits store instead of client addresses (Phase 5).
Without it, `CRON_SECRET` is used.

Do **not** set `VITE_API_URL` (the API is on the same domain; the build refuses to run if it is
set). Do **not** add `DATABASE_MIGRATION_URL`: migrations run from your machine, never from Vercel.

Then select **Deploy**.

### 4. Pin the function region

Project → Settings → Functions → **Function Region: Singapore (sin1)**. The build output already
requests `sin1`; setting it here as well removes any doubt.

### 5. Tell Supabase about the new address

Supabase → Authentication → URL Configuration:

- **Site URL:** `https://<your-project>.vercel.app`
- **Redirect URLs:** add `https://<your-project>.vercel.app/auth/confirm`, and for previews
  `https://*-<your-vercel-account>.vercel.app/auth/confirm`. Keep the `localhost` entry for
  development.

### 6. Allow the demo (Phase 5)

Supabase → Authentication → Sign In / Providers → **Allow anonymous sign-ins**. Without it, "Try
the demo" explains that the demo isn't available. Supabase limits anonymous sign-ins per IP
(Authentication → Rate Limits); the API adds its own limit of 5 new demos per network an hour.

## Check the deployment

1. `https://<your-project>.vercel.app/api/health` returns `{"data":{"status":"ok"}}`.
2. Sign in with your account: `/app` shows your profile (base currency, time zone…).
3. Vercel → the deployment → **Functions**: the `/api` function shows region `sin1`.

## Troubleshooting

| Symptom                                      | Cause and fix                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Build fails: `VITE_SUPABASE_URL must be set` | Variable missing for that environment (Production or Preview). Add it and redeploy.             |
| Build fails: `VITE_API_URL must be empty`    | Remove `VITE_API_URL` from the Vercel project.                                                  |
| `/api/...` returns 500 right after deploy    | `DATABASE_URL` or `SUPABASE_URL` missing. Check the function logs; add the variable; redeploy.  |
| Signed in, but "Couldn't load your profile"  | Same as above, or the database password in `DATABASE_URL` is wrong.                             |
| Email link lands on the home page or fails   | The deployment URL is missing from Supabase Redirect URLs (step 5).                             |
| Vercel's toolbar doesn't appear on previews  | Expected: the Content-Security-Policy blocks third-party scripts. The app itself is unaffected. |

## Security headers

Set by the build for every response: a strict Content-Security-Policy (scripts, styles and fonts
from Monvora's own domain only; network calls only to Monvora and its Supabase project), HSTS,
`X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a restrictive permissions policy.
Hashed assets are cached for a year; everything else revalidates.
