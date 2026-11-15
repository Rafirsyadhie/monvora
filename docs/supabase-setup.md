# Supabase setup

Step-by-step configuration for Monvora's Supabase project. Do these in the Supabase dashboard; none
of these values belong in Git.

## 1. Create the project

- **Region:** Southeast Asia (Singapore). The API's Vercel region should match it.
- **Database password:** generate a strong one and keep it in a password manager.

## 2. Keys for the web app

Settings → API Keys:

- Copy the **publishable** key (`sb_publishable_…`) into `apps/web/.env.local` as
  `VITE_SUPABASE_PUBLISHABLE_KEY`, with the project URL as `VITE_SUPABASE_URL`.
- The **secret** key is not needed yet. It must never appear in the web app.

Settings → JWT Keys: confirm the project uses **JWT signing keys** (asymmetric; the default for new
projects). The API verifies tokens against the project's public keys.

## 3. Database

Connect (top bar):

- **Transaction pooler** URL (port 6543) → `DATABASE_URL` in `apps/api/.env`.
- **Session pooler** URL (port 5432) → `DATABASE_MIGRATION_URL` in `apps/api/.env`.
- Run `npm run db:migrate` from the repository root.

Settings → Data API: keep the exposed schemas as they are (`public`, `graphql_public`). **Do not add
`app`.** Monvora's tables are reachable only through the API.

## 4. Email sign-in

Authentication → Sign In / Providers → Email:

| Setting                 | Value              | Why                                             |
| ----------------------- | ------------------ | ----------------------------------------------- |
| Enable email provider   | On                 | Email + password is the only sign-in            |
| Confirm email           | On                 | Accounts belong to someone who owns the address |
| Minimum password length | 8                  | Matches the app's own check                     |
| Password requirements   | Letters and digits | Matches the app's own check                     |

Leave every other provider off. Anonymous sign-ins stay off until the demo (Phase 5).

## 5. URL configuration

Authentication → URL Configuration:

- **Site URL:** `http://localhost:5173` for now; the production URL once deployed.
- **Redirect URLs:** add `http://localhost:5173/auth/confirm`, and later
  `https://<production-domain>/auth/confirm`.

Email links go back to the address the app requests (`<origin>/auth/confirm`). If that address is
not in this list, Supabase falls back to the Site URL and the link will not complete.

## 6. Email templates

Authentication → Emails → Templates. Monvora verifies links with a token hash, which works on any
device (the default link only works in the browser that started sign-up).

**Confirm signup**, subject `Confirm your Monvora account`:

```html
<h2>Confirm your email</h2>
<p>Tap the link below to finish creating your Monvora account.</p>
<p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Confirm my email</a></p>
<p>If you didn’t sign up for Monvora, you can ignore this email.</p>
```

**Reset password**, subject `Reset your Monvora password`:

```html
<h2>Reset your password</h2>
<p>Tap the link below to choose a new password. It works once.</p>
<p>
  <a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>
</p>
<p>If you didn’t ask for this, you can ignore this email. Your password won’t change.</p>
```

## 7. Sending email without a domain (Gmail SMTP)

Supabase's built-in sender only delivers to your own team's addresses (about 2 emails per hour).
For development and testing, Monvora sends through a dedicated Gmail account.

1. Create a new Gmail account used only for Monvora (not a personal inbox).
2. Turn on **2-Step Verification** for it (App Passwords require it).
3. Create an **App Password** at <https://myaccount.google.com/apppasswords>, named
   "Supabase Monvora". Copy the 16-character password.
4. In Supabase → Authentication → Emails → **SMTP Settings**, enable custom SMTP:

   | Field        | Value                                        |
   | ------------ | -------------------------------------------- |
   | Sender email | the Gmail address (must be the same account) |
   | Sender name  | `Monvora`                                    |
   | Host         | `smtp.gmail.com`                             |
   | Port         | `465`                                        |
   | Username     | the full Gmail address                       |
   | Password     | the App Password from step 3                 |

5. Authentication → Rate Limits: set emails per hour to around **30** (Gmail allows roughly 500 a
   day for this kind of account).

### Where the credentials live

- Only in the Supabase dashboard. They are **not** in this repository, in any `.env` file, or in the
  web app. Monvora's code never sees them; it only asks Supabase Auth to send an email.
- Changing the Google account's password revokes the App Password. Create a new one and update
  Supabase.

### Moving to a transactional provider later

When Monvora has a domain, switch to a provider such as Resend, Postmark or Amazon SES:

1. Verify the domain with the provider (SPF and DKIM DNS records).
2. Replace the host, port, username, password and sender email in Supabase's SMTP settings.

No application code changes: the app talks to Supabase Auth, not to the mail server.

## 8. Check that it works

```sh
npm run dev:api
npm run dev:web
```

Open <http://localhost:5173/sign-up>, register with a real address, open the email, and you should
land on `/app` signed in, with your profile loaded from the API.
