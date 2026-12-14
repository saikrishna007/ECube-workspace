import { Link, Route, Routes } from 'react-router-dom';
import { MODULES } from '../modules/registry';
import { ModulePlaceholder } from '../modules/ModulePlaceholder';
import { HealthPage } from './HealthPage';
import { HomePage } from './HomePage';
import { RequireAuth, RequireModule } from './RequireAuth';
import { SignInPage } from './SignInPage';
import { copy } from '../copy/en';

export function App() {
  return (
    <Routes>
      <Route path="/health" element={<HealthPage />} />
      <Route path="/sign-in" element={<SignInPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<HomePage />} />
        {MODULES.map((m) => (
          <Route
            key={m.id}
            path={m.path}
            element={
              <RequireModule id={m.id}>
                <ModulePlaceholder title={m.title} />
              </RequireModule>
            }
          />
        ))}
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function NotFound() {
  return (
    <main>
      <h1>{copy.notFound.title}</h1>
      <p>{copy.notFound.body}</p>
      <Link to="/">{copy.notFound.home}</Link>
    </main>
  );
}
