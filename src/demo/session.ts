import { DEMO_PEOPLE, DEMO_SUPABASE_URL, type DemoRole } from './config';

const b64 = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** A made-up session for a sample person. It opens nothing: the demo answers every request itself. */
export function demoSession(role: DemoRole) {
  const p = DEMO_PEOPLE[role];
  const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600;
  const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: p.id, email: p.email, role: 'authenticated', aud: 'authenticated', exp })}.demo`;
  return {
    access_token: token,
    refresh_token: 'demo',
    token_type: 'bearer',
    expires_in: exp - Math.floor(Date.now() / 1000),
    expires_at: exp,
    user: { id: p.id, email: p.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  };
}

/** The key supabase-js keeps the session under, for the demo address. */
export function demoStorageKey(): string {
  return `sb-${new URL(DEMO_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
}

export function seedDemoSession(role: DemoRole): void {
  try {
    localStorage.setItem(demoStorageKey(), JSON.stringify(demoSession(role)));
  } catch {
    // No storage: the app shows the sign-in page, and the banner explains.
  }
}
