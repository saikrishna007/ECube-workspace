import '../ui/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../ui';
import { Preview } from './Preview';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <MemoryRouter>
      <ToastProvider>
        <Preview />
      </ToastProvider>
    </MemoryRouter>
  </StrictMode>,
);
