import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { canSee } from '../modules/access';
import { getModule, type ModuleId } from '../modules/registry';
import { copy } from '../copy/en';

/** Lets only signed-in users on the allowed list through. */
export function RequireAuth() {
  const { state, signOut } = useAuth();
  const location = useLocation();

  switch (state.status) {
    case 'not-configured':
      return (
        <main>
          <p role="alert">{copy.auth.notConfigured}</p>
        </main>
      );
    case 'loading':
      return (
        <main>
          <p aria-busy="true">{copy.auth.checking}</p>
        </main>
      );
    case 'signed-out':
      return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
    case 'role-error':
      return (
        <main>
          <p role="alert">{copy.auth.roleError}</p>
        </main>
      );
    case 'not-allowed':
      return (
        <main>
          <h1>{copy.auth.notAllowedTitle}</h1>
          <p>{copy.auth.notAllowedBody(state.email)}</p>
          <button type="button" onClick={() => void signOut()}>
            {copy.auth.signOut}
          </button>
        </main>
      );
    case 'signed-in':
      return <Outlet />;
  }
}

/**
 * Blocks a module the user's role may not open, including when the address is
 * typed directly. The user is sent home with a short explanation.
 */
export function RequireModule({ id, children }: { id: ModuleId; children: ReactNode }) {
  const { state } = useAuth();
  const role = state.status === 'signed-in' ? state.user.role : null;
  if (!canSee(id, role)) {
    return <Navigate to="/" replace state={{ blocked: getModule(id).title }} />;
  }
  return <>{children}</>;
}
