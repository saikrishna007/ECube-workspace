import { describe, expect, it } from 'vitest';
import { backupCell, buildBackupXlsx, columnsOf, incomplete } from './backup';
import { copy } from '../../copy/en';

describe('Export all', () => {
  it('keeps values exact: numbers, yes/no, text, lists and objects as JSON, empty as empty', () => {
    expect(backupCell(1250000.5)).toBe(1250000.5);
    expect(backupCell(false)).toBe(false);
    expect(backupCell('Sample Solar Co')).toBe('Sample Solar Co');
    expect(backupCell(['a', 'b'])).toBe('["a","b"]');
    expect(backupCell({ list: 'cb' })).toBe('{"list":"cb"}');
    expect(backupCell(null)).toBeNull();
    expect(backupCell(undefined)).toBeNull();
    expect(backupCell('2026-12-15T06:00:00+00:00')).toBe('2026-12-15T06:00:00+00:00');
  });

  it('never lets a value run as a spreadsheet formula', () => {
    expect(backupCell('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(backupCell('+91 98')).toBe(`'+91 98`);
  });

  it('takes every column from the rows, in the order first seen', () => {
    expect(columnsOf([{ id: 1, name: 'a' }, { id: 2, deleted_at: 'x' }])).toEqual(['id', 'name', 'deleted_at']);
    expect(columnsOf([])).toEqual([]);
    expect(columnsOf([{ name: 'a', id: 1 }], ['id', 'name', 'deleted_at'])).toEqual(['id', 'name', 'deleted_at']);
    expect(columnsOf([{ id: 1, extra: 2 }], ['id'])).toEqual(['id', 'extra']);
  });

  it('says which tables did not read in full', () => {
    expect(incomplete([{ name: 'tasks', expected: 2, rows: [{}, {}] }, { name: 'companies', expected: 3, rows: [{}] }])).toEqual(['companies']);
  });

  it('makes a workbook with a contents sheet and one sheet per table, all rows and columns', async () => {
    const tables = [
      { name: 'companies', expected: 2, rows: [{ id: 'c1', name: 'Sample Solar Co', deleted_at: null }, { id: 'c2', name: 'Sample Wind Ltd', deleted_at: '2026-12-01T00:00:00+00:00' }] },
      { name: 'saved_views', columns: ['id', 'name'], expected: 0, rows: [] },
    ];
    const blob = await buildBackupXlsx(tables, { when: '15 Dec 2026, 11:30 am', by: 'Mgmt Sample' }, copy.admin.backup);
    const { default: ExcelJS } = await import('exceljs');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await blob.arrayBuffer());
    expect(book.worksheets.map((w) => w.name)).toEqual(['Contents', 'companies', 'saved_views']);
    const contents = book.getWorksheet('Contents')!;
    expect(contents.getRow(2).values).toEqual([undefined, 'companies', 2]);
    expect(contents.getRow(3).values).toEqual([undefined, 'saved_views', 0]);
    const companies = book.getWorksheet('companies')!;
    expect(companies.getRow(1).values).toEqual([undefined, 'id', 'name', 'deleted_at']);
    expect(companies.rowCount).toBe(3);
    expect(companies.getRow(3).getCell(3).value).toBe('2026-12-01T00:00:00+00:00');
    expect(book.getWorksheet('saved_views')!.getRow(1).values).toEqual([undefined, 'id', 'name']);
  });
});
