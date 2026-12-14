import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { MODULES } from '../modules/registry';
import { ModulePlaceholder } from '../modules/ModulePlaceholder';
import { HealthPage } from './HealthPage';
import { RequireAuth } from './RequireAuth';
import { copy } from '../copy/en';

export function App() {
  return (
    <Routes>
      <Route path="/health" element={<HealthPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<Navigate to="/cb" replace />} />
        {MODULES.map((m) => (
          <Route key={m.id} path={m.path} element={<ModulePlaceholder title={m.title} />} />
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
