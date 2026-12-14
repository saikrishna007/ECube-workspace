import { useQuery } from '@tanstack/react-query';
import { checkSupabaseHealth } from '../lib/supabase';
import { AuthLayout } from '../ui';
import { copy } from '../copy/en';

/** /health: app version and whether the database answers. Used for uptime checks. */
export function HealthPage() {
  const health = useQuery({ queryKey: ['health'], queryFn: checkSupabaseHealth, retry: false });

  let database: string = copy.health.checking;
  if (health.data?.state === 'not-configured') database = copy.health.notConfigured;
  if (health.data?.state === 'ok') database = copy.health.ok(health.data.ms);
  if (health.data?.state === 'error') database = copy.health.error(health.data.message);

  return (
    <AuthLayout>
      <h1>{copy.health.title}</h1>
      <dl>
        <dt>{copy.health.version}</dt>
        <dd>{__APP_VERSION__}</dd>
        <dt>{copy.health.database}</dt>
        <dd data-state={health.data?.state ?? 'checking'}>{database}</dd>
      </dl>
    </AuthLayout>
  );
}
