/**
 * The clickable demo (npm run build:demo). It answers the app from answers
 * recorded on the local sample database, so it needs no database and no
 * sign-in. Off in every other build: the live app never contains it.
 */
export const DEMO = import.meta.env.VITE_DEMO === '1';

/** The made-up address the demo's Supabase client uses. Nothing is sent to it. */
export const DEMO_SUPABASE_URL = 'https://demo.supabase.co';

/** Where the browser keeps which role the demo shows. */
export const DEMO_ROLE_KEY = 'ecube-demo-role';

/** The marker the app turns into "Demo: changes are not saved". */
export const READ_ONLY = 'ECUBE_DEMO_READ_ONLY';

export type DemoRole = 'management' | 'team';

/** The two sample people the demo signs in as (made-up names). */
export const DEMO_PEOPLE: Record<DemoRole, { id: string; email: string; name: string }> = {
  management: { id: '00000000-0000-0000-0000-00000000000a', email: 'meera.sample@gmail.com', name: 'Meera Iyer' },
  team: { id: '00000000-0000-0000-0000-00000000000b', email: 'rohan.sample@gmail.com', name: 'Rohan Mehta' },
};

export function demoRole(): DemoRole {
  try {
    return localStorage.getItem(DEMO_ROLE_KEY) === 'team' ? 'team' : 'management';
  } catch {
    return 'management';
  }
}
