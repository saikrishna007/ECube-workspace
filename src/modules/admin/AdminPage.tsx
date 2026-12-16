import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Page, Tabs } from '../../ui';
import { copy } from '../../copy/en';
import { AdminHistoryTab } from './AdminHistoryTab';
import { ArchivedTab } from './ArchivedTab';
import { BackupTab } from './BackupTab';
import { MonthlyTab } from './MonthlyTab';
import { FeedbackTab } from './FeedbackTab';
import { ImportTab } from '../import/ImportTab';
import { FinanceUploadTab } from '../finance/FinanceUploadTab';
import { ReassignTab } from './ReassignTab';
import { SettingsTab } from './SettingsTab';
import { UsersTab } from './UsersTab';
import { WatcherTab } from '../watcher/WatcherTab';

const t = copy.admin;
const TABS = ['users', 'settings', 'import', 'finance', 'archived', 'reassign', 'feedback', 'history', 'backup', 'monthly', 'watcher'] as const;

/** Management only: people, settings, import, finance uploads, archived records, reassign, feedback, admin history, backup, the monthly check and the outside watcher. */
export function AdminPage() {
  const location = useLocation();
  const current = location.pathname.split('/')[2] ?? 'users';
  return (
    <Page title={t.title} description={t.subtitle}>
      <Tabs label={t.tabsLabel} items={TABS.map((key) => ({ key, label: t.tabs[key], to: `/admin/${key}`, active: current === key }))} />
      <Routes>
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<UsersTab />} />
        <Route path="settings" element={<SettingsTab />} />
        <Route path="import" element={<ImportTab />} />
        <Route path="finance" element={<FinanceUploadTab />} />
        <Route path="archived" element={<ArchivedTab />} />
        <Route path="reassign" element={<ReassignTab />} />
        <Route path="feedback" element={<FeedbackTab />} />
        <Route path="history" element={<AdminHistoryTab />} />
        <Route path="backup" element={<BackupTab />} />
        <Route path="monthly" element={<MonthlyTab />} />
        <Route path="watcher" element={<WatcherTab />} />
        <Route path="*" element={<Navigate to="users" replace />} />
      </Routes>
    </Page>
  );
}
