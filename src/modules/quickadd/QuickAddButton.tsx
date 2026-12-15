import { lazy, Suspense, useState } from 'react';
import { copy } from '../../copy/en';

// The dialog and its date reader load only when first opened, not with every page.
const QuickAddDialog = lazy(() => import('./QuickAdd').then((m) => ({ default: m.QuickAddDialog })));

const t = copy.quickAdd;

/** The Quick add button in the header, on every page. */
export function QuickAddButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ui-btn ui-btn--small" title={t.openLabel} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t.open}
      </button>
      {open && (
        <Suspense fallback={null}>
          <QuickAddDialog onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
