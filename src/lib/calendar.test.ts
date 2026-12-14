import { describe, expect, it } from 'vitest';
import { calendarDates, googleCalendarUrl } from './calendar';
import { formatTime, formatTimeRange } from './format';

describe('Google Calendar link', () => {
  it('keeps an 11 pm meeting on its own date', () => {
    expect(calendarDates({ date: '2026-12-14', start: '23:00', end: '23:45' })).toBe('20261214T230000/20261214T234500');
  });

  it('rolls a default one-hour end past midnight into the next day', () => {
    expect(calendarDates({ date: '2026-12-31', start: '23:30:00' })).toBe('20261231T233000/20270101T003000');
  });

  it('makes an all-day event when there is no time', () => {
    expect(calendarDates({ date: '2027-02-28' })).toBe('20270228/20270301');
  });

  it('builds the template URL with the India time zone', () => {
    const url = new URL(googleCalendarUrl({ title: 'Sample call & review', date: '2026-12-15', start: '10:00', end: '10:30', details: 'Sample note' }));
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(url.searchParams.get('action')).toBe('TEMPLATE');
    expect(url.searchParams.get('text')).toBe('Sample call & review');
    expect(url.searchParams.get('dates')).toBe('20261215T100000/20261215T103000');
    expect(url.searchParams.get('ctz')).toBe('Asia/Kolkata');
    expect(url.searchParams.get('details')).toBe('Sample note');
  });
});

describe('times of day', () => {
  it('formats 12-hour times', () => {
    expect(formatTime('23:00:00')).toBe('11:00 pm');
    expect(formatTime('00:15')).toBe('12:15 am');
    expect(formatTime('12:00')).toBe('12:00 pm');
    expect(formatTime('09:05')).toBe('9:05 am');
  });
  it('formats a range', () => {
    expect(formatTimeRange('11:00:00', '12:00:00')).toBe('11:00 am – 12:00 pm');
    expect(formatTimeRange('11:00', null)).toBe('11:00 am');
    expect(formatTimeRange(null, null)).toBe('');
  });
});
