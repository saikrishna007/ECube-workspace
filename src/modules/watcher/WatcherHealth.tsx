import { useCurrentUser } from '../../app/auth';
import { copy } from '../../copy/en';
import { formatDateTime } from '../../lib/format';
import { useSourceHealth } from './api';
import { watcherWarnings } from './rules';

const h = copy.watcher.health;

/**
 * Dashboard line for management: a warning for each switched-on source that
 * is failing or quiet (or whose daily run has stopped); otherwise one quiet
 * line with the last run. Shows nothing to the team or when no source is on.
 */
export function WatcherHealth() {
  const user = useCurrentUser();
  const health = useSourceHealth(user.role === 'management');
  if (user.role !== 'management' || !health.data) return null;
  const on = health.data.filter((r) => r.enabled);
  if (on.length === 0) return null;
  const warnings = watcherWarnings(on.map((r) => ({ name: r.name, enabled: r.enabled, health: r })));
  if (warnings.length === 0) {
    const last = on.map((r) => r.ran_at).filter((v): v is string => v !== null).sort().at(-1);
    const working = on.filter((r) => r.state === 'working').length;
    if (!last || working === 0) return null;
    return <p className="ui-muted">{h.dashboardOk(working, formatDateTime(last))}</p>;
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
