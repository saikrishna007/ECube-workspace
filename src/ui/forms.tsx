import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { formatDate, formatINRCompact, parseDateKey, toINR, type Currency } from '../lib/format';
import { copy } from '../copy/en';
import './forms.css';

interface FieldProps {
  label: string;
  /** Shown under the control. */
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; required?: boolean }>;
}

/** Label, control, hint and error, wired together for screen readers. */
export function FormField({ label, hint, error, required, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        required,
      })
    : children;
  return (
    <div className="ui-field">
      <label className="ui-field__label" htmlFor={id}>
        {label}
        {required && <span className="ui-field__req"> {copy.ui.required}</span>}
      </label>
      {control}
      {hint && (
        <div id={hintId} className="ui-field__hint">
          {hint}
        </div>
      )}
      {error && (
        <div id={errorId} className="ui-field__error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input type="text" {...props} className="ui-input" />;
}

/** A file chooser. The caller reads the chosen file. */
export function FileInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return <input {...props} type="file" className="ui-input ui-file" />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className="ui-input ui-textarea" />;
}

export interface Option {
  value: string;
  label: string;
}

export function Select({
  options,
  placeholder,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement> & { options: Option[]; placeholder?: string }) {
  return (
    <select {...rest} className="ui-input ui-select">
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** A date picker that also shows the chosen date the Indian way, with its weekday. */
export function DateField({
  value,
  onChange,
  ...rest
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onChange: (value: string) => void;
}) {
  let readable: string | null = null;
  if (value) {
    try {
      parseDateKey(value);
      readable = formatDate(value, { weekday: true });
    } catch {
      readable = null;
    }
  }
  return (
    <div className="ui-date">
      <input {...rest} type="date" className="ui-input" value={value} onChange={(e) => onChange(e.target.value)} />
      {readable && <span className="ui-date__readable">{readable}</span>}
    </div>
  );
}

export interface MoneyValue {
  amount: string;
  currency: Currency;
}

/**
 * Amount and currency side by side. When the amount is in dollars and a rate
 * is known, shows the rupee equivalent and which rate was used.
 */
export function MoneyField({
  id,
  value,
  onChange,
  usdInr,
  rateNote,
  ...aria
}: {
  id?: string;
  value: MoneyValue;
  onChange: (value: MoneyValue) => void;
  usdInr?: number | null;
  rateNote?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  required?: boolean;
}) {
  const amount = Number(value.amount);
  const showRupees = value.currency === 'USD' && value.amount !== '' && Number.isFinite(amount);
  return (
    <div className="ui-money">
      <div className="ui-money__row">
        <input
          id={id}
          className="ui-input ui-num"
          inputMode="decimal"
          value={value.amount}
          onChange={(e) => onChange({ ...value, amount: e.target.value.replace(/[^\d.]/g, '') })}
          {...aria}
        />
        <select
          className="ui-input ui-select ui-money__cur"
          aria-label={copy.ui.currency}
          value={value.currency}
          onChange={(e) => onChange({ ...value, currency: e.target.value as Currency })}
        >
          <option value="INR">INR ₹</option>
          <option value="USD">USD $</option>
        </select>
      </div>
      {showRupees && (
        <div className="ui-field__hint">
          {usdInr && usdInr > 0
            ? `≈ ${formatINRCompact(toINR(amount, 'USD', usdInr))}${rateNote ? ` · ${rateNote}` : ''}`
            : copy.ui.noRate}
        </div>
      )}
    </div>
  );
}

export interface Person {
  id: string;
  name: string;
}

/** Tick several people. */
export function PeoplePicker({
  people,
  value,
  onChange,
  legend,
}: {
  people: Person[];
  value: string[];
  onChange: (ids: string[]) => void;
  legend: string;
}) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <fieldset className="ui-people">
      <legend className="ui-field__label">{legend}</legend>
      <div className="ui-people__grid">
        {people.map((p) => (
          <label key={p.id} className="ui-check">
            <input type="checkbox" checked={value.includes(p.id)} onChange={() => toggle(p.id)} />
            <span>{p.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A small set of mutually exclusive buttons, e.g. lanes by Owner or by Type. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="ui-segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className="ui-segmented__btn"
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
