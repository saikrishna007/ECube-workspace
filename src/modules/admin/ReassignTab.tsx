import { useState } from 'react';
import { Card, ConfirmDialog, ErrorMessage, FormField, Loading, Select, TextInput, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { useProfiles, useReassign, useReassignCounts } from './api';
import { adminErrorMessage, typedCountMatches } from './rules';

const t = copy.admin.reassign;

/**
 * Moves every company and engagement from one person to another. The
 * confirmation names the number of records, the person types it, and the
 * database refuses if the number changed in the meantime.
 */
export function ReassignTab() {
  const profiles = useProfiles();
  const toast = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const counts = useReassignCounts(from);
  const reassign = useReassign();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (profiles.isPending) return <Loading />;
  if (profiles.isError) return <ErrorMessage message={copy.admin.loadError} onRetry={() => void profiles.refetch()} />;

  const people = profiles.data;
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? '';
  const total = counts.data ? counts.data.companies + counts.data.engagements : 0;

  function open() {
    setError(null);
    if (!from || !to || from === to) {
      setError(t.errors.same);
      return;
    }
    setTyped('');
    setConfirming(true);
  }

  async function run() {
    if (!typedCountMatches(typed, total)) {
      setError(t.errors.typed);
      return;
    }
    try {
      const moved = await reassign.mutateAsync({ from, to, total });
      toast.show(t.done(moved, nameOf(to)));
      setConfirming(false);
      setError(null);
    } catch (e) {
      setConfirming(false);
      setError(adminErrorMessage(e));
      void counts.refetch();
    }
  }

  return (
    <Card>
      <p className="ui-muted">{t.intro}</p>
      <div className="ui-form-grid">
        <FormField label={t.from} required>
          <Select
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setError(null);
            }}
            options={[{ value: '', label: t.choose }, ...people.map((p) => ({ value: p.id, label: p.active ? p.name : t.left(p.name) }))]}
          />
        </FormField>
        <FormField label={t.to} required>
          <Select
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setError(null);
            }}
            options={[{ value: '', label: t.choose }, ...people.filter((p) => p.active && p.id !== from).map((p) => ({ value: p.id, label: p.name }))]}
          />
        </FormField>
      </div>
      {from &&
        (counts.isPending ? (
          <Loading />
        ) : counts.isError ? (
          <ErrorMessage message={t.loadError} onRetry={() => void counts.refetch()} />
        ) : (
          <p className="ui-lead" aria-live="polite">
            {total === 0 ? t.nothing : t.counts(counts.data.companies, counts.data.engagements)}
          </p>
        ))}
      {error && <ErrorMessage message={error} />}
      <div className="ui-form-actions">
        <button type="button" className="ui-btn ui-btn--danger" onClick={open} disabled={!from || !to || total === 0 || counts.isPending}>
          {t.button}
        </button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={t.confirmTitle(total)}
        body={t.confirmBody(total, nameOf(from), nameOf(to))}
        confirmLabel={t.confirm(total)}
        tone="danger"
        busy={reassign.isPending}
        confirmDisabled={!typedCountMatches(typed, total)}
        onConfirm={() => void run()}
        onCancel={() => setConfirming(false)}
      >
        <FormField label={t.confirmType(total)} required>
          <TextInput inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </FormField>
      </ConfirmDialog>
    </Card>
  );
}
