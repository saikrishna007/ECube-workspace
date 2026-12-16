/**
 * Runs first in main.tsx. In the demo build it starts the clock, signs in as
 * the chosen sample person, and answers the app's own /api calls. In every
 * other build it does nothing.
 */
import { DEMO, demoRole } from './config';
import { RECORDED_AT } from './recorded';
import { startClockAt } from './clock';
import { seedDemoSession } from './session';

if (DEMO) {
  startClockAt(RECORDED_AT);
  seedDemoSession(demoRole());
  const realFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (new URL(url, document.baseURI).pathname.includes('/api/')) {
      return Promise.resolve(new Response(JSON.stringify({ demo: true }), { status: 503, headers: { 'content-type': 'application/json' } }));
    }
    return realFetch(input, init);
  };
}
