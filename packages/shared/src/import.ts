import { z } from 'zod';
import { CSV_DELIMITERS } from './csv.js';
import type { CurrencyCode } from './currency.js';

/** The most rows one import may hold. */
export const MAX_IMPORT_ROWS = 2000;
/** The largest file the browser will read. */
export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;

export const IMPORT_DATE_FORMATS = [
  'YYYY-MM-DD',
  'DD/MM/YYYY',
  'MM/DD/YYYY',
  'DD-MM-YYYY',
  'DD.MM.YYYY',
  'YYYY/MM/DD',
] as const;
export type ImportDateFormat = (typeof IMPORT_DATE_FORMATS)[number];

/** A column by its header text, or `#3` for the third column of a file without headers. */
const column = z.string().trim().min(1, 'Choose a column.').max(120);

export const importMappingSchema = z
  .object({
    hasHeader: z.boolean(),
    delimiter: z.enum(CSV_DELIMITERS),
    dateColumn: column,
    dateFormat: z.enum(IMPORT_DATE_FORMATS),
    /** One column with signed amounts, or separate money-out and money-in columns. */
    amountMode: z.enum(['signed', 'split']),
    amountColumn: column.nullable(),
    /** In a signed column, what a negative amount means. */
    negativeMeans: z.enum(['expense', 'income']),
    debitColumn: column.nullable(),
    creditColumn: column.nullable(),
    decimalSeparator: z.enum(['.', ',']),
    descriptionColumn: column.nullable(),
    notesColumn: column.nullable(),
    categoryColumn: column.nullable(),
    currencyColumn: column.nullable(),
  })
  .strict()
  .superRefine((m, ctx) => {
    if (m.amountMode === 'signed' && !m.amountColumn) {
      ctx.addIssue({
        code: 'custom',
        path: ['amountColumn'],
        message: 'Choose the amount column.',
      });
    }
    if (m.amountMode === 'split') {
      if (!m.debitColumn) {
        ctx.addIssue({
          code: 'custom',
          path: ['debitColumn'],
          message: 'Choose the money-out column.',
        });
      }
      if (!m.creditColumn) {
        ctx.addIssue({
          code: 'custom',
          path: ['creditColumn'],
          message: 'Choose the money-in column.',
        });
      }
    }
  });
export type ImportMapping = z.infer<typeof importMappingSchema>;

const profileName = z
  .string()
  .trim()
  .min(1, 'Give the profile a name.')
  .max(60, 'Use 60 characters or fewer.');
export const createImportProfileSchema = z
  .object({ name: profileName, mapping: importMappingSchema })
  .strict();
export const updateImportProfileSchema = z
  .object({
    name: profileName.optional(),
    mapping: importMappingSchema.optional(),
    version: z.number().int().positive(),
  })
  .strict();
export type CreateImportProfileInput = z.infer<typeof createImportProfileSchema>;
export type UpdateImportProfileInput = z.infer<typeof updateImportProfileSchema>;

export interface ImportProfileDto {
  id: string;
  name: string;
  mapping: ImportMapping;
  version: number;
}

export const importRequestSchema = z
  .object({
    accountId: z.uuid(),
    fileName: z.string().trim().max(200).default(''),
    mapping: importMappingSchema,
    /** The file's rows as parsed, header included when `hasHeader`. */
    rows: z
      .array(z.array(z.string().max(2000)).max(60, 'Use a file with 60 columns or fewer.'))
      .min(1, 'The file has no rows.')
      .max(MAX_IMPORT_ROWS + 1, `Import at most ${MAX_IMPORT_ROWS} rows at a time.`),
    /** Used when a row has no category, or one that doesn't match. */
    defaultExpenseCategoryId: z.uuid(),
    defaultIncomeCategoryId: z.uuid(),
  })
  .strict();
export type ImportRequest = z.infer<typeof importRequestSchema>;

export const importCommitSchema = importRequestSchema
  .extend({
    /** File line numbers to import: ready rows, plus duplicates the person chose. */
    include: z
      .array(z.number().int().positive())
      .min(1, 'Choose at least one row to import.')
      .max(MAX_IMPORT_ROWS),
    /**
     * Included lines the person saw flagged as duplicates and kept anyway. A
     * line that has become a duplicate since the preview (e.g. a double submit)
     * stops the whole import instead.
     */
    confirmDuplicates: z.array(z.number().int().positive()).max(MAX_IMPORT_ROWS).default([]),
  })
  .strict();
export type ImportCommit = z.infer<typeof importCommitSchema>;

export type ImportField = 'date' | 'amount' | 'currency' | 'category' | 'row';

export interface ImportIssue {
  field: ImportField;
  message: string;
}

export interface ImportPreviewLine {
  /** Line number in the file (1 = first line). */
  line: number;
  date: string | null;
  type: 'income' | 'expense' | null;
  /** Positive, in the account's currency. */
  amount: string | null;
  description: string;
  notes: string | null;
  category: { id: string; name: string; matched: boolean } | null;
  status: 'ready' | 'duplicate' | 'error';
  errors: ImportIssue[];
  /** An existing transaction with the same date, type and amount on this account. */
  duplicateOf: { id: string; date: string; description: string } | null;
  /** An earlier line of this file with the same date, type, amount and description. */
  duplicateLine: number | null;
}

export interface ImportPreview {
  account: { id: string; name: string; currency: CurrencyCode };
  /** Problems with the mapping itself (e.g. a column missing from the file). */
  mappingErrors: string[];
  lines: ImportPreviewLine[];
  summary: { rows: number; ready: number; duplicates: number; errors: number };
}

export interface ImportResult {
  batchId: string;
  imported: number;
  /** Rows in the file that weren't imported (duplicates left out, errors). */
  skipped: number;
}

export interface ImportBatchDto {
  id: string;
  fileName: string;
  account: { id: string; name: string };
  rowCount: number;
  importedCount: number;
  /** Its transactions that still exist. */
  remaining: number;
  createdAt: string;
}

// ── Normalising rows (shared by the browser preview and the server) ─────────

export interface NormalizedImportLine {
  line: number;
  date: string | null;
  type: 'income' | 'expense' | null;
  amount: string | null;
  description: string;
  notes: string | null;
  category: string | null;
  currency: string | null;
  errors: ImportIssue[];
}

const DATE_PATTERNS: Record<
  ImportDateFormat,
  { re: RegExp; order: ['y' | 'm' | 'd', 'y' | 'm' | 'd', 'y' | 'm' | 'd'] }
> = {
  'YYYY-MM-DD': { re: /^(\d{4})-(\d{1,2})-(\d{1,2})$/, order: ['y', 'm', 'd'] },
  'DD/MM/YYYY': { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: ['d', 'm', 'y'] },
  'MM/DD/YYYY': { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, order: ['m', 'd', 'y'] },
  'DD-MM-YYYY': { re: /^(\d{1,2})-(\d{1,2})-(\d{4})$/, order: ['d', 'm', 'y'] },
  'DD.MM.YYYY': { re: /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, order: ['d', 'm', 'y'] },
  'YYYY/MM/DD': { re: /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, order: ['y', 'm', 'd'] },
};

/** A calendar date in the given format as YYYY-MM-DD, or null if it isn't one. */
export function parseImportDate(raw: string, format: ImportDateFormat): string | null {
  const value = raw.trim().split(/[ T]/)[0] ?? ''; // ignore a time part
  const { re, order } = DATE_PATTERNS[format];
  const m = re.exec(value);
  if (!m) return null;
  const parts = { y: 0, m: 0, d: 0 };
  order.forEach((key, i) => (parts[key] = Number(m[i + 1])));
  if (parts.y < 1900 || parts.y > 2100 || parts.m < 1 || parts.m > 12 || parts.d < 1) return null;
  const last = new Date(Date.UTC(parts.y, parts.m, 0)).getUTCDate();
  if (parts.d > last) return null;
  return `${parts.y}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}`;
}

/**
 * A bank amount as a signed decimal string: thousands separators, currency
 * symbols and spaces removed; (1.000), 1.000- and "1.000 DB" are negative,
 * "1.000 CR" positive. Null when it isn't a number with at most 4 decimals.
 */
export function parseImportAmount(raw: string, decimalSeparator: '.' | ','): string | null {
  let s = raw.trim().replace(/\u00a0/g, ' ');
  if (s === '') return null;
  let negative = false;
  const marker = /\s*\b(CR|DR|DB|D|K|C)\.?$/i.exec(s);
  if (marker) {
    const m = marker[1]!.toUpperCase();
    negative = m === 'DR' || m === 'DB' || m === 'D';
    s = s.slice(0, marker.index);
  }
  if (/^\(.*\)$/.test(s)) {
    negative = !negative;
    s = s.slice(1, -1);
  }
  s = s.replace(/[^\d.,+-]/g, ''); // currency symbols, spaces, apostrophes
  if (s.endsWith('-')) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  const thousands = decimalSeparator === '.' ? ',' : '.';
  s = s.split(thousands).join('');
  if (decimalSeparator === ',') s = s.replace(',', '.');
  if (!/^\d+(\.\d{1,4})?$/.test(s)) return null;
  s = s.replace(/^0+(?=\d)/, '');
  return negative && !/^0+(\.0+)?$/.test(s) ? `-${s}` : s;
}

const isZero = (v: string) => /^-?0+(\.0+)?$/.test(v);

/**
 * Finds each mapped column in the file; returns indexes and what couldn't be
 * found. Without a header row only positions (`#3`) can match.
 */
export function resolveImportColumns(
  header: string[] | null,
  width: number,
  mapping: ImportMapping,
) {
  const errors: string[] = [];
  const index = (name: string | null, label: string): number | null => {
    if (!name) return null;
    if (/^#\d+$/.test(name)) {
      const i = Number(name.slice(1)) - 1;
      if (i >= width) {
        errors.push(`${label}: column ${name} isn’t in this file.`);
        return null;
      }
      return i;
    }
    if (!header) {
      errors.push(`${label}: “${name}” is a header name, but this file has no header row.`);
      return null;
    }
    const i = header.findIndex((h) => h.trim().toLowerCase() === name.trim().toLowerCase());
    if (i === -1) errors.push(`${label}: there’s no “${name}” column in this file.`);
    return i === -1 ? null : i;
  };
  return {
    errors,
    date: index(mapping.dateColumn, 'Date'),
    amount: mapping.amountMode === 'signed' ? index(mapping.amountColumn, 'Amount') : null,
    debit: mapping.amountMode === 'split' ? index(mapping.debitColumn, 'Money out') : null,
    credit: mapping.amountMode === 'split' ? index(mapping.creditColumn, 'Money in') : null,
    description: index(mapping.descriptionColumn, 'Description'),
    notes: index(mapping.notesColumn, 'Notes'),
    category: index(mapping.categoryColumn, 'Category'),
    currency: index(mapping.currencyColumn, 'Currency'),
  };
}

/**
 * The file's data rows as transactions to be: date, income or expense,
 * positive amount, text fields, and every problem found, per line.
 */
export function normalizeImportRows(rows: string[][], mapping: ImportMapping) {
  const header = mapping.hasHeader ? (rows[0] ?? []) : null;
  const width = Math.max(0, ...rows.map((r) => r.length));
  const cols = resolveImportColumns(header, width, mapping);
  const data = mapping.hasHeader ? rows.slice(1) : rows;
  const offset = mapping.hasHeader ? 2 : 1;
  const cell = (row: string[], i: number | null) => (i === null ? '' : (row[i] ?? '').trim());
  const lines: NormalizedImportLine[] = [];
  data.forEach((row, n) => {
    if (row.every((c) => c.trim() === '')) return;
    const errors: ImportIssue[] = [];
    const rawDate = cell(row, cols.date);
    const date = rawDate ? parseImportDate(rawDate, mapping.dateFormat) : null;
    if (!rawDate) errors.push({ field: 'date', message: 'The date is missing.' });
    else if (!date)
      errors.push({
        field: 'date',
        message: `“${rawDate}” isn’t a date in ${mapping.dateFormat} format.`,
      });

    let type: 'income' | 'expense' | null = null;
    let amount: string | null = null;
    if (mapping.amountMode === 'signed') {
      const raw = cell(row, cols.amount);
      const value = raw ? parseImportAmount(raw, mapping.decimalSeparator) : null;
      if (!raw) errors.push({ field: 'amount', message: 'The amount is missing.' });
      else if (value === null)
        errors.push({ field: 'amount', message: `“${raw}” isn’t an amount (at most 4 decimals).` });
      else if (isZero(value)) errors.push({ field: 'amount', message: 'The amount is zero.' });
      else {
        const negative = value.startsWith('-');
        amount = negative ? value.slice(1) : value;
        type = negative === (mapping.negativeMeans === 'expense') ? 'expense' : 'income';
      }
    } else {
      const rawOut = cell(row, cols.debit);
      const rawIn = cell(row, cols.credit);
      const out = rawOut ? parseImportAmount(rawOut, mapping.decimalSeparator) : null;
      const inn = rawIn ? parseImportAmount(rawIn, mapping.decimalSeparator) : null;
      const outSet = out !== null && !isZero(out);
      const inSet = inn !== null && !isZero(inn);
      if ((rawOut && out === null) || (rawIn && inn === null)) {
        errors.push({
          field: 'amount',
          message: `“${rawOut || rawIn}” isn’t an amount (at most 4 decimals).`,
        });
      } else if (outSet && inSet) {
        errors.push({ field: 'amount', message: 'Both money in and money out have an amount.' });
      } else if (!outSet && !inSet) {
        errors.push({ field: 'amount', message: 'There’s no amount in money in or money out.' });
      } else {
        type = outSet ? 'expense' : 'income';
        amount = (outSet ? out! : inn!).replace(/^-/, '');
      }
    }

    const rawCurrency = cell(row, cols.currency).toUpperCase();
    if (rawCurrency && !/^[A-Z]{3}$/.test(rawCurrency)) {
      errors.push({ field: 'currency', message: `“${rawCurrency}” isn’t a currency code.` });
    }
    lines.push({
      line: n + offset,
      date,
      type,
      amount,
      description: cell(row, cols.description).replace(/\s+/g, ' ').slice(0, 140),
      notes: cell(row, cols.notes).slice(0, 1000) || null,
      category: cell(row, cols.category) || null,
      currency: rawCurrency || null,
      errors,
    });
  });
  return { mappingErrors: cols.errors, lines };
}
