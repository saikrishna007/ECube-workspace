import { describe, expect, it } from 'vitest';
import type { SoaLine, SoaTotal } from './api';
import { statementColumns, statementRows } from './statement';

const pad = (...v: (number | null)[]) => [...v, ...Array(12 - v.length).fill(null)] as (number | null)[];
const line = (section: string, name: string, line_no: number, actual: number[], ytdBudget: number): SoaLine => {
  const ytd = actual.reduce((a, b) => a + b, 0);
  return { section, line: name, line_no, actual_months: pad(...actual), budget_months: pad(), ytd_actual: ytd, ytd_budget: ytdBudget, full_year_budget: ytdBudget * 2, variance: ytd - ytdBudget };
};
const total = (key: string, position: number, ytd: number, budget: number): SoaTotal => ({
  key, position, actual_months: pad(ytd), budget_months: pad(), ytd_actual: ytd, ytd_budget: budget, full_year_budget: null, variance: ytd - budget,
});

describe('statement layout', () => {
  const lines = [
    line('operating_expenses', 'Salaries', 4, [-400000], -450000),
    line('revenue', 'CB revenue', 1, [300000], 300000),
    line('cost_of_delivery', 'Direct costs', 3, [-100000], -100000.4),
    line('revenue', 'Advisory', 2, [0], 100000),
  ];
  const totals = [
    total('total_revenue', 1, 300000, 400000),
    total('total_cost_of_delivery', 2, -100000, -100000),
    total('gross_profit', 3, 200000, 300000),
    total('total_operating_expenses', 4, -400000, -450000),
    total('ebitda', 5, -200000, -150000),
  ];

  it('puts each section’s lines, in file order, before its totals', () => {
    const rows = statementRows(lines, totals, 1);
    expect(rows.map((r) => `${r.kind}:${r.label}`)).toEqual([
      'heading:Revenue', 'line:CB revenue', 'line:Advisory', 'total:Total revenue',
      'heading:Cost of delivery', 'line:Direct costs', 'total:Total cost of delivery', 'grand:Gross profit',
      'heading:Operating expenses', 'line:Salaries', 'total:Total operating expenses', 'grand:EBITDA',
    ]);
  });

  it('shows costs and losses in brackets, the Indian way', () => {
    const rows = statementRows(lines, totals, 1);
    const salaries = rows.find((r) => r.label === 'Salaries')!;
    // YTD actual, YTD budget, variance, full year, April
    expect(salaries.cells).toEqual(['(4,00,000)', '(4,50,000)', '50,000', '(9,00,000)', '(4,00,000)']);
    expect(rows.find((r) => r.label === 'EBITDA')!.cells?.slice(0, 3)).toEqual(['(2,00,000)', '(1,50,000)', '(50,000)']);
    expect(rows.find((r) => r.label === 'Advisory')!.cells?.[4]).toBe('—');
  });

  it('says Better or Worse in words; less than a rupee is on budget', () => {
    const rows = statementRows(lines, totals, 1);
    expect(rows.find((r) => r.label === 'Salaries')!.flag).toEqual({ tone: 'good', text: 'Better', title: 'Better than budget' });
    expect(rows.find((r) => r.label === 'Advisory')!.flag).toMatchObject({ tone: 'bad', text: 'Worse' });
    expect(rows.find((r) => r.label === 'EBITDA')!.flag).toMatchObject({ tone: 'bad' });
    expect(rows.find((r) => r.label === 'Direct costs')!.flag).toBeUndefined();
    expect(rows.find((r) => r.label === 'Total cost of delivery')!.flag).toBeUndefined();
  });

  it('leaves out a section total when the section has no lines, but keeps EBITDA', () => {
    const rows = statementRows(lines.filter((l) => l.section !== 'cost_of_delivery'), totals, 1);
    expect(rows.some((r) => r.label === 'Total cost of delivery')).toBe(false);
    expect(rows.some((r) => r.label === 'Gross profit')).toBe(true);
  });

  it('has the year-to-date columns first, then a column per month with actuals', () => {
    expect(statementColumns(['Apr', 'May']).map((c) => c.label)).toEqual(['Actual YTD', 'Budget YTD', 'Variance', 'Budget, full year', 'Apr', 'May']);
    expect(statementRows(lines, totals, 0)[1].cells).toHaveLength(4);
  });
});
