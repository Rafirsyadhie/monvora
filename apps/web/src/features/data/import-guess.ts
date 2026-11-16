import {
  IMPORT_DATE_FORMATS,
  parseImportAmount,
  parseImportDate,
  type CsvDelimiter,
  type ImportDateFormat,
  type ImportMapping,
} from '@monvora/shared';

export interface ColumnOption {
  /** What the mapping stores: the header text, or `#3` when there's no usable header. */
  id: string;
  label: string;
}

/** The file's columns as choices, labelled by header (or position and a sample). */
export function columnOptions(rows: string[][], hasHeader: boolean): ColumnOption[] {
  const width = Math.max(0, ...rows.slice(0, 50).map((r) => r.length));
  const header = hasHeader ? (rows[0] ?? []) : [];
  const sample = rows[hasHeader ? 1 : 0] ?? [];
  const seen = new Set<string>();
  return Array.from({ length: width }, (_, i) => {
    const name = (header[i] ?? '').trim();
    const unique = name !== '' && !seen.has(name.toLowerCase());
    if (unique) seen.add(name.toLowerCase());
    const example = (sample[i] ?? '').trim().slice(0, 24);
    return {
      id: hasHeader && unique ? name : `#${i + 1}`,
      label: hasHeader && name ? name : `Column ${i + 1}${example ? ` (${example})` : ''}`,
    };
  });
}

const KEYWORDS = {
  date: ['date', 'tanggal', 'tgl', 'transaction date', 'posting date', 'value date'],
  amount: ['amount', 'jumlah', 'nominal', 'mutasi', 'value', 'total'],
  debit: ['debit', 'debet', 'withdrawal', 'money out', 'keluar', 'pengeluaran', 'db'],
  credit: ['credit', 'kredit', 'deposit', 'money in', 'masuk', 'pemasukan', 'cr'],
  description: [
    'description',
    'keterangan',
    'deskripsi',
    'uraian',
    'details',
    'remark',
    'memo',
    'narrative',
    'payee',
  ],
  notes: ['notes', 'note', 'catatan'],
  category: ['category', 'kategori'],
  currency: ['currency', 'mata uang', 'ccy', 'curr'],
} as const;

function find(options: ColumnOption[], header: string[], words: readonly string[]): string | null {
  const names = header.map((h) => h.trim().toLowerCase());
  for (const w of words) {
    const i = names.findIndex((n) => n === w);
    if (i !== -1) return options[i]?.id ?? null;
  }
  for (const w of words) {
    if (w.length < 4) continue;
    const i = names.findIndex((n) => n.includes(w));
    if (i !== -1) return options[i]?.id ?? null;
  }
  return null;
}

function columnValues(
  rows: string[][],
  hasHeader: boolean,
  id: string | null,
  options: ColumnOption[],
) {
  if (!id) return [];
  const i = options.findIndex((o) => o.id === id);
  return rows
    .slice(hasHeader ? 1 : 0, 41)
    .map((r) => (r[i] ?? '').trim())
    .filter(Boolean);
}

/** The date format most samples parse with (a stray bad row doesn't decide it). */
export function guessDateFormat(values: string[]): ImportDateFormat {
  let best: ImportDateFormat = 'YYYY-MM-DD';
  let bestCount = 0;
  for (const f of IMPORT_DATE_FORMATS) {
    const n = values.filter((v) => parseImportDate(v, f)).length;
    if (n > bestCount) {
      best = f;
      bestCount = n;
    }
  }
  return best;
}

/** "1.234.567,89" style (comma decimals) or "1,234,567.89" style. */
export function guessDecimalSeparator(values: string[]): '.' | ',' {
  const comma = values.filter(
    (v) => /,\d{1,2}(\s*[A-Za-z]*)?$/.test(v) || /\d\.\d{3}(?!\d)/.test(v),
  ).length;
  const dot = values.filter(
    (v) => /\.\d{1,2}(\s*[A-Za-z]*)?$/.test(v) || /\d,\d{3}(?!\d)/.test(v),
  ).length;
  return comma > dot ? ',' : '.';
}

/** A best first guess at the mapping, for the person to check. */
export function guessMapping(rows: string[][], delimiter: CsvDelimiter): ImportMapping {
  const first = rows[0] ?? [];
  // A header row has no dates or amounts in it.
  const looksLikeData = first.some(
    (c) =>
      IMPORT_DATE_FORMATS.some((f) => parseImportDate(c, f)) || parseImportAmount(c, '.') !== null,
  );
  const hasHeader = !looksLikeData;
  const options = columnOptions(rows, hasHeader);
  const header = hasHeader ? first : [];
  const pick = (k: keyof typeof KEYWORDS) =>
    hasHeader ? find(options, header, KEYWORDS[k]) : null;
  // Without a recognisable header: the first column of dates, the first of amounts.
  const where = (test: (values: string[]) => boolean, except: (string | null)[] = []) =>
    options.find(
      (o) => !except.includes(o.id) && test(columnValues(rows, hasHeader, o.id, options)),
    )?.id ?? null;
  const isDates = (v: string[]) =>
    v.length > 0 && IMPORT_DATE_FORMATS.some((f) => v.every((x) => parseImportDate(x, f)));
  const isAmounts = (v: string[]) =>
    v.length > 0 &&
    v.every((x) => parseImportAmount(x, '.') !== null || parseImportAmount(x, ',') !== null);
  const dateColumn = pick('date') ?? where(isDates) ?? options[0]?.id ?? '#1';
  const debitColumn = pick('debit');
  const creditColumn = pick('credit');
  const keywordAmount = pick('amount');
  const split = !keywordAmount && Boolean(debitColumn && creditColumn);
  const amountColumn = split ? null : (keywordAmount ?? where(isAmounts, [dateColumn]));
  const amountValues = split
    ? [
        ...columnValues(rows, hasHeader, debitColumn, options),
        ...columnValues(rows, hasHeader, creditColumn, options),
      ]
    : columnValues(rows, hasHeader, amountColumn, options);
  return {
    hasHeader,
    delimiter,
    dateColumn,
    dateFormat: guessDateFormat(columnValues(rows, hasHeader, dateColumn, options)),
    amountMode: split ? 'split' : 'signed',
    amountColumn,
    negativeMeans: 'expense',
    debitColumn: split ? debitColumn : null,
    creditColumn: split ? creditColumn : null,
    decimalSeparator: guessDecimalSeparator(amountValues),
    descriptionColumn: pick('description'),
    notesColumn: pick('notes'),
    categoryColumn: pick('category'),
    currencyColumn: pick('currency'),
  };
}
