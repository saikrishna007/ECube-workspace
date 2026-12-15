import { describe, expect, it } from 'vitest';
import { copy } from '../../copy/en';
import { monthStart, parseAmount, paymentInput, percentText } from './rules';

describe('EI amounts and months', () => {
  it('reads amounts with or without Indian commas', () => {
    expect(parseAmount('5,00,000')).toBe(500000);
    expect(parseAmount('60000.50')).toBe(60000.5);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('five')).toBeNull();
  });
  it('counts a payment for its whole month', () => {
    expect(monthStart('2026-05-17')).toBe('2026-05-01');
    expect(monthStart('2027-03-31')).toBe('2027-03-01');
    expect(monthStart('')).toBeNull();
  });
  it('shows the share paid the Indian way', () => {
    expect(percentText(37.5)).toBe('37.5%');
    expect(percentText(100)).toBe('100%');
    expect(percentText(null)).toBeNull();
  });
});

describe('paymentInput', () => {
  const ok = { investee: ' Sample  Investee ', month: '2026-08-20', amount: '8,00,000', currency: 'INR' as const, kind: 'actual' as const, notes: '' };
  it('turns the form into a payment', () => {
    expect(paymentInput(ok).data).toEqual({ investee: 'Sample Investee', month: '2026-08-01', amount: 800000, currency: 'INR', kind: 'actual', notes: null });
  });
  it('explains each problem', () => {
    const { data, errors } = paymentInput({ ...ok, investee: '', month: '', amount: '0' });
    expect(data).toBeNull();
    expect(errors).toEqual({ investee: copy.ei.errors.investee, month: copy.ei.errors.month, amount: copy.ei.errors.amount });
  });
});
