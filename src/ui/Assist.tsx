import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import './assist.css';

/** A box for an AI answer: a title, the answer, and what it was made from. */
export function AnswerBox({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="ui-answer" aria-label={title}>
      <div className="ui-answer__head">
        <h3>{title}</h3>
        {actions && <div className="ui-answer__row">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export interface SourceItem {
  key: string;
  date: string;
  kind: string;
  label: string;
  link?: string | null;
}

/** The records an answer was made from, newest first. */
export function SourceList({ label, items }: { label: string; items: SourceItem[] }) {
  return (
    <ul className="ui-sources" aria-label={label}>
      {items.map((s) => (
        <li key={s.key}>
          <span className="ui-sources__date">{s.date}</span>
          <span className="ui-sources__kind">{s.kind}</span>
          {s.link ? <Link to={s.link}>{s.label}</Link> : <span>{s.label}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Text with some pieces marked for checking; each mark carries its reason. */
export function MarkedText({ label, pieces }: { label: string; pieces: { text: string; note: string | null }[] }) {
  return (
    <p className="ui-flagged" aria-label={label}>
      {pieces.map((p, i) =>
        p.note ? (
          <mark key={i} className="ui-flag" title={p.note}>
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}

/** Copies text to the clipboard and says so. */
export function CopyButton({ text, label, doneLabel, failedLabel }: { text: string; label: string; doneLabel: string; failedLabel: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  return (
    <>
      <button
        type="button"
        className="ui-btn ui-btn--primary"
        onClick={() => {
          navigator.clipboard.writeText(text).then(
            () => setState('done'),
            () => setState('failed'),
          );
        }}
      >
        {label}
      </button>
      <span role="status" className="ui-answer__note">
        {state === 'done' ? doneLabel : state === 'failed' ? failedLabel : ''}
      </span>
    </>
  );
}
