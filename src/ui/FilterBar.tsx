import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { copy } from '../copy/en';
import type { Option } from './forms';
import './filters.css';

/**
 * Filters described by a config and kept in the page address, so a filtered
 * list can be bookmarked, shared, or opened from a dashboard chart.
 *
 * select:     one value, address key = key
 * date-range: two dates, address keys = key_from and key_to
 * search:     free text, address key = key
 */
export type FilterDef =
  | { type: 'select'; key: string; label: string; options: Option[]; allLabel?: string }
  | { type: 'date-range'; key: string; label: string }
  | { type: 'search'; key: string; label: string; placeholder?: string };

export type FilterValues = Record<string, string>;

function addressKeys(def: FilterDef): string[] {
  return def.type === 'date-range' ? [`${def.key}_from`, `${def.key}_to`] : [def.key];
}

/** Reads and writes filter values in the address. */
export function useFilters(defs: FilterDef[]) {
  const [params, setParams] = useSearchParams();

  const values = useMemo(() => {
    const out: FilterValues = {};
    for (const def of defs) for (const k of addressKeys(def)) out[k] = params.get(k) ?? '';
    return out;
  }, [defs, params]);

  const set = useCallback(
    (key: string, value: string) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value) next.set(key, value);
          else next.delete(key);
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const clear = useCallback(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const def of defs) for (const k of addressKeys(def)) next.delete(k);
        return next;
      },
      { replace: true },
    );
  }, [defs, setParams]);

  /** The filters in use as an address string, e.g. "owner=…&freshness=stale" (for saved views). */
  const query = useMemo(() => {
    const out = new URLSearchParams();
    for (const def of defs) for (const k of addressKeys(def)) if (values[k]) out.set(k, values[k]);
    return out.toString();
  }, [defs, values]);

  /** Replaces the filters in use with a saved set; other address keys (view, lanes) stay. */
  const apply = useCallback(
    (saved: string) => {
      const incoming = new URLSearchParams(saved);
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const def of defs) for (const k of addressKeys(def)) next.delete(k);
          incoming.forEach((v, k) => {
            if (defs.some((d) => addressKeys(d).includes(k)) || k === 'view' || k === 'lanes' || k === 'whose') next.set(k, v);
          });
          return next;
        },
        { replace: true },
      );
    },
    [defs, setParams],
  );

  const activeCount = Object.values(values).filter(Boolean).length;
  return { values, set, clear, activeCount, query, apply };
}

/** The filters in use, in words, one chip each, e.g. "Owner: Harsh". */
export function activeChips(defs: FilterDef[], values: FilterValues): { keys: string[]; label: string }[] {
  const chips: { keys: string[]; label: string }[] = [];
  for (const def of defs) {
    if (def.type === 'select' && values[def.key]) {
      const option = def.options.find((o) => o.value === values[def.key]);
      chips.push({ keys: [def.key], label: `${def.label}: ${option?.label ?? values[def.key]}` });
    } else if (def.type === 'search' && values[def.key]) {
      chips.push({ keys: [def.key], label: `${def.label}: “${values[def.key]}”` });
    } else if (def.type === 'date-range') {
      const from = values[`${def.key}_from`];
      const to = values[`${def.key}_to`];
      if (from || to) chips.push({ keys: [`${def.key}_from`, `${def.key}_to`], label: `${def.label}: ${from || '…'} – ${to || '…'}` });
    }
  }
  return chips;
}

export function FilterBar({
  defs,
  filters,
  label = copy.ui.filters,
  tools,
}: {
  defs: FilterDef[];
  filters: ReturnType<typeof useFilters>;
  label?: string;
  /** Saved views and export, shown at the end of the bar. */
  tools?: ReactNode;
}) {
  const { values, set, clear, activeCount } = filters;
  const chips = activeChips(defs, values);
  // On a phone the filters fold away so the list comes first; the chips still show what is in use.
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className={`ui-filters-wrap${open ? ' is-open' : ''}`}>
    <button type="button" className="ui-btn ui-btn--small ui-filters__toggle" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
      {activeCount > 0 ? copy.ui.filtersToggleCount(activeCount) : copy.ui.filtersToggle}
    </button>
    <div className="ui-filters" role="search" aria-label={label} id={panelId}>
      {defs.map((def) => {
        if (def.type === 'select') {
          return (
            <label key={def.key} className="ui-filter">
              <span className="ui-filter__label">{def.label}</span>
              <select
                className="ui-input ui-select"
                value={values[def.key]}
                onChange={(e) => set(def.key, e.target.value)}
              >
                <option value="">{def.allLabel ?? copy.ui.all}</option>
                {def.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          );
        }
        if (def.type === 'date-range') {
          const from = `${def.key}_from`;
          const to = `${def.key}_to`;
          return (
            <fieldset key={def.key} className="ui-filter ui-filter--range">
              <legend className="ui-filter__label">{def.label}</legend>
              <input
                type="date"
                className="ui-input"
                aria-label={`${def.label}: ${copy.ui.from}`}
                value={values[from]}
                max={values[to] || undefined}
                onChange={(e) => set(from, e.target.value)}
              />
              <span aria-hidden="true">–</span>
              <input
                type="date"
                className="ui-input"
                aria-label={`${def.label}: ${copy.ui.to}`}
                value={values[to]}
                min={values[from] || undefined}
                onChange={(e) => set(to, e.target.value)}
              />
            </fieldset>
          );
        }
        return (
          <label key={def.key} className="ui-filter ui-filter--grow">
            <span className="ui-filter__label">{def.label}</span>
            <input
              type="search"
              className="ui-input"
              placeholder={def.placeholder}
              value={values[def.key]}
              onChange={(e) => set(def.key, e.target.value)}
            />
          </label>
        );
      })}
      {activeCount > 0 && (
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--small ui-filters__clear" onClick={clear}>
          {copy.ui.clearFilters(activeCount)}
        </button>
      )}
      {tools && <div className="ui-filters__tools">{tools}</div>}
    </div>
    {chips.length > 0 && (
      <ul className="ui-chips" aria-label={copy.ui.filtersInUse}>
        {chips.map((c) => (
          <li key={c.keys.join()} className="ui-chip">
            <span>{c.label}</span>
            <button
              type="button"
              className="ui-chip__remove"
              aria-label={copy.ui.removeFilter(c.label)}
              onClick={() => c.keys.forEach((k) => set(k, ''))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    )}
    </div>
  );
}
