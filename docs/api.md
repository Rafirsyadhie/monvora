# API reference

All endpoints live under `/api` on the same domain as the web app. Contracts (zod schemas and
response types) are in [`packages/shared`](../packages/shared/src); the web app and the API use
the same definitions.

## Conventions

- **Auth.** Every endpoint except `GET /api/health` needs `Authorization: Bearer <Supabase access
token>`. Tokens are verified locally against the project's JWKS. Missing or invalid: `401`.
- **Envelope.** Success: `{ "data": … }`. Failure:
  `{ "error": { "code", "message", "details"?: [{ "path", "message" }], "requestId" } }`.
  `details` names the field, so forms can show the message next to the right input.
- **Status codes.** `400 VALIDATION_ERROR` (bad input, unknown fields, a reference that isn't
  yours), `401 UNAUTHORIZED`, `404 NOT_FOUND` (also for malformed ids and other users' rows),
  `409 CONFLICT` (duplicate name, stale `version`, something still in use), `500 INTERNAL`.
- **Money** is a decimal string (`"125000.5000"`), never a number. Amounts in requests accept up
  to 4 decimal places.
- **Dates** are calendar dates, `YYYY-MM-DD`. "Today" means today in the user's time zone.
- **Optimistic locking.** Editable rows carry `version`. Updates, archive and delete send the
  version they read; a stale one returns `409` and nothing changes.
- **Isolation.** Every query is filtered by the signed-in user and also runs under Postgres
  row-level security (see [architecture.md](architecture.md#data-isolation-three-layers)).

## Health and profile

| Method | Path          | Notes                                                                                                      |
| ------ | ------------- | ---------------------------------------------------------------------------------------------------------- |
| GET    | `/health`     | No auth. `{ data: { status: "ok" } }`.                                                                     |
| GET    | `/me`         | Profile, preferences, capabilities (`canChangeBaseCurrency`). Creates defaults on first call.              |
| PATCH  | `/me`         | Display name, base currency (only before any account exists), number format, time zone, week start, theme. |
| POST   | `/onboarding` | One atomic step: profile + preferences + 23 default categories + first account. `409` if already done.     |

## Accounts

| Method | Path                      | Notes                                                                                                |
| ------ | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| GET    | `/accounts`               | `?includeArchived=true`. Accounts with computed balances, plus `summary` (assets, liabilities, net). |
| POST   | `/accounts`               | Name, kind, opening balance (negative for money owed), opening date, institution, include in totals. |
| GET    | `/accounts/:id`           | One account with balance and transaction count.                                                      |
| PATCH  | `/accounts/:id`           | Partial update with `version`.                                                                       |
| POST   | `/accounts/:id/archive`   | `{ version }`. Hidden from pickers; history kept.                                                    |
| POST   | `/accounts/:id/unarchive` | `{ version }`.                                                                                       |
| DELETE | `/accounts/:id`           | Only without transactions (`409` otherwise; archive instead).                                        |

Balances are never stored: `opening + income − expenses − transfers out + transfers in`.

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

| Method | Path                | Notes                                                  |
| ------ | ------------------- | ------------------------------------------------------ |
| GET    | `/transactions`     | Filters and pages, below.                              |
| POST   | `/transactions`     | Create (body below). `201`.                            |
| GET    | `/transactions/:id` | One transaction.                                       |
| PUT    | `/transactions/:id` | Full replacement (the type can change) with `version`. |
| DELETE | `/transactions/:id` | `?version=N`. `204`.                                   |

**Body.** `type` decides the shape:

- `income` / `expense`: `accountId`, `categoryId` (same kind as the type), `amount`, `occurredOn`,
  optional `description` (≤ 140) and `notes` (≤ 1000).
- `transfer`: `accountId` (from), `counterAccountId` (to, a different account), `amount`,
  `occurredOn`, optional `description`, `notes`.

Archived accounts and categories can't take new transactions; an edit that keeps an archived
reference unchanged is allowed. Only base-currency accounts are accepted for now, recorded with an
explicit identity conversion (`fx_source = identity`, rate 1).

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

## Overview

`GET /overview?period=` with `week`, `month` (default), `last_month`, `year`, or `custom` plus
`from` and `to` (at most five years). Returns:

- `statement`: income, expenses, net, transaction and transfer counts (transfers excluded).
- `previous`: the same length of time before, cut to the same point while the period is still
  running (`partial: true`), with `incomeChange` and `expensesChange`.
- `spending`: total, the six largest top-level categories (subcategories rolled up) with their
  share, and the rest as `other`.
- `budgets`: active budgets in their current period, most urgent first.
- `accounts`: `summary` (assets, liabilities, net worth) and the active accounts.
- `recent`: the latest six transactions up to today.
- `hasTransactions`: whether anything was ever recorded (drives first-run guidance).
