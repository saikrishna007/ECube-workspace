import { useCallback, useMemo } from 'react';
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

  const activeCount = Object.values(values).filter(Boolean).length;
  return { values, set, clear, activeCount };
}

export function FilterBar({
  defs,
  filters,
  label = copy.ui.filters,
}: {
  defs: FilterDef[];
  filters: ReturnType<typeof useFilters>;
  label?: string;
}) {
  const { values, set, clear, activeCount } = filters;
  return (
    <div className="ui-filters" role="search" aria-label={label}>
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
    </div>
  );
}
