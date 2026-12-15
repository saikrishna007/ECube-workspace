import { DataTable, ErrorMessage, Loading, Section, StatTiles, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { formatDate, formatDateTime, todayKey } from '../../lib/format';
import { describeError } from '../../lib/records';
import { MODULES } from '../registry';
import type { VisitModule } from '../../app/visits';
import { formatBytes, lastWeeks, sizeLevel, usageGrid, useMonthlyCheck, useWeeklyUsage, type MonthlyCheck, type UsageLine } from './monthly';

const t = copy.admin.monthly;
const ORDER: VisitModule[] = ['today', ...MODULES.map((m) => m.id), 'search', 'admin'];
const nameOf = (m: VisitModule) => t.moduleNames[m] ?? copy.nav.modules[m as keyof typeof copy.nav.modules] ?? m;

type Person = MonthlyCheck['people'][number];

/** Admin → Monthly check (management only; the database refuses anyone else). */
export function MonthlyTab() {
  const check = useMonthlyCheck();
  const weeks = lastWeeks(todayKey(), 4);
  const usage = useWeeklyUsage(weeks[0]);

  if (check.isPending) return <Loading />;
  if (check.isError) return <ErrorMessage message={describeError(check.error)} onRetry={() => void check.refetch()} />;

  const data = check.data;
  const level = sizeLevel(data.database_bytes, data.limit_bytes);
  const grid = usageGrid(usage.data ?? [], weeks, ORDER);
  const thisWeek = weeks.length - 1;
  const active = data.people.filter((p) => p.active);
  const peopleThisWeek = new Set(
    data.people.filter((p) => p.active && p.last_visit && p.last_visit >= weeks[thisWeek]).map((p) => p.name),
  ).size;
  const modulesThisWeek = grid.filter((g) => g.people[thisWeek] > 0).length;

  const usageColumns: Column<UsageLine>[] = [
    { key: 'module', header: t.module, render: (r) => nameOf(r.module), sortValue: (r) => nameOf(r.module) },
    ...weeks.map((w, i) => ({
      key: w,
      header: t.weekOf(formatDate(w)),
      align: 'right' as const,
      render: (r: UsageLine) => t.cell(r.people[i], r.visits[i]),
      sortValue: (r: UsageLine) => r.people[i],
      hideOnNarrow: i < weeks.length - 2,
    })),
  ];

  const peopleColumns: Column<Person>[] = [
    { key: 'name', header: t.name, render: (p) => (p.active ? p.name : `${p.name} (${t.archived})`), sortValue: (p) => p.name },
    { key: 'role', header: t.role, render: (p) => copy.roles[p.role], sortValue: (p) => p.role },
    { key: 'sign', header: t.lastSignIn, render: (p) => (p.last_sign_in ? formatDateTime(p.last_sign_in) : t.never), sortValue: (p) => p.last_sign_in },
    { key: 'visit', header: t.lastVisit, render: (p) => (p.last_visit ? formatDate(p.last_visit, { weekday: true }) : t.never), sortValue: (p) => p.last_visit },
  ];

  return (
    <>
      <p className="ui-muted">{t.intro}</p>
      <StatTiles
        label={t.tilesLabel}
        items={[
          { label: t.size, value: formatBytes(data.database_bytes), note: t.sizeNote(formatBytes(data.limit_bytes), level.percent), meter: level.percent, tone: level.tone },
          { label: t.peopleWeek, value: peopleThisWeek, note: t.peopleWeekNote(active.length) },
          { label: t.modulesWeek, value: modulesThisWeek, note: t.modulesWeekNote(ORDER.length) },
        ]}
      />
      <Section title={t.usageHeading}>
        <p className="ui-muted">{t.usageNote}</p>
        <DataTable
          caption={t.usageCaption}
          columns={usageColumns}
          rows={usage.data ? grid : undefined}
          rowKey={(r) => r.module}
          loading={usage.isPending}
          error={usage.isError ? describeError(usage.error) : undefined}
          onRetry={() => void usage.refetch()}
          pageSize={50}
          empty={{ title: t.empty }}
        />
      </Section>
      <Section title={t.peopleHeading}>
        <DataTable caption={t.peopleCaption} columns={peopleColumns} rows={data.people} rowKey={(p) => `${p.name}|${p.role}|${p.active}`} empty={{ title: t.empty }} />
      </Section>
      <Section title={t.tablesHeading}>
        <DataTable
          caption={t.tablesCaption}
          columns={[
            { key: 'table', header: t.table, sortValue: (r: { table: string }) => r.table },
            { key: 'bytes', header: t.tableSize, align: 'right', render: (r: { bytes: number }) => formatBytes(r.bytes), sortValue: (r: { bytes: number }) => r.bytes },
          ]}
          rows={data.largest_tables}
          rowKey={(r) => r.table}
          empty={{ title: t.empty }}
        />
      </Section>
    </>
  );
}
