import { useQuery } from '@tanstack/react-query';
import { checkHealth, type PartState } from '../lib/healthCheck';
import { AuthLayout } from '../ui';
import { copy } from '../copy/en';

const t = copy.health;
const env = { VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY };

function word(state: PartState | undefined): string {
  if (!state) return t.checking;
  if (state === 'not-configured') return t.notConfigured;
  return state === 'ok' ? t.answering : t.down;
}

/** /health: app version and whether sign-in and the database answer, for people. Monitors use /api/health. */
export function HealthPage() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => checkHealth(env, (url, init) => fetch(url, init)), retry: false, gcTime: 0 });
  const r = health.data;
  return (
    <AuthLayout>
      <h1>{t.title}</h1>
      <dl>
        <dt>{t.version}</dt>
        <dd>{__APP_VERSION__}</dd>
        <dt>{t.signIn}</dt>
        <dd data-state={r?.signIn ?? 'checking'}>{word(r?.signIn)}</dd>
        <dt>{t.database}</dt>
        <dd data-state={r?.database ?? 'checking'}>{word(r?.database)}</dd>
        {r && r.status !== 'not-configured' && (
          <>
            <dt>{t.took}</dt>
            <dd>{t.ms(r.ms)}</dd>
          </>
        )}
      </dl>
      <p className="ui-muted">{t.monitor}</p>
    </AuthLayout>
  );
}
