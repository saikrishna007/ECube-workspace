import { describe, expect, it } from 'vitest';
import { buildCsv, cellValue, fileNameFor, safeText, type ExportColumn } from './exporting';
import { hitLink, KIND_ORDER, MANAGEMENT_KINDS } from './links';
import { EXPORT_COLUMNS } from './exportLists';

describe('safeText', () => {
  it('stops a spreadsheet from running text as a formula', () => {
    expect(safeText('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(safeText('+91 98')).toBe("'+91 98");
    expect(safeText('-x')).toBe("'-x");
    expect(safeText('@cmd')).toBe("'@cmd");
    expect(safeText('\tx')).toBe("'\tx");
  });
  it('leaves ordinary text alone', () => {
    expect(safeText('Sample Solar Co')).toBe('Sample Solar Co');
    expect(safeText('a=b')).toBe('a=b');
  });
});

describe('cellValue', () => {
  const row = { n: '1250000.5', bad: 'abc', d: '2026-04-01T10:00:00+05:30', l: ['a', 'b'], y: true, f: false, e: '', t: '=1+1' };
  it('reads each kind', () => {
    expect(cellValue(row, { key: 'n', header: '', kind: 'number' })).toBe(1250000.5);
    expect(cellValue(row, { key: 'bad', header: '', kind: 'number' })).toBeNull();
    expect(cellValue(row, { key: 'd', header: '', kind: 'date' })).toBe('2026-04-01');
    expect(cellValue(row, { key: 'l', header: '', kind: 'list' })).toBe('a, b');
    expect(cellValue(row, { key: 'y', header: '', kind: 'yesno' })).toBe('Yes');
    expect(cellValue(row, { key: 'f', header: '', kind: 'yesno' })).toBe('No');
    expect(cellValue(row, { key: 'e', header: '' })).toBeNull();
    expect(cellValue(row, { key: 'missing', header: '' })).toBeNull();
    expect(cellValue(row, { key: 't', header: '' })).toBe("'=1+1");
  });
});

describe('buildCsv', () => {
  const cols: ExportColumn[] = [
    { key: 'name', header: 'Name' },
    { key: 'amount', header: 'Amount', kind: 'number' },
  ];
  it('writes a header, quotes commas, quotes and line breaks, and uses Windows line ends', () => {
    const csv = buildCsv(
      [
        { name: 'Plain', amount: 10 },
        { name: 'Comma, Co', amount: null },
        { name: 'Say "hi"\nthere', amount: '2.5' },
      ],
      cols,
    );
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('Name,Amount\r\nPlain,10\r\n"Comma, Co",\r\n"Say ""hi""\nthere",2.5\r\n');
  });
  it('writes only the header for no rows', () => {
    expect(buildCsv([], cols).slice(1)).toBe('Name,Amount\r\n');
  });
});

describe('fileNameFor', () => {
  it('names the file after the list and the day', () => {
    expect(fileNameFor('CB engagements', '2026-12-15', 'csv')).toBe('ECube CB engagements 2026-12-15.csv');
    expect(fileNameFor('Tasks / mine: all', '2026-12-15', 'xlsx')).toBe('ECube Tasks mine all 2026-12-15.xlsx');
  });
});

describe('export columns', () => {
  it('every list has columns with headers and no repeats', () => {
    for (const [list, cols] of Object.entries(EXPORT_COLUMNS)) {
      expect(cols.length, list).toBeGreaterThan(2);
      expect(new Set(cols.map((c) => c.key)).size, list).toBe(cols.length);
      for (const c of cols) expect(c.header, `${list}.${c.key}`).toBeTruthy();
    }
  });
});

describe('search result links', () => {
  const base = { id: 'x1', track: null, link_id: null, on_date: null };
  it('opens each kind in its own module', () => {
    expect(hitLink({ ...base, kind: 'company' })).toBe('/companies/x1');
    expect(hitLink({ ...base, kind: 'contact', link_id: 'c9' })).toBe('/companies/c9');
    expect(hitLink({ ...base, kind: 'engagement', track: 'sem' })).toBe('/sem/x1');
    expect(hitLink({ ...base, kind: 'activity', track: 'cb', link_id: 'e1' })).toBe('/cb/e1');
    expect(hitLink({ ...base, kind: 'activity', on_date: '2026-12-17' })).toBe('/weekly?week=2026-12-14');
    expect(hitLink({ ...base, kind: 'investor' })).toBe('/investors/x1');
    expect(hitLink({ ...base, kind: 'candidate' })).toBe('/candidates/x1');
    expect(hitLink({ ...base, kind: 'compliance' })).toBe('/compliance/x1');
  });
  it('lists every kind once and marks the management-only ones', () => {
    expect(new Set(KIND_ORDER).size).toBe(7);
    expect([...MANAGEMENT_KINDS].sort()).toEqual(['candidate', 'compliance', 'investor']);
  });
});
