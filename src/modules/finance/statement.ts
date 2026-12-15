import { formatAccounting } from '../../lib/format';
import type { StatementColumn, StatementRow } from '../../ui';
import { copy } from '../../copy/en';
import type { SoaLine, SoaTotal } from './api';
import { verdictOf } from './rules';

const t = copy.finance.accounts;

/** Where each total goes: after its section's lines. */
const LAYOUT: { section: 'revenue' | 'cost_of_delivery' | 'operating_expenses'; totals: string[] }[] = [
  { section: 'revenue', totals: ['total_revenue'] },
  { section: 'cost_of_delivery', totals: ['total_cost_of_delivery', 'gross_profit'] },
  { section: 'operating_expenses', totals: ['total_operating_expenses', 'ebitda'] },
];
const GRAND = new Set(['gross_profit', 'ebitda']);

/**
 * Year to date first (actual, budget, variance), so the figures that matter
 * are in view without scrolling; then the full-year budget, then each month
 * from April to the last month with actuals.
 */
export function statementColumns(monthLabels: string[]): StatementColumn[] {
  return [
    { key: 'ytd_actual', label: t.ytdActual },
    { key: 'ytd_budget', label: t.ytdBudget },
    { key: 'variance', label: t.variance },
    { key: 'full_year', label: t.fullYear },
    ...monthLabels.map((label, i) => ({ key: `m${i + 1}`, label })),
  ];
}

/**
 * The statement, in order: each section's lines, then its totals. All figures
 * arrive signed from the database (costs negative), so costs and losses show
 * in brackets. A variance in brackets is worse than budget, and says so in words.
 */
export function statementRows(lines: SoaLine[], totals: SoaTotal[], throughNo: number): StatementRow[] {
  const cells = (f: SoaLine | SoaTotal): string[] => [
    f.ytd_actual === null ? '' : formatAccounting(f.ytd_actual),
    f.ytd_budget === null ? '' : formatAccounting(f.ytd_budget),
    f.variance === null ? '' : formatAccounting(f.variance),
    f.full_year_budget === null ? '' : formatAccounting(f.full_year_budget),
    ...f.actual_months.slice(0, throughNo).map((v) => (v === null ? '' : formatAccounting(v))),
  ];
  const flag = (f: SoaLine | SoaTotal): StatementRow['flag'] => {
    const v = verdictOf(f.variance);
    if (v === null || v === 'on_budget') return undefined;
    return { tone: v === 'favourable' ? 'good' : 'bad', text: t.verdictsShort[v], title: t.verdicts[v] };
  };

  const rows: StatementRow[] = [];
  for (const part of LAYOUT) {
    const mine = lines.filter((l) => l.section === part.section).sort((a, b) => a.line_no - b.line_no);
    if (mine.length > 0) {
      rows.push({ key: `h-${part.section}`, label: t.sections[part.section], kind: 'heading' });
      for (const l of mine) rows.push({ key: `l-${l.section}-${l.line}`, label: l.line, kind: 'line', cells: cells(l), flag: flag(l) });
    }
    for (const key of part.totals) {
      const total = totals.find((x) => x.key === key);
      if (!total) continue;
      // A section total is shown only when the section has lines; gross profit and EBITDA always.
      if (!GRAND.has(key) && mine.length === 0) continue;
      rows.push({ key: `t-${key}`, label: t.totals[key], kind: GRAND.has(key) ? 'grand' : 'total', cells: cells(total), flag: flag(total) });
    }
  }
  return rows;
}
