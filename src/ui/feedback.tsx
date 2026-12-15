import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { copy } from '../copy/en';
import './feedback.css';

/** A plain error with what to do next, and an optional retry. */
export function ErrorMessage({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="ui-message ui-message--error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <span className="ui-message__actions">
          <button type="button" className="ui-btn ui-btn--small" onClick={onRetry}>
            {copy.ui.retry}
          </button>
        </span>
      )}
    </div>
  );
}

/** Says what an empty list is for and offers the way to add the first record. */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="ui-empty">
      <p className="ui-empty__title">{title}</p>
      {body && <p className="ui-empty__body">{body}</p>}
      {action && (
        <button type="button" className="ui-btn ui-btn--primary" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}

export function Loading({ label = copy.ui.loading }: { label?: string }) {
  // Offline, a read waits for the connection: say why nothing appears instead of spinning.
  const online = useOnline();
  if (!online) {
    return (
      <div className="ui-loading" role="status" aria-live="polite">
        <span>{copy.ui.offlineNotKept}</span>
      </div>
    );
  }
  return (
    <div className="ui-loading" role="status" aria-live="polite">
      <span className="ui-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

// ---------- Toasts ----------

type ToastTone = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}
interface ToastApi {
  show: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const show = useCallback((message: string, tone: ToastTone = 'success') => {
    const id = nextId.current++;
    setItems((list) => [...list, { id, message, tone }]);
    window.setTimeout(() => setItems((list) => list.filter((t) => t.id !== id)), tone === 'error' ? 7000 : 4000);
  }, []);

  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="ui-toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`ui-toast ui-toast--${t.tone}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

// ---------- Confirm dialog ----------

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Extra content such as a reason field. */
  children?: ReactNode;
  confirmDisabled?: boolean;
}

/**
 * A modal that asks before an important action. Escape or Cancel closes it;
 * focus moves into the dialog and returns afterwards.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = copy.ui.cancel,
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel,
  children,
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  // Keep the latest onCancel without re-running the focus effect on every render:
  // re-running it would lose the element to return focus to and pull focus to the first field.
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  }, [onCancel]);

  // Note where focus was when the dialog opened. This must happen while rendering,
  // because a field with autoFocus takes focus before any effect runs.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== 'undefined') {
    opener.current = document.activeElement as HTMLElement | null;
  }
  wasOpen.current = open;

  useEffect(() => {
    if (!open) return;
    const previous = opener.current;
    if (!panel.current?.contains(document.activeElement)) {
      panel.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelRef.current();
      if (e.key === 'Tab' && panel.current) {
        const focusable = Array.from(
          panel.current.querySelectorAll<HTMLElement>('input, select, textarea, button:not([disabled])'),
        );
        if (focusable.length === 0) return;
        const firstEl = focusable[0];
        const lastEl = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="ui-overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="ui-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panel}>
        <h2 id={titleId}>{title}</h2>
        {body && <div className="ui-dialog__body">{body}</div>}
        {children}
        <div className="ui-dialog__actions">
          <button type="button" className="ui-btn" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`ui-btn ${tone === 'danger' ? 'ui-btn--danger' : 'ui-btn--primary'}`}
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
          >
            {busy ? copy.ui.saving : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Offline ----------

/** Shows a bar while the device is offline. Saving needs a connection. */
/** True while the browser says it has a connection. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

export function OfflineNotice() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="ui-offline" role="status">
      {copy.ui.offline}
    </div>
  );
}
