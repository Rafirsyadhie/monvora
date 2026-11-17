import { z } from 'zod';
import { isoDateSchema } from './date-schema.js';

/** Identifies a Monvora data export; bump the version when the shape changes. */
export const EXPORT_FORMAT = 'monvora.export';
export const EXPORT_VERSION = 1;

export const exportTransactionsQuerySchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    accountId: z.uuid().optional(),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    path: ['to'],
    message: 'The end date is before the start.',
  });
export type ExportTransactionsQuery = z.infer<typeof exportTransactionsQuerySchema>;

/** The columns of the transactions CSV, in order. */
export const TRANSACTION_CSV_COLUMNS = [
  'Date',
  'Type',
  'Account',
  'Category',
  'Description',
  'Notes',
  'Amount',
  'Currency',
  'Signed amount',
  'Transfer to',
  'Amount received',
  'Received currency',
  'Base amount',
  'Base currency',
  'Exchange rate',
  'Rate date',
  'Rate source',
  'Transaction ID',
] as const;

const id = z.uuid();
const money = z.string().regex(/^-?\d+(\.\d+)?$/);
/** A record with the keys every importer needs; other fields are kept as they are. */
const record = <T extends z.ZodRawShape>(shape: T) => z.looseObject(shape);

export const exportDataSchema = z.object({
  accounts: z.array(
    record({
      id,
      name: z.string(),
      kind: z.string(),
      currency: z.string().length(3),
      openingBalance: money,
    }),
  ),
  categories: z.array(
    record({ id, name: z.string(), kind: z.enum(['income', 'expense']), parentId: id.nullable() }),
  ),
  transactions: z.array(
    record({
      id,
      type: z.enum(['income', 'expense', 'transfer']),
      accountId: id,
      amount: money,
      currency: z.string().length(3),
      categoryId: id.nullable(),
      counterAccountId: id.nullable(),
      occurredOn: isoDateSchema,
    }),
  ),
  budgets: z.array(record({ id, name: z.string(), period: z.string() })),
  budgetCategories: z.array(record({ budgetId: id, categoryId: id })),
  budgetLimits: z.array(record({ budgetId: id, amount: money })),
  recurringRules: z.array(record({ id, accountId: id, amount: money, frequency: z.string() })),
  recurringOccurrences: z.array(
    record({ id, ruleId: id, occurrenceDate: isoDateSchema, status: z.string() }),
  ),
  debtTerms: z.array(record({ accountId: id })),
  debtPayments: z.array(record({ id, accountId: id, total: money })),
  savingsGoals: z.array(record({ id, name: z.string(), targetAmount: money })),
  savingsContributions: z.array(record({ id, goalId: id, amount: money })),
  manualAssets: z.array(
    record({ id, name: z.string(), category: z.string(), currency: z.string().length(3) }),
  ),
  assetValuations: z.array(record({ id, assetId: id, value: money, valuedOn: isoDateSchema })),
  importProfiles: z.array(
    record({ id, name: z.string(), mapping: z.record(z.string(), z.unknown()) }),
  ),
  importBatches: z.array(record({ id, accountId: id })),
});
export type ExportData = z.infer<typeof exportDataSchema>;

export const monvoraExportSchema = z
  .object({
    format: z.literal(EXPORT_FORMAT),
    version: z.literal(EXPORT_VERSION),
    exportedAt: z.iso.datetime(),
    /** The database schema it came from (the latest migration). */
    schema: z.string(),
    profile: z.object({
      displayName: z.string().nullable(),
      baseCurrency: z.string().length(3),
      numberLocale: z.string(),
      timezone: z.string(),
      weekStartsOn: z.number().int().min(0).max(6),
    }),
    preferences: z.record(z.string(), z.unknown()),
    data: exportDataSchema,
    counts: z.record(z.string(), z.number().int().nonnegative()),
  })
  .strict()
  .superRefine((e, ctx) => {
    // Every reference points at a record in the same export.
    const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
    const accounts = ids(e.data.accounts);
    const categories = ids(e.data.categories);
    const budgets = ids(e.data.budgets);
    const rules = ids(e.data.recurringRules);
    const goals = ids(e.data.savingsGoals);
    const assets = ids(e.data.manualAssets);
    const check = (ok: boolean, path: (string | number)[], message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path, message });
    };
    e.data.transactions.forEach((t, i) => {
      check(
        accounts.has(t.accountId),
        ['data', 'transactions', i, 'accountId'],
        'Unknown account.',
      );
      if (t.counterAccountId)
        check(
          accounts.has(t.counterAccountId),
          ['data', 'transactions', i, 'counterAccountId'],
          'Unknown account.',
        );
      if (t.categoryId)
        check(
          categories.has(t.categoryId),
          ['data', 'transactions', i, 'categoryId'],
          'Unknown category.',
        );
    });
    e.data.categories.forEach((c, i) => {
      if (c.parentId)
        check(categories.has(c.parentId), ['data', 'categories', i, 'parentId'], 'Unknown parent.');
    });
    e.data.budgetCategories.forEach((b, i) => {
      check(
        budgets.has(b.budgetId),
        ['data', 'budgetCategories', i, 'budgetId'],
        'Unknown budget.',
      );
      check(
        categories.has(b.categoryId),
        ['data', 'budgetCategories', i, 'categoryId'],
        'Unknown category.',
      );
    });
    e.data.budgetLimits.forEach((b, i) =>
      check(budgets.has(b.budgetId), ['data', 'budgetLimits', i, 'budgetId'], 'Unknown budget.'),
    );
    e.data.recurringRules.forEach((r, i) =>
      check(
        accounts.has(r.accountId),
        ['data', 'recurringRules', i, 'accountId'],
        'Unknown account.',
      ),
    );
    e.data.recurringOccurrences.forEach((o, i) =>
      check(rules.has(o.ruleId), ['data', 'recurringOccurrences', i, 'ruleId'], 'Unknown rule.'),
    );
    e.data.debtTerms.forEach((d, i) =>
      check(accounts.has(d.accountId), ['data', 'debtTerms', i, 'accountId'], 'Unknown account.'),
    );
    e.data.debtPayments.forEach((d, i) =>
      check(
        accounts.has(d.accountId),
        ['data', 'debtPayments', i, 'accountId'],
        'Unknown account.',
      ),
    );
    e.data.savingsContributions.forEach((c, i) =>
      check(goals.has(c.goalId), ['data', 'savingsContributions', i, 'goalId'], 'Unknown goal.'),
    );
    e.data.assetValuations.forEach((v, i) =>
      check(assets.has(v.assetId), ['data', 'assetValuations', i, 'assetId'], 'Unknown asset.'),
    );
    e.data.importBatches.forEach((b, i) =>
      check(
        accounts.has(b.accountId),
        ['data', 'importBatches', i, 'accountId'],
        'Unknown account.',
      ),
    );
    for (const [key, rows] of Object.entries(e.data)) {
      check(e.counts[key] === rows.length, ['counts', key], 'Count doesn’t match the records.');
    }
  });
export type MonvoraExport = z.infer<typeof monvoraExportSchema>;
