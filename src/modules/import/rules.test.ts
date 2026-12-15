import { describe, expect, it } from 'vitest';
import { COLUMNS, IMPORT_KINDS, checkCsv, issueMessage, mergeIssues, parseImportAmount, parseImportDate, rowsWithErrors, templateCsv } from './rules';
import { parseCsv } from '../../lib/csv';

const TODAY = '2026-12-15';
const FILES = import.meta.glob('../../../docs/templates/**/*.csv', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const docs = (path: string) => {
  const text = FILES[`../../../docs/templates/${path}`];
  if (text === undefined) throw new Error(`missing ${path}`);
  return text;
};
const codes = (list: { row: number; field: string; code: string }[]) => list.map((i) => `${i.row}:${i.field}:${i.code}`);

describe('templates', () => {
  it.each(IMPORT_KINDS)('docs/templates/%s.csv has exactly the columns the import expects', (kind) => {
    expect(docs(`${kind}.csv`)).toBe(templateCsv(kind));
    expect(parseCsv(templateCsv(kind)).rows[0]).toEqual(COLUMNS[kind].map((c) => c.key));
  });
});

describe('the sample files', () => {
  it.each(IMPORT_KINDS)('sample_%s.csv passes with no problems', (kind) => {
    const r = checkCsv(kind, docs(`samples/sample_${kind}.csv`), TODAY);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.rows.length).toBeGreaterThan(1);
  });

  it('cleans values for the database', () => {
    const r = checkCsv('cb_engagements', docs('samples/sample_cb_engagements.csv'), TODAY);
    expect(r.rows[0]).toMatchObject({ row: 2, amount: '300000', currency: 'INR', type: 'training', last_activity_date: '2026-12-10' });
    expect(r.rows[1]).toMatchObject({ type: 'bespoke', payment_status: 'pending' });
    expect(r.rows[3]).toMatchObject({ payment_status: 'part_paid', currency: 'USD' });
    const sem = checkCsv('sem_engagements', docs('samples/sample_sem_engagements.csv'), TODAY);
    expect(sem.rows[1]).toMatchObject({ instrument: 'debt_equity' });
    const contacts = checkCsv('contacts', docs('samples/sample_contacts.csv'), TODAY);
    expect(contacts.rows[1]).toMatchObject({ last_contacted: '2026-10-12' });
  });

  it('every sample file name is plainly sample data', () => {
    const samples = Object.keys(FILES).filter((f) => f.includes('/samples/'));
    expect(samples.length).toBe(10); // 6 import files and 4 finance files
    for (const f of samples) expect(f.split('/').pop()).toMatch(/^(sample|broken)_/);
  });
});

describe('the deliberately broken files', () => {
  it('broken_companies.csv: every problem is reported, by row', () => {
    const r = checkCsv('companies', docs('samples/broken_companies.csv'), TODAY);
    expect(codes(r.errors)).toEqual(['3:name:required', '4:name:repeated_row', '5:owner_email:bad_email', '6::extra_cells']);
    expect(codes(r.warnings)).toEqual(['1:region:unknown_column']);
    expect(rowsWithErrors(r.errors)).toBe(4);
    expect(issueMessage(r.errors[1])).toBe('The same record as row 2 in this file.');
  });

  it('broken_cb_engagements.csv: types, amounts, dates, currencies, required fields and repeats', () => {
    const r = checkCsv('cb_engagements', docs('samples/broken_cb_engagements.csv'), TODAY);
    expect(codes(r.errors)).toEqual([
      '2:type:bad_type',
      '2:amount:bad_amount',
      '2:next_action_date:bad_date',
      '3:next_action_date:bad_date',
      '3:payment_status:bad_payment',
      '3:currency:currency_needed',
      '4:owner_email:required',
      '4:currency:bad_currency',
      '4:next_action:required',
      '4:last_activity_date:future_date',
      '5:name:repeated_row',
    ]);
  });

  it('a missing required column stops the check at the header', () => {
    const r = checkCsv('contacts', 'name,role\nPriya Sample,CFO\n', TODAY);
    expect(codes(r.errors)).toEqual(['1:company_name:missing_column']);
    expect(r.rows).toEqual([]);
  });

  it('an empty file, a file with only a header, and an unclosed quote are refused', () => {
    expect(codes(checkCsv('companies', '', TODAY).errors)).toEqual(['0::no_header']);
    expect(codes(checkCsv('companies', 'name\n\n\n', TODAY).errors)).toEqual(['0::no_rows']);
    expect(codes(checkCsv('companies', 'name\n"Open', TODAY).errors)).toEqual(['0::unreadable']);
  });

  it('a repeated column in the header is refused', () => {
    expect(codes(checkCsv('companies', 'name,Name\nA,B\n', TODAY).errors)).toEqual(['1:name:repeated_column']);
  });

  it('more than 2,000 rows is refused', () => {
    const text = 'name\n' + Array.from({ length: 2001 }, (_, i) => `Bulk Sample ${i}`).join('\n');
    expect(codes(checkCsv('companies', text, TODAY).errors)).toEqual(['0::too_many_rows']);
  });
});

describe('values', () => {
  it('reads dates written unambiguously, and refuses guesses', () => {
    expect(parseImportDate('2026-12-31')).toBe('2026-12-31');
    expect(parseImportDate('31 Dec 2026')).toBe('2026-12-31');
    expect(parseImportDate('1-Apr-2027')).toBe('2027-04-01');
    expect(parseImportDate('5 September 2026')).toBe('2026-09-05');
    expect(parseImportDate('5 Sept 2026')).toBe('2026-09-05');
    expect(parseImportDate('03/04/2026')).toBeNull();
    expect(parseImportDate('2026-02-30')).toBeNull();
    expect(parseImportDate('31 Decem 2026')).toBeNull();
    expect(parseImportDate('ASAP')).toBeNull();
  });
  it('reads amounts with Indian or Western commas', () => {
    expect(parseImportAmount('3,00,000')).toBe('300000');
    expect(parseImportAmount('1,200,000.50')).toBe('1200000.5');
    expect(parseImportAmount('-5')).toBeNull();
    expect(parseImportAmount('₹5')).toBeNull();
    expect(parseImportAmount('1.234')).toBeNull();
  });
  it('tidies names and lower-cases emails, and accepts header variants', () => {
    const r = checkCsv('companies', 'Name, Owner Email\n"  Sample   Co  ",TEAM.Sample@Gmail.com\n', TODAY);
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({ name: 'Sample Co', owner_email: 'team.sample@gmail.com' });
  });
  it('a currency with no amount is a problem too', () => {
    const r = checkCsv('sem_engagements', 'company_name,stage,owner_email,next_action,size_currency\nX Sample,Prospect,a@b.co,Call,USD\n', TODAY);
    expect(codes(r.errors)).toEqual(['2:size:amount_needed']);
  });
  it('contacts repeated by email at the same company are caught', () => {
    const r = checkCsv('contacts', 'company_name,name,email\nA Sample,One,x@y.co\nA Sample,Two,X@y.co\nB Sample,Three,x@y.co\n', TODAY);
    expect(codes(r.errors)).toEqual(['3:email:repeated_row']);
  });
});

describe('merging the browser and database checks', () => {
  it('shows one reason per cell, preferring the browser check', () => {
    const browser = [{ row: 4, field: 'owner_email', code: 'required' as const }];
    const db = [{ row: 4, field: 'owner_email', code: 'owner_unknown' as const, detail: '' }];
    expect(codes(mergeIssues(browser, db))).toEqual(['4:owner_email:required']);
  });
  it('keeps one copy of each problem, in row order', () => {
    const a = [{ row: 3, field: 'name', code: 'required' as const }];
    const b = [
      { row: 2, field: 'name', code: 'company_exists' as const, detail: 'X' },
      { row: 3, field: 'name', code: 'required' as const },
    ];
    expect(codes(mergeIssues(a, b))).toEqual(['2:name:company_exists', '3:name:required']);
  });
});
