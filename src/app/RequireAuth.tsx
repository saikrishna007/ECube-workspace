import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { navGroupsFor } from './navigation';
import { canSee } from '../modules/access';
import { getModule, type ModuleId } from '../modules/registry';
import { AppShell, AuthLayout, ErrorMessage, Loading } from '../ui';
import { copy } from '../copy/en';
import { FeedbackButton } from '../modules/feedback/FeedbackButton';
import { SearchBox } from '../modules/search/SearchBox';
import { QuickAddButton } from '../modules/quickadd/QuickAddButton';
import { useNoteVisits } from './visits';
import type { CurrentUser } from './auth';

/** Lets only signed-in users on the allowed list through, inside the app shell. */
export function RequireAuth() {
  const { state, signOut } = useAuth();
  const location = useLocation();

  switch (state.status) {
    case 'not-configured':
      return (
        <AuthLayout>
          <ErrorMessage message={copy.auth.notConfigured} />
        </AuthLayout>
      );
    case 'loading':
      return (
        <AuthLayout>
          <Loading label={copy.auth.checking} />
        </AuthLayout>
      );
    case 'signed-out':
      return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
    case 'role-error':
      return (
        <AuthLayout>
          <ErrorMessage message={copy.auth.roleError} onRetry={() => window.location.reload()} />
        </AuthLayout>
      );
    case 'not-allowed':
      return (
        <AuthLayout>
          <h1>{copy.auth.notAllowedTitle}</h1>
          <p>{copy.auth.notAllowedBody(state.email)}</p>
          <button type="button" className="ui-btn" onClick={() => void signOut()}>
            {copy.auth.signOut}
          </button>
        </AuthLayout>
      );
    case 'signed-in':
      return (
        <AppShell
          groups={navGroupsFor(state.user.role)}
          user={{ name: state.user.name, roleLabel: copy.roles[state.user.role] }}
          onSignOut={() => void signOut()}
          topBar={
            <>
              <SearchBox />
              <QuickAddButton />
              <FeedbackButton />
            </>
          }
        >
          <VisitNoter user={state.user} />
          <Outlet />
        </AppShell>
      );
  }
}

/** Notes the module being opened, for the monthly check. Renders nothing. */
function VisitNoter({ user }: { user: CurrentUser }) {
  useNoteVisits(user);
  return null;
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

/** Management-only pages that are not one of the twelve modules, such as Admin. */
export function RequireManagement({ title, children }: { title: string; children: ReactNode }) {
  const { state } = useAuth();
  if (state.status !== 'signed-in' || state.user.role !== 'management') {
    return <Navigate to="/" replace state={{ blocked: title }} />;
  }
  return <>{children}</>;
}
