// The demo build's clock and sign-in come before anything else (no-op otherwise).
import './demo/boot';
// Base styles first, so component styles can build on them.
import './ui/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './app/App';
import { AuthProvider } from './app/auth';
import { ToastProvider } from './ui';
import { startPwa } from './app/pwa';
import { PwaUpdate } from './app/PwaUpdate';
import { DEMO } from './demo/config';
import { DemoBanner } from './demo/DemoBanner';

const queryClient = new QueryClient({
  defaultOptions: {
    // Reads wait for the connection and keep showing what was last loaded.
    queries: { staleTime: 30_000, refetchOnWindowFocus: true },
    // A save is tried at once and fails at once offline, so the form can say so and keep its text.
    mutations: { networkMode: 'always', retry: false },
  },
});

if (!DEMO) startPwa();

// The demo is served as plain files, so its addresses live after a # and work after a reload.
const Router = DEMO ? HashRouter : BrowserRouter;

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Router>
          <ToastProvider>
            {DEMO && <DemoBanner />}
            <App />
            <PwaUpdate />
          </ToastProvider>
        </Router>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
