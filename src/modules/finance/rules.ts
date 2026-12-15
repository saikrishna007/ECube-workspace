import { copy } from '../../copy/en.ts';
import { parseCsv } from '../../lib/csv.ts';

/**
 * Finance sheets: the agreed CSV layouts, the check run before an upload, and
 * the money rules for showing the figures. Pure, no React. The database checks
 * the same rules again (migration 014) and works out every total.
 *
 * The layouts follow the SPOC's demo until the finance owner shares the real
 * sheets (docs/PROGRESS.md). Columns must match exactly and in order, so a
 * changed sheet is refused with the column named, never read wrongly.
 */

export const SOURCES = ['financials', 'statement_of_accounts'] as const;
export type Source = (typeof SOURCES)[number];

export const MONTH_COLUMNS = ['apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec', 'jan', 'feb', 'mar'] as const;

export const LAYOUTS: Record<Source, readonly string[]> = {
  statement_of_accounts: ['section', 'line', 'type', ...MONTH_COLUMNS],
  financials: ['measure', 'name', 'type', 'value', ...MONTH_COLUMNS],
};

export const SOA_SECTIONS = ['revenue', 'cost_of_delivery', 'operating_expenses', 'bank'] as const;
export const BANK_LINES = ['opening_balance', 'equity_raised', 'closing_balance'] as const;
export const FIN_MEASURES = ['revenue', 'ebitda', 'cash_balance', 'confirmed_pipeline', 'deal'] as const;
export const TYPES = ['actual', 'budget'] as const;

export const MAX_ROWS = 500;
export const MAX_FILE_BYTES = 1024 * 1024;

/** One sheet row as saved in the snapshot. months: April first, null when blank. */
export interface SnapshotRow {
  group: string;
  name: string | null;
  type: string | null;
  value: number | null;
  months: (number | null)[];
}

export type IssueCode = keyof typeof copy.finance.issues;

export interface Issue {
  /** Row as in a spreadsheet: 1 is the header, 0 the whole file. */
  row: number;
  /** Column number from 1, or 0 for the whole row. */
  column: number;
  code: IssueCode;
  /** Values for the message, in order. */
  args: string[];
}

export interface CheckResult {
  rows: SnapshotRow[];
  errors: Issue[];
  /** Last month (1 = April) with an actual revenue or cost figure, or 0. */
  throughNo: number;
}

export interface CheckOptions {
  /** Year the financial year starts (2026 for FY27). */
  fyStart: number;
  /** Snapshot date, YYYY-MM-DD. Actual figures after its month are refused. */
  asOf: string;
}

// ---------- Money ----------

/** Rounds to the rupee, halves away from zero: 2.5 -> 3, -2.5 -> -3. */
export function roundRupee(value: number): number {
  const r = Math.sign(value) * Math.round(Math.abs(value));
  return r === 0 ? 0 : r; // no "-0"
}

/**
 * Reads an amount typed in a sheet: Indian or Western commas, an optional ₹ or
 * Rs, up to two decimals. Negative as -5,000 or (5,000). Lakh shorthand such
 * as "1.2L" is refused: it hides the exact figure.
 */
export function parseSheetAmount(raw: string): number | null {
  let v = raw.trim().replace(/^(₹|rs\.?|inr)\s*/i, '');
  let negative = false;
  if (/^\(.*\)$/.test(v)) {
    negative = true;
    v = v.slice(1, -1).trim();
  } else if (v.startsWith('-')) {
    negative = true;
    v = v.slice(1).trim();
  }
  v = v.replace(/^(₹|rs\.?|inr)\s*/i, '');
  if (!/^(\d{1,3}(,\d{2,3})*|\d+)(\.\d{1,2})?$/.test(v)) return null;
  const n = Number(v.replace(/,/g, ''));
  if (!Number.isFinite(n) || n > 1e13) return null;
  return negative && n !== 0 ? -n : n;
}

/** Variance on signed figures (costs negative): actual minus budget. Negative is unfavourable. */
export function variance(actual: number | null, budget: number | null): number | null {
  if (budget === null) return null;
  return (actual ?? 0) - budget;
}

export type Verdict = 'favourable' | 'unfavourable' | 'on_budget';

/** Whether a variance is good or bad, judged after rounding to the rupee. */
export function verdictOf(v: number | null): Verdict | null {
  if (v === null) return null;
  const r = roundRupee(v);
  return r > 0 ? 'favourable' : r < 0 ? 'unfavourable' : 'on_budget';
}

/** True when the snapshot is older than the setting allows. */
export function isStale(asOf: string, today: string, staleDays: number): boolean {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86_400_000);
  return days > staleDays;
}

/** Month number in the financial year (1 = April) of a date, or 0 before April of fyStart. */
export function monthNoOf(date: string, fyStart: number): number {
  const [y, m] = date.split('-').map(Number);
  const n = (y - fyStart) * 12 + m - 3;
  return n < 1 ? 0 : n;
}

// ---------- The check ----------

const squash = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, '_');
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
const TOTAL_LINE = /^(total\b|gross profit|ebitda|net )/i;

/**
 * Checks a CSV export against the agreed layout. Every problem names its row
 * and column. Nothing reaches the database unless this finds no problem.
 */
export function checkSheetCsv(source: Source, text: string, opts: CheckOptions): CheckResult {
  const errors: Issue[] = [];
  const fail = (issue: Issue): CheckResult => ({ rows: [], errors: [issue], throughNo: 0 });
  const parsed = parseCsv(text);
  if (parsed.error) return fail({ row: 0, column: 0, code: 'unreadable', args: [] });

  const [header, ...body] = parsed.rows;
  if (!header || header.every((h) => h.trim() === '')) return fail({ row: 0, column: 0, code: 'no_header', args: [] });

  // Columns: exactly the layout, in order. Trailing empty header cells are ignored.
  const layout = LAYOUTS[source];
  let width = header.length;
  while (width > 0 && header[width - 1].trim() === '') width--;
  for (let i = 0; i < Math.max(width, layout.length); i++) {
    const got = i < width ? header[i].trim() : null;
    const want = layout[i];
    if (want === undefined) errors.push({ row: 1, column: i + 1, code: 'extra_column', args: [String(i + 1), got ?? ''] });
    else if (got === null) errors.push({ row: 1, column: i + 1, code: 'missing_column', args: [String(i + 1), want, String(width)] });
    else if (squash(got) !== want) errors.push({ row: 1, column: i + 1, code: 'wrong_column', args: [String(i + 1), want, got] });
  }
  if (errors.length > 0) return { rows: [], errors, throughNo: 0 };

  const monthStart = layout.length - 12;
  const lastAllowed = monthNoOf(opts.asOf, opts.fyStart);
  const rows: SnapshotRow[] = [];
  const seen = new Map<string, number>();
  let pipelines = 0;
  let throughNo = 0;

  body.forEach((cells, i) => {
    const r = i + 2;
    if (cells.every((c) => c.trim() === '')) return;
    const at = (col: number) => (cells[col - 1] ?? '').trim();
    const err = (column: number, code: IssueCode, ...args: string[]) => errors.push({ row: r, column, code, args });
    const before = errors.length;
    if (cells.length > layout.length && cells.slice(layout.length).some((c) => c.trim() !== '')) {
      err(layout.length + 1, 'extra_cells', String(layout.length));
    }

    // Months
    const months: (number | null)[] = [];
    for (let m = 0; m < 12; m++) {
      const col = monthStart + m + 1;
      const raw = at(col);
      if (raw === '') {
        months.push(null);
        continue;
      }
      const n = parseSheetAmount(raw);
      if (n === null) {
        err(col, 'bad_amount', layout[col - 1], raw);
        months.push(null);
      } else months.push(n);
    }
    const filled = months.some((x) => x !== null);
    const firstNegative = months.findIndex((x) => x !== null && x < 0);
    const negativeAt = (code: IssueCode) => err(monthStart + firstNegative + 1, code, layout[monthStart + firstNegative]);

    const group = squash(at(1));
    let name: string | null = tidy(at(2)) || null;
    const typeRaw = tidy(at(3));
    let type: string | null = typeRaw ? squash(typeRaw) : null;
    let value: number | null = null;

    if (source === 'statement_of_accounts') {
      if (!group) err(1, 'required', 'section');
      else if (!(SOA_SECTIONS as readonly string[]).includes(group)) err(1, 'bad_choice', 'section', at(1), SOA_SECTIONS.join(', '));
      if (!name) err(2, 'required', 'line');
      else if (name.length > 200) err(2, 'too_long', 'line', '200');
      else if (TOTAL_LINE.test(name)) err(2, 'total_line', name);
      if (group === 'bank') {
        const key = name ? squash(name) : '';
        if (name && !(BANK_LINES as readonly string[]).includes(key)) err(2, 'bad_choice', 'line', name, BANK_LINES.join(', '));
        else name = key || null;
        if (type !== 'actual') err(3, 'bank_actual', typeRaw || '');
        if (key === 'equity_raised' && firstNegative >= 0) negativeAt('negative');
      } else if (group) {
        if (!type) err(3, 'required', 'type');
        else if (!(TYPES as readonly string[]).includes(type)) err(3, 'bad_choice', 'type', typeRaw, TYPES.join(', '));
        if (firstNegative >= 0) negativeAt(group === 'revenue' ? 'negative' : 'negative_cost');
      }
    } else {
      if (!group) err(1, 'required', 'measure');
      else if (!(FIN_MEASURES as readonly string[]).includes(group)) err(1, 'bad_choice', 'measure', at(1), FIN_MEASURES.join(', '));
      const valueRaw = at(4);
      if (valueRaw !== '') {
        value = parseSheetAmount(valueRaw);
        if (value === null) err(4, 'bad_amount', 'value', valueRaw);
      }
      if (name && name.length > 200) err(2, 'too_long', 'name', '200');
      if (group === 'revenue' || group === 'ebitda' || group === 'cash_balance') {
        if (valueRaw !== '') err(4, 'value_not_used', group);
        if (group === 'revenue' && !name) err(2, 'required', 'name');
        if (group !== 'revenue' && name) err(2, 'name_not_used', group);
        if (group === 'cash_balance') {
          if (type !== 'actual') err(3, 'cash_actual', typeRaw);
        } else if (!type) err(3, 'required', 'type');
        else if (!(TYPES as readonly string[]).includes(type)) err(3, 'bad_choice', 'type', typeRaw, TYPES.join(', '));
        if (group === 'revenue' && firstNegative >= 0) negativeAt('negative');
      } else if (group === 'confirmed_pipeline' || group === 'deal') {
        if (!name) err(2, 'required', 'name');
        if (valueRaw === '') err(4, 'required', 'value');
        else if (value !== null && value < 0) err(4, 'negative', 'value');
        if (filled) err(monthStart + 1 + months.findIndex((x) => x !== null), 'months_not_used', group);
        if (group === 'confirmed_pipeline') {
          if (type) err(3, 'type_not_used', group);
          pipelines++;
          if (pipelines > 1) err(1, 'one_pipeline');
        } else {
          type = typeRaw || null; // a deal's type column holds the engagement name
          if (type && type.length > 200) err(3, 'too_long', 'type', '200');
        }
      }
    }

    // Actual figures cannot come after the snapshot date.
    if (type === 'actual') {
      const late = months.findIndex((x, m) => x !== null && m + 1 > lastAllowed);
      if (late >= 0) err(monthStart + late + 1, 'after_snapshot', layout[monthStart + late]);
    }

    // The same line twice.
    if (group) {
      const key = `${group}|${(name ?? '').toLowerCase()}|${(type ?? '').toLowerCase()}`;
      const first = seen.get(key);
      if (first !== undefined) err(0, 'repeated_row', String(first));
      else seen.set(key, r);
    }

    if (errors.length === before) {
      rows.push({ group, name, type, value, months });
      const counts = source === 'statement_of_accounts' ? group !== 'bank' : group === 'revenue';
      if (counts && type === 'actual') {
        months.forEach((x, m) => {
          if (x !== null && m + 1 > throughNo) throughNo = m + 1;
        });
      }
    }
  });

  if (rows.length === 0 && errors.length === 0) errors.push({ row: 0, column: 0, code: 'no_rows', args: [] });
  if (body.length > MAX_ROWS) errors.push({ row: 0, column: 0, code: 'too_many_rows', args: [String(MAX_ROWS)] });
  errors.sort((a, b) => a.row - b.row || a.column - b.column);
  return { rows: errors.length ? [] : rows, errors, throughNo: errors.length ? 0 : throughNo };
}

/** Plain words for one problem, with its row and column. */
export function issueMessage(issue: Issue, layout: readonly string[]): string {
  const say = copy.finance.issues[issue.code] as (...args: string[]) => string;
  const text = say(...issue.args);
  if (issue.row <= 1) return text;
  if (issue.column === 0) return copy.finance.atRow(issue.row, text);
  return copy.finance.atCell(issue.row, issue.column, layout[issue.column - 1] ?? '', text);
}

/** The CSV a person downloads: the header row only. */
export function templateCsv(source: Source): string {
  return `${LAYOUTS[source].join(',')}\r\n`;
}
