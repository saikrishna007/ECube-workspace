import type { ReactNode } from 'react';

/** A strip across the top of the page that says this is the demo, with its controls. */
export function DemoBar({ message, detail, children }: { message: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="ui-demobar" role="note">
      <div className="ui-demobar__text">
        <strong>{message}</strong>
        {detail && <span className="ui-demobar__detail">{detail}</span>}
      </div>
      {children && <div className="ui-demobar__actions">{children}</div>}
    </div>
  );
}
