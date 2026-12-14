/**
 * "Add to Google Calendar" links, built from Google's public URL template.
 * No API and no sign-in: the link opens the person's own calendar with the
 * event filled in, and they press Save.
 *
 * Dates and times are Indian local time and are written as local values with
 * ctz=Asia/Kolkata, so they are never shifted: an 11 pm meeting stays at 11 pm
 * on its own date.
 */
import { addDays, TIME_ZONE } from './format';

export interface CalendarEvent {
  title: string;
  /** 'YYYY-MM-DD' in India. */
  date: string;
  /** 'HH:MM' or 'HH:MM:SS'. No start time means an all-day event. */
  start?: string | null;
  end?: string | null;
  details?: string | null;
}

const BASE = 'https://calendar.google.com/calendar/render';
/** Length used when a meeting has a start but no end. */
export const DEFAULT_MINUTES = 60;

function compactDate(key: string): string {
  return key.replace(/-/g, '');
}

function minutesOf(time: string): number {
  const m = /^(\d{2}):(\d{2})/.exec(time);
  if (!m) throw new Error(`Not a time: ${time}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** A date plus minutes from its midnight, rolled into the next day when needed. */
function stamp(date: string, minutes: number): string {
  const day = addDays(date, Math.floor(minutes / 1440));
  const rest = minutes % 1440;
  const hh = String(Math.floor(rest / 60)).padStart(2, '0');
  const mm = String(rest % 60).padStart(2, '0');
  return `${compactDate(day)}T${hh}${mm}00`;
}

/** The dates parameter: local start/end, or all-day dates (end is exclusive). */
export function calendarDates(event: Pick<CalendarEvent, 'date' | 'start' | 'end'>): string {
  if (!event.start) return `${compactDate(event.date)}/${compactDate(addDays(event.date, 1))}`;
  const from = minutesOf(event.start);
  const to = event.end ? minutesOf(event.end) : from + DEFAULT_MINUTES;
  return `${stamp(event.date, from)}/${stamp(event.date, to > from ? to : from + DEFAULT_MINUTES)}`;
}

export function googleCalendarUrl(event: CalendarEvent): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: calendarDates(event),
    ctz: TIME_ZONE,
  });
  if (event.details) params.set('details', event.details.slice(0, 1500));
  return `${BASE}?${params.toString()}`;
}
