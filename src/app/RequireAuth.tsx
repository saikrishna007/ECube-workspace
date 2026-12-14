import { Outlet } from 'react-router-dom';

/**
 * Placeholder route guard. Prompt 3 replaces this with the real check
 * (signed-in session, allowed email, role-based access per module).
 */
export function RequireAuth() {
  return <Outlet />;
}
