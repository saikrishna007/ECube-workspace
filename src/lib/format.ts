/**
 * Formatting helpers: Indian number format, dates in Indian time, and the
 * April-to-March financial year. Pure functions, no React.
 *
 * Date keys are plain 'YYYY-MM-DD' strings in Asia/Kolkata. They are what the
 * database stores for date columns, and they avoid time-zone drift.
 */

export const TIME_ZONE = 'Asia/Kolkata';
export type Currency = 'INR' | 'USD';

const LAKH = 100_000;
const CRORE = 10_000_000;

/** 1840000 -> "18,40,000" (Indian digit grouping). */
export function formatNumberIN(value: number, fractionDigits = 0): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/** Fixed decimals without trailing zeros: 18.40 -> "18.4", 32.00 -> "32". */
function trimDecimal(value: number, digits: number): string {
  const fixed = value.toFixed(digits);
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

/**
 * Rupees in lakh or crore for tiles and charts.
 * 1840000 -> "₹18.4 L", 125000000 -> "₹12.5 Cr", 45000 -> "₹45,000".
 */
export function formatINRCompact(value: number, digits = 1): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= CRORE) return `${sign}₹${trimDecimal(abs / CRORE, digits)} Cr`;
  if (abs >= LAKH) return `${sign}₹${trimDecimal(abs / LAKH, digits)} L`;
  return `${sign}₹${formatNumberIN(abs)}`;
}

/** Full rupee amount: 1840000 -> "₹18,40,000". */
export function formatINR(value: number): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}₹${formatNumberIN(Math.abs(value))}`;
}

/**
 * Accounting style used in statements: whole rupees (halves away from zero),
 * negatives in brackets, zero as a dash. -2.5 -> "(3)", -0.4 -> "—".
 */
export function formatAccounting(value: number): string {
  const rounded = Math.round(Math.abs(value));
  if (rounded === 0) return '—';
  const body = formatNumberIN(rounded);
  return value < 0 ? `(${body})` : body;
}

/** US dollars, compact for large values: 30000000 -> "$30M", 2500 -> "$2,500". */
export function formatUSD(value: number): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}$${trimDecimal(abs / 1_000_000_000, 1)}B`;
  if (abs >= 1_000_000) return `${sign}$${trimDecimal(abs / 1_000_000, 1)}M`;
  return `${sign}$${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(abs)}`;
}

/** Amount in its own currency, compact. */
export function formatMoney(value: number, currency: Currency): string {
  return currency === 'USD' ? formatUSD(value) : formatINRCompact(value);
}

/** Rupee equivalent of an amount, given a USD to INR rate. */
export function toINR(value: number, currency: Currency, usdInr: number): number {
  if (currency === 'INR') return value;
  if (!(usdInr > 0)) throw new Error('A positive USD to INR rate is needed');
  return value * usdInr;
}

// ---------- Dates (Asia/Kolkata) ----------

const keyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date in India for an instant: 2026-12-14T19:00Z -> "2026-12-15". */
export function toDateKey(instant: Date): string {
  return keyFormatter.format(instant);
}

/** Today's date in India. */
export function todayKey(now: Date = new Date()): string {
  return toDateKey(now);
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse a date key, rejecting impossible dates such as 2026-02-30. */
export function parseDateKey(key: string): { year: number; month: number; day: number } {
  const m = DATE_KEY.exec(key);
  if (!m) throw new Error(`Not a date key: ${key}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
    throw new Error(`Not a real date: ${key}`);
  }
  return { year, month, day };
}

/** Whole days from a to b (b minus a). Calendar arithmetic, no time zone involved. */
export function daysBetween(a: string, b: string): number {
  const pa = parseDateKey(a);
  const pb = parseDateKey(b);
  const ms = Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day);
  return Math.round(ms / 86_400_000);
}

/** Add days to a date key. */
export function addDays(key: string, days: number): string {
  const p = parseDateKey(key);
  return new Date(Date.UTC(p.year, p.month - 1, p.day + days)).toISOString().slice(0, 10);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Day of week for a date key, 0 = Sunday. */
export function weekdayOf(key: string): number {
  const p = parseDateKey(key);
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}

/** "2026-08-28" -> "28 Aug 2026"; with weekday -> "Fri, 28 Aug 2026". */
export function formatDate(key: string, opts: { weekday?: boolean } = {}): string {
  const p = parseDateKey(key);
  const base = `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;
  return opts.weekday ? `${WEEKDAYS[weekdayOf(key)]}, ${base}` : base;
}

/** Monday of the week containing the date key (weeks run Monday to Sunday). */
export function mondayOf(key: string): string {
  const dow = weekdayOf(key);
  return addDays(key, dow === 0 ? -6 : 1 - dow);
}

// ---------- Financial year (April to March) ----------

export interface FinancialYear {
  /** "FY27" for April 2026 to March 2027. */
  label: string;
  /** Calendar year in which the financial year starts. */
  startYear: number;
  start: string;
  end: string;
}

/** Financial year that a date key falls in. 2026-03-31 -> FY26, 2026-04-01 -> FY27. */
export function financialYearOf(key: string): FinancialYear {
  const p = parseDateKey(key);
  return financialYearStarting(p.month >= 4 ? p.year : p.year - 1);
}

export function financialYearStarting(startYear: number): FinancialYear {
  const endYear = startYear + 1;
  return {
    label: `FY${String(endYear % 100).padStart(2, '0')}`,
    startYear,
    start: `${startYear}-04-01`,
    end: `${endYear}-03-31`,
  };
}

/** Months of a financial year as 'YYYY-MM', April first. */
export function financialYearMonths(fy: FinancialYear): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = ((3 + i) % 12) + 1;
    const year = i < 9 ? fy.startYear : fy.startYear + 1;
    return `${year}-${String(month).padStart(2, '0')}`;
  });
}

/** "2026-08" -> "Aug 2026"; short -> "Aug". */
export function formatMonth(ym: string, opts: { short?: boolean } = {}): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  const month = m ? Number(m[2]) : 0;
  if (!m || month < 1 || month > 12) throw new Error(`Not a month: ${ym}`);
  return opts.short ? MONTHS[month - 1] : `${MONTHS[month - 1]} ${m[1]}`;
}

// ---------- Times of day (Indian local time, stored apart from the date) ----------

/** "23:00:00" or "23:00" -> "11:00 pm"; "09:05" -> "9:05 am". */
export function formatTime(time: string): string {
  const m = /^(\d{2}):(\d{2})/.exec(time);
  if (!m) throw new Error(`Not a time: ${time}`);
  const h = Number(m[1]);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${suffix}`;
}

/** "11:00 am – 12:00 pm", or just the start when there is no end. */
export function formatTimeRange(start: string | null, end: string | null): string {
  if (!start) return '';
  return end ? `${formatTime(start)} – ${formatTime(end)}` : formatTime(start);
}

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** An instant as India date and time: "14 Dec 2026, 10:15 pm". */
export function formatDateTime(instant: string | Date): string {
  const d = typeof instant === 'string' ? new Date(instant) : instant;
  if (Number.isNaN(d.getTime())) throw new Error(`Not a date and time: ${String(instant)}`);
  const parts = Object.fromEntries(dateTimeFormatter.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toLowerCase()}`;
}
