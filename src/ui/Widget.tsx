import { useId, type ReactNode } from 'react';
import './widget.css';

/**
 * One dashboard widget: a card with a title, its content, and a footer that
 * says where the numbers come from and when they last changed. Widgets sit in
 * a WidgetGrid; a wide widget takes the full row.
 */
export function Widget({
  title,
  source,
  actions,
  wide,
  children,
}: {
  title: string;
  /** Where the numbers come from and when they last changed. Always shown. */
  source: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={wide ? 'ui-widget ui-widget--wide' : 'ui-widget'} aria-labelledby={id}>
      <div className="ui-widget__head">
        <h2 id={id} className="ui-widget__title">
          {title}
        </h2>
        {actions && <div className="ui-widget__actions">{actions}</div>}
      </div>
      <div className="ui-widget__body">{children}</div>
      <p className="ui-widget__source">{source}</p>
    </section>
  );
}

export function WidgetGrid({ children }: { children: ReactNode }) {
  return <div className="ui-widgets">{children}</div>;
}

/** A line shown only on paper, e.g. when the page was printed. */
export function PrintOnly({ children }: { children: ReactNode }) {
  return <p className="ui-print-only">{children}</p>;
}
