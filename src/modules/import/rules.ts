import { copy } from '../../copy/en.ts';
import { parseCsv, toCsv } from '../../lib/csv.ts';

/**
 * Checks a CSV file before anything reaches the database: the columns, the
 * required fields, the formats, and rows repeated inside the file. The result
 * is cleaned rows for import_rows(), plus problems by row number as people see
 * them in a spreadsheet (the header is row 1).
 *
 * The database then checks what only it can: companies already there, stages,
 * owners and close names. It also enforces every rule below again.
 *
 * This file and the two it imports have no other imports, so
 * scripts/import/dry-run.mjs can run them with Node.
 */

export const IMPORT_KINDS = ['companies', 'contacts', 'cb_engagements', 'sem_engagements'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const MAX_ROWS = 2000;
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

type ColumnType =
  | 'name'
  | 'text'
  | 'email'
  | 'phone'
  | 'amount'
  | 'currency'
  | 'date'
  | 'pastDate'
  | 'cbType'
  | 'payment'
  | 'instrument';

export interface ColumnSpec {
  key: string;
  type: ColumnType;
  required?: boolean;
  max?: number;
}

const companyName: ColumnSpec = { key: 'company_name', type: 'name', required: true, max: 200 };
const owner = (required: boolean): ColumnSpec => ({ key: 'owner_email', type: 'email', required });
const stage: ColumnSpec = { key: 'stage', type: 'text', required: true, max: 60 };
const nextAction: ColumnSpec = { key: 'next_action', type: 'text', required: true, max: 300 };

/** The template columns for each kind of file, in template order. */
export const COLUMNS: Record<ImportKind, ColumnSpec[]> = {
  companies: [
    { key: 'name', type: 'name', required: true, max: 200 },
    { key: 'sector', type: 'text', max: 100 },
    { key: 'notes', type: 'text', max: 5000 },
    owner(false),
  ],
  contacts: [
    companyName,
    { key: 'name', type: 'name', required: true, max: 200 },
    { key: 'role', type: 'text', max: 200 },
    { key: 'email', type: 'email' },
    { key: 'phone', type: 'phone' },
    { key: 'last_contacted', type: 'pastDate' },
  ],
  cb_engagements: [
    companyName,
    { key: 'name', type: 'name', max: 120 },
    { key: 'type', type: 'cbType' },
    stage,
    owner(true),
    { key: 'amount', type: 'amount' },
    { key: 'currency', type: 'currency' },
    nextAction,
    { key: 'next_action_date', type: 'date' },
    { key: 'delivery_date', type: 'date' },
    { key: 'payment_status', type: 'payment' },
    { key: 'summary', type: 'text', max: 2000 },
    { key: 'last_activity_date', type: 'pastDate' },
  ],
  sem_engagements: [
    companyName,
    { key: 'name', type: 'name', max: 120 },
    stage,
    owner(true),
    { key: 'country', type: 'text', max: 80 },
    { key: 'instrument', type: 'instrument' },
    { key: 'size', type: 'amount' },
    { key: 'size_currency', type: 'currency' },
    { key: 'exchange', type: 'text', max: 120 },
    { key: 'amount', type: 'amount' },
    { key: 'currency', type: 'currency' },
    nextAction,
    { key: 'next_action_date', type: 'date' },
    { key: 'summary', type: 'text', max: 2000 },
    { key: 'last_activity_date', type: 'pastDate' },
  ],
};

/** Amount and currency columns that must be filled together. */
const PAIRS: [string, string][] = [
  ['amount', 'currency'],
  ['size', 'size_currency'],
];

export type IssueCode = keyof typeof copy.import.issues;
export interface Issue {
  /** Row number as in a spreadsheet; 1 is the header, 0 the whole file. */
  row: number;
  field: string;
  code: IssueCode;
  detail?: string | null;
}

export type CleanRow = Record<string, string | number>;

export interface CheckResult {
  rows: CleanRow[];
  errors: Issue[];
  warnings: Issue[];
}

/** The CSV a person downloads to fill in: the exact column names, nothing else. */
export function templateCsv(kind: ImportKind): string {
  return toCsv([COLUMNS[kind].map((c) => c.key)]);
}

// ---------- Values ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function validDate(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1990 || y > 2100) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Dates as 2026-12-31 or 31 Dec 2026 (also 31-Dec-2026 or 31 December 2026).
 * Day-first and month-first numbers like 03/04/2026 are refused: they are
 * read differently in India and in the US, so a guess could be wrong.
 */
export function parseImportDate(value: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const named = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s-,]+(\d{4})$/.exec(value);
  if (named) {
    const month = MONTHS.indexOf(named[2].slice(0, 3).toLowerCase());
    const full = named[2].toLowerCase();
    // "Sept" and full names are fine; anything else that only starts like a month is not.
    const ok = month >= 0 && (full.length === 3 || full === 'sept' || fullMonthNames[month] === full);
    return ok ? validDate(Number(named[3]), month + 1, Number(named[1])) : null;
  }
  return null;
}
const fullMonthNames = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Amounts with or without Indian or Western commas, up to two decimals. */
export function parseImportAmount(value: string): string | null {
  const plain = value.replace(/[,\s]/g, '');
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(plain)) return null;
  return String(Number(plain));
}

/** Matches a label or key from a fixed list, ignoring case, spaces and punctuation. */
function matchChoice(value: string, labels: Record<string, string>): string | null {
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const v = squash(value);
  for (const [key, label] of Object.entries(labels)) {
    if (squash(key) === v || squash(label) === v) return key;
  }
  // "Debt and equity" for "Debt + equity".
  for (const [key, label] of Object.entries(labels)) {
    if (squash(label.replace('+', 'and')) === v) return key;
  }
  return null;
}

const tidyName = (s: string) => s.replace(/\s+/g, ' ').trim();
const nameKey = (s: string) => s.toLowerCase().replace(/\s+/g, '');

type Clean = { value: string } | { code: IssueCode; detail?: string };

function cleanValue(spec: ColumnSpec, raw: string, today: string): Clean {
  const v = raw.trim();
  if (spec.max && v.length > spec.max) return { code: 'too_long', detail: String(spec.max) };
  const labels = copy.engagements;
  switch (spec.type) {
    case 'name':
      return { value: tidyName(v) };
    case 'text':
      return { value: v };
    case 'email': {
      const e = v.toLowerCase();
      return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? { value: e } : { code: 'bad_email' };
    }
    case 'phone':
      return /^[0-9+()\- ]{6,25}$/.test(v) ? { value: v } : { code: 'bad_phone' };
    case 'amount': {
      const a = parseImportAmount(v);
      return a === null ? { code: 'bad_amount' } : { value: a };
    }
    case 'currency': {
      const c = v.toUpperCase();
      return c === 'INR' || c === 'USD' ? { value: c } : { code: 'bad_currency' };
    }
    case 'date':
    case 'pastDate': {
      const d = parseImportDate(v);
      if (d === null) return { code: 'bad_date' };
      if (spec.type === 'pastDate' && d > today) return { code: 'future_date' };
      return { value: d };
    }
    case 'cbType': {
      const k = matchChoice(v, labels.types);
      return k ? { value: k } : { code: 'bad_type' };
    }
    case 'payment': {
      const k = matchChoice(v, labels.payment);
      return k ? { value: k } : { code: 'bad_payment' };
    }
    case 'instrument': {
      const k = matchChoice(v, labels.instruments);
      return k ? { value: k } : { code: 'bad_instrument' };
    }
  }
}

const normaliseHeader = (h: string) => h.trim().toLowerCase().replace(/[\s-]+/g, '_');

/** Key for "the same record twice in this file". */
function repeatKey(kind: ImportKind, row: CleanRow): string[] {
  const s = (k: string) => String(row[k] ?? '');
  switch (kind) {
    case 'companies':
      return [`n:${nameKey(s('name'))}`];
    case 'contacts':
      return [`n:${nameKey(s('company_name'))}|${s('name').toLowerCase()}`, ...(s('email') ? [`e:${nameKey(s('company_name'))}|${s('email')}`] : [])];
    default:
      return [`n:${nameKey(s('company_name'))}|${s('name').toLowerCase()}`];
  }
}

// ---------- The check ----------

/** `today` is the India date (YYYY-MM-DD), passed in so the checks are repeatable. */
export function checkCsv(kind: ImportKind, text: string, today: string): CheckResult {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const parsed = parseCsv(text);
  if (parsed.error) return { rows: [], errors: [{ row: 0, field: '', code: 'unreadable' }], warnings };

  const [header, ...body] = parsed.rows;
  if (!header || header.every((h) => h.trim() === '')) {
    return { rows: [], errors: [{ row: 0, field: '', code: 'no_header' }], warnings };
  }

  const specs = COLUMNS[kind];
  const names = header.map(normaliseHeader);
  const index = new Map<string, number>();
  names.forEach((n, i) => {
    if (n === '') return;
    if (index.has(n)) errors.push({ row: 1, field: n, code: 'repeated_column' });
    else index.set(n, i);
  });
  for (const spec of specs) {
    if (!index.has(spec.key) && spec.required) errors.push({ row: 1, field: spec.key, code: 'missing_column' });
  }
  for (const n of index.keys()) {
    if (!specs.some((s) => s.key === n)) warnings.push({ row: 1, field: n, code: 'unknown_column' });
  }
  if (errors.length > 0) return { rows: [], errors, warnings };

  const rows: CleanRow[] = [];
  const seen = new Map<string, number>();
  body.forEach((cells, i) => {
    const rowNumber = i + 2;
    if (cells.every((c) => c.trim() === '')) return; // blank lines are skipped
    if (cells.length > header.length && cells.slice(header.length).some((c) => c.trim() !== '')) {
      errors.push({ row: rowNumber, field: '', code: 'extra_cells' });
    }
    const out: CleanRow = { row: rowNumber };
    for (const spec of specs) {
      const at = index.get(spec.key);
      const raw = at === undefined ? '' : (cells[at] ?? '');
      if (raw.trim() === '') {
        if (spec.required) {
          errors.push({ row: rowNumber, field: spec.key, code: 'required' });
        }
        out[spec.key] = '';
        continue;
      }
      const c = cleanValue(spec, raw, today);
      if ('code' in c) {
        errors.push({ row: rowNumber, field: spec.key, code: c.code, detail: c.detail ?? raw.trim() });
      } else {
        out[spec.key] = c.value;
      }
    }
    for (const [amount, currency] of PAIRS) {
      if (!specs.some((s) => s.key === amount)) continue;
      const hasAmount = out[amount] !== '' && out[amount] !== undefined;
      const hasCurrency = out[currency] !== '' && out[currency] !== undefined;
      const amountBad = errors.some((e) => e.row === rowNumber && e.field === amount);
      const currencyBad = errors.some((e) => e.row === rowNumber && e.field === currency);
      if (hasAmount && !hasCurrency && !currencyBad) {
        errors.push({ row: rowNumber, field: currency, code: 'currency_needed' });
      }
      if (hasCurrency && !hasAmount && !amountBad) {
        errors.push({ row: rowNumber, field: amount, code: 'amount_needed' });
      }
    }
    // Repeats are checked whenever the columns that name the record are fine,
    // even if other cells in the row still need fixing.
    const keyFieldsOk = !errors.some((e) => e.row === rowNumber && ['company_name', 'name', 'email'].includes(e.field));
    if (keyFieldsOk && (kind !== 'companies' || out.name !== '')) {
      for (const key of repeatKey(kind, out)) {
        const first = seen.get(key);
        if (first !== undefined) {
          errors.push({ row: rowNumber, field: key.startsWith('e:') ? 'email' : 'name', code: 'repeated_row', detail: String(first) });
          break;
        }
        seen.set(key, rowNumber);
      }
    }
    rows.push(out);
  });

  if (rows.length === 0) errors.push({ row: 0, field: '', code: 'no_rows' });
  if (rows.length > MAX_ROWS) errors.push({ row: 0, field: '', code: 'too_many_rows', detail: String(MAX_ROWS) });
  return { rows, errors: sortIssues(errors), warnings: sortIssues(warnings) };
}

export function sortIssues(list: Issue[]): Issue[] {
  return [...list].sort((a, b) => a.row - b.row);
}

/**
 * Problems from the browser check and the database check, as one list. When
 * the browser already found a problem in a cell, the database's view of that
 * same cell is left out, so a person sees one reason per cell.
 */
export function mergeIssues(browser: Issue[], db: Issue[]): Issue[] {
  const cell = (i: Issue) => `${i.row}|${i.field}`;
  const seen = new Set(browser.map(cell));
  return sortIssues([...browser, ...db.filter((i) => !seen.has(cell(i)))]);
}

/** Plain words for one problem. */
export function issueMessage(issue: Issue): string {
  const say = copy.import.issues[issue.code] as ((detail: string) => string) | undefined;
  return say ? say(issue.detail ?? '') : copy.import.issues.unknown();
}

/** Rows numbers that have at least one blocking problem. */
export function rowsWithErrors(errors: Issue[]): number {
  return new Set(errors.filter((e) => e.row > 1).map((e) => e.row)).size;
}
