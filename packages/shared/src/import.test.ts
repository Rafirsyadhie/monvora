import { describe, expect, it } from 'vitest';
import {
  importMappingSchema,
  normalizeImportRows,
  parseImportAmount,
  parseImportDate,
  type ImportMapping,
} from './import.js';

const base: ImportMapping = {
  hasHeader: true,
  delimiter: ',',
  dateColumn: 'Date',
  dateFormat: 'DD/MM/YYYY',
  amountMode: 'signed',
  amountColumn: 'Amount',
  negativeMeans: 'expense',
  debitColumn: null,
  creditColumn: null,
  decimalSeparator: ',',
  descriptionColumn: 'Description',
  notesColumn: null,
  categoryColumn: null,
  currencyColumn: null,
};

describe('import parsing', () => {
  it('reads dates in each format and refuses impossible ones', () => {
    expect(parseImportDate('16/11/2026', 'DD/MM/YYYY')).toBe('2026-11-16');
    expect(parseImportDate('11/16/2026', 'MM/DD/YYYY')).toBe('2026-11-16');
    expect(parseImportDate('2026-11-16 08:30', 'YYYY-MM-DD')).toBe('2026-11-16');
    expect(parseImportDate('5.1.2026', 'DD.MM.YYYY')).toBe('2026-01-05');
    expect(parseImportDate('31/02/2026', 'DD/MM/YYYY')).toBeNull();
    expect(parseImportDate('16/13/2026', 'DD/MM/YYYY')).toBeNull();
    expect(parseImportDate('2026-11-16', 'DD/MM/YYYY')).toBeNull();
    expect(parseImportDate('yesterday', 'YYYY-MM-DD')).toBeNull();
  });

  it('reads bank amounts exactly', () => {
    expect(parseImportAmount('1.234.567,89', ',')).toBe('1234567.89');
    expect(parseImportAmount('Rp 4.500.000', ',')).toBe('4500000');
    expect(parseImportAmount('-4,500,000.00', '.')).toBe('-4500000.00');
    expect(parseImportAmount('(1,000)', '.')).toBe('-1000');
    expect(parseImportAmount('1.000-', ',')).toBe('-1000');
    expect(parseImportAmount('250.000 DB', ',')).toBe('-250000');
    expect(parseImportAmount('15.000.000,00 CR', ',')).toBe('15000000.00');
    expect(parseImportAmount('$ 12.5', '.')).toBe('12.5');
    expect(parseImportAmount('0,00', ',')).toBe('0.00');
    expect(parseImportAmount('1.23456', '.')).toBeNull(); // more than 4 decimals
    expect(parseImportAmount('abc', '.')).toBeNull();
    expect(parseImportAmount('', '.')).toBeNull();
  });

  it('turns rows into transactions with every problem per line', () => {
    const rows = [
      ['Date', 'Description', 'Amount'],
      ['01/11/2026', 'Rent', '-4.500.000'],
      ['02/11/2026', '  Salary   November  ', '15.000.000'],
      ['', '', ''],
      ['31/11/2026', 'Bad date', '-10'],
      ['03/11/2026', 'Zero', '0'],
      ['04/11/2026', 'Words', 'ten'],
    ];
    const { mappingErrors, lines } = normalizeImportRows(rows, base);
    expect(mappingErrors).toEqual([]);
    expect(lines.map((l) => [l.line, l.date, l.type, l.amount, l.description])).toEqual([
      [2, '2026-11-01', 'expense', '4500000', 'Rent'],
      [3, '2026-11-02', 'income', '15000000', 'Salary November'],
      [5, null, 'expense', '10', 'Bad date'],
      [6, '2026-11-03', null, null, 'Zero'],
      [7, '2026-11-04', null, null, 'Words'],
    ]);
    expect(lines[2]!.errors).toEqual([
      { field: 'date', message: '“31/11/2026” isn’t a date in DD/MM/YYYY format.' },
    ]);
    expect(lines[3]!.errors[0]!.message).toBe('The amount is zero.');
    expect(lines[4]!.errors[0]!.field).toBe('amount');
  });

  it('supports separate money-out and money-in columns, and positional columns', () => {
    const mapping: ImportMapping = {
      ...base,
      hasHeader: false,
      dateColumn: '#1',
      dateFormat: 'YYYY-MM-DD',
      amountMode: 'split',
      amountColumn: null,
      debitColumn: '#3',
      creditColumn: '#4',
      decimalSeparator: '.',
      descriptionColumn: '#2',
      currencyColumn: '#5',
    };
    const { lines } = normalizeImportRows(
      [
        ['2026-11-01', 'Coffee', '45000', '', 'idr'],
        ['2026-11-02', 'Refund', '', '120000', 'IDR'],
        ['2026-11-03', 'Both', '1', '2', 'IDR'],
        ['2026-11-04', 'Neither', '', '', 'RUPIAH'],
      ],
      mapping,
    );
    expect(lines.map((l) => [l.line, l.type, l.amount, l.currency])).toEqual([
      [1, 'expense', '45000', 'IDR'],
      [2, 'income', '120000', 'IDR'],
      [3, null, null, 'IDR'],
      [4, null, null, 'RUPIAH'],
    ]);
    expect(lines[2]!.errors[0]!.message).toBe('Both money in and money out have an amount.');
    expect(lines[3]!.errors.map((e) => e.field)).toEqual(['amount', 'currency']);
  });

  it('reports mapped columns missing from the file, and incomplete mappings', () => {
    const { mappingErrors } = normalizeImportRows([['Tanggal', 'Jumlah']], base);
    expect(mappingErrors).toEqual([
      'Date: there’s no “Date” column in this file.',
      'Amount: there’s no “Amount” column in this file.',
      'Description: there’s no “Description” column in this file.',
    ]);
    // Without a header row, names can't match (only positions).
    const positional = normalizeImportRows([['Date', '2026-11-01', '5']], {
      ...base,
      hasHeader: false,
      dateColumn: '#9',
    });
    expect(positional.mappingErrors).toEqual([
      'Date: column #9 isn’t in this file.',
      'Amount: “Amount” is a header name, but this file has no header row.',
      'Description: “Description” is a header name, but this file has no header row.',
    ]);
    const bad = importMappingSchema.safeParse({ ...base, amountMode: 'split', amountColumn: null });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues.map((i) => i.path[0])).toEqual(['debitColumn', 'creditColumn']);
  });
});
