// Base styles first, so component styles can build on them.
import './ui/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './app/App';
import { AuthProvider } from './app/auth';
import { ToastProvider } from './ui';
import { startPwa } from './app/pwa';
import { PwaUpdate } from './app/PwaUpdate';

const queryClient = new QueryClient({
  defaultOptions: {
    // Reads wait for the connection and keep showing what was last loaded.
    queries: { staleTime: 30_000, refetchOnWindowFocus: true },
    // A save is tried at once and fails at once offline, so the form can say so and keep its text.
    mutations: { networkMode: 'always', retry: false },
  },
});

startPwa();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <ToastProvider>
            <App />
            <PwaUpdate />
          </ToastProvider>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
