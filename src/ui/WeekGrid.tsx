import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import './week.css';

/** One column per day (the weekly log). Stacks into a list on narrow screens. */
export interface DayColumn {
  key: string;
  heading: string;
  sub?: string;
  /** Marks today's column. */
  current?: boolean;
  items: ReactNode[];
  emptyText: string;
}

export function DayColumns({ columns, label }: { columns: DayColumn[]; label: string }) {
  return (
    <div className="ui-days" role="list" aria-label={label} style={{ ['--ui-day-count' as string]: columns.length }}>
      {columns.map((c) => (
        <section key={c.key} role="listitem" className="ui-day" data-current={c.current ? 'true' : undefined} aria-label={c.heading}>
          <header className="ui-day__head">
            <h2 className="ui-day__title">{c.heading}</h2>
            {c.sub && <span className="ui-day__sub">{c.sub}</span>}
          </header>
          <div className="ui-day__body">{c.items.length > 0 ? c.items : <p className="ui-day__empty">{c.emptyText}</p>}</div>
        </section>
      ))}
    </div>
  );
}

/** A compact card for a log entry, meeting or task. */
export function EntryCard({
  meta,
  title,
  children,
  tone,
}: {
  meta?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  /** 'quiet' for system or private entries. */
  tone?: 'quiet' | 'private';
}) {
  return (
    <article className="ui-entry" data-tone={tone}>
      {meta && <div className="ui-entry__meta">{meta}</div>}
      <h3 className="ui-entry__title">{title}</h3>
      {children}
    </article>
  );
}

export function EntryText({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return <p className={muted ? 'ui-entry__text ui-entry__text--muted' : 'ui-entry__text'}>{children}</p>;
}

/** Big-number tiles for a summary row. A tile with `to` is a link. */
export interface StatTile {
  label: string;
  value: number | string;
  tone?: 'neutral' | 'warning' | 'danger' | 'success';
  /** Optional short line under the label, e.g. against budget. */
  note?: string;
  /** Optional progress, 0 to 100, drawn as a thin bar under the label. */
  meter?: number;
  to?: string;
  href?: string;
}

export function StatTiles({ items, label }: { items: StatTile[]; label: string }) {
  return (
    <ul className="ui-tiles" aria-label={label}>
      {items.map((t) => {
        const body = (
          <>
            <span className="ui-tile__value">{t.value}</span>
            <span className="ui-tile__label">{t.label}</span>
            {t.note && <span className="ui-tile__note">{t.note}</span>}
            {t.meter !== undefined && (
              <span className="ui-meter" aria-hidden="true">
                <span className="ui-meter__fill" style={{ width: `${Math.max(0, Math.min(100, t.meter))}%` }} />
              </span>
            )}
          </>
        );
        return (
          <li key={t.label} className="ui-tile" data-tone={t.tone ?? 'neutral'}>
            {t.to ? (
              <Link to={t.to} className="ui-tile__link">
                {body}
              </Link>
            ) : t.href ? (
              <a href={t.href} className="ui-tile__link">
                {body}
              </a>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A plain list of rows with a main part and actions on the right. */
export function ItemList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className="ui-items" aria-label={label}>
      {children}
    </ul>
  );
}

export function ItemRow({ main, meta, actions }: { main: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <li className="ui-item">
      <div className="ui-item__main">
        <div className="ui-item__title">{main}</div>
        {meta && <div className="ui-item__meta">{meta}</div>}
      </div>
      {actions && <div className="ui-item__actions">{actions}</div>}
    </li>
  );
}
