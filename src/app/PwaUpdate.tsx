import { useEffect, useState } from 'react';
import { UpdateNotice } from '../ui';
import { applyUpdate, onUpdateReady, updateReady } from './pwa';

/** Shows the "new version ready" bar once the service worker has one. */
export function PwaUpdate() {
  const [ready, setReady] = useState(updateReady);
  useEffect(() => onUpdateReady(() => setReady(true)), []);
  return ready ? <UpdateNotice onReload={applyUpdate} /> : null;
}
