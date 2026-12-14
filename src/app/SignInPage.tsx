import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { AuthLayout } from '../ui';
import { copy } from '../copy/en';

export function SignInPage() {
  const { state, signIn } = useAuth();
  const location = useLocation();
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  if (state.status === 'signed-in' || state.status === 'not-allowed' || state.status === 'role-error') {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from} replace />;
  }

  const error = state.status === 'signed-out' ? state.error : null;
  const message = startFailed ? copy.auth.errors.start : error ? copy.auth.errors[error] : null;

  async function onClick() {
    setStarting(true);
    setStartFailed(false);
    const { ok } = await signIn();
    // On success the browser leaves for Google, so only failure needs handling.
    if (!ok) {
      setStarting(false);
      setStartFailed(true);
    }
  }

  return (
    <AuthLayout>
      <h1>{copy.auth.signInTitle}</h1>
      {state.status === 'not-configured' ? (
        <p role="alert" className="ui-message ui-message--error">{copy.auth.notConfigured}</p>
      ) : (
        <>
          <p>{copy.auth.signInBody}</p>
          {message && <p role="alert" className="ui-message ui-message--error">{message}</p>}
          <button type="button" className="ui-btn ui-btn--primary" onClick={onClick} disabled={starting || state.status === 'loading'}>
            {starting ? copy.auth.signingIn : copy.auth.signInButton}
          </button>
        </>
      )}
    </AuthLayout>
  );
}
