import { lazy, Suspense, type ReactNode } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { MODULES, type ModuleId } from '../modules/registry';
import { TodayPage } from '../modules/today/TodayPage';
import { ModulePlaceholder } from '../modules/ModulePlaceholder';
import { Loading } from '../ui';
import { HealthPage } from './HealthPage';
import { RequireAuth, RequireManagement, RequireModule } from './RequireAuth';
import { SignInPage } from './SignInPage';
import { copy } from '../copy/en';

// Each module's code loads only when it is first opened, so the first page
// (Today) loads quickly. Today, sign-in and the shell load at once.
const CompaniesModule = lazy(() => import('../modules/companies/CompaniesModule').then((m) => ({ default: m.CompaniesModule })));
const EngagementsModule = lazy(() => import('../modules/engagements/EngagementsModule').then((m) => ({ default: m.EngagementsModule })));
const MeetingsPage = lazy(() => import('../modules/activities/MeetingsPage').then((m) => ({ default: m.MeetingsPage })));
const WeeklyLogPage = lazy(() => import('../modules/activities/WeeklyLogPage').then((m) => ({ default: m.WeeklyLogPage })));
const TasksPage = lazy(() => import('../modules/tasks/TasksPage').then((m) => ({ default: m.TasksPage })));
const InvestorsModule = lazy(() => import('../modules/investors/InvestorsModule').then((m) => ({ default: m.InvestorsModule })));
const CandidatesModule = lazy(() => import('../modules/candidates/CandidatesModule').then((m) => ({ default: m.CandidatesModule })));
const ComplianceModule = lazy(() => import('../modules/compliance/ComplianceModule').then((m) => ({ default: m.ComplianceModule })));
const EiPage = lazy(() => import('../modules/ei/EiPage').then((m) => ({ default: m.EiPage })));
const FinancialsPage = lazy(() => import('../modules/finance/FinancialsPage').then((m) => ({ default: m.FinancialsPage })));
const AccountsPage = lazy(() => import('../modules/finance/AccountsPage').then((m) => ({ default: m.AccountsPage })));
const DashboardPage = lazy(() => import('../modules/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const SearchPage = lazy(() => import('../modules/search/SearchPage').then((m) => ({ default: m.SearchPage })));
const PastePage = lazy(() => import('../modules/suggestions/PastePage').then((m) => ({ default: m.PastePage })));
const SuggestionsPage = lazy(() => import('../modules/suggestions/SuggestionsPage').then((m) => ({ default: m.SuggestionsPage })));
const OutsidePage = lazy(() => import('../modules/outside/OutsidePage').then((m) => ({ default: m.OutsidePage })));
const AdminPage = lazy(() => import('../modules/admin/AdminPage').then((m) => ({ default: m.AdminPage })));

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

/** Modules that are built. The rest show a placeholder until their prompt is done. */
const BUILT: Partial<Record<ModuleId, ReactNode>> = {
  companies: <CompaniesModule />,
  cb: <EngagementsModule track="cb" />,
  sem: <EngagementsModule track="sem" />,
  weekly: <WeeklyLogPage />,
  meetings: <MeetingsPage />,
  tasks: <TasksPage />,
  investors: <InvestorsModule />,
  candidates: <CandidatesModule />,
  compliance: <ComplianceModule />,
  ei: <EiPage />,
  financials: <FinancialsPage />,
  accounts: <AccountsPage />,
  dashboard: <DashboardPage />,
};

export function App() {
  return (
    <Routes>
      <Route path="/health" element={<HealthPage />} />
      <Route path="/sign-in" element={<SignInPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<TodayPage />} />
        <Route
          path="/search"
          element={
            <Lazy>
              <SearchPage />
            </Lazy>
          }
        />
        <Route
          path="/paste"
          element={
            <Lazy>
              <PastePage />
            </Lazy>
          }
        />
        <Route
          path="/suggestions/*"
          element={
            <Lazy>
              <SuggestionsPage />
            </Lazy>
          }
        />
        <Route
          path="/admin/*"
          element={
            <RequireManagement title={copy.nav.admin}>
              <Lazy>
                <AdminPage />
              </Lazy>
            </RequireManagement>
          }
        />
        <Route
          path="/outside/*"
          element={
            <RequireManagement title={copy.nav.outside}>
              <Lazy>
                <OutsidePage />
              </Lazy>
            </RequireManagement>
          }
        />
        {MODULES.map((m) => (
          <Route
            key={m.id}
            path={`${m.path}/*`}
            element={
              <RequireModule id={m.id}>
                {BUILT[m.id] ? <Lazy>{BUILT[m.id]}</Lazy> : <ModulePlaceholder title={m.title} />}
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
