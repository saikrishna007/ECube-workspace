import { copy } from '../../copy/en';
import { formatDateTime } from '../../lib/format';
import type { ChangeLogEntry } from '../../ui/ChangeLog';

/** Turns history rows into readable changes. Pure, no React. */

export interface AuditRow {
  id: number;
  table_name: string;
  record_id: string;
  action: 'insert' | 'update' | 'archive' | 'restore' | 'reassign' | 'export';
  changed_by: string | null;
  changed_by_name: string | null;
  changed_at: string;
  changed_fields: string[];
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
}

export interface Change {
  field: string;
  label: string;
  from: string;
  to: string;
}

export interface HistoryEntry {
  id: number;
  at: string;
  who: string;
  action: AuditRow['action'];
  changes: Change[];
}

export type ValueFormatter = (field: string, value: unknown) => string | null;

const h = copy.history;

/** Plain text for a stored value when no field-specific rule applies. */
export function plainValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return h.empty_value;
  if (Array.isArray(value)) return value.length === 0 ? h.empty_value : value.map((v) => plainValue(v)).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function fieldLabel(field: string): string {
  return h.fields[field] ?? field.replace(/_/g, ' ');
}

export function whoText(row: Pick<AuditRow, 'changed_by' | 'changed_by_name'>): string {
  if (!row.changed_by) return h.system;
  return row.changed_by_name ?? h.unknownPerson;
}

/**
 * One entry per history row, newest first. Hidden fields (bookkeeping such as
 * last_touched_at) are left out; an update that only touched hidden fields is
 * dropped. Archive and restore show no field list: the action says it all.
 */
export function historyEntries(rows: AuditRow[], format: ValueFormatter, hidden: string[] = []): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const row of [...rows].sort((a, b) => (a.changed_at < b.changed_at ? 1 : a.changed_at > b.changed_at ? -1 : b.id - a.id))) {
    let changes: Change[] = [];
    if (row.action === 'update') {
      changes = row.changed_fields
        .filter((f) => !hidden.includes(f) && f !== 'deleted_at')
        .map((f) => {
          const before = row.old_values?.[f];
          const after = row.new_values?.[f];
          return { field: f, label: fieldLabel(f), from: format(f, before) ?? plainValue(before), to: format(f, after) ?? plainValue(after) };
        });
      if (changes.length === 0) continue;
    }
    out.push({ id: row.id, at: row.changed_at, who: whoText(row), action: row.action, changes });
  }
  return out;
}

const TONE: Record<HistoryEntry['action'], ChangeLogEntry['tone']> = {
  insert: 'success',
  update: 'neutral',
  archive: 'warning',
  restore: 'info',
  reassign: 'info',
  export: 'info',
};

/** History entries in the shape the ChangeLog component shows. */
export function toChangeLog(entries: HistoryEntry[]): ChangeLogEntry[] {
  return entries.map((e) => ({
    id: e.id,
    action: h.actions[e.action],
    tone: TONE[e.action],
    when: formatDateTime(e.at),
    who: h.by(e.who),
    changes: e.changes,
  }));
}

