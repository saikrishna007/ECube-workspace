import { describe, expect, it } from 'vitest';
import { parseRateInput, rateErrorMessage } from './rules';
import { rateText } from './RateNote';

describe('rates', () => {
  const today = '2026-12-15';
  it('reads a rate typed by hand', () => {
    expect(parseRateInput({ date: today, rate: ' 84.2525 ', source: ' RBI  reference ' }, today)).toEqual({
      ok: true,
      value: { rate_date: today, rate: 84.2525, source: 'RBI reference' },
    });
  });
  it('refuses a bad rate, a future date or no source', () => {
    for (const rate of ['0', '1000', '-84', '84.12345', 'abc', '']) expect(parseRateInput({ date: today, rate, source: 'x' }, today)).toMatchObject({ ok: false, field: 'rate' });
    expect(parseRateInput({ date: '2026-12-16', rate: '84', source: 'x' }, today)).toMatchObject({ ok: false, field: 'date' });
    expect(parseRateInput({ date: today, rate: '84', source: '  ' }, today)).toMatchObject({ ok: false, field: 'source' });
  });
  it('explains what the database refused', () => {
    expect(rateErrorMessage({ message: 'duplicate key value violates unique constraint "fx_rates_one_per_day"' }, () => 'x')).toContain('already stored');
    expect(rateErrorMessage({ message: 'other' }, () => 'fallback')).toBe('fallback');
  });
  it('says which rate is used and its date', () => {
    expect(rateText({ rate: 84.2, source: 'rates', as_of: '2026-12-12' })).toBe('Dollar amounts in rupees at ₹84.20 per US dollar, the rate stored for 12 Dec 2026.');
    expect(rateText({ rate: 83, source: 'setting', as_of: '2026-11-02' })).toBe('Dollar amounts in rupees at ₹83.00 per US dollar, from Settings (last changed 2 Nov 2026).');
    expect(rateText({ rate: null, source: null, as_of: null })).toContain('No dollar rate is set');
  });
});
