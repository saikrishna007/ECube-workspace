import type { ReactNode } from 'react';
import './review.css';

/** The source text on one side and the parts to decide on the other. */
export function ReviewLayout({ sourceTitle, source, children }: { sourceTitle: string; source: string; children: ReactNode }) {
  return (
    <div className="ui-review">
      <aside className="ui-review__source" aria-label={sourceTitle}>
        <h2>{sourceTitle}</h2>
        <p className="ui-review__text">{source}</p>
      </aside>
      <div className="ui-review__parts">{children}</div>
    </div>
  );
}

export type ReviewState = 'pending' | 'accepted' | 'rejected';

/** One part of a suggestion, with its own buttons. */
export function ReviewGroup({
  title,
  state,
  status,
  actions,
  children,
}: {
  title: string;
  state: ReviewState;
  /** Shown beside the title, e.g. "Accepted by … on …". */
  status?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`ui-review-group ui-review-group--${state}`} aria-label={title}>
      <div className="ui-review-group__head">
        <h3>{title}</h3>
        {status}
      </div>
      {children}
      {actions && <div className="ui-review-group__actions">{actions}</div>}
    </section>
  );
}

export interface OldNewRow {
  label: string;
  /** Omit for fields that have no current value (a new entry). */
  old?: ReactNode;
  value: ReactNode;
  /** The model was unsure, or the app could not check it: look again. */
  unclear?: string | null;
}

/** Proposed fields; for changes, the current value beside the proposed one. */
export function OldNewTable({ rows, oldLabel, newLabel, fieldLabel }: { rows: OldNewRow[]; oldLabel?: string; newLabel: string; fieldLabel: string }) {
  const showOld = oldLabel !== undefined;
  const empty = (v: ReactNode) => (v === null || v === undefined || v === '' ? '—' : v);
  return (
    <table className="ui-oldnew">
      <thead>
        <tr>
          <th scope="col">{fieldLabel}</th>
          {showOld && <th scope="col">{oldLabel}</th>}
          <th scope="col">{newLabel}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className={r.unclear ? 'ui-unclear' : undefined}>
            <th scope="row">{r.label}</th>
            {showOld && <td className="ui-oldnew__old">{empty(r.old)}</td>}
            <td className="ui-oldnew__new">
              {empty(r.value)}
              {r.unclear && <span className="ui-unclear__note">{r.unclear}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
