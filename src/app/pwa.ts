/**
 * Registers the service worker (production builds only). It keeps the app's
 * own files so the Workspace opens without a connection. When a new version
 * is ready, the app shows a note; nothing reloads until the person chooses.
 */
import { registerSW } from 'virtual:pwa-register';

type Listener = () => void;
const listeners = new Set<Listener>();
let ready = false;
let update: ((reload?: boolean) => Promise<void>) | null = null;

export function startPwa(): void {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  update = registerSW({
    onNeedRefresh() {
      ready = true;
      listeners.forEach((l) => l());
    },
  });
}

export function updateReady(): boolean {
  return ready;
}

export function onUpdateReady(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function applyUpdate(): void {
  void update?.(true);
}
