import { describe, expect, it } from 'vitest';
import {
  columnOptions,
  guessDateFormat,
  guessDecimalSeparator,
  guessMapping,
} from './import-guess';

describe('import mapping guess', () => {
  it('maps an Indonesian bank export by its headers', () => {
    const rows = [
      ['Tanggal', 'Keterangan', 'Cabang', 'Mutasi', 'Saldo'],
      ['01/11/2026', 'TRSF E-BANKING', '0000', '4.500.000,00 DB', '10.000.000,00'],
      ['25/11/2026', 'GAJI', '0000', '15.000.000,00 CR', '25.000.000,00'],
    ];
    expect(guessMapping(rows, ',')).toMatchObject({
      hasHeader: true,
      dateColumn: 'Tanggal',
      dateFormat: 'DD/MM/YYYY',
      amountMode: 'signed',
      amountColumn: 'Mutasi',
      decimalSeparator: ',',
      descriptionColumn: 'Keterangan',
      categoryColumn: null,
    });
  });

  it('chooses separate money-out and money-in columns when there is no amount column', () => {
    const rows = [
      ['Date', 'Description', 'Debit', 'Credit', 'Currency'],
      ['2026-11-01', 'Rent', '4,500,000.00', '', 'IDR'],
    ];
    expect(guessMapping(rows, ',')).toMatchObject({
      amountMode: 'split',
      amountColumn: null,
      debitColumn: 'Debit',
      creditColumn: 'Credit',
      dateFormat: 'YYYY-MM-DD',
      decimalSeparator: '.',
      currencyColumn: 'Currency',
    });
  });

  it('treats a file that starts with data as having no header row', () => {
    const rows = [
      ['16/11/2026', 'Coffee', '-45000'],
      ['17/11/2026', 'Lunch', '-60000'],
    ];
    const m = guessMapping(rows, ',');
    expect(m).toMatchObject({
      hasHeader: false,
      dateColumn: '#1',
      amountColumn: '#3',
      dateFormat: 'DD/MM/YYYY',
    });
    expect(columnOptions(rows, false).map((o) => o.label)).toEqual([
      'Column 1 (16/11/2026)',
      'Column 2 (Coffee)',
      'Column 3 (-45000)',
    ]);
  });

  it('names blank and repeated headers by position', () => {
    expect(columnOptions([['Date', '', 'Date']], true).map((o) => o.id)).toEqual([
      'Date',
      '#2',
      '#3',
    ]);
  });

  it('infers date formats and decimal separators from samples', () => {
    expect(guessDateFormat(['11/16/2026', '11/30/2026'])).toBe('MM/DD/YYYY');
    expect(guessDateFormat(['01/02/2026', '30/11/2026'])).toBe('DD/MM/YYYY');
    // One broken row doesn't change the answer.
    expect(guessDateFormat(['01/11/2026', '02/11/2026', '31/02/2026'])).toBe('DD/MM/YYYY');
    expect(guessDecimalSeparator(['1.234,50', '45.000'])).toBe(',');
    expect(guessDecimalSeparator(['1,234.50', '45,000'])).toBe('.');
    expect(guessDecimalSeparator(['45000'])).toBe('.');
  });
});
