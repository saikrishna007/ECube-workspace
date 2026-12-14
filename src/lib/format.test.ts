import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatDateTime,
  daysBetween,
  financialYearMonths,
  financialYearOf,
  formatAccounting,
  formatDate,
  formatINR,
  formatINRCompact,
  formatMoney,
  formatMonth,
  formatNumberIN,
  formatUSD,
  mondayOf,
  parseDateKey,
  toDateKey,
  toINR,
} from './format';

describe('Indian number format', () => {
  it('groups digits in lakh and crore', () => {
    expect(formatNumberIN(1840000)).toBe('18,40,000');
    expect(formatNumberIN(125000000)).toBe('12,50,00,000');
    expect(formatNumberIN(999)).toBe('999');
  });

  it('formats full rupee amounts, including negatives', () => {
    expect(formatINR(1840000)).toBe('₹18,40,000');
    expect(formatINR(-1568000)).toBe('-₹15,68,000');
  });

  it('formats compact lakh and crore', () => {
    expect(formatINRCompact(1840000)).toBe('₹18.4 L');
    expect(formatINRCompact(3200000)).toBe('₹32 L');
    expect(formatINRCompact(100000)).toBe('₹1 L');
    expect(formatINRCompact(125000000)).toBe('₹12.5 Cr');
    expect(formatINRCompact(10000000)).toBe('₹1 Cr');
    expect(formatINRCompact(45000)).toBe('₹45,000');
    expect(formatINRCompact(-1568000)).toBe('-₹15.7 L');
  });

  it('uses brackets for negatives in statements', () => {
    expect(formatAccounting(-280000)).toBe('(2,80,000)');
    expect(formatAccounting(1520000)).toBe('15,20,000');
    expect(formatAccounting(0)).toBe('—');
  });

  it('formats US dollars compactly', () => {
    expect(formatUSD(30000000)).toBe('$30M');
    expect(formatUSD(19500000)).toBe('$19.5M');
    expect(formatUSD(2500)).toBe('$2,500');
    expect(formatMoney(25000000, 'USD')).toBe('$25M');
    expect(formatMoney(280000, 'INR')).toBe('₹2.8 L');
  });

  it('converts to rupees and refuses a missing rate', () => {
    expect(toINR(1000, 'USD', 95)).toBe(95000);
    expect(toINR(1000, 'INR', 0)).toBe(1000);
    expect(() => toINR(1000, 'USD', 0)).toThrow();
  });
});

describe('dates in Indian time', () => {
  it('gives the Indian calendar date near midnight', () => {
    // 18:29 UTC is 23:59 IST on the same day; 18:30 UTC is 00:00 IST the next day.
    expect(toDateKey(new Date('2026-12-14T18:29:00Z'))).toBe('2026-12-14');
    expect(toDateKey(new Date('2026-12-14T18:30:00Z'))).toBe('2026-12-15');
    // Just after midnight in India is still the previous day in UTC.
    expect(toDateKey(new Date('2026-12-14T19:00:00Z'))).toBe('2026-12-15');
  });

  it('rejects impossible dates', () => {
    expect(() => parseDateKey('2026-02-30')).toThrow();
    expect(() => parseDateKey('14/12/2026')).toThrow();
    expect(parseDateKey('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('counts days across month and year ends', () => {
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2026-08-28', '2026-08-14')).toBe(-14);
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
  });

  it('formats dates with and without weekday', () => {
    expect(formatDate('2026-08-28')).toBe('28 Aug 2026');
    expect(formatDate('2026-08-28', { weekday: true })).toBe('Fri, 28 Aug 2026');
  });

  it('finds the Monday of a week, with Sunday belonging to the week before', () => {
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(mondayOf('2026-12-18')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
  });
});

describe('financial year (April to March)', () => {
  it('switches on 1 April', () => {
    expect(financialYearOf('2026-03-31').label).toBe('FY26');
    expect(financialYearOf('2026-04-01').label).toBe('FY27');
    expect(financialYearOf('2027-01-15')).toEqual({
      label: 'FY27',
      startYear: 2026,
      start: '2026-04-01',
      end: '2027-03-31',
    });
  });

  it('lists months from April to March', () => {
    const months = financialYearMonths(financialYearOf('2026-08-28'));
    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2026-04');
    expect(months[8]).toBe('2026-12');
    expect(months[9]).toBe('2027-01');
    expect(months[11]).toBe('2027-03');
  });

  it('formats months', () => {
    expect(formatMonth('2026-08')).toBe('Aug 2026');
    expect(formatMonth('2026-08', { short: true })).toBe('Aug');
    expect(() => formatMonth('2026-13')).toThrow();
  });
});

describe('formatDateTime', () => {
  it('shows India date and time, so late evening UTC is the next day', () => {
    expect(formatDateTime('2026-12-14T16:45:00Z')).toBe('14 Dec 2026, 10:15 pm');
    expect(formatDateTime('2026-12-14T18:31:00Z')).toBe('15 Dec 2026, 12:01 am');
  });
});
