import { formatDateTime, formatNumberIN } from '../../lib/format';
import { ChangeLog, EmptyState, ErrorMessage, Loading, type ChangeLogEntry } from '../../ui';
import { copy } from '../../copy/en';
import { useNameLookups, useTableHistory } from '../history/api';
import { fieldLabel, plainValue, whoText, type AuditRow } from '../history/rules';
import { reassignParts } from './rules';

const t = copy.admin.adminHistory;
const h = copy.history;
const TABLES = ['allowed_users', 'settings', 'reassign', 'export'];

function settingLabel(key: unknown): string {
  return copy.admin.settings.items[String(key)]?.label ?? String(key);
}

function settingValue(v: unknown): string {
  if (typeof v === 'number') return formatNumberIN(v, Number.isInteger(v) ? 0 : 2);
  return plainValue(v);
}

/** Changes to people, settings and reassignments, newest first. */
export function AdminHistoryTab() {
  const history = useTableHistory(TABLES);
  const names = useNameLookups();

  if (history.isPending || names.isPending) return <Loading />;
  if (history.isError || names.isError) return <ErrorMessage message={copy.admin.loadError} onRetry={() => void history.refetch()} />;
  const person = (id: unknown) => names.data.people.get(String(id)) ?? h.unknownPerson;

  const entries: ChangeLogEntry[] = history.data.map((r: AuditRow) => {
    const base = { id: r.id, when: formatDateTime(r.changed_at), who: h.by(whoText(r)) };
    const kind = t.tables[r.table_name] ?? r.table_name;
    if (r.table_name === 'reassign') {
      const v = r.new_values ?? {};
      return {
        ...base,
        action: h.actions.reassign,
        tone: 'info',
        summary: t.reassignText(
          reassignParts({
            companies: Number(v.companies ?? 0),
            engagements: Number(v.engagements ?? 0),
            investors: Number(v.investors ?? 0),
            candidates: Number(v.candidates ?? 0),
            compliance: Number(v.compliance ?? 0),
          }),
          person(r.old_values?.owner_id),
          person(v.owner_id),
        ),
        changes: [],
      };
    }
    if (r.table_name === 'export') {
      const v = r.new_values ?? {};
      return {
        ...base,
        action: kind,
        tone: 'info',
        summary:
          v.list === 'all'
            ? t.exportAllText(Number(v.rows ?? 0), String(v.filters ?? ''))
            : t.exportText(t.exportLists[String(v.list)] ?? String(v.list ?? ''), String(v.format ?? ''), Number(v.rows ?? 0), String(v.filters ?? '')),
        changes: [],
      };
    }
    if (r.table_name === 'settings') {
      const key = r.new_values?.key;
      return {
        ...base,
        action: `${kind}: ${settingLabel(key)}`,
        changes: [{ field: 'value', label: fieldLabel('value'), from: r.old_values ? settingValue(r.old_values.value) : h.empty_value, to: settingValue(r.new_values?.value) }],
      };
    }
    // People
    const who = String(r.new_values?.name ?? r.old_values?.name ?? '');
    const changes =
      r.action === 'update'
        ? r.changed_fields
            .filter((f) => f !== 'deleted_at')
            .map((f) => ({
              field: f,
              label: fieldLabel(f),
              from: f === 'role' ? copy.roles[r.old_values?.[f] as 'team'] ?? plainValue(r.old_values?.[f]) : plainValue(r.old_values?.[f]),
              to: f === 'role' ? copy.roles[r.new_values?.[f] as 'team'] ?? plainValue(r.new_values?.[f]) : plainValue(r.new_values?.[f]),
            }))
        : [];
    const action =
      r.action === 'archive'
        ? copy.admin.users.remove
        : r.action === 'restore'
          ? copy.admin.users.restore
          : r.action === 'insert'
            ? copy.admin.users.add
            : h.actions.update;
    return {
      ...base,
      action: `${kind}: ${action}`,
      tone: r.action === 'archive' ? 'warning' : r.action === 'insert' ? 'success' : 'neutral',
      summary: r.action === 'insert' ? `${who} (${String(r.new_values?.email ?? '')}), ${copy.roles[(r.new_values?.role as 'team') ?? 'team']}` : who || undefined,
      changes,
    };
  });

  return (
    <>
      <p className="ui-muted">{t.intro}</p>
      {entries.length === 0 ? <EmptyState title={t.empty} /> : <ChangeLog label={t.caption} entries={entries} headers={{ field: h.field, from: h.from, to: h.to }} />}
    </>
  );
}
