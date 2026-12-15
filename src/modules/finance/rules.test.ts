import { describe, expect, it } from 'vitest';
import soaSample from '../../../docs/templates/samples/sample_statement_of_accounts.csv?raw';
import finSample from '../../../docs/templates/samples/sample_financials.csv?raw';
import soaBrokenColumn from '../../../docs/templates/samples/broken_statement_of_accounts.csv?raw';
import soaBrokenRows from '../../../docs/templates/samples/broken_statement_of_accounts_rows.csv?raw';
import soaTemplate from '../../../docs/templates/statement_of_accounts.csv?raw';
import finTemplate from '../../../docs/templates/financials.csv?raw';
import { formatAccounting, formatINR, formatINRCompact } from '../../lib/format';
import {
  LAYOUTS,
  checkSheetCsv,
  isStale,
  issueMessage,
  monthNoOf,
  parseSheetAmount,
  roundRupee,
  templateCsv,
  variance,
  verdictOf,
  type Issue,
} from './rules';

const SOA_HEAD = LAYOUTS.statement_of_accounts.join(',');
const FIN_HEAD = LAYOUTS.financials.join(',');
const opts = { fyStart: 2026, asOf: '2026-08-28' };
const cell = (v: string | number) => (String(v).includes(',') ? `"${v}"` : String(v));
const months = (...v: (string | number)[]) => [...v.map(cell), ...Array(12 - v.length).fill('')].join(',');
const soa = (...rows: string[]) => [SOA_HEAD, ...rows].join('\n');
const fin = (...rows: string[]) => [FIN_HEAD, ...rows].join('\n');
const say = (issues: Issue[], source: 'financials' | 'statement_of_accounts' = 'statement_of_accounts') =>
  issues.map((i) => issueMessage(i, LAYOUTS[source]));

describe('money', () => {
  it('rounds to the rupee, halves away from zero, never -0', () => {
    expect(roundRupee(2.5)).toBe(3);
    expect(roundRupee(-2.5)).toBe(-3);
    expect(roundRupee(1234.49)).toBe(1234);
    expect(roundRupee(-0.4)).toBe(0);
    expect(Object.is(roundRupee(-0.4), -0)).toBe(false);
  });

  it('reads sheet amounts with Indian or Western commas, ₹, brackets and minus', () => {
    expect(parseSheetAmount('1,20,000')).toBe(120000);
    expect(parseSheetAmount('120,000')).toBe(120000);
    expect(parseSheetAmount('₹ 4,20,000.50')).toBe(420000.5);
    expect(parseSheetAmount('Rs. 500')).toBe(500);
    expect(parseSheetAmount('(5,000)')).toBe(-5000);
    expect(parseSheetAmount('-5000')).toBe(-5000);
    expect(parseSheetAmount('0')).toBe(0);
    expect(parseSheetAmount('-0')).toBe(0);
  });

  it('refuses lakh shorthand, words and loose punctuation', () => {
    for (const bad of ['1.2L', '12 lakh', 'abc', '1,2,3', '1.234', '5-', '', '1e5']) expect(parseSheetAmount(bad)).toBeNull();
  });

  it('variance is actual minus budget on signed figures; costs are negative', () => {
    // Revenue 17,70,000 against 20,00,000: (2,30,000), worse than budget.
    expect(variance(1770000, 2000000)).toBe(-230000);
    expect(verdictOf(variance(1770000, 2000000))).toBe('unfavourable');
    // Costs (4,70,000) against (5,00,000): spending less is +30,000, better.
    expect(variance(-470000, -500000)).toBe(30000);
    expect(verdictOf(variance(-470000, -500000))).toBe('favourable');
    // Overspending a cost is worse.
    expect(verdictOf(variance(-520000, -500000))).toBe('unfavourable');
    // EBITDA loss (7,00,000) against (7,50,000): a smaller loss is better.
    expect(variance(-700000, -750000)).toBe(50000);
    // No budget, no variance; no actual counts as zero.
    expect(variance(100, null)).toBeNull();
    expect(variance(null, 300)).toBe(-300);
    // Less than half a rupee is on budget.
    expect(verdictOf(0.4)).toBe('on_budget');
    expect(verdictOf(null)).toBeNull();
  });

  it('shows statements the Indian way, costs in brackets', () => {
    expect(formatAccounting(-470000)).toBe('(4,70,000)');
    expect(formatAccounting(1520000)).toBe('15,20,000');
    expect(formatAccounting(0)).toBe('—');
    expect(formatAccounting(-0.4)).toBe('—');
    expect(formatAccounting(-2.5)).toBe('(3)');
    expect(formatAccounting(12345678.5)).toBe('1,23,45,679');
    expect(formatINR(8000000)).toBe('₹80,00,000');
    expect(formatINRCompact(-686000)).toBe('-₹6.9 L');
  });

  it('a snapshot is old after the set number of days', () => {
    expect(isStale('2026-08-28', '2026-10-02', 35)).toBe(false);
    expect(isStale('2026-08-28', '2026-10-03', 35)).toBe(true);
  });

  it('numbers the months of the financial year from April', () => {
    expect(monthNoOf('2026-04-01', 2026)).toBe(1);
    expect(monthNoOf('2026-08-28', 2026)).toBe(5);
    expect(monthNoOf('2027-03-31', 2026)).toBe(12);
    expect(monthNoOf('2027-05-02', 2026)).toBe(14);
    expect(monthNoOf('2026-03-31', 2026)).toBe(0);
  });
});

describe('the column check', () => {
  it('says which column is wrong', () => {
    const r = checkSheetCsv('statement_of_accounts', SOA_HEAD.replace(',jul,', ',July,') + '\nrevenue,CB,actual,1', opts);
    expect(r.rows).toEqual([]);
    expect(say(r.errors)).toEqual(["Column 7 should be 'jul' but is 'July'."]);
  });

  it('names a missing column and an extra one', () => {
    const short = checkSheetCsv('financials', FIN_HEAD.replace(',mar', ''), opts);
    expect(say(short.errors, 'financials')).toEqual(["Column 16 should be 'mar', but the file has only 15 columns."]);
    const long = checkSheetCsv('financials', `${FIN_HEAD},notes`, opts);
    expect(say(long.errors, 'financials')).toEqual(["Column 17 ('notes') is not part of the layout. Remove it."]);
  });

  it('refuses the other sheet’s layout, column by column', () => {
    const r = checkSheetCsv('financials', SOA_HEAD, opts);
    expect(say(r.errors, 'financials')[0]).toBe("Column 1 should be 'measure' but is 'section'.");
  });

  it('accepts column names in any case, and trailing empty header cells', () => {
    const r = checkSheetCsv('statement_of_accounts', `${SOA_HEAD.toUpperCase()},,\nrevenue,CB revenue,actual,${months(100)}`, opts);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(1);
  });

  it('file-level problems', () => {
    expect(say(checkSheetCsv('financials', '', opts).errors)).toEqual(['The first row should hold the column names. It is empty.']);
    expect(say(checkSheetCsv('financials', FIN_HEAD, opts).errors)).toEqual(['The file has column names but no rows.']);
    expect(checkSheetCsv('financials', `${FIN_HEAD}\n"open`, opts).errors[0].code).toBe('unreadable');
  });
});

describe('Statement of accounts rows', () => {
  const good = soa(
    `revenue,CB revenue,actual,${months('3,00,000', '1,00,000', 500000, 100000, 400000)}`,
    `revenue,CB revenue,budget,${months(...Array(12).fill(300000))}`,
    `Cost of delivery,Direct costs,Actual,${months(100000, 50000, 150000, 50000, 120000)}`,
    `operating_expenses,Salaries,actual,${months(400000, 400000, 400000, 400000, 400000)}`,
    `bank,Opening balance,actual,${months(350000)}`,
    `bank,closing_balance,actual,${months(200000, '(10,000)', 6000000, 4000000, 280000)}`,
    ',,,,,,,,,,,,,,',
  );

  it('reads a good file into tidy rows, April first', () => {
    const r = checkSheetCsv('statement_of_accounts', good, opts);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(6);
    expect(r.rows[0]).toEqual({ group: 'revenue', name: 'CB revenue', type: 'actual', value: null, months: [300000, 100000, 500000, 100000, 400000, null, null, null, null, null, null, null] });
    expect(r.rows[2].group).toBe('cost_of_delivery');
    expect(r.rows[2].type).toBe('actual');
    expect(r.rows[4].name).toBe('opening_balance');
    expect(r.rows[5].months[1]).toBe(-10000);
    expect(r.throughNo).toBe(5);
  });

  it('costs must be entered as positive numbers', () => {
    const r = checkSheetCsv('statement_of_accounts', soa(`operating_expenses,Travel,actual,${months(100, '(50)')}`), opts);
    expect(say(r.errors)).toEqual(['Row 2, column 5 (may): enter costs as positive numbers. The Workspace shows them in brackets and takes them away.']);
  });

  it('totals are refused: the Workspace works them out', () => {
    for (const line of ['Total revenue', 'Gross profit', 'EBITDA', 'Net profit']) {
      const r = checkSheetCsv('statement_of_accounts', soa(`revenue,${line},actual,${months(1)}`), opts);
      expect(r.errors[0].code).toBe('total_line');
      expect(say(r.errors)[0]).toContain('Row 2, column 2 (line)');
    }
  });

  it('names a bad amount by row and month', () => {
    const r = checkSheetCsv('statement_of_accounts', soa(`revenue,CB,actual,${months(100, '1.2L')}`), opts);
    expect(say(r.errors)).toEqual(["Row 2, column 5 (may): '1.2L' is not an amount. Use rupees in digits, for example 120000 or 1,20,000."]);
  });

  it('refuses actual figures after the snapshot date, but not budget', () => {
    const late = checkSheetCsv('statement_of_accounts', soa(`revenue,CB,actual,${months(1, 1, 1, 1, 1, 1)}`), opts);
    expect(say(late.errors)).toEqual(['Row 2, column 9 (sep): this is an actual figure for a month after the snapshot date. Check the snapshot date or the column.']);
    expect(checkSheetCsv('statement_of_accounts', soa(`revenue,CB,budget,${months(...Array(12).fill(1))}`), opts).errors).toEqual([]);
  });

  it('checks sections, types, bank lines and repeats', () => {
    const r = checkSheetCsv(
      'statement_of_accounts',
      soa(
        `costs,Rent,actual,${months(1)}`,
        `revenue,CB,forecast,${months(1)}`,
        `bank,Overdraft,actual,${months(1)}`,
        `bank,closing_balance,budget,${months(1)}`,
        `bank,equity_raised,actual,${months(-5)}`,
        `revenue,cb,actual,${months(1)}`,
        `revenue,CB,Actual,${months(2)}`,
        `revenue,,actual,${months(1)}`,
      ),
      opts,
    );
    expect(say(r.errors)).toEqual([
      "Row 2, column 1 (section): 'costs' is not a section the layout knows. Use one of: revenue, cost_of_delivery, operating_expenses, bank.",
      "Row 3, column 3 (type): 'forecast' is not a type the layout knows. Use one of: actual, budget.",
      "Row 4, column 2 (line): 'Overdraft' is not a line the layout knows. Use one of: opening_balance, equity_raised, closing_balance.",
      "Row 5, column 3 (type): bank lines must have type 'actual'.",
      'Row 6, column 4 (apr): this amount must be zero or more.',
      'Row 8: this repeats row 7 (same first three columns).',
      "Row 9, column 2 (line): 'line' is needed.",
    ]);
    expect(r.rows).toEqual([]);
  });

  it('refuses values beyond the layout', () => {
    const r = checkSheetCsv('statement_of_accounts', soa(`revenue,CB,actual,${months(1)},extra`), opts);
    expect(say(r.errors)).toEqual(['Row 2, column 16 (): this row has values beyond the 15 columns of the layout.']);
  });
});

describe('Financials rows', () => {
  const good = fin(
    `revenue,CB delivery,actual,,${months(300000, 100000)}`,
    `revenue,CB delivery,budget,,${months(...Array(12).fill(300000))}`,
    `ebitda,,actual,,${months('(2,00,000)', -300000)}`,
    `cash_balance,,actual,,${months(200000, 420000)}`,
    `confirmed_pipeline,Bear,,"32,00,000",${months()}`,
    `deal,Sample Solar Co,Sample advisory,500000,${months()}`,
    `deal,Demo Water Ltd,,250000,${months()}`,
  );

  it('reads a good file; a deal keeps its engagement name in type', () => {
    const r = checkSheetCsv('financials', good, opts);
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => [x.group, x.name, x.type, x.value])).toEqual([
      ['revenue', 'CB delivery', 'actual', null],
      ['revenue', 'CB delivery', 'budget', null],
      ['ebitda', null, 'actual', null],
      ['cash_balance', null, 'actual', null],
      ['confirmed_pipeline', 'Bear', null, 3200000],
      ['deal', 'Sample Solar Co', 'Sample advisory', 500000],
      ['deal', 'Demo Water Ltd', null, 250000],
    ]);
    expect(r.rows[2].months.slice(0, 2)).toEqual([-200000, -300000]);
    expect(r.throughNo).toBe(2);
  });

  it('checks which columns each measure uses', () => {
    const r = checkSheetCsv(
      'financials',
      fin(
        `revenue,,actual,,${months(1)}`,
        `ebitda,Group,actual,5,${months(1)}`,
        `cash_balance,,budget,,${months(1)}`,
        `confirmed_pipeline,Bear,base,,${months(1)}`,
        `confirmed_pipeline,Bull,,10,${months()}`,
        `deal,Sample Co,,-5,${months()}`,
        `profit,,actual,,${months(1)}`,
      ),
      opts,
    );
    expect(say(r.errors, 'financials')).toEqual([
      "Row 2, column 2 (name): 'name' is needed.",
      'Row 3, column 2 (name): leave the name empty for ebitda.',
      'Row 3, column 4 (value): the value column is only for confirmed_pipeline and deal rows, not ebitda. Put the figures under the months.',
      "Row 4, column 3 (type): cash balance must have type 'actual'.",
      'Row 5, column 3 (type): leave the type empty for confirmed_pipeline.',
      "Row 5, column 4 (value): 'value' is needed.",
      'Row 5, column 5 (apr): confirmed_pipeline has one figure, in the value column. Leave the months empty.',
      'Row 6, column 1 (measure): only one confirmed_pipeline row is allowed.',
      'Row 7, column 4 (value): this amount must be zero or more.',
      "Row 8, column 1 (measure): 'profit' is not a measure the layout knows. Use one of: revenue, ebitda, cash_balance, confirmed_pipeline, deal.",
    ]);
  });
});

describe('templates', () => {
  it('are the header row only, in layout order', () => {
    expect(templateCsv('statement_of_accounts')).toBe(`${SOA_HEAD}\r\n`);
    expect(templateCsv('financials').startsWith('measure,name,type,value,apr,may')).toBe(true);
  });
});

describe('the sample files in docs/templates', () => {
  const nov = { fyStart: 2026, asOf: '2026-11-30' };

  it('the samples pass, actuals to November', () => {
    const s = checkSheetCsv('statement_of_accounts', soaSample, nov);
    expect(s.errors).toEqual([]);
    expect(s.rows).toHaveLength(13);
    expect(s.throughNo).toBe(8);
    const f = checkSheetCsv('financials', finSample, nov);
    expect(f.errors).toEqual([]);
    expect(f.rows.find((r) => r.group === 'confirmed_pipeline')?.value).toBe(1850000);
  });

  it('the broken samples are refused, naming the column', () => {
    expect(say(checkSheetCsv('statement_of_accounts', soaBrokenColumn, nov).errors)).toEqual([
      "Column 7 should be 'jul' but is 'July'.",
    ]);
    expect(say(checkSheetCsv('statement_of_accounts', soaBrokenRows, nov).errors)).toEqual([
      "Row 6, column 2 (line): 'Total revenue' is a total. The Workspace works totals out, so remove this row.",
      'Row 9, column 6 (jun): enter costs as positive numbers. The Workspace shows them in brackets and takes them away.',
    ]);
  });

  it('the templates match the layouts', () => {
    expect(soaTemplate).toBe(templateCsv('statement_of_accounts'));
    expect(finTemplate).toBe(templateCsv('financials'));
  });
});
