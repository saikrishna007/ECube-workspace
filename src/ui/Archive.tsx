import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { copy } from '../copy/en';
import { ConfirmDialog, useToast } from './feedback';

/** Whether the list shows archived records (address key: archived=1). */
export function useArchivedView(): [boolean, (show: boolean) => void] {
  const [params, setParams] = useSearchParams();
  const show = params.get('archived') === '1';
  const set = (next: boolean) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next) p.set('archived', '1');
        else p.delete('archived');
        return p;
      },
      { replace: true },
    );
  return [show, set];
}

export function ArchivedToggle() {
  const [show, set] = useArchivedView();
  return (
    <label className="ui-check">
      <input type="checkbox" checked={show} onChange={(e) => set(e.target.checked)} />
      <span>{copy.ui.showArchived}</span>
    </label>
  );
}

/**
 * Archive or Restore button with a confirmation. The caller supplies the
 * action; errors are shown as a toast in plain words.
 */
export function ArchiveButton({
  archived,
  recordLabel,
  onArchive,
  onRestore,
  describeError,
  small = false,
}: {
  archived: boolean;
  /** Smaller button for table rows. */
  small?: boolean;
  recordLabel: string;
  onArchive: () => Promise<void>;
  onRestore: () => Promise<void>;
  describeError: (e: unknown) => string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  async function run() {
    setBusy(true);
    try {
      if (archived) {
        await onRestore();
        toast.show(copy.ui.restored(recordLabel));
      } else {
        await onArchive();
        toast.show(copy.ui.archived(recordLabel));
      }
      setOpen(false);
    } catch (e) {
      toast.show(describeError(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={small ? 'ui-btn ui-btn--small' : 'ui-btn'}
        onClick={() => setOpen(true)}
        aria-label={small ? `${archived ? copy.ui.restore : copy.ui.archive}: ${recordLabel}` : undefined}
      >
        {archived ? copy.ui.restore : copy.ui.archive}
      </button>
      <ConfirmDialog
        open={open}
        title={archived ? copy.ui.restoreTitle(recordLabel) : copy.ui.archiveTitle(recordLabel)}
        body={archived ? copy.ui.restoreBody : copy.ui.archiveBody}
        confirmLabel={archived ? copy.ui.restore : copy.ui.archive}
        busy={busy}
        onConfirm={run}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
