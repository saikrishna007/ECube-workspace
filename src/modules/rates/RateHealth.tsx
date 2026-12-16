import { copy } from '../../copy/en';
import { useCurrentRate, useRateJobRuns } from './api';
import { fromFrankfurter } from './RateNote';
import { fxWarnings, lastRunText } from './rules';

const j = copy.rates.job;

/**
 * Warnings about the exchange rate (last run failed, job stopped, rate older
 * than two days). With none, a quiet line with the last run time, because a
 * scheduled job can stop without telling anyone.
 */
export function RateHealth() {
  const rate = useCurrentRate();
  const runs = useRateJobRuns();
  if (!runs.data) return null;
  const warnings = fxWarnings(rate.data, runs.data, new Date());
  if (warnings.length === 0) {
    return (
      <p className="ui-muted">
        {j.healthLabel}: {lastRunText(runs.data)}
      </p>
    );
  }
  return (
    <div className="ui-stack" role="status">
      {warnings.map((w) => (
        <p key={w.key} className="ui-message ui-message--warning">
          {w.text}
        </p>
      ))}
    </div>
  );
}

/** "Exchange rates: Frankfurter (frankfurter.dev)" when the rate in use came from the daily job. */
export function useRateSourceLine(): string | null {
  const rate = useCurrentRate();
  return rate.data && fromFrankfurter(rate.data) ? copy.rates.sourceLine : null;
}
