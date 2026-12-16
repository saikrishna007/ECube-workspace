import { describe, expect, it } from 'vitest';
import { JOB_STOPPED_HOURS, fxWarnings, lastRunText, parseRateInput, rateErrorMessage } from './rules';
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

  const fresh = { rate: 92, source: 'rates' as const, as_of: '2026-12-16', stale: false, latest_date: '2026-12-16', latest_source: 'Frankfurter (frankfurter.dev)', latest_reference_date: '2026-12-15' };
  it('names the bank date and the Frankfurter source next to converted amounts', () => {
    expect(rateText(fresh)).toBe(
      'Dollar amounts in rupees at ₹92.00 per US dollar, the rate stored for 16 Dec 2026. Bank rate of 15 Dec 2026. Exchange rates: Frankfurter (frankfurter.dev)',
    );
    expect(rateText({ ...fresh, latest_source: 'Entered by hand', latest_reference_date: null })).toBe('Dollar amounts in rupees at ₹92.00 per US dollar, the rate stored for 16 Dec 2026.');
  });
  it('says when the newest rate is too old, and what is used instead', () => {
    const setting = rateText({ rate: 80, source: 'setting', as_of: '2026-11-02', stale: true, latest_date: '2026-12-12', latest_source: 'Frankfurter (frankfurter.dev)', latest_reference_date: '2026-12-11' });
    expect(setting).toContain('from Settings');
    expect(setting).toContain('The newest stored rate is from 12 Dec 2026, more than two days ago, so the rate in Settings is used.');
    expect(setting).not.toContain('Frankfurter');
    const old = rateText({ ...fresh, as_of: '2026-12-12', latest_date: '2026-12-12', stale: true });
    expect(old).toContain('No rate is set in Settings, so this old rate is still used.');
    expect(old).toContain('Exchange rates: Frankfurter (frankfurter.dev)');
  });
});

describe('daily rate job warnings', () => {
  const now = new Date('2026-12-16T03:00:00Z'); // 08:30 India time
  const good = { ran_at: '2026-12-16T01:14:00Z', ok: true, message: 'Rates for 2026-12-16: USD 92.00.' };
  const rate = { source: 'rates' as const, stale: false, latest_date: '2026-12-16' };
  it('a good run today and a fresh rate: no warning, and the last run time is shown', () => {
    expect(fxWarnings(rate, [good], now)).toEqual([]);
    expect(lastRunText([good])).toBe('Last run 16 Dec 2026, 6:44 am: it worked.');
  });
  it('a failed last run is a warning that quotes what the job said', () => {
    const failed = { ...good, ok: false, message: 'Problem: could not fetch the US dollar rate (the site answered 503). Older rates are kept.' };
    const w = fxWarnings(rate, [failed, good], now);
    expect(w.map((x) => x.key)).toEqual(['failed']);
    expect(w[0].text).toContain('(16 Dec 2026, 6:44 am): Problem: could not fetch the US dollar rate');
    expect(lastRunText([failed])).toContain('it did not work');
  });
  it(`no run for more than ${JOB_STOPPED_HOURS} hours means the job has stopped`, () => {
    const old = { ...good, ran_at: '2026-12-15T00:59:00Z' };
    expect(fxWarnings(rate, [old], now).map((x) => x.key)).toEqual(['stopped']);
    expect(fxWarnings(rate, [{ ...good, ran_at: '2026-12-15T01:01:00Z' }], now)).toEqual([]);
  });
  it('a stale rate says what rupee values use instead; a job that never ran is not a dashboard warning', () => {
    expect(fxWarnings({ source: 'setting', stale: true, latest_date: '2026-12-12' }, [], now)[0].text).toContain('use the rate in Settings');
    expect(fxWarnings({ source: 'rates', stale: true, latest_date: '2026-12-12' }, [], now)[0].text).toContain('no rate is set in Settings');
    expect(fxWarnings(null, [], now)).toEqual([]);
    expect(lastRunText([])).toContain('has not run yet');
  });
});
