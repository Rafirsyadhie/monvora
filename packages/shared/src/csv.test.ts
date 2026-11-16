import { describe, expect, it } from 'vitest';
import { csvField, detectDelimiter, parseCsv, safeCsvText, toCsv } from './csv.js';

describe('csv', () => {
  it('parses quotes, doubled quotes, line breaks in quotes, CRLF and a BOM', () => {
    const text =
      '\uFEFFDate,Description,Amount\r\n2026-11-01,"Rent, November",-4500000\r\n2026-11-02,"He said ""hi""\nthen left",120\r\n\r\n';
    expect(parseCsv(text).rows).toEqual([
      ['Date', 'Description', 'Amount'],
      ['2026-11-01', 'Rent, November', '-4500000'],
      ['2026-11-02', 'He said "hi"\nthen left', '120'],
    ]);
  });

  it('detects the delimiter from the first lines', () => {
    expect(detectDelimiter('a;b;c\n1;2,5;3\n')).toBe(';');
    expect(detectDelimiter('a\tb\n1\t2\n')).toBe('\t');
    expect(detectDelimiter('"x,y";b\n1;2\n')).toBe(';');
    expect(detectDelimiter('single column\n')).toBe(',');
  });

  it('keeps empty fields and skips empty lines', () => {
    expect(parseCsv('a,,c\n\n,,\n1,2,3', ',').rows).toEqual([
      ['a', '', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('writes fields that round-trip, and defuses spreadsheet formulas', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "x"')).toBe('"say ""x"""');
    expect(csvField(' padded ')).toBe('" padded "');
    const rows = [['a,b', 'c\nd', 'e"f']];
    expect(parseCsv(toCsv(rows), ',').rows).toEqual(rows);
    expect(safeCsvText('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(safeCsvText('+62 811')).toBe(`'+62 811`);
    expect(safeCsvText('@sum')).toBe(`'@sum`);
    expect(safeCsvText('Coffee')).toBe('Coffee');
  });
});
