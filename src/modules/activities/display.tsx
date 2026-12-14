import { googleCalendarUrl } from '../../lib/calendar';
import { formatDate, formatTimeRange } from '../../lib/format';
import { copy } from '../../copy/en';
import { activityTypeLabel } from '../engagements/display';

const t = copy.meetings;

export function areaLabel(area: string | null): string {
  return area ? (copy.weekly.areas as Record<string, string>)[area] ?? area : copy.weekly.areas.general;
}

export { activityTypeLabel };

/** "Mon, 14 Dec 2026 · 11:00 am – 12:00 pm", or "… · All day". */
export function whenText(row: { date: string; start_time: string | null; end_time: string | null }): string {
  const time = formatTimeRange(row.start_time, row.end_time);
  return `${formatDate(row.date, { weekday: true })} · ${time || t.noTime}`;
}

/** Engagement link text: "Company · engagement". */
export function engagementText(row: { company_name: string | null; engagement_name: string | null }): string | null {
  if (!row.company_name) return null;
  return row.engagement_name ? `${row.company_name} · ${row.engagement_name}` : row.company_name;
}

export function engagementPath(row: { engagement_id: string | null; track: 'cb' | 'sem' | null }): string | null {
  return row.engagement_id && row.track ? `/${row.track}/${row.engagement_id}` : null;
}

/** Opens Google Calendar with the meeting filled in. Nothing is sent until the person saves it there. */
export function CalendarLink({
  row,
}: {
  row: { title: string; date: string; start_time: string | null; end_time: string | null; note: string | null; company_name: string | null; engagement_name: string | null };
}) {
  const where = engagementText(row);
  const details = [where, row.note].filter(Boolean).join('\n\n');
  return (
    <a
      className="ui-btn ui-btn--ghost ui-btn--small"
      href={googleCalendarUrl({ title: row.title, date: row.date, start: row.start_time, end: row.end_time, details })}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.calendarHint(row.title)}
    >
      {t.calendar}
    </a>
  );
}
