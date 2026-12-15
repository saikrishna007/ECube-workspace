import { copy } from '../copy/en';

/** A bar saying a new version is ready, with a Reload button. Shown only when asked. */
export function UpdateNotice({ onReload }: { onReload: () => void }) {
  return (
    <div className="ui-update" role="status">
      <span>{copy.ui.updateReady}</span>
      <button type="button" className="ui-btn ui-btn--small ui-btn--primary" onClick={onReload}>
        {copy.ui.updateReload}
      </button>
    </div>
  );
}
