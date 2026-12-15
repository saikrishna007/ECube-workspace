import type { ReactNode } from 'react';
import './changelog.css';

/** A list of recorded changes: what happened, when, by whom, and each field's before and after. */
export interface ChangeLogEntry {
  id: string | number;
  action: string;
  tone?: 'neutral' | 'success' | 'warning' | 'info';
  when: string;
  who: string;
  summary?: ReactNode;
  changes: { field: string; label: string; from: string; to: string }[];
}

export function ChangeLog({
  entries,
  label,
  headers,
}: {
  entries: ChangeLogEntry[];
  label: string;
  headers: { field: string; from: string; to: string };
}) {
  return (
    <ol className="ui-changelog" aria-label={label}>
      {entries.map((e) => (
        <li key={e.id} className="ui-changelog__item">
          <div className="ui-changelog__head">
            <span className={e.tone && e.tone !== 'neutral' ? `ui-tag ui-tag--${e.tone}` : 'ui-tag'}>{e.action}</span>
            <span className="ui-changelog__when">{e.when}</span>
            <span className="ui-changelog__who">{e.who}</span>
          </div>
          {e.summary && <p className="ui-changelog__summary">{e.summary}</p>}
          {e.changes.length > 0 && (
            <table className="ui-changelog__table">
              <caption className="ui-sr-only">{`${e.action}, ${e.when}`}</caption>
              <thead>
                <tr>
                  <th scope="col">{headers.field}</th>
                  <th scope="col">{headers.from}</th>
                  <th scope="col">{headers.to}</th>
                </tr>
              </thead>
              <tbody>
                {e.changes.map((c) => (
                  <tr key={c.field}>
                    <th scope="row">{c.label}</th>
                    <td className="ui-changelog__old">{c.from}</td>
                    <td>{c.to}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </li>
      ))}
    </ol>
  );
}
