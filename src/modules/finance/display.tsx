import { useNavigate } from 'react-router-dom';
import { financialYearStarting, formatDate, formatDateTime, formatINRCompact, formatMonth } from '../../lib/format';
import { EmptyState } from '../../ui';
import { copy } from '../../copy/en';
import type { CurrentSnapshot } from './api';
import { roundRupee, variance, type Source } from './rules';

const s = copy.finance.snapshot;

/** "Aug 2026" for a month number (1 = April) of a financial year. */
export function monthOf(fyStart: number, monthNo: number): string {
  const m = ((monthNo + 2) % 12) + 1;
  const y = monthNo <= 9 ? fyStart : fyStart + 1;
  return formatMonth(`${y}-${String(m).padStart(2, '0')}`);
}

/** "Financials sheet, snapshot of 28 Aug 2026" */
export function snapshotName(snapshot: CurrentSnapshot): string {
  return s.of(copy.finance.sheets[snapshot.source], formatDate(snapshot.as_of));
}

/** "₹2.3 L below budget of ₹20 L" for a tile. */
export function againstBudget(actual: number | null, budget: number | null): string {
  const v = variance(actual, budget);
  if (v === null || budget === null) return copy.finance.financials.noBudget;
  const r = roundRupee(v);
  return copy.finance.financials.againstBudget(formatINRCompact(Math.abs(r)), r > 0 ? 'above' : r < 0 ? 'below' : 'on', formatINRCompact(budget));
}

/** Which snapshot the figures come from, how old it is, and warnings for old or test figures. */
export function SnapshotNote({ snapshot }: { snapshot: CurrentSnapshot }) {
  const fy = financialYearStarting(snapshot.fy_start).label;
  return (
    <>
      <p className="ui-muted">
        <strong>{snapshotName(snapshot)}.</strong>{' '}
        {snapshot.through_no ? s.yearToDate(fy, monthOf(snapshot.fy_start, snapshot.through_no)) : s.noActuals(fy)}{' '}
        {s.uploaded(formatDateTime(snapshot.fetched_at), snapshot.uploaded_by_name)}
      </p>
      {snapshot.is_sample && (
        <p className="ui-message ui-message--warning" role="note">
          {s.sample}
        </p>
      )}
      {snapshot.is_stale && (
        <p className="ui-message ui-message--warning" role="note">
          {s.stale(snapshot.age_days, snapshot.stale_days)}
        </p>
      )}
    </>
  );
}

/** Shown when no snapshot of the sheet has been uploaded. */
export function NoSnapshot({ source, canUpload }: { source: Source; canUpload: boolean }) {
  const navigate = useNavigate();
  return (
    <EmptyState
      title={s.noneTitle(copy.finance.sheets[source])}
      body={s.noneBody}
      action={canUpload ? { label: s.noneAction, onClick: () => navigate('/admin/finance') } : undefined}
    />
  );
}
