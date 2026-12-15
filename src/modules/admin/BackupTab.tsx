import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import { formatDateTime, todayKey } from '../../lib/format';
import { Card, ErrorMessage, Section } from '../../ui';
import { copy } from '../../copy/en';
import { downloadBlob, fileNameFor } from '../search/exporting';
import { buildBackupXlsx, incomplete, logExportAll, readAllTables } from './backup';

const t = copy.admin.backup;

type Step = { kind: 'idle' } | { kind: 'reading'; done: number; total: number } | { kind: 'building' } | { kind: 'done'; tables: number; rows: number };

/** Admin → Backup: Export all (management only; the database refuses anyone else) and a note on the weekly backup. */
export function BackupTab() {
  const user = useCurrentUser();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const busy = step.kind === 'reading' || step.kind === 'building';

  async function exportAll() {
    setError(null);
    setStep({ kind: 'reading', done: 0, total: 0 });
    try {
      const tables = await readAllTables((done, total) => setStep({ kind: 'reading', done, total }));
      const missing = incomplete(tables);
      if (missing.length > 0) {
        setStep({ kind: 'idle' });
        setError(t.incomplete(missing.join(', ')));
        return;
      }
      setStep({ kind: 'building' });
      const blob = await buildBackupXlsx(tables, { when: formatDateTime(new Date()), by: `${user.name} (${user.email})` }, t);
      await logExportAll(tables);
      downloadBlob(blob, fileNameFor(t.fileTitle, todayKey(), 'xlsx'));
      void qc.invalidateQueries({ queryKey: ['history'] });
      setStep({ kind: 'done', tables: tables.length, rows: tables.reduce((n, x) => n + x.rows.length, 0) });
    } catch (e) {
      setStep({ kind: 'idle' });
      setError(describeError(e));
    }
  }

  return (
    <>
      <Section title={t.heading}>
        <Card>
          <p>{t.intro}</p>
          <p className="ui-message ui-message--warning">{t.careful}</p>
          <p>
            <button type="button" className="ui-btn ui-btn--primary" onClick={() => void exportAll()} disabled={busy}>
              {t.button}
            </button>
          </p>
          <p className="ui-muted" role="status">
            {step.kind === 'reading' && step.total > 0 && t.reading(step.done, step.total)}
            {step.kind === 'building' && t.building}
            {step.kind === 'done' && t.done(step.tables, step.rows)}
          </p>
          {error && <ErrorMessage message={error} />}
        </Card>
      </Section>
      <Section title={t.weeklyHeading}>
        <Card>
          <p>{t.weekly}</p>
        </Card>
      </Section>
    </>
  );
}
