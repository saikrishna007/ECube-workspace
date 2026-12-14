import type { ReactNode } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { MODULES, type ModuleId } from '../modules/registry';
import { CompaniesModule } from '../modules/companies/CompaniesModule';
import { EngagementsModule } from '../modules/engagements/EngagementsModule';
import { ModulePlaceholder } from '../modules/ModulePlaceholder';
import { HealthPage } from './HealthPage';
import { HomePage } from './HomePage';
import { RequireAuth, RequireModule } from './RequireAuth';
import { SignInPage } from './SignInPage';
import { copy } from '../copy/en';

/** Modules that are built. The rest show a placeholder until their prompt is done. */
const BUILT: Partial<Record<ModuleId, ReactNode>> = {
  companies: <CompaniesModule />,
  cb: <EngagementsModule track="cb" />,
  sem: <EngagementsModule track="sem" />,
};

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
            path={`${m.path}/*`}
            element={
              <RequireModule id={m.id}>
                {BUILT[m.id] ?? <ModulePlaceholder title={m.title} />}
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
