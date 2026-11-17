# API reference

All endpoints live under `/api` on the same domain as the web app. Contracts (zod schemas and
response types) are in [`packages/shared`](../packages/shared/src); the web app and the API use
the same definitions.

## Conventions

- **Auth.** Every endpoint except `GET /api/health` and `GET /api/cron/daily` needs
  `Authorization: Bearer <Supabase access token>`. Tokens are verified locally against the
  project's JWKS. Missing or invalid: `401`.
- **Envelope.** Success: `{ "data": … }`. Failure:
  `{ "error": { "code", "message", "details"?: [{ "path", "message" }], "requestId" } }`.
  `details` names the field, so forms can show the message next to the right input.
- **Status codes.** `400 VALIDATION_ERROR` (bad input, unknown fields, a reference that isn't
  yours), `401 UNAUTHORIZED`, `404 NOT_FOUND` (also for malformed ids and other users' rows),
  `409 CONFLICT` (duplicate name, stale `version`, something still in use),
  `403 FORBIDDEN` (a demo endpoint called from the wrong kind of session),
  `429 RATE_LIMITED` (with `Retry-After` in seconds),
  `503 SERVICE_UNAVAILABLE` (exchange rates can't be obtained right now, or the demo is full),
  `500 INTERNAL`.
- **Rate limits.** Each signed-in user may make 600 requests a minute per server instance (a
  guard against runaway clients). New demos are limited per network (see Demo). Sign-in and
  sign-up go to Supabase Auth, which applies its own limits.
- **Money** is a decimal string (`"125000.5000"`), never a number. Amounts in requests accept up
  to 4 decimal places.
- **Dates** are calendar dates, `YYYY-MM-DD`. "Today" means today in the user's time zone.
- **Optimistic locking.** Editable rows carry `version`. Updates, archive and delete send the
  version they read; a stale one returns `409` and nothing changes.
- **Isolation.** Every query is filtered by the signed-in user and also runs under Postgres
  row-level security (see [architecture.md](architecture.md#data-isolation-three-layers)).

## Health and profile

| Method | Path          | Notes                                                                                                                                          |
| ------ | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`     | No auth. `{ data: { status: "ok" } }`.                                                                                                         |
| GET    | `/me`         | Profile, preferences, capabilities (`canChangeBaseCurrency`). Creates defaults on first call.                                                  |
| PATCH  | `/me`         | Display name, base currency (only before any account exists), number format, time zone, week start, theme, `dashboard` layout (`null` resets). |
| POST   | `/onboarding` | One atomic step: profile + preferences + 23 default categories + first account. `409` if already done. Demo sessions get `403`.                |

## Demo

For anonymous Supabase sessions ("Try the demo") only; a session signed in with an email gets
`403`.

| Method | Path    | Notes                                                                                                                                                                                                                                                                                                  |
| ------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST   | `/demo` | Sets up the demo in one transaction: profile, six accounts, about six months of transactions, recurring rules, budgets, goals, debt terms and payments, an asset. `201` with the profile; `200` if it already exists. `503` when 200 demos exist; `429` after 5 new demos from one network in an hour. |
| DELETE | `/demo` | Deletes the demo now: the anonymous auth user and, through the cascade, every record. `204`.                                                                                                                                                                                                           |

## Accounts

| Method | Path                      | Notes                                                                                                                                              |
| ------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/accounts`               | `?includeArchived=true`. Accounts with computed balances, plus `summary` (assets, liabilities, net).                                               |
| POST   | `/accounts`               | Name, kind, currency (default: base; fixed once created), opening balance (negative for money owed), opening date, institution, include in totals. |
| GET    | `/accounts/:id`           | One account with balance and transaction count.                                                                                                    |
| PATCH  | `/accounts/:id`           | Partial update with `version`.                                                                                                                     |
| POST   | `/accounts/:id/archive`   | `{ version }`. Hidden from pickers; history kept.                                                                                                  |
| POST   | `/accounts/:id/unarchive` | `{ version }`.                                                                                                                                     |
| DELETE | `/accounts/:id`           | Only without transactions (`409` otherwise; archive instead).                                                                                      |

Balances are never stored: `opening + income − expenses − transfers out + transfers in`, in the
account's own currency. Each account also carries `baseBalance` (in the base currency at the
latest ECB rate) and `rate` (`{ rate, effectiveDate }`); `summary` leaves out accounts without a
rate and counts them in `unconvertedCount`. An account can't take the name of an active
estimated asset (`409`, see [Net worth](#estimated-assets-and-net-worth)).

## Categories

| Method | Path                        | Notes                                                                                                                    |
| ------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/categories`               | `?includeArchived=true`.                                                                                                 |
| POST   | `/categories`               | Name, kind (`income`/`expense`), optional parent (one level, same kind). Names unique among active siblings.             |
| PATCH  | `/categories/:id`           | Rename or move, with `version`.                                                                                          |
| POST   | `/categories/:id/archive`   | `{ version }`. Takes subcategories along. Existing transactions keep the category.                                       |
| POST   | `/categories/:id/unarchive` | `{ version }`. A subcategory needs an active parent.                                                                     |
| POST   | `/categories/:id/reassign`  | `{ toCategoryId, archive? }`: move all transactions to another category of the same kind, optionally archiving this one. |
| DELETE | `/categories/:id`           | Only if unused, without subcategories, and not in a budget.                                                              |

## Transactions

| Method | Path                            | Notes                                                                        |
| ------ | ------------------------------- | ---------------------------------------------------------------------------- |
| GET    | `/transactions`                 | Filters and pages, below.                                                    |
| POST   | `/transactions`                 | Create (body below). `201`.                                                  |
| GET    | `/transactions/:id`             | One transaction.                                                             |
| PUT    | `/transactions/:id`             | Full replacement (the type can change) with `version`.                       |
| DELETE | `/transactions/:id`             | `?version=N`. `204`.                                                         |
| POST   | `/transactions/convert-missing` | Retries the conversion of transactions recorded while no rate was available. |

**Body.** `type` decides the shape:

- `income` / `expense`: `accountId`, `categoryId` (same kind as the type), `amount`, `occurredOn`,
  optional `description` (≤ 140) and `notes` (≤ 1000).
- `transfer`: `accountId` (from), `counterAccountId` (to, a different account), `amount`,
  `occurredOn`, optional `counterAmount` (what arrived, in the destination's currency; required
  between currencies), `description`, `notes`.

Archived accounts and categories can't take new transactions; an edit that keeps an archived
reference unchanged is allowed.

**Currencies.** The amount is in the account's currency. On save, the API resolves the ECB rate
for `occurredOn` (the latest publication on or before it, for weekends and holidays) and stores
the snapshot with the transaction: `baseAmount`, `fxRate`, `fxRateDate` (the ECB publication
date) and `fxSource` (`identity` for the base currency, `ecb` otherwise). The snapshot is never
recalculated when newer rates arrive. Editing the amount or description keeps the stored rate;
only a new date or an account in another currency resolves it again. If no
rate can be obtained, the transaction is still saved with `baseAmount: null` and is left out of
converted totals (`unconvertedCount`) until `convert-missing` succeeds. Rates are never typed in
by hand and never guessed.

**List query.** `from`, `to`, `type`, `accountId` (either side of a transfer), `categoryId`
(includes subcategories), `budgetId` (expenses a budget counts), `q` (description and notes,
case-insensitive, `%` and `_` match literally), `sort` (`date_desc` default, `date_asc`,
`amount_desc`, `amount_asc`), `limit` (1–100, default 50), `cursor`.

**List response.** `{ transactions, nextCursor, totals, dayNets }`. Pages use keyset cursors, so
rows never repeat or go missing between pages. `totals` covers everything the filters match, not
just the page: `income`, `expenses`, `net`, `count`, `transferCount`, `unconvertedCount`.
Transfers are never income or expenses. `dayNets` gives income − expenses for each date on the
page (days with only transfers have no entry).

## Budgets

| Method | Path                     | Notes                                                                                                                                                                                |
| ------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/budgets`               | `?includeArchived=true`. Each budget with its current period, plus `monthly` (this month's totals across monthly budgets).                                                           |
| POST   | `/budgets`               | Body below. `201`.                                                                                                                                                                   |
| GET    | `/budgets/:id`           | `?date=` picks the period containing that date (kept between the first and current period). Adds `selected`, `previous`/`next`, up to 12 periods of `history`, and `limits` changes. |
| PATCH  | `/budgets/:id`           | `name`, `categoryIds`, `amount`, `alertThreshold`, and for one-off budgets `startDate`/`endDate`, with `version`.                                                                    |
| POST   | `/budgets/:id/archive`   | `{ version }`.                                                                                                                                                                       |
| POST   | `/budgets/:id/unarchive` | `{ version }`.                                                                                                                                                                       |
| DELETE | `/budgets/:id`           | Removes the budget, its limits and history. Transactions are untouched.                                                                                                              |

**Create body.** `name` (unique per user), `period` (`week`, `month`, `year`, or `custom`),
`categoryIds` (expense categories; a parent includes its subcategories), `amount`,
`alertThreshold` (50–100, default 80). Recurring budgets start at the beginning of the period
containing `startDate` (default today; weeks use the user's week start). Custom budgets need
`startDate` and `endDate`.

**Period view.** `start`, `end`, `state` (`past`/`current`/`upcoming`), `limit`, `spent`,
`remaining`, `used`, `elapsed` (the pace tick), `daysTotal`, `daysLeft` (including today),
`status`, `projected`, `dailyAllowance`, `transactionCount`. Status, in order: `over` (spent >
limit), `near_limit` (spent ≥ threshold), `spending_fast` (current period, used share more than 10
points ahead of time passed), `on_track`.

**Limits are versioned.** A new `amount` applies from the current period on; earlier periods keep
the limit they had. Two changes in the same period replace each other.

## Exchange rates

| Method | Path                    | Notes                                                                                                                                                                        |
| ------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/exchange-rates/quote` | `?from=USD&to=IDR&date=` (default today). `{ from, to, rate, requestedDate, effectiveDate, source }`: ECB reference rates via Frankfurter. `503` if no rate can be obtained. |

Rates come only from the ECB through Frankfurter and are cached in `exchange_rates` (EUR base,
with the publication date and source). A past day is fetched at most once; today is refreshed at
most hourly. Cross rates are computed through the euro to 10 decimal places.

## Recurring transactions

| Method | Path                                      | Notes                                                                                                  |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| GET    | `/recurring`                              | Rules with their next date, plus held and failed occurrences.                                          |
| POST   | `/recurring`                              | A transaction template plus a schedule (body below). Dates already due are posted at once. `201`.      |
| POST   | `/recurring/run`                          | Catch-up: posts (or holds) every occurrence due up to today. Idempotent; the web app calls it on load. |
| POST   | `/recurring/occurrences/:id/confirm`      | Posts a held occurrence; `{ amount?, counterAmount? }` for bills that vary.                            |
| POST   | `/recurring/occurrences/:id/skip`         | Marks a held occurrence as skipped.                                                                    |
| GET    | `/recurring/:id`                          | One rule with its execution history.                                                                   |
| PUT    | `/recurring/:id`                          | Full replacement with `version`; affects future dates only.                                            |
| POST   | `/recurring/:id/pause`, `/resume`, `/end` | `{ version }`. Paused dates are skipped, not posted later.                                             |
| DELETE | `/recurring/:id`                          | Removes the rule; transactions it already posted stay.                                                 |

**Body.** The transaction fields (`type`, accounts, category, `amount`, optional `counterAmount`,
`description`, `notes`) plus `frequency` (`daily`, `weekly`, `monthly`, `yearly`), `interval`
(1–99), `startDate`, optional `endDate`, and `confirmFirst` (default `false`: post automatically).

**Execution.** Each scheduled date is an occurrence, unique per rule and date, so a date can never
post twice however often the job runs. Statuses: `posted`, `pending` (waiting for "Confirm
first"), `skipped`, `failed` (with the reason, e.g. an archived account). Monthly rules on the
29th–31st fall on the month's last day when it's shorter. A rule past its `endDate` ends.

## Debts

| Method | Path                  | Notes                                                                                                  |
| ------ | --------------------- | ------------------------------------------------------------------------------------------------------ |
| GET    | `/debts`              | Liability accounts (cards, paylater, loans) with what's owed, terms, progress and next due date.       |
| GET    | `/debts/:id`          | One debt with payments and a payoff estimate; `?payment=` previews a different monthly payment.        |
| PUT    | `/debts/:id/terms`    | Lender, interest rate (% a year), minimum payment, due day (1–31), original amount, start date, notes. |
| DELETE | `/debts/:id/terms`    | Removes the terms; the account and its history stay.                                                   |
| POST   | `/debts/:id/payments` | `{ fromAccountId, total, interest?, fees?, paidOn, note? }` (below). `201`.                            |
| DELETE | `/debts/payments/:id` | Removes a payment and the transactions it created.                                                     |

A payment moves `total` from one of your accounts to the debt as a transfer (never spending);
the interest and fee parts are recorded as expenses on the debt, so the debt falls by the
principal only. Terms only fit liability accounts; changing such an account to another kind is
refused while terms exist (`409`).

## Savings goals

| Method | Path                               | Notes                                                                                                                |
| ------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| GET    | `/goals`                           | `?includeArchived=true`. Goals with progress, plus `earmarks` and what's still to save.                              |
| POST   | `/goals`                           | `name`, `targetAmount`, optional `targetDate`, `notes`, `initialAmount`. `201`.                                      |
| GET    | `/goals/:id`                       | One goal with its contributions.                                                                                     |
| PATCH  | `/goals/:id`                       | Partial update with `version`.                                                                                       |
| POST   | `/goals/:id/contributions`         | `{ kind, amount, contributedOn, note? }` with `kind` `add` or `withdraw`. Withdrawals can't exceed what's set aside. |
| DELETE | `/goals/contributions/:id`         | Undo an entry (refused if it would leave less than zero set aside).                                                  |
| POST   | `/goals/:id/archive`, `/unarchive` | `{ version }`.                                                                                                       |
| DELETE | `/goals/:id`                       | Removes the goal and its entries.                                                                                    |

Goals are **earmarks**: setting money aside moves nothing between accounts and never changes
balances, totals or net worth. `earmarks` compares what's set aside with the assets already held
(`allocated`, `available`, `free`, `overAllocated`); it is never added to them.

## Estimated assets and net worth

| Method | Path                                | Notes                                                                                                                                                                                                     |
| ------ | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/net-worth`                        | Today's net worth, its breakdown, 12 months of month-end history, and changes (below).                                                                                                                    |
| GET    | `/assets`                           | `?includeArchived=true`. Estimated assets with their latest value and `baseValue` at today's rate.                                                                                                        |
| POST   | `/assets`                           | `name`, `category` (`real_estate`, `vehicle`, `valuables`, `other`), `currency` (default base; fixed), `value` (≥ 0), `valuedOn` (not after today), `includeInNetWorth` (default `true`), `notes`. `201`. |
| GET    | `/assets/:id`                       | One asset with its value history.                                                                                                                                                                         |
| PATCH  | `/assets/:id`                       | `name`, `category`, `includeInNetWorth`, `notes`, with `version`.                                                                                                                                         |
| POST   | `/assets/:id/valuations`            | `{ value, valuedOn, note? }`. A second value on the same date replaces the first. Not for archived assets.                                                                                                |
| DELETE | `/assets/valuations/:id`            | Removes one value; the last one stays (`409`).                                                                                                                                                            |
| POST   | `/assets/:id/archive`, `/unarchive` | `{ version }`. Archive when sold: it still counts before the day it was archived.                                                                                                                         |
| DELETE | `/assets/:id`                       | Removes the asset and its history (past net worth no longer includes it).                                                                                                                                 |

**No double counting.** An asset can't take the name of an active account, and an account can't
take the name of an active estimated asset (`409` on `name`, also when restoring either one).

**Net worth response.** `net`, `assets` (accounts + estimates), `liabilities` (negative),
`inAccounts` and `estimated` (the two parts of `assets`), `rateDate`, `unconvertedCount`,
`groups` (`cash`, `savings`, `investments`, `other_accounts`, `estimates`, `owed`, each with
`total` and items marked `source: account | estimate`), `since` (the first day anything was
recorded), `history` (month ends of the last 12 months from `since`, then today) and `change`
(`month` since last month's end, `year` since 12 month ends ago; `null` when nothing was recorded
then).

Each history point uses the ledger balances on that date, the latest estimate on or before it,
and that date's ECB rate; items without a rate are left out and counted in `missingRates`.
Entries dated after today count from today, so today's figure matches the account balances.

## Overview

`GET /overview?period=` with `week`, `month` (default), `last_month`, `year`, or `custom` plus
`from` and `to` (at most five years). Returns:

- `statement`: income, expenses, net, transaction and transfer counts (transfers excluded).
- `previous`: the same length of time before, cut to the same point while the period is still
  running (`partial: true`), with `incomeChange` and `expensesChange`.
- `spending`: total, the six largest top-level categories (subcategories rolled up) with their
  share, and the rest as `other`.
- `budgets`: active budgets in their current period, most urgent first.
- `accounts`: `summary` (account assets, liabilities and net, in the base currency) and the
  active accounts.
- `netWorth`: accounts plus estimated assets minus what's owed (`inAccounts`, `estimated`,
  `estimateCount`, `liabilities`, `net`), the change since last month's end, and `trend`: net
  worth at the last 12 month ends (from the first month with records) and today.
- `upcoming`: recurring dates and debt payments due in the next 7 days (at most 8);
  `pendingConfirmations`.
- `dueSoon`: the total of recurring expenses and debt payments (minimum payments) due in those
  7 days in the base currency, with `count`, `unpricedCount` (no amount or no rate: counted, not
  added) and the `next` one. Income and transfers between your own accounts are left out.
- `pace`: spending added up day by day, `current` for this period so far and `previous` for the
  period before in full (`previousFrom`, `previousTo`), compared by day number; transfers
  excluded. `null` for ranges over 400 days.
- `goals` (up to three active) and `earmarks`.
- `recent`: the latest six transactions up to today.
- `hasTransactions`: whether anything was ever recorded (drives first-run guidance).

## Analytics

`GET /analytics?months=12&month=YYYY-MM` (`months`: 6, 12 or 24; `month`: the one to compare,
default this month, never a future one). From the base amounts stored with each transaction;
transfers are never income or spending, and unconverted transactions are counted, not guessed.

- `months`: income, expenses, net, savings rate and counts per calendar month (the last one is the
  running month, `partial`).
- `focus`: the chosen month against the month before, cut to the same day while it's running,
  with changes and spending by top-level category (including categories spent on only before).
- `topCategories`: the five largest over the range, with share, monthly average and a series.
- `performance`: totals, averages, savings rate, best and toughest month and months with money
  left over, over complete months since recording started.

## Calendar

`GET /calendar?month=YYYY-MM` (default this month). Every day of the month with its income and
spending (base currency, transfers excluded) and its events:

- `transaction`: recorded entries.
- `recurring`: dates still to come (from each rule's next date), dates waiting for "Confirm first"
  (`pending`) and dates that failed (with the reason).
- `debt_due`: monthly due dates of money still owed, from the current month on (the minimum
  payment as the amount).
- `goal_deadline`: goal target dates, with progress.

`upcoming`: everything scheduled, due or at its deadline in the next 30 days, after anything still
waiting from before today (at most 15).

## Reports

`GET /reports?period=month&month=YYYY-MM` or `GET /reports?period=year&year=YYYY` (default the
current month or year; never a period that hasn't started). The statement against the previous
period (the same days while running), income and spending by category, each month of a year,
opening and closing balances per account, net worth at both ends (each date's ECB rate),
budgets of the report's rhythm that overlap it, goals with what was set aside, debts with what was
paid (interest, fees, principal) and what's owed, and the ten largest expenses.

## Insights

`GET /insights`. Rule-based findings (thresholds in `INSIGHT_RULES`, shared): `category_change`,
`spending_change`, `income_drop`, `cash_flow_streak`, `large_expense`, `possible_subscription`,
`cash_shortfall`. Each carries the figures it rests on, a `basis` (period and number of entries),
a `tone` (`attention`, `info`, `positive`) and an `href` to the matching transactions. Attention
first, at most 8. `history` says how many complete months exist and whether month-to-month rules
can run (they need four).

## CSV import

Requests to `/imports` accept bodies up to 3 MB (everything else: 100 KB).

| Method | Path                    | Notes                                                                                               |
| ------ | ----------------------- | --------------------------------------------------------------------------------------------------- |
| POST   | `/imports/preview`      | Checks every row; changes nothing. Body below. Returns each line's status, problems and duplicates. |
| POST   | `/imports`              | Imports `include` (line numbers) as one unit. `201` with `{ batchId, imported, skipped }`.          |
| GET    | `/imports`              | Recent imports with how many of their transactions still exist.                                     |
| DELETE | `/imports/:id`          | Undo: removes everything that import added (including transactions edited since).                   |
| GET    | `/imports/profiles`     | Saved column mappings.                                                                              |
| POST   | `/imports/profiles`     | `{ name, mapping }`; names unique per user (`409`).                                                 |
| PATCH  | `/imports/profiles/:id` | `name`, `mapping`, with `version`.                                                                  |
| DELETE | `/imports/profiles/:id` | `204`.                                                                                              |

**Body.** `accountId`, `fileName`, `rows` (the parsed file, at most 2,000 data rows and 60
columns), `defaultExpenseCategoryId`, `defaultIncomeCategoryId`, and `mapping`: `hasHeader`,
`delimiter`, `dateColumn`, `dateFormat` (`YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `DD-MM-YYYY`,
`DD.MM.YYYY`, `YYYY/MM/DD`), `amountMode` (`signed` with `amountColumn` and `negativeMeans`, or
`split` with `debitColumn` and `creditColumn`), `decimalSeparator`, and optional
`descriptionColumn`, `notesColumn`, `categoryColumn`, `currencyColumn`. Columns are header names,
or `#3` for positions (the only option without a header row).

**Rows.** Each line is `ready`, `duplicate` (same date, type and amount already in the account, or
the same as an earlier line) or `error` (bad date or amount, zero, both or neither of money in and
out, a currency other than the account's). Categories match by name (any case) within the right
kind, otherwise the default. Amounts such as `4.500.000,00 DB`, `(1,000)` and `1.000-` are read
exactly.

**Commit.** Every row is checked again inside the write; any chosen line with an error stops the
import (`400`, details per line), and a chosen line that became a duplicate since the preview
without being in `confirmDuplicates` stops it too (`409`, e.g. a double submit). Rates for foreign
accounts are resolved first; the import record and all transactions are written in one database
transaction, so a failure leaves nothing behind.

## Export

| Method | Path                       | Notes                                                                                         |
| ------ | -------------------------- | --------------------------------------------------------------------------------------------- |
| GET    | `/export/transactions.csv` | `?from=&to=&accountId=`. UTF-8 with BOM, CRLF, columns in `TRANSACTION_CSV_COLUMNS`.          |
| GET    | `/export/data.json`        | Everything the user owns, as `monvora.export` version 1 (validated by `monvoraExportSchema`). |

Both are attachments with a dated file name and are never cached. CSV text cells that a
spreadsheet would run as formulas (`=`, `+`, `-`, `@`, tab) start with an apostrophe; amounts are
plain decimals with a signed column for totals. The JSON holds accounts, categories, transactions,
budgets (categories and limits), recurring rules and dates, debt terms and payments, goals and
contributions, assets and valuations, import profiles and history, profile and preferences, with
counts and the source schema. Every reference resolves within the file; user ids, credentials and
tokens are never included.

## Scheduled job

`GET /cron/daily` is called by Vercel Cron once a day with `Authorization: Bearer
<CRON_SECRET>` (compared in constant time; `503` when no secret is configured). It deletes demos
older than 24 hours and rate-limit counters older than a day, warms the rate cache, posts or holds
due recurring occurrences for each user in their own time zone, and retries missing conversions. Every step is idempotent, and the app catches up on load, so a missed or
repeated run is harmless.
