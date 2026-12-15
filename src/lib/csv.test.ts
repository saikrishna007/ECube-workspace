import { describe, expect, it } from 'vitest';
import { parseCsv, toCsv } from './csv';

describe('parseCsv', () => {
  it('reads plain rows with LF or CRLF line ends', () => {
    expect(parseCsv('a,b\n1,2\n').rows).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a,b\r\n1,2').rows).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('handles quotes, commas, doubled quotes and line breaks inside quotes', () => {
    const t = parseCsv('name,notes\r\n"Sample, Co","He said ""hi""\nthen left"\r\n');
    expect(t.rows).toEqual([['name', 'notes'], ['Sample, Co', 'He said "hi"\nthen left']]);
  });
  it("drops Excel's byte-order mark", () => {
    expect(parseCsv('﻿name\nX').rows[0]).toEqual(['name']);
  });
  it('keeps empty cells', () => {
    expect(parseCsv('a,,c\n').rows).toEqual([['a', '', 'c']]);
  });
  it('reports a quote that is never closed', () => {
    expect(parseCsv('a\n"open').error).toBe('unclosed_quote');
  });
  it('writes what it reads', () => {
    const rows = [['name', 'notes'], ['Sample, Co', 'A "quote"'], ['Plain', '']];
    expect(parseCsv(toCsv(rows)).rows).toEqual(rows);
  });
});
